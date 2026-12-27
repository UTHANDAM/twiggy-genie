"""Offline native tool-call rehearsal. Use a disposable local server and PostgreSQL.
The model transport alone is mocked. MCP, authentication and checkout are real.
"""

import asyncio
import os
import sys
import json
from pathlib import Path
from unittest.mock import patch
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.agent import chat
from backend.db import identity


async def main():
    url = "http://127.0.0.1:8000"
    async with httpx.AsyncClient(base_url=url, trust_env=False, timeout=30) as client:
        token = (
            await client.post(
                "/api/eval/token",
                json={
                    "city": "Bengaluru",
                    "diet": "veg",
                    "budget": 500,
                    "allergens": ["peanut"],
                },
            )
        ).json()["token"]
        uid = identity(token)
        assert uid
        headers = {"Authorization": "Bearer " + token}

        async def turn(text):
            return [e async for e in chat(uid, token, text)]

        original = httpx.AsyncClient.post

        async def fake(self, target, **kwargs):
            if str(target) != "https://mock.invalid/chat/completions":
                return await original(self, target, **kwargs)
            body = kwargs["json"]
            assert token not in json.dumps(body)
            assert all(
                t["function"]["name"] in ("get_menu", "view_cart", "search_restaurants")
                for t in body["tools"]
            )
            asked = json.loads(body["messages"][1]["content"])["request"]
            if "failure" in asked:
                raise httpx.ReadTimeout("synthetic provider timeout")
            name = "place_order" if "forbidden" in asked else "search_restaurants"
            return httpx.Response(
                200,
                request=httpx.Request("POST", target),
                json={
                    "choices": [
                        {
                            "message": {
                                "tool_calls": [
                                    {
                                        "function": {
                                            "name": name,
                                            "arguments": json.dumps(
                                                {"query": "masala dosa"}
                                            ),
                                        }
                                    }
                                ]
                            }
                        }
                    ],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 5},
                },
            )

        with (
            patch.dict(
                os.environ,
                {
                    "LLM_API_KEY": "synthetic",
                    "LLM_BASE_URL": "https://mock.invalid",
                    "MCP_INTERNAL_URL": url + "/mcp",
                },
            ),
            patch.object(httpx.AsyncClient, "post", fake),
        ):
            for case in ("failure", "forbidden"):
                events = await turn(case)
                assert any(e.get("mode") == "fallback" for e in events)
                assert events[-1]["action"] == "ask"
            events = await turn("Get me a filled rice crepe")
            assert any(e.get("mode") == "llm" for e in events)
            assert [e["name"] for e in events if e["type"] == "tool"] == [
                "search_restaurants",
                "add_to_cart",
                "preview_order",
            ]
            assert events[-1]["action"] == "preview"
            assert not (await client.get("/api/orders", headers=headers)).json()
            assert (await turn("yes"))[-1]["action"] == "ordered"
            assert len((await client.get("/api/orders", headers=headers)).json()) == 1
            print(
                "Mock provider, real MCP: timeout, forbidden tool, discovery, preview and confirmation passed."
            )


if __name__ == "__main__":
    asyncio.run(main())
