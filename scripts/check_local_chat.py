import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from openai import AsyncOpenAI

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
os.chdir(root / "backend")

with TemporaryDirectory() as temporary:
    os.environ.update(
        APP_ENV="development",
        DATABASE_URL=f"sqlite:///{(Path(temporary) / 'test.db').as_posix()}",
        EMAIL_PROVIDER="mock",
        SECRET_KEY="local-regression-only-unused-outside-tests",
        POLZA_MODEL_CHAT="deepseek/deepseek-v4.1-flash-1017",
        POLZA_API_KEY="fixture-only",
        LLM_DAILY_CALL_LIMIT="5",
    )
    from app.api import auth, llm
    from app.database import SessionLocal, engine
    from app.main import app
    from app.models.llm import LLMUsage
    from app.models.user import User
    from app.services.auth import hash_password

    command.upgrade(Config("alembic.ini"), "head")
    auth.generate_verification_code = lambda: "468219"
    email = "llm-fixture@example.com"
    password = "Chronos-fixture-2026"
    with SessionLocal() as db:
        db.add(User(email=email, name="Local Fixture", password_hash=hash_password(password), email_verified=True))
        db.commit()

    seen = []
    source = "https://www.iana.org/help/example-domains"

    def fake_polza(request):
        body = json.loads(request.content)
        seen.append(body)
        web = bool(body.get("plugins"))
        annotations = [
            {"type": "url_citation", "url_citation": {"url": url, "title": "IANA", "start_index": 0, "end_index": 0}}
            for url in (source, "javascript:alert(1)", source)
        ]
        return httpx.Response(200, json={
            "id": "fixture",
            "object": "chat.completion",
            "created": 1,
            "model": body["model"],
            "usage": {"prompt_tokens": 200, "completion_tokens": 20, "total_tokens": 220, "cost_rub": 0.51 if web else 0.01},
            "choices": [{
                "index": 0,
                "finish_reason": "stop",
                "message": {
                    "role": "assistant", "content": "A concise answer",
                    "annotations": annotations if web and "missing" not in body["messages"][-1]["content"] else [],
                },
            }],
        })

    try:
        with TestClient(app) as client:
            assert client.post("/llm/chat", json={"message": "hello"}).status_code == 401
            assert client.post("/auth/login", json={"email": email, "password": password}).status_code == 200
            assert client.post("/auth/verify-email", json={"email": email, "purpose": "login", "code": "468219"}).status_code == 200
            assert client.post("/tasks", json={"title": "Private task sentinel"}).status_code in (200, 201)
            with SessionLocal() as db:
                provider = llm._get_llm_service(db).provider
            provider.client = AsyncOpenAI(
                api_key="fixture",
                base_url="https://polza.invalid/api/v1",
                http_client=httpx.AsyncClient(transport=httpx.MockTransport(fake_polza)),
            )
            question = {"message": "What should I do next?"}
            regular = client.post("/llm/chat", json=question)
            assert regular.json() == {"response": "A concise answer", "sources": []}
            assert seen[-1]["model"] == "deepseek/deepseek-v4.1-flash-1017" and "plugins" not in seen[-1]
            assert "Private task sentinel" in seen[-1]["messages"][-1]["content"]
            assert client.post("/llm/chat", json=question).json() == regular.json() and len(seen) == 1
            query = {"message": "Find the IANA page", "web_search": True}
            result = client.post("/llm/chat", json=query)
            assert result.json() == {"response": "A concise answer", "sources": [{"url": source, "title": "IANA"}]}
            assert seen[-1]["plugins"][0]["search_prompt"] == query["message"]
            assert "Private task sentinel" not in json.dumps(seen[-1])
            assert client.post("/llm/chat", json=query).status_code == 200 and len(seen) == 3
            assert client.post("/llm/chat", json={"message": "missing", "web_search": True}).status_code == 502
            assert client.post("/llm/chat", json={"message": "x" * 4001}).status_code == 422
            assert client.post("/llm/daily-review").json() == {"content": "A concise answer"}
            assert client.post("/llm/chat", json={"message": "limit test"}).status_code == 429
            with SessionLocal() as db:
                rows = db.query(LLMUsage).filter(LLMUsage.status == "success", LLMUsage.cache_hit.is_(False)).all()
                assert len(rows) == 5 and abs(sum(row.actual_cost_rub for row in rows) - 1.55) < 0.001
    finally:
        engine.dispose()

print("Local API checks passed.")
