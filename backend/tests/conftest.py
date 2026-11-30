import pytest


@pytest.fixture(autouse=True)
def no_real_ai(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests must never use a configured AI service."""
    for name in ("AI_BASE_URL", "AI_MODEL", "AI_API_KEY", "AI_ANSWER_FORMAT"):
        monkeypatch.delenv(name, raising=False)
