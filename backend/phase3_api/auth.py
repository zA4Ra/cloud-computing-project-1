import sqlite3
import bcrypt
from pathlib import Path
import jwt
import os
from datetime import datetime, timedelta, timezone

DB_PATH = Path(__file__).resolve().parent / 'users.db'


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT,
            provider TEXT NOT NULL DEFAULT 'local',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )''')
        columns = conn.execute('PRAGMA table_info(users)').fetchall()
        if not any(c['name'] == 'github_id' for c in columns):
            conn.execute('ALTER TABLE users ADD COLUMN github_id TEXT')
        conn.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_github_id ON users(github_id)')


def register_user(name, email, password):
    email = email.strip().lower()
    name = name.strip()
    if not name or not email or '@' not in email:
        raise ValueError('Valid name and email are required')
    if len(password) < 8 or len(password.encode('utf-8')) > 72:
        raise ValueError('Invalid password length')
    password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    with get_db() as conn:
        cursor = conn.execute('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', (name, email, password_hash))
        return {'id': cursor.lastrowid, 'name': name, 'email': email}


def login_user(email, password):
    with get_db() as conn:
        user = conn.execute('SELECT * FROM users WHERE email = ?', (email.strip().lower(),)).fetchone()
    if not user or not user['password_hash'] or len(password.encode('utf-8')) > 72:
        return None
    if not bcrypt.checkpw(password.encode('utf-8'), user['password_hash'].encode('utf-8')):
        return None
    return {'id': user['id'], 'name': user['name'], 'email': user['email']}


def create_token(user):
    now = datetime.now(timezone.utc)
    payload = {'sub': str(user['id']), 'name': user['name'], 'email': user['email'], 'iat': now, 'exp': now + timedelta(hours=1)}
    return jwt.encode(payload, os.environ['JWT_SECRET'], algorithm='HS256')


def verify_token(token):
    try:
        return jwt.decode(token, os.environ['JWT_SECRET'], algorithms=['HS256'], options={'require': ['exp', 'sub', 'iat']})
    except jwt.InvalidTokenError:
        return None


def get_or_create_github_user(profile):
    init_db()
    github_id = profile['github_id']
    email = profile['email'].strip().lower()
    name = profile['name']
    with get_db() as conn:
        user = conn.execute('SELECT * FROM users WHERE github_id = ?', (github_id,)).fetchone()
        if user:
            return {'id': user['id'], 'name': user['name'], 'email': user['email']}
        if conn.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone():
            raise ValueError('Email already registered. Use email login.')
        cursor = conn.execute('INSERT INTO users (name, email, password_hash, provider, github_id) VALUES (?, ?, ?, ?, ?)', (name, email, None, 'github', github_id))
        return {'id': cursor.lastrowid, 'name': name, 'email': email}


if __name__ == '__main__':
    init_db()
    print('User database initialized successfully!')
