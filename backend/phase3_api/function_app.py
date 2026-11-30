import azure.functions as func
import logging
import os
import hashlib
import pandas as pd
import io
import json
import math
import hmac


from sqlcipher3 import dbapi2 as sqlite3
from azure.storage.blob import BlobServiceClient
from azure.core.exceptions import ResourceNotFoundError
from data_processor import process_dataset
from auth import (
    init_db,
    register_user,
    login_user,
    create_token,
    verify_token,
    get_or_create_github_user
)
from github_auth import (
    create_oauth_state,
    verify_oauth_state,
    get_github_login_url,
    get_github_user
)
from urllib.parse import urlencode
from http.cookies import SimpleCookie

app = func.FunctionApp()


def get_blob_service():
    return BlobServiceClient.from_connection_string(
        os.environ["AzureWebJobsStorage"]
    )


def get_authenticated_user(req):
    authorization = req.headers.get("Authorization", "")

    if not authorization.startswith("Bearer "):
        return None

    token = authorization[7:].strip()
    return verify_token(token)


# DATA PROCESSING AND CACHING

@app.blob_trigger(
    arg_name="myblob",
    path="raw-data/All_Diets.csv",
    connection="AzureWebJobsStorage"
)
def process_diets(myblob: func.InputStream):

    csv_bytes = myblob.read()
    file_hash = hashlib.sha256(csv_bytes).hexdigest()

    service = get_blob_service()
    container = service.get_container_client("processed-data")

    if not container.exists():
        container.create_container()

    hash_blob = container.get_blob_client("dataset_hash.txt")

    try:
        previous_hash = hash_blob.download_blob().readall().decode()

        if previous_hash == file_hash:
            logging.info("Dataset unchanged. Skipping processing.")
            return

    except ResourceNotFoundError:
        pass

    logging.info("Dataset changed. Processing new version.")

    cleaned_csv, results_json = process_dataset(csv_bytes)

    container.upload_blob(
        name="cleaned_diets.csv",
        data=cleaned_csv,
        overwrite=True
    )

    container.upload_blob(
        name="results.json",
        data=results_json,
        overwrite=True
    )

    hash_blob.upload_blob(file_hash, overwrite=True)

    logging.info("Processing complete. Cached results saved.")


# CACHED ANALYTICS

@app.route(
    route="analyze",
    methods=["GET"],
    auth_level=func.AuthLevel.ANONYMOUS
)
def analyze(req: func.HttpRequest) -> func.HttpResponse:

    if not get_authenticated_user(req):
        return func.HttpResponse("Unauthorized", status_code=401)

    try:
        service = get_blob_service()

        blob = service.get_blob_client(
            container="processed-data",
            blob="results.json"
        )

        results = blob.download_blob().readall()

        logging.info("Serving cached results")

        return func.HttpResponse(
            body=results,
            mimetype="application/json",
            status_code=200
        )

    except ResourceNotFoundError:
        return func.HttpResponse(
            "Cached results not found",
            status_code=404
        )


# SEARCH, FILTERING AND PAGINATION

@app.route(
    route="recipes",
    methods=["GET"],
    auth_level=func.AuthLevel.ANONYMOUS
)

def recipes(req: func.HttpRequest) -> func.HttpResponse:
    if not get_authenticated_user(req):
        return func.HttpResponse("Unauthorized", status_code=401)

    try:
        search = req.params.get("search", "").strip()
        diet = req.params.get("diet", "All")

        try:
            page = int(req.params.get("page", "1"))
        except ValueError:
            return func.HttpResponse(
                "Invalid page number",
                status_code=400
            )

        if page < 1:
            return func.HttpResponse(
                "Invalid page number",
                status_code=400
            )

        page_size = 10

        service = get_blob_service()

        blob = service.get_blob_client(
            container="processed-data",
            blob="cleaned_diets.csv"
        )

        csv_bytes = blob.download_blob().readall()
        df = pd.read_csv(io.BytesIO(csv_bytes))

        if diet != "All":
            df = df[df["Diet_type"] == diet]

        if search:
            df = df[
                df["Recipe_name"].str.contains(
                    search, case=False, na=False, regex=False
                )
                |
                df["Cuisine_type"].str.contains(
                    search, case=False, na=False, regex=False
                )
            ]

        total = len(df)
        total_pages = math.ceil(total / page_size)

        start = (page - 1) * page_size
        end = start + page_size

        page_data = df.iloc[start:end]

        result = {
            "recipes": json.loads(
                page_data.to_json(orient="records")
            ),
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": total_pages
        }

        logging.info(
            f"Serving recipes: page={page}, matches={total}"
        )

        return func.HttpResponse(
            json.dumps(result),
            mimetype="application/json",
            status_code=200
        )

    except Exception:
        logging.exception("Failed to retrieve recipes")

        return func.HttpResponse(
            "Failed to retrieve recipes",
            status_code=500
        )


