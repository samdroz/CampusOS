# Development Setup

## Prerequisites

- **Python:** 3.11+
- **Node.js:** 22+ (with `npm`)
- **Git**

## Backend Setup

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

Run the backend in development mode:

```powershell
$env:PYTHONPATH = "."
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

## Frontend Setup

```powershell
cd frontend
npm ci
npm run dev
```

The Vite dev server runs on `http://127.0.0.1:5173`.

## Running Automated Tests

All tests use isolated temporary SQLite databases and never touch `%APPDATA%\CampusOS\campusos.db`.

```powershell
# Backend Pytest suite (91 tests)
.\.venv\Scripts\python.exe -m pytest backend\tests -q

# Frontend checks (TypeScript, 59 Vitest tests, Oxlint, Vite build)
cd frontend
npx tsc -b --noEmit
npx vitest run
npx oxlint src
npm run build

# End-to-End Playwright suite (6 tests, uses Microsoft Edge channel)
npx playwright test
```
