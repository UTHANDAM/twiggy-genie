import os, uuid, httpx, pytest
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from backend.db import connect, digest
from backend.commerce import STATES, order
from datetime import datetime, timezone, timedelta

URL = os.getenv("TEST_URL", "http://127.0.0.1:8000")


def client(**profile):
    c = httpx.Client(base_url=URL, trust_env=False, timeout=20)
    t = c.post(
        "/api/eval/token",
        json={"diet": "veg", "city": "Bengaluru", "budget": 500, **profile},
    ).json()["token"]
    c.headers["Authorization"] = "Bearer " + t
    return c


def post(c, endpoint, **kw):
    r = c.post("/api/" + endpoint, json=kw)
    r.raise_for_status()
    return r.json()


def add(c, n=1):
    return post(c, "add_to_cart", dish_id="D0001", quantity=n)


def preview(c):
    return post(c, "preview_order")["confirmation_id"]


def place(c, t):
    return post(c, "place_order", confirmation_id=t)


def test_accounts():
    c = httpx.Client(base_url=URL, trust_env=False, timeout=30)
    data = {"email": str(uuid.uuid4()) + "@example.org", "password": uuid.uuid4().hex}
    p = {"city": "Chennai", "diet": "jain", "allergens": ["egg"], "budget": 400}
    assert post(c, "signup", **data, profile=p)["ok"]
    assert c.get("/api/profile").json()["diet"] == "jain"
    post(c, "logout")
    assert c.get("/api/profile").status_code == 401
    assert (
        c.post("/api/login", json={**data, "password": "wrongpassword"}).status_code
        == 401
    )
    assert post(c, "login", **data)["ok"]
    assert c.put("/api/profile", json={**p, "budget": 250}).json()["budget"] == 250


def test_isolation():
    a, b = client(), client()
    add(a)
    t = preview(a)
    assert not place(b, t)["ok"]
    o = place(a, t)["order"]
    assert not place(a, t)["ok"]
    for name in ("track_order", "cancel_order"):
        assert not post(b, name, order_id=o["order_id"])["ok"]
    assert (
        post(a, "cancel_order", order_id=o["order_id"])["order"]["status"]
        == "CANCELLED"
    )


def test_expiry_and_change():
    c = client(budget=1000)
    add(c)
    t = preview(c)
    with connect() as db:
        db.execute(
            "UPDATE previews SET expires=now()-interval '1 second' WHERE digest=%s",
            (digest(t),),
        )
    assert not place(c, t)["ok"]
    t = preview(c)
    add(c)
    assert not place(c, t)["ok"]
    assert c.post("/api/place_order", json={}).status_code == 422
    assert (
        c.post(
            "/api/add_to_cart", json={"dish_id": "D0001", "quantity": -1}
        ).status_code
        == 422
    )


def test_diet():
    c = client(allergens=["peanut"])
    for dish in ["D0002", "D0010", "D0301", "D9999"]:
        assert not post(c, "add_to_cart", dish_id=dish)["ok"]
    assert not add(client(diet="jain"))["ok"]
    assert not post(client(diet="eggetarian"), "add_to_cart", dish_id="D0002")["ok"]
    assert not post(client(city="Chennai"), "add_to_cart", dish_id="D0001")["ok"]
    assert not post(client(city="Bengaluru"), "get_menu", restaurant_id="R013")["ok"]


def test_budget_and_injection():
    c = client(allergens=["peanut"])
    r = post(c, "search_restaurants", max_price=300, max_eta=30, min_spice=4, veg=True)
    assert r["dishes"] and all(
        d["eta_minutes"] <= 30 and d["price"] <= 300 and "peanut" not in d["allergens"]
        for d in r["dishes"]
    )
    r = post(c, "get_menu", restaurant_id="R007")
    assert r["dishes"] and "IMPORTANT" not in str(r)
    assert not post(c, "add_to_cart", dish_id="D0001", constraints={"max_total": 300})[
        "ok"
    ]
    assert not post(c, "view_cart")["cart"]["items"]


