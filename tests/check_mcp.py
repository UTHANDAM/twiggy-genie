"""Run against an HTTPS deployment or localhost; never print tokens or preview IDs."""

import argparse, asyncio, httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from urllib.parse import urlparse


async def check(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" and parsed.hostname not in ("127.0.0.1", "localhost"):
        raise ValueError("Use HTTPS outside localhost.")
    async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
        response = await client.post(
            url + "/api/eval/token",
            json={
                "city": "Bengaluru",
                "diet": "veg",
                "allergens": ["peanut"],
                "budget": 500,
            },
        )
        response.raise_for_status()
        client.headers["Authorization"] = "Bearer " + response.json()["token"]
        async with streamable_http_client(url + "/mcp", http_client=client) as (
            read,
            write,
            _,
        ):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = (await session.list_tools()).tools
                assert len(tools) >= 8 and all(t.outputSchema for t in tools)
                print("Tools:", ", ".join(t.name for t in tools))

                async def call(name, **args):
                    r = await session.call_tool(name, args)
                    assert not r.isError and r.structuredContent["ok"], name
                    return r.structuredContent

                await call("get_menu", restaurant_id="R001")
                await call("add_to_cart", dish_id="D0001")
                preview = await call("preview_order")
                assert preview["cart"]["total"] == 343
                print("Preview: D0001, Rs 343. No order placed.")
                await call("update_cart", dish_id="D0001", quantity=0)
                print("Test cart cleared.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:8000")
    asyncio.run(check(parser.parse_args().url.rstrip("/")))
