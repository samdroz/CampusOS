from fastapi.testclient import TestClient

from backend.app.api import backup as backup_api
from backend.app.core import security
from backend.app.main import app


def test_impact_check_endpoints_require_csrf():
    raw_client = TestClient(app)
    r1 = raw_client.post(
        "/api/performance/assessment-schemes/impact-check",
        json={"calculation_method": "sum_applicable", "final_max_marks": 100, "components": []},
    )
    assert r1.status_code == 403

    r2 = raw_client.post(
        "/api/sessions/schedule/impact-check",
        json={"timings": []},
    )
    assert r2.status_code == 403


def test_import_rejects_malicious_avatar_data_url(client):
    payload = {
        "subjects": [],
        "profile": {
            "full_name": "Test Student",
            "avatar_mode": "upload",
            "avatar_image_data": "data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+",
        },
    }
    res = client.post("/api/import", json=payload)
    assert res.status_code == 400
    assert "PNG, JPEG, and WebP" in res.json()["detail"]


def test_import_rejects_oversized_payload(client, monkeypatch):
    monkeypatch.setattr(backup_api, "MAX_FULL_IMPORT_BYTES", 64)
    res = client.post(
        "/api/import",
        json={"subjects": [{"name": "A" * 100, "code": "CS101"}]},
    )
    assert res.status_code == 413


def test_desktop_mode_origin_enforces_exact_port(monkeypatch):
    monkeypatch.setenv("CAMPUSOS_DESKTOP", "1")
    monkeypatch.setenv("CAMPUSOS_DESKTOP_PORT", "18420")

    assert security.is_allowed_origin("http://127.0.0.1:18420") is True
    assert security.is_allowed_origin("http://localhost:18420") is True
    assert security.is_allowed_origin("tauri://localhost") is True
    assert security.is_allowed_origin("http://localhost:3000") is False
    assert security.is_allowed_origin("http://127.0.0.1:5173") is False
    assert security.is_allowed_origin("https://evil.example") is False