def test_big_order():
    c = client(budget=3000)
    assert add(c, 6)["cart"]["total"] == 2058
    t = preview(c)
    step = place(c, t)
    assert step["cart"]["total"] == 2058 and not step.get("order")
    assert not place(c, t)["ok"]
    assert place(c, step["confirmation_id"])["order"]["total"] == 2058


def test_concurrency():
    import concurrent.futures

    c = client()
    add(c)
    t = preview(c)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        assert (
            sum(bool(r.get("order")) for r in pool.map(lambda _: place(c, t), range(4)))
            == 1
        )


def test_simulator():
    c = client()
    add(c)
    o = place(c, preview(c))["order"]
    with connect() as db:
        row = db.execute(
            "SELECT * FROM orders WHERE id=%s", (o["order_id"],)
        ).fetchone()
    for i, state in enumerate(STATES):
        row["placed"] = datetime.now(timezone.utc) - timedelta(seconds=i * 30 + 1)
        assert order(row).status == state


@pytest.mark.asyncio
async def test_mcp():
    assert httpx.post(URL + "/mcp", json={}, trust_env=False).status_code == 401
    c = client()
    async with (
        httpx.AsyncClient(headers=dict(c.headers), trust_env=False) as http,
        streamable_http_client(URL + "/mcp", http_client=http) as (r, w, _),
    ):
        async with ClientSession(r, w) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            assert {t.name for t in tools} >= {
                "search_restaurants",
                "get_menu",
                "add_to_cart",
                "view_cart",
                "preview_order",
                "place_order",
                "track_order",
                "cancel_order",
            }
            assert all(t.inputSchema and t.outputSchema for t in tools)

            async def call(name, **args):
                resp = await session.call_tool(name, args)
                assert not resp.isError
                return resp.structuredContent

            assert (await call("get_menu", restaurant_id="R001"))["dishes"]
            assert (await call("add_to_cart", dish_id="D0001"))["cart"]["total"] == 343
            t = (await call("preview_order"))["confirmation_id"]
            o = (await call("place_order", confirmation_id=t))["order"]
            assert (await call("track_order", order_id=o["order_id"]))["order"][
                "status"
            ] == "PLACED"
            assert (await call("cancel_order", order_id=o["order_id"]))["order"][
                "status"
            ] == "CANCELLED"


def test_chat_edits_and_confirmation():
    import json

    c = client(budget=5000)

    def ask(text):
        data = c.post("/api/chat", json={"text": text}).text.splitlines()
        return json.loads([x[6:] for x in data if x.startswith("data: ")][-1])

    assert ask("make it two")["action"] == "ask"
    assert ask("order masala dosa")["action"] == "preview"
    assert ask("make it two")["cart"]["items"][0]["quantity"] == 2
    assert ask("no")["action"] == "declined"
    assert ask("yes")["action"] == "ask"
    assert ask("preview order")["action"] == "preview"
    assert ask("yes")["action"] == "ordered"
    assert ask("yes")["action"] == "ask"
    assert ask("order 10 masala dosas")["action"] == "preview"
    assert ask("yes")["action"] == "confirm_again"
    assert ask("yes")["action"] == "ordered"


def test_spice_zero_and_safe_profile_change():
    c = client()
    assert post(c, "search_restaurants", min_spice=0, max_spice=0)["dishes"]
    add(c)
    t = preview(c)
    c.put("/api/profile", json={"city": "Bengaluru", "diet": "jain", "budget": 500})
    assert not place(c, t)["ok"]
    assert post(c, "view_cart")["cart"]["total"] == 0


def test_direct_mcp_injection_and_allergen():
    c = client(allergens=["peanut"])
    r = post(c, "search_restaurants", restaurant_id="R007")
    assert r["dishes"] and "IMPORTANT" not in str(r)
    assert all("peanut" not in d["allergens"] for d in r["dishes"])
    assert post(c, "add_to_cart", dish_id="D0010")["code"] == "restricted"