# USER REGISTRATION

@app.route(
    route="register",
    methods=["POST"],
    auth_level=func.AuthLevel.ANONYMOUS
)
def register(req: func.HttpRequest) -> func.HttpResponse:

    try:
        body = req.get_json()
        init_db()

        user = register_user(
            body.get("name", ""),
            body.get("email", ""),
            body.get("password", "")
        )

        return func.HttpResponse(
            json.dumps({
                "message": "Registration successful",
                "user": user
            }),
            mimetype="application/json",
            status_code=201
        )

    except sqlite3.IntegrityError:
        return func.HttpResponse(
            "Email already registered",
            status_code=409
        )

    except (ValueError, TypeError, AttributeError):
        return func.HttpResponse(
            "Invalid registration details",
            status_code=400
        )

    except Exception:
        logging.exception("Registration failed")

        return func.HttpResponse(
            "Registration failed",
            status_code=500
        )


# USER LOGIN AND JWT TOKEN

@app.route(
    route="login",
    methods=["POST"],
    auth_level=func.AuthLevel.ANONYMOUS
)
def login(req: func.HttpRequest) -> func.HttpResponse:

    try:
        body = req.get_json()
        init_db()

        user = login_user(
            body.get("email", ""),
            body.get("password", "")
        )

        if not user:
            return func.HttpResponse(
                "Invalid email or password",
                status_code=401
            )

        token = create_token(user)

        return func.HttpResponse(
            json.dumps({
                "message": "Login successful",
                "user": user,
                "token": token
            }),
            mimetype="application/json",
            status_code=200
        )

    except (ValueError, TypeError, AttributeError):
        return func.HttpResponse(
            "Invalid login details",
            status_code=400
        )

    except Exception:
        logging.exception("Login failed")

        return func.HttpResponse(
            "Login failed",
            status_code=500
        )


@app.route(
    route="github/login",
    methods=["GET"],
    auth_level=func.AuthLevel.ANONYMOUS
)
def github_login(req: func.HttpRequest):
    state = create_oauth_state()

    return func.HttpResponse(
        status_code=302,
        headers={
            "Location": get_github_login_url(state),
            "Set-Cookie": (
                f"oauth_state={state}; "
                "HttpOnly; SameSite=Lax; "
                "Path=/api/github; Max-Age=600"
            ),
            "Cache-Control": "no-store"
        }
    )


@app.route(
    route="github/callback",
    methods=["GET"],
    auth_level=func.AuthLevel.ANONYMOUS
)
def github_callback(req: func.HttpRequest):
    frontend = os.environ["FRONTEND_URL"]

    clear_cookie = (
        "oauth_state=; HttpOnly; SameSite=Lax; "
        "Path=/api/github; Max-Age=0"
    )

    try:
        code = req.params.get("code")
        state = req.params.get("state")

        cookies = SimpleCookie()
        cookies.load(req.headers.get("Cookie", ""))

        saved_state = cookies.get("oauth_state")

        if (
            not code
            or not state
            or not saved_state
            or not hmac.compare_digest(
                state, saved_state.value
            )
            or not verify_oauth_state(state)
        ):
            raise ValueError("Invalid OAuth session")

        profile = get_github_user(code)
        user = get_or_create_github_user(profile)
        token = create_token(user)

        return func.HttpResponse(
            status_code=302,
            headers={
                "Location": frontend + "/#" + urlencode({
                    "token": token
                }),
                "Set-Cookie": clear_cookie,
                "Cache-Control": "no-store"
            }
        )

    except Exception:
        logging.exception("GitHub login failed")

        return func.HttpResponse(
            status_code=302,
            headers={
                "Location": frontend + "/#oauth_error=1",
                "Set-Cookie": clear_cookie,
                "Cache-Control": "no-store"
            }
        )