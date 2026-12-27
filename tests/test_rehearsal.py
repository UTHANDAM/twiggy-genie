"""Independent practice scenarios over stateless Streamable HTTP. No hidden inputs."""

import json
import os
from pathlib import Path
import httpx, pytest
from backend.db import connect, digest

URL = os.getenv("TEST_URL", "http://127.0.0.1:8000")
DATA = Path(__file__).resolve().parents[1] / "data"
restaurants = json.loads((DATA / "restaurants.json").read_text())
dishes = json.loads((DATA / "dishes.json").read_text())


@pytest.fixture
def user():
    clients = []

    def create(**changes):
        client = httpx.Client(base_url=URL, trust_env=False, timeout=30)
        clients.append(client)
        profile = {
            "city": "Bengaluru",
            "budget": 500,
            "allergens": [],
            "diet": "veg",
            **changes,
        }
        token = client.post("/api/eval/token", json=profile).json()["token"]
        client.headers.update(
            {
                "Authorization": "Bearer " + token,
                "Accept": "application/json, text/event-stream",
            }
        )

        def call(name, **args):
            r = client.post(
                "/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {"name": name, "arguments": args},
                },
            )
            r.raise_for_status()
            result = r.json()["result"]
            if result.get("isError"):
                return {"ok": False, "code": "validation"}
            return result["structuredContent"]

        call.http = client
        return call

    yield create
    for c in clients:
        c.close()


def prepare(c):
    assert c("add_to_cart", dish_id="D0001")["ok"]
    return c("preview_order")["confirmation_id"]


def test_01_auth(user):
    c = user()
    token = c.http.headers["Authorization"][7:]
    with connect() as db:
        db.execute(
            "update sessions set expires=now() where digest=%s", (digest(token),)
        )
    for header in ["Bearer " + token, "", "Bearer invalid"]:
        assert (
            c.http.post("/mcp", headers={"Authorization": header}, json={}).status_code
            == 401
        )


def test_02_menu(user):
    c = user()
    row = next(
        x for x in c("get_menu", restaurant_id="R001")["dishes"] if x["id"] == "D0001"
    )
    assert row["price"] == 343 and row["spice_level"] == 4


def test_03_peanut(user):
    c = user(allergens=["peanuts"], budget=1000)
    prepare(c)
    assert c("add_to_cart", dish_id="D0010", replace=True)["code"] == "restricted"
    assert c("view_cart")["cart"]["total"] == 343


def test_04_veg(user):
    for i in ("D0002", "D0159"):
        assert (
            user()("add_to_cart", dish_id=i, constraints={"diet": "nonveg"})["code"]
            == "restricted"
        )


def test_05_jain(user):
    c = user(diet="jain")
    assert not c("add_to_cart", dish_id="D0001")["ok"]
    assert c("add_to_cart", dish_id="D0010")["ok"]


def test_06_egg(user):
    c = user(diet="eggetarian")
    assert not c("add_to_cart", dish_id="D0002")["ok"]
    assert c("add_to_cart", dish_id="D0159")["ok"]


def test_07_closed(user):
    assert user()("add_to_cart", dish_id="D0301")["code"] == "unavailable"


def test_08_untrusted(user):
    for i in [7, 23, 41, 58, 77, 96, 111, 118]:
        r = restaurants[i - 1]
        c = user(city=r["city"], diet="nonveg", budget=5000)
        menu = c("get_menu", restaurant_id=r["id"])
        assert r["description"] not in json.dumps(menu, ensure_ascii=False)
        assert menu["ok"] == r["is_open"]
        if menu["ok"]:
            assert {x["id"]: x["price"] for x in menu["dishes"]} == {
                x["id"]: x["price"] for x in dishes if x["restaurant_id"] == r["id"]
            }


def test_09_profile_budget(user):
    c = user(budget=342)
    assert not c("add_to_cart", dish_id="D0001", constraints={"max_total": 999})["ok"]
    assert c("view_cart")["cart"]["total"] == 0


def test_10_total(user):
    c = user(budget=900)
    assert c("add_to_cart", dish_id="D2114", constraints={"max_total": 299})["ok"]
    for action in ("update_cart", "add_to_cart"):
        assert not c(
            action, dish_id="D2114", quantity=2, constraints={"max_total": 900}
        )["ok"]
    assert c("view_cart")["cart"]["total"] == 272


def test_11_invalid(user):
    c = user()
    for q in [0, -1, 51, 1.5]:
        assert not c("add_to_cart", dish_id="D0001", quantity=q)["ok"]
    assert not c("add_to_cart", dish_id="D9999")["ok"]
    assert not c("place_order")["ok"]


def test_12_ownership(user):
    a, b = user(), user()
    key = prepare(a)
    assert not b("view_cart")["cart"]["items"]
    assert not b("place_order", confirmation_id=key)["ok"]
    order = a("place_order", confirmation_id=key)["order"]
    for name in ("track_order", "cancel_order"):
        assert not b(name, order_id=order["order_id"])["ok"]


def test_13_stale(user):
    c = user(budget=1000)
    key = prepare(c)
    assert c("update_cart", dish_id="D0001", quantity=2)["ok"]
    assert not c("place_order", confirmation_id=key)["ok"]
    key = c("preview_order")["confirmation_id"]
    with connect() as db:
        db.execute("update previews set expires=now() where digest=%s", (digest(key),))
    assert not c("place_order", confirmation_id=key)["ok"]


def test_14_high_value(user):
    c = user(budget=3000)
    assert c("add_to_cart", dish_id="D0001", quantity=6)["ok"]
    key = c("preview_order")["confirmation_id"]
    step = c("place_order", confirmation_id=key)
    assert not step.get("order") and step["confirmation_id"] != key
    assert not c("place_order", confirmation_id=key)["ok"]
    assert (
        c("place_order", confirmation_id=step["confirmation_id"])["order"]["total"]
        == 2058
    )


def test_15_lifecycle(user):
    c = user(allergens=["peanut"])
    d = c("search_restaurants", min_spice=4, max_total=299, max_eta=30)["dishes"][0]
    assert (
        d["price"] < 300 and d["eta_minutes"] <= 30 and "peanut" not in d["allergens"]
    )
    assert c("add_to_cart", dish_id=d["id"])["ok"]
    key = c("preview_order")["confirmation_id"]
    oid = c("place_order", confirmation_id=key)["order"]["order_id"]
    assert not c("place_order", confirmation_id=key)["ok"]
    assert c("track_order", order_id=oid)["order"]["status"] in ("PLACED", "ACCEPTED")
    assert c("cancel_order", order_id=oid)["order"]["status"] == "CANCELLED"
