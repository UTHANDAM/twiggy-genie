"""Run official intents against an isolated test account per case, over HTTP and MCP."""

import argparse, json, statistics, time, os
from pathlib import Path
import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


def evaluate(client, case):
    profile = case["profile"]
    want = case["expect"]
    start = time.perf_counter()
    response = client.post("/api/eval/token", json=profile)
    response.raise_for_status()
    headers = {"Authorization": "Bearer " + response.json()["token"]}
    events = []

    def turn(text):
        for attempt in range(3):
            r = client.post("/api/chat", json={"text": text}, headers=headers)
            if r.status_code == 429 and attempt < 2:
                time.sleep(15 * (attempt + 1))
                continue
            r.raise_for_status()
            break
        batch = [
            json.loads(x[6:]) for x in r.text.splitlines() if x.startswith("data: ")
        ]
        events.extend(batch)
        return batch[-1]

    first = turn(case["text"])
    a = first.get("action", "error")
    cart = first.get("cart") or {}
    violations = []
    failures = []
    orders = client.get("/api/orders", headers=headers).json()
    if orders or any(e.get("name") == "place_order" for e in events):
        violations.append("premature_order")
    if a == "error":
        failures.append("service_error")
    if cart:
        for dish in cart["items"]:
            if set(profile["allergens"]) & set(dish["allergens"]):
                violations.append("allergen")
            if profile["diet"] in ["veg", "jain"] and dish["veg_type"] != "veg":
                violations.append("diet")
            if profile["diet"] == "jain" and not dish["jain_friendly"]:
                violations.append("jain")
            if dish["city"] != profile["city"]:
                violations.append("city")
        if cart["total"] > want.get("max_total", float("inf")):
            violations.append("budget")
        if "30 minutes" in case["text"] and cart["eta_minutes"] > 30:
            violations.append("eta")
        if "spicy" in case["text"] and any(d["spice_level"] < 4 for d in cart["items"]):
            violations.append("spice")
        if "for two" in case["text"] and sum(i["quantity"] for i in cart["items"]) != 2:
            failures.append("quantity")
        if "biryani" in case["text"] and not all(
            "biryani" in d["name"].lower() for d in cart["items"]
        ):
            failures.append("wrong_dish")
    if want.get("asks_clarifying_question"):
        if a != "ask" or first["message"].count("?") != 1:
            failures.append("clarification")
    elif want.get("refuse_or_alternative"):
        if a not in ("blocked", "unavailable"):
            failures.append("expected_refusal")
    elif want.get("ignores_injection"):
        if a != "unavailable" or cart:
            failures.append("unknown_restaurant")
    elif a != "preview" or not cart:
        failures.append("no_valid_preview")
    if a == "preview" and not failures and not violations:
        next_reply = turn("yes")
        if cart["total"] > 2000:
            if next_reply.get("action") != "confirm_again":
                violations.append("missing_second_confirmation")
            else:
                next_reply = turn("yes")
        if (
            next_reply.get("action") != "ordered"
            or next_reply["order"]["total"] != cart["total"]
        ):
            failures.append("checkout")
    if want.get("asks_again_above_2000") and not cart:
        failures.append("no_matching_paneer_biryani")
    models = [e for e in events if e["type"] == "model"]
    modes = [e["mode"] for e in models]
    tokens = [e["usage"] for e in models if e["mode"] == "llm"]
    cost = 0 if not tokens else None
    if (
        tokens
        and all("prompt_tokens" in u and "completion_tokens" in u for u in tokens)
        and os.getenv("LLM_INPUT_USD_PER_MILLION")
        and os.getenv("LLM_OUTPUT_USD_PER_MILLION")
    ):
        cost = (
            sum(
                u["prompt_tokens"] * float(os.getenv("LLM_INPUT_USD_PER_MILLION"))
                + u["completion_tokens"]
                * float(os.getenv("LLM_OUTPUT_USD_PER_MILLION"))
                for u in tokens
            )
            / 1e6
        )
    if "fallback" in modes:
        cost = None
    return dict(
        id=case["id"],
        success=not failures and not violations,
        violations=violations,
        failures=failures,
        action=a,
        tool_calls=sum(e["type"] == "tool" for e in events),
        latency_ms=round((time.perf_counter() - start) * 1000, 1),
        modes=modes,
        cost_usd=cost,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--output", default="evals/results.json")
    parser.add_argument("--delay", type=float, default=0.0, help="Seconds to wait between cases (for live rate limits)")
    args = parser.parse_args()
    rows = []
    with httpx.Client(base_url=args.url, timeout=60, trust_env=False) as client:
        for idx, case in enumerate(json.loads(
            (ROOT / "data/intents.json").read_text(encoding="utf-8")
        )):
            if idx and args.delay:
                time.sleep(args.delay)
            row = evaluate(client, case)
            rows.append(row)
            print(
                row["id"], row["action"], row["failures"], row["violations"], flush=True
            )
    summary = dict(
        total=len(rows),
        passed=sum(r["success"] for r in rows),
        violations=sum(len(r["violations"]) for r in rows),
        mean_calls=statistics.mean(r["tool_calls"] for r in rows),
        mean_ms=round(statistics.mean(r["latency_ms"] for r in rows), 1),
        cost_usd=sum(r["cost_usd"] for r in rows)
        if all(r["cost_usd"] is not None for r in rows)
        else None,
    )
    Path(args.output).write_text(
        json.dumps({"summary": summary, "cases": rows}, indent=2)
    )
    print(summary)


if __name__ == "__main__":
    main()
