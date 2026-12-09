import os
import shutil
import sys
import tempfile
from pathlib import Path
import uvicorn

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR))

tmp_dir = tempfile.mkdtemp(prefix="campusos_e2e_")
os.environ["CAMPUSOS_DESKTOP"] = "1"
os.environ["CAMPUSOS_DATA_DIR"] = tmp_dir
os.environ["CAMPUSOS_FRONTEND_DIR"] = str(ROOT_DIR / "frontend" / "dist")

try:
    uvicorn.run(
        "backend.app.main:app",
        host="127.0.0.1",
        port=18439,
        log_level="warning",
    )
finally:
    shutil.rmtree(tmp_dir, ignore_errors=True)