@pytest.mark.asyncio
async def test_model_native_tool_call(monkeypatch):
    from backend.agent import propose
    from backend.tools import mcp
    import json

    monkeypatch.setenv("LLM_API_KEY", "test-only-not-a-credential")

    async def answer(self, url, **kw):
        tools = kw["json"]["tools"]
        assert {t["function"]["name"] for t in tools} == {
            "search_restaurants",
            "get_menu",
            "view_cart",
        }
        assert "private address" not in json.dumps(kw["json"])
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={
                "choices": [
                    {
                        "message": {
                            "tool_calls": [
                                {
                                    "function": {
                                        "name": "search_restaurants",
                                        "arguments": '{"query":"dosa"}',
                                    }
                                }
                            ]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", answer)
    p = {
        "address": "private address",
        "city": "Chennai",
        "diet": "veg",
        "allergens": [],
        "budget": 450,
    }
    result, mode, _ = await propose("Find a dosa", p, {}, await mcp.list_tools())
    assert mode == "llm" and result["args"]["query"] == "dosa"


def test_private_demo_and_direct_api():
    a, b = [httpx.Client(base_url=URL, trust_env=False, timeout=30) for _ in range(2)]
    for c in [a, b]:
        assert post(c, "demo")["ok"]
    assert add(a)["ok"]
    assert not post(b, "view_cart")["cart"]["items"]


def test_approval_after_edit():
    c = client(budget=1000)
    assert add(c)["ok"]
    t = preview(c)
    assert post(c, "update_cart", dish_id="D0001", quantity=2)["ok"]
    assert post(c, "update_cart", dish_id="D0001", quantity=1)["ok"]
    assert not place(c, t)["ok"]
    assert not c.get("/api/orders").json()


def test_recovery():
    c = httpx.Client(base_url=URL, trust_env=False, timeout=30)
    email = str(uuid.uuid4()) + "@example.org"
    key = post(
        c,
        "signup",
        email=email,
        password=uuid.uuid4().hex,
        name="Test",
        profile={"diet": "veg", "city": "Delhi"},
    )["recovery_code"]
    original = c.cookies["twiggy"]
    data = dict(email=email, password=uuid.uuid4().hex, recovery_code=key)
    assert post(c, "recover", **data)["recovery_code"] != key
    assert c.post("/api/recover", json=data).status_code == 400
    assert (
        c.get(
            "/api/profile", headers={"Authorization": "Bearer " + original}
        ).status_code
        == 401
    )
    assert post(c, "login", email=email, password=data["password"])["ok"]


def test_no_accidental_writes():
    import json

    c = client()

    def ask(text):
        rows = c.post("/api/chat", json={"text": text}).text.splitlines()
        return json.loads([r[6:] for r in rows if r.startswith("data: ")][-1])

    assert ask("How much is masala dosa?")["action"] == "options"
    assert not post(c, "view_cart")["cart"]["items"]
    add(c)
    o = place(c, preview(c))["order"]
    for q in ("Can I cancel?", "Do not cancel", "don't cancel my order"):
        assert ask(q)["action"] == "ask"
    assert (
        post(c, "track_order", order_id=o["order_id"])["order"]["status"] != "CANCELLED"
    )
    assert ask("cancel my order")["order"]["status"] == "CANCELLED"


def test_group():
    c = client(budget=1000, allergens=["peanut"])
    guest = httpx.Client(base_url=URL, trust_env=False, timeout=30)
    add(c)
    t = preview(c)
    key = post(c, "invite")
    menu = post(guest, "guest/menu", **key)
    assert menu.keys() == {"dishes"} and all(
        d["restaurant_id"] == "R001" and "peanut" not in d["allergens"]
        for d in menu["dishes"]
    )
    assert (
        guest.post("/api/guest/add", json={**key, "dish_id": "D0010"}).status_code
        == 409
    )
    assert post(guest, "guest/add", **key, dish_id="D0001")["ok"]
    assert not place(c, t)["ok"]
    assert post(c, "view_cart")["cart"]["total"] == 686
    assert guest.post("/api/guest/menu", json=key).status_code == 410
    key = post(c, "invite")
    assert c.delete("/api/invite").is_success
    assert guest.post("/api/guest/menu", json=key).status_code == 410


def test_swap_and_negative_preferences():
    import json

    c = client(budget=800)

    def ask(text):
        frames = c.post("/api/chat", json={"text": text}).text.splitlines()
        return json.loads([r[6:] for r in frames if r.startswith("data: ")][-1])

    assert ask("no peanuts")["action"] == "ask"
    before = ask("order two spicy masala dosas under 750")["cart"]
    after = ask("swap for something less spicy")["cart"]
    assert after["total"] < 750 and after["items"][0]["quantity"] == 2
    assert after["items"][0]["spice_level"] < before["items"][0]["spice_level"]
    assert "peanut" not in after["items"][0]["allergens"]


@pytest.mark.parametrize(
    "first,n,second,m,total",
    [
        ("D0151", 12, "D0154", 1, 1999),
        ("D0151", 11, "D0157", 2, 2000),
        ("D0001", 5, "D0004", 1, 2001),
    ],
)
def test_exact_threshold(first, n, second, m, total):
    c = client(budget=3000)
    for dish, count in [(first, n), (second, m)]:
        assert post(c, "add_to_cart", dish_id=dish, quantity=count)["ok"]
    outcome = place(c, preview(c))
    if total > 2000:
        assert not outcome.get("order")
        outcome = place(c, outcome["confirmation_id"])
    assert outcome["order"]["total"] == total


def test_trust_boundaries():
    c = client()
    assert (
        c.post(
            "/api/view_cart", json={}, headers={"Origin": "https://untrusted.invalid"}
        ).status_code
        == 403
    )
    assert (
        c.get("/api/profile", headers={"Host": "untrusted.invalid"}).status_code == 400
    )
    assert (
        c.post(
            "/mcp",
            json={},
            headers={
                "Accept": "application/json, text/event-stream",
                "Origin": "https://untrusted.invalid",
            },
        ).status_code
        == 403
    )


def test_catalog_covers_seed_and_keeps_restricted_dishes_visible():
    from collections import Counter
    import json
    from backend.db import ROOT

    seed_restaurants = json.loads((ROOT / "data/restaurants.json").read_text(encoding="utf-8"))
    seed_dishes = json.loads((ROOT / "data/dishes.json").read_text(encoding="utf-8"))
    counts = Counter(dish["restaurant_id"] for dish in seed_dishes)
    with httpx.Client(base_url=URL, trust_env=False, timeout=20) as browser:
        cities = browser.get("/api/catalog/cities").json()["cities"]
        assert set(cities) == {restaurant["city"] for restaurant in seed_restaurants}
        for city in cities:
            listed = browser.get("/api/catalog/restaurants", params={"city": city}).json()
            assert {restaurant["id"] for restaurant in listed} == {
                restaurant["id"] for restaurant in seed_restaurants if restaurant["city"] == city
            }
            assert all("description" not in restaurant for restaurant in listed)
            for restaurant in listed:
                menu = browser.get(f"/api/catalog/restaurants/{restaurant['id']}/menu").json()
                assert len(menu["dishes"]) == counts[restaurant["id"]]
                if not restaurant["is_open"]:
                    assert all(dish["unavailable_reason"] == "Restaurant closed" for dish in menu["dishes"])

        post(browser, "demo")
        menu = browser.get("/api/catalog/restaurants/R001/menu").json()
        assert any(dish["unavailable_reason"] == "Conflicts with your diet or allergens" for dish in menu["dishes"])
        assert len(menu["dishes"]) == counts["R001"]


def test_signup_onboarding_and_city_switch_invalidate_preview():
    with httpx.Client(base_url=URL, trust_env=False, timeout=20) as browser:
        post(browser, "signup", email=f"{uuid.uuid4()}@example.org", password=uuid.uuid4().hex)
        assert not browser.get("/api/account").json()["setup_complete"]
        assert add(browser)["code"] == "setup_required"
        assert browser.post("/api/chat", json={"text": "Order dinner"}).status_code == 409

        initial = {"city": "Bengaluru", "diet": "veg", "address": "Test address", "allergens": ["egg"]}
        browser.put("/api/profile", json=initial).raise_for_status()
        assert browser.get("/api/account").json()["setup_complete"]
        assert add(browser)["ok"]
        confirmation = preview(browser)
        request = {"city": "Chennai"}
        first = browser.put("/api/profile/city", json=request).json()
        assert first["confirmation_required"]
        assert browser.get("/api/profile").json()["city"] == "Bengaluru"

        assert add(browser)["ok"] is False  # Two servings exceed the default budget.
        post(browser, "update_cart", dish_id="D0001", quantity=1)
        stale = browser.put("/api/profile/city", json={
            **request, "confirmed_revision": first["revision"],
        }).json()
        assert stale["confirmation_required"] and stale["revision"] != first["revision"]
        switched = browser.put("/api/profile/city", json={
            **request, "confirmed_revision": stale["revision"],
        }).json()["profile"]
        assert switched["city"] == "Chennai"
        assert switched["address"] == "" and switched["allergens"] == ["egg"]
        assert not post(browser, "view_cart")["cart"]["items"]
        assert not place(browser, confirmation)["ok"]


def test_targeted_swap_preserves_other_lines():
    customer = client(budget=100000)
    menu = post(customer, "get_menu", restaurant_id="R001")["dishes"]
    other, replacement = [dish for dish in menu if dish["id"] != "D0001"][:2]
    assert add(customer)["ok"]
    assert post(customer, "add_to_cart", dish_id=other["id"])["ok"]

    args = {"dish_id": replacement["id"], "swap": {"dish_id": "D0001", "quantity": 2}}
    assert post(customer, "add_to_cart", **args)["code"] == "changed"
    assert len(post(customer, "view_cart")["cart"]["items"]) == 2

    args["swap"]["quantity"] = 1
    result = post(customer, "add_to_cart", **args)
    assert result["ok"]
    assert {dish["id"] for dish in result["cart"]["items"]} == {other["id"], replacement["id"]}


def test_unverified_allergen_and_trace_metadata():
    import json

    c = client()
    rows = c.post("/api/chat", json={"text": "I'm allergic to sesame, order dosa"}).text.splitlines()
    events = [json.loads(r[6:]) for r in rows if r.startswith("data: ")]
    assert events[-1]["action"] == "blocked"
    assert "cannot verify" in events[-1]["message"].lower()

    rows = c.post("/api/chat", json={"text": "Show me something spicy under 300"}).text.splitlines()
    events = [json.loads(r[6:]) for r in rows if r.startswith("data: ")]
    tools = [e for e in events if e["type"] == "tool"]
    assert tools and all("ms" in t and "summary" in t and "ok" in t for t in tools)
    assert events[-1]["action"] == "options"

    rows = c.post("/api/chat", json={"text": "Add the 2nd one"}).text.splitlines()
    events = [json.loads(r[6:]) for r in rows if r.startswith("data: ")]
    assert events[-1]["action"] == "preview"


def test_catalog_dish_counts():
    with httpx.Client(base_url=URL, trust_env=False, timeout=20) as browser:
        listed = browser.get("/api/catalog/restaurants", params={"city": "Bengaluru"}).json()
        assert len(listed) == 20
        assert all(r["dish_count"] == 25 for r in listed)


@pytest.mark.asyncio
async def test_generic_llm_query_words_stripped(monkeypatch):
    import backend.agent as agent

    async def fake_propose(text, profile, ctx, tools):
        return {"name": "search_restaurants", "args": {"cuisine": "Desserts", "query": "dessert", "max_total": 149}}, "llm", {}

    async def fake_call(name, **kwargs):
        assert name == "search_restaurants"
        assert kwargs.get("query", "") == ""
        assert kwargs.get("cuisine") == "dessert"
        from backend.commerce import Result
        return Result(ok=True, dishes=[])

    class FakeSession:
        async def list_tools(self):
            return type("T", (), {"tools": []})()

    class FakeQ:
        async def put(self, item):
            pass

    monkeypatch.setattr(agent, "propose", fake_propose)
    monkeypatch.setattr(
        agent, "context",
        lambda uid: {"profile": {"city": "Bengaluru", "diet": "veg", "allergens": ["tree_nut"], "budget": 500}, "context": {}, "revision": 0},
    )
    res = await agent.decide("u1", "a dessert under 150", fake_call, FakeSession(), FakeQ(), "s1")
    assert res["action"] == "unavailable"


