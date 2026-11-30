from azure.storage.blob import BlobServiceClient
from azure.core.exceptions import ResourceExistsError
from pathlib import Path

service = BlobServiceClient.from_connection_string(
    "UseDevelopmentStorage=true"
)

# Create storage containers
for name in ["raw-data", "processed-data"]:
    try:
        service.create_container(name)
        print(f"Created container: {name}")
    except ResourceExistsError:
        print(f"Container already exists: {name}")

# Locate original dataset
csv_path = Path(__file__).resolve().parent.parent / "All_Diets.csv"

# Upload dataset
blob = service.get_blob_client(
    container="raw-data",
    blob="All_Diets.csv"
)

with open(csv_path, "rb") as file:
    blob.upload_blob(file, overwrite=True)

print("All_Diets.csv uploaded successfully!")
