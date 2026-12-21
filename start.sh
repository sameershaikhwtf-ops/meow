#!/usr/bin/env bash
# One-command start for a VM: builds the frontend (if needed), installs backend
# deps, and runs uvicorn on 0.0.0.0:8080. Docker users: docker compose up -d.
set -e
cd "$(dirname "$0")"

if ! command -v python3 &>/dev/null; then echo "python3 not found"; exit 1; fi

echo "==> Building frontend..."
cd frontend
npm install
npm run build
cd ..

echo "==> Installing backend deps..."
cd backend
python3 -m pip install -r requirements.txt

echo "==> Starting server on http://0.0.0.0:8080 ..."
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8080
