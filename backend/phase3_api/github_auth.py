import os
import secrets
import requests
import jwt
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode


def create_oauth_state():
    return jwt.encode(
        {
            "purpose": "github_oauth",
            "nonce": secrets.token_urlsafe(32),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
        },
        os.environ["JWT_SECRET"],
        algorithm="HS256"
    )


def verify_oauth_state(state):
    try:
        payload = jwt.decode(
            state,
            os.environ["JWT_SECRET"],
            algorithms=["HS256"],
            options={"require": ["exp", "nonce", "purpose"]}
        )
        return payload.get("purpose") == "github_oauth"
    except jwt.InvalidTokenError:
        return False


def get_github_login_url(state):
    params = {
        "client_id": os.environ["GITHUB_CLIENT_ID"],
        "redirect_uri": os.environ["GITHUB_CALLBACK_URL"],
        "scope": "read:user user:email",
        "state": state
    }

    return (
        "https://github.com/login/oauth/authorize?"
        + urlencode(params)
    )


def get_github_user(code):
    response = requests.post(
        "https://github.com/login/oauth/access_token",
        data={
            "client_id": os.environ["GITHUB_CLIENT_ID"],
            "client_secret": os.environ["GITHUB_CLIENT_SECRET"],
            "code": code,
            "redirect_uri": os.environ["GITHUB_CALLBACK_URL"]
        },
        headers={"Accept": "application/json"},
        timeout=15
    )

    response.raise_for_status()
    access_token = response.json().get("access_token")

    if not access_token:
        raise ValueError("GitHub authentication failed")

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json"
    }

    profile_response = requests.get(
        "https://api.github.com/user",
        headers=headers,
        timeout=15
    )

    profile_response.raise_for_status()
    profile = profile_response.json()

    email_response = requests.get(
        "https://api.github.com/user/emails",
        headers=headers,
        timeout=15
    )

    email_response.raise_for_status()

    email = next(
        (
            item["email"]
            for item in email_response.json()
            if item.get("primary") and item.get("verified")
        ),
        None
    )

    if not email:
        raise ValueError("Verified GitHub email required")

    return {
        "github_id": str(profile["id"]),
        "name": profile.get("name") or profile["login"],
        "email": email
    }