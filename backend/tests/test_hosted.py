from fastapi.testclient import TestClient

from app.hosted import app


def test_backend_is_served_under_api() -> None:
    client = TestClient(app)

    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/health").status_code == 404
