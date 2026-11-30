import json
import re
from pathlib import Path
from sqlcipher3 import dbapi2 as sqlite

BASE_DIR = Path(__file__).resolve().parent

settings = json.loads(
    (BASE_DIR / "local.settings.json").read_text()
)

key = settings["Values"]["DB_ENCRYPTION_KEY"]

if not re.fullmatch(r"[a-fA-F0-9]{64}", key):
    raise ValueError("Invalid encryption key")

source = BASE_DIR / "users.db"
destination = BASE_DIR / "users_encrypted.db"

if not source.exists():
    raise FileNotFoundError("Original database not found")

if destination.exists():
    raise FileExistsError("Encrypted database already exists")

conn = sqlite.connect(str(source))

try:
    conn.execute(
        "ATTACH DATABASE ? AS encrypted KEY ?",
        (str(destination), key)
    )

    conn.execute("SELECT sqlcipher_export('encrypted')")
    conn.commit()
    conn.execute("DETACH DATABASE encrypted")
finally:
    conn.close()

encrypted = sqlite.connect(str(destination))

try:
    encrypted.execute(f"PRAGMA key = '{key}'")

    count = encrypted.execute(
        "SELECT COUNT(*) FROM users"
    ).fetchone()[0]

    print("Database encryption successful!")
    print(f"User accounts preserved: {count}")
finally:
    encrypted.close()


DB_PATH = Path(__file__).resolve().parent / "users_encrypted.db"

def get_db():
    key = os.environ["DB_ENCRYPTION_KEY"]

    if not re.fullmatch(r"[a-fA-F0-9]{64}", key):
        raise ValueError("Invalid database encryption key")

    conn = sqlite.connect(str(DB_PATH))
    conn.execute(f"PRAGMA key = '{key}'")
    conn.row_factory = sqlite.Row
    return conn