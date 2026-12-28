import asyncio
import json
import logging
import traceback
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ai
from app.ai import ChatApiModel, ModelError, ModelErrorCode
from app.main import app
from app.schemas import LetterExtraction
from scripts.build_letters import LETTERS_DIR

LETTER = LETTERS_DIR / "04-health-insurer-rejection"
EXPECTED = json.loads((LETTER / "expected.json").read_text(encoding="utf-8"))
KEY = "test-key-4711"
SECRET = "Geheimer Testinhalt 4711"

client = TestClient(app)


def completion(content: Any, finish_reason: str = "stop") -> httpx.Response:
    choice = {"message": {"content": content}, "finish_reason": finish_reason}
    return httpx.Response(200, json={"choices": [choice]})


def good_answer() -> httpx.Response:
    return completion(json.dumps(EXPECTED["extraction"]))


def make_model(handler: Callable[[httpx.Request], httpx.Response]) -> ChatApiModel:
    transport = httpx.MockTransport(handler)
    return ChatApiModel(
        "https://ai.example/v1/", "test-model", KEY, transport=transport
    )


def extract(model: ChatApiModel) -> LetterExtraction:
    return asyncio.run(model.extract(SECRET))


def test_request_and_answer() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return good_answer()

    extraction = extract(make_model(handler))

    assert (
        extraction.model_dump(mode="json")["sender"]
        == (EXPECTED["extraction"]["sender"])
    )
    [request] = requests
    assert str(request.url) == "https://ai.example/v1/chat/completions"
    assert request.headers["authorization"] == f"Bearer {KEY}"
    body = json.loads(request.content)
    assert body["model"] == "test-model"
    assert [message["role"] for message in body["messages"]] == ["system", "user"]
    assert body["messages"][1]["content"] == SECRET
    assert SECRET not in body["messages"][0]["content"]
    assert body["max_tokens"] == ai.MAX_ANSWER_TOKENS
    assert body["response_format"]["json_schema"]["strict"] is True


def test_translation_request_and_answer() -> None:
    requests: list[httpx.Request] = []
    answers = [["only one"], ["eins", "zwei"]]

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return completion(json.dumps({"translations": answers.pop(0)}))

    result = asyncio.run(make_model(handler).translate([SECRET, "Zwei"]))

    # An answer with the wrong number of translations is asked for again.
    assert result == ["eins", "zwei"]
    assert len(requests) == 2
    body = json.loads(requests[0].content)
    assert json.loads(body["messages"][1]["content"]) == [SECRET, "Zwei"]
    assert body["messages"][0]["content"] == ai.TRANSLATION_PROMPT
    assert body["response_format"]["json_schema"]["name"] == "translation"


@pytest.mark.parametrize(
    ("answer_format", "response_format"),
    [
        (
            "json_schema",
            {
                "type": "json_schema",
                "json_schema": {
                    "name": "letter",
                    "strict": True,
                    "schema": ai.ANSWER_SCHEMA,
                },
            },
        ),
        ("bare_schema", {"type": "json_schema", "json_schema": ai.ANSWER_SCHEMA}),
        ("prompt_only", None),
    ],
)
def test_answer_formats(answer_format: Any, response_format: Any) -> None:
    bodies: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content))
        return good_answer()

    transport = httpx.MockTransport(handler)
    extract(ChatApiModel("https://ai.example", "m", KEY, answer_format, transport))

    [body] = bodies
    assert body.get("response_format") == response_format
    system = body["messages"][0]["content"]
    assert json.loads(system.removeprefix(ai.PROMPT)) == ai.ANSWER_SCHEMA


@pytest.mark.parametrize("fence", ["```json\n{}\n```", "```\n{}\n```\n", "\n{} "])
def test_code_fences_are_removed(fence: str) -> None:
    answer = fence.replace("{}", json.dumps(EXPECTED["extraction"]))
    extract(make_model(lambda _request: completion(answer)))


def test_error_number_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    with pytest.raises(ModelError):
        extract(make_model(lambda _request: httpx.Response(403, text=SECRET)))

    assert "403" in caplog.text
    assert SECRET not in caplog.text


def test_invalid_answer_is_retried_once() -> None:
    answers = [completion("{}"), good_answer()]
    extract(make_model(lambda _request: answers.pop(0)))
    assert answers == []

    calls = 0

    def always_wrong(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return completion('{"sender": "' + SECRET + '"}')

    with pytest.raises(ModelError, match="invalid_answer"):
        extract(make_model(always_wrong))
    assert calls == 2


@pytest.mark.parametrize(
    ("response", "code"),
    [
        (httpx.Response(401, text=SECRET), "unavailable"),
        (httpx.Response(500, text=SECRET), "unavailable"),
        (httpx.Response(302, headers={"Location": "https://x.example"}), "unavailable"),
        (httpx.Response(413, text=SECRET), "letter_too_long"),
        (httpx.Response(429, text=SECRET), "rate_limited"),
        (httpx.Response(200, text=SECRET), "invalid_answer"),
        (httpx.Response(200, json={"choices": []}), "invalid_answer"),
        (completion(None), "invalid_answer"),
        # Complete-looking, but the model stopped early.
        (completion(json.dumps(EXPECTED["extraction"]), "length"), "invalid_answer"),
    ],
)
def test_errors_do_not_leak(
    response: httpx.Response, code: str, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.DEBUG), pytest.raises(ModelError) as caught:
        extract(make_model(lambda _request: response))

    assert caught.value.code == code
    output = "".join(traceback.format_exception(caught.value)) + caplog.text
    assert SECRET not in output
    assert KEY not in output


def test_connection_failure() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(SECRET, request=request)

    with pytest.raises(ModelError, match="unavailable"):
        extract(make_model(fail))


def test_schema_only_uses_widely_supported_features() -> None:
    schema = ai.simplify_schema(LetterExtraction.model_json_schema())
    allowed = {
        "type",
        "enum",
        "items",
        "$ref",
        "required",
        "anyOf",
        "properties",
        "$defs",
        "additionalProperties",
    }

    def check(node: dict[str, Any]) -> None:
        assert set(node) <= allowed
        if node.get("type") == "object":
            assert node["additionalProperties"] is False
            assert set(node["required"]) == set(node["properties"])
        if "enum" in node:
            assert node["type"] == "string"
        children = [*node.get("anyOf", [])]
        children += node.get("properties", {}).values()
        children += node.get("$defs", {}).values()
        if "items" in node:
            children.append(node["items"])
        for child in children:
            check(child)

    check(schema)
    assert schema["$defs"]["Amount"]["properties"]["value"] == {"type": "string"}
    rules = schema["$defs"]["Deadline"]["properties"]["rule"]["anyOf"]
    assert len(rules) == 8
    for rule in rules:
        name = rule["$ref"].removeprefix("#/$defs/")
        assert next(iter(schema["$defs"][name]["properties"])) == "type"


@pytest.mark.parametrize(
    ("url", "safe"),
    [
        ("https://api.example/v1", True),
        ("http://localhost:11434/v1", True),
        ("http://127.0.0.1:11434/v1", True),
        ("http://api.example/v1", False),
        ("http://localhost.example/v1", False),
        ("ftp://localhost/v1", False),
        ("https://", False),
        ("http://[broken", False),
        ("", False),
    ],
)
def test_only_encrypted_or_local_services_are_used(url: str, safe: bool) -> None:
    environment = {"AI_BASE_URL": url, "AI_MODEL": "test-model"}
    assert (ai.model_from_environment(environment) is not None) is safe


@pytest.mark.parametrize(
    ("answer_format", "valid"),
    [("", True), ("bare_schema", True), ("prompt_only", True), ("xml", False)],
)
def test_answer_format_setting(answer_format: str, valid: bool) -> None:
    environment = {
        "AI_BASE_URL": "https://ai.example",
        "AI_MODEL": "m",
        "AI_ANSWER_FORMAT": answer_format,
    }
    assert (ai.model_from_environment(environment) is not None) is valid


def test_model_name_is_required() -> None:
    assert ai.model_from_environment({"AI_BASE_URL": "https://ai.example"}) is None


def test_no_key_is_sent_when_none_is_set() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert "authorization" not in request.headers
        return good_answer()

    transport = httpx.MockTransport(handler)
    extract(ChatApiModel("http://localhost:11434/v1", "m", transport=transport))


class FakeModel:
    def __init__(self, error: ModelErrorCode | None = None) -> None:
        self.error = error
        self.answer: dict[str, Any] = EXPECTED["extraction"]
        self.texts: list[str] = []
        self.passages: list[str] = []
        self.translation_error: ModelErrorCode | None = None

    async def extract(self, text: str) -> LetterExtraction:
        self.texts.append(text)
        if self.error:
            raise ModelError(self.error)
        return LetterExtraction.model_validate_json(json.dumps(self.answer))

    async def translate(self, passages: list[str]) -> list[str]:
        self.passages = passages
        if self.translation_error:
            raise ModelError(self.translation_error)
        return [f"EN {passage}" for passage in passages]


@pytest.fixture
def fake() -> Iterator[FakeModel]:
    model = FakeModel()
    app.dependency_overrides[ai.get_model] = lambda: model
    yield model
    app.dependency_overrides.clear()


def post(
    path: str, data: bytes | None = None, content_type: str = "application/pdf"
) -> httpx.Response:
    data = (LETTER / "letter.pdf").read_bytes() if data is None else data
    return client.post(path, content=data, headers={"Content-Type": content_type})


def test_analysis_endpoint(fake: FakeModel) -> None:
    response = post("/letters/analysis")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "extraction": EXPECTED["extraction"],
        "deadline_results": EXPECTED["deadline_results"],
        "unverified": [],
        "addresses_ai": False,
        "several_dates": [],
        "source": "pdf",
        "page_count": 1,
        "pages_without_text": [],
        "hidden": [],
    }
    assert "Haushaltshilfe" in fake.texts[0]
    # The analysis never asks for a translation.
    assert fake.passages == []
    assert "Max Muster" in fake.texts[0]


@pytest.mark.parametrize("content_type", ["application/pdf", "text/plain"])
def test_personal_data_is_hidden_from_the_ai(
    fake: FakeModel, content_type: str
) -> None:
    pdf = (LETTER / "letter.pdf").read_bytes()
    data = pdf if content_type == "application/pdf" else post("/letters").json()["text"]
    response = client.post(
        "/letters/analysis?hide_personal_data=true",
        content=data,
        headers={"Content-Type": content_type},
    )

    assert response.status_code == 200
    sent = fake.texts[0]
    assert "Max" not in sent and "Muster\n" not in sent and "Testweg 8" not in sent
    assert "[Name 1]" in sent and "[Anschrift 1]" in sent
    assert "Haushaltshilfe" in sent
    body = response.json()
    assert body["hidden"] == ["name", "address"]
    # Results are the same as without hiding.
    assert body["extraction"] == EXPECTED["extraction"]
    assert body["deadline_results"] == EXPECTED["deadline_results"]
    assert body["unverified"] == []


def translate(query: str = "") -> httpx.Response:
    return client.post(
        f"/letters/translation?{query}",
        content=(LETTER / "letter.pdf").read_bytes(),
        headers={"Content-Type": "application/pdf"},
    )


def test_translation_endpoint(fake: FakeModel) -> None:
    response = translate()

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    translation = response.json()["translation"]
    assert len(translation) == len(fake.passages) > 10
    sentence = next(p for p in translation if "Haushaltshilfe" in p["german"])
    assert sentence["english"] == f"EN {sentence['german']}"
    # Translating never asks for an analysis.
    assert fake.texts == []


def test_a_failed_translation_is_null(fake: FakeModel) -> None:
    fake.translation_error = "rate_limited"
    response = translate()

    assert response.status_code == 200
    assert response.json() == {"translation": None}


def test_translation_without_a_model() -> None:
    app.dependency_overrides[ai.get_model] = lambda: None
    try:
        assert translate().status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_personal_data_is_hidden_from_the_translation(fake: FakeModel) -> None:
    response = translate("hide_personal_data=true")

    sent = " ".join(fake.passages)
    assert "Max Muster" not in sent and "[Name 1]" in sent
    german = [passage["german"] for passage in response.json()["translation"]]
    assert "Max Muster" in german


def test_placeholders_in_the_answer_are_restored(fake: FakeModel) -> None:
    fake.answer = {
        **EXPECTED["extraction"],
        "subject": {"value": "Antrag von [Name 1]", "quote": "Ihr Antrag"},
    }
    response = client.post(
        "/letters/analysis?hide_personal_data=true",
        content=(LETTER / "letter.pdf").read_bytes(),
        headers={"Content-Type": "application/pdf"},
    )
    assert response.json()["extraction"]["subject"]["value"] == "Antrag von Max Muster"


@pytest.mark.parametrize(
    "name", ["04-health-insurer-rejection", "10-waste-fee-injection"]
)
def test_pasted_text_is_analysed_like_the_pdf(fake: FakeModel, name: str) -> None:
    letter = LETTERS_DIR / name
    fake.answer = json.loads((letter / "expected.json").read_text(encoding="utf-8"))[
        "extraction"
    ]
    pdf = letter / "letter.pdf"
    from_pdf = post("/letters/analysis", pdf.read_bytes()).json()
    text = post("/letters", pdf.read_bytes()).json()["text"]

    response = post("/letters/analysis", text.encode(), "text/plain; charset=utf-8")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    from_text = response.json()
    assert from_text["source"] == "text"
    assert from_text["page_count"] is None
    assert from_text["pages_without_text"] == []
    for key in ("source", "page_count"):
        del from_pdf[key], from_text[key]
    assert from_text == from_pdf
    assert from_text["addresses_ai"] == ("injection" in name)
    assert fake.texts[1] == text


def test_reading_text_does_not_use_the_ai(fake: FakeModel) -> None:
    assert post("/letters").status_code == 200
    assert post("/letters", b"Text", "text/plain").status_code == 200
    assert fake.texts == []


@pytest.mark.parametrize(
    ("data", "content_type"),
    [(b"hello", "application/pdf"), (b"  \n ", "text/plain"), (b"\xff", "text/plain")],
)
def test_unreadable_letters_are_not_sent_to_the_ai(
    fake: FakeModel, data: bytes, content_type: str
) -> None:
    assert post("/letters/analysis", data, content_type).status_code == 422
    assert fake.texts == []


@pytest.mark.parametrize(
    ("code", "status_code"),
    [
        ("rate_limited", 503),
        ("letter_too_long", 422),
        ("unavailable", 502),
        ("invalid_answer", 502),
    ],
)
def test_model_errors(fake: FakeModel, code: ModelErrorCode, status_code: int) -> None:
    fake.error = code
    response = post("/letters/analysis")

    assert response.status_code == status_code
    assert response.json()["detail"]["code"] == code


def test_missing_configuration() -> None:
    response = post("/letters/analysis")

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "not_configured"
