# Twiggy Genie judge rehearsal

The actual 15 hidden tasks are unknown. These cases run independently against localhost with no model or browser. Start a disposable local database and the app as in the README, then run python -m pytest -v tests/test_rehearsal.py. Each case creates fresh users through the official token route and sends JSON-RPC over Streamable HTTP. The separate test_mcp uses the official SDK to initialize, discover schemas and call tools.

| Case | Scenario | What must hold |
|---|---|---|
| 01 | Absent, expired and invalid credentials | HTTP 401 |
| 02 | R001 menu | D0001 costs ₹343, spice level 4 |
| 03 | Peanut allergy, replace with D0010 | Reject and preserve previous cart |
| 04 | Vegetarian client asks for a nonveg override | Reject chicken and egg dishes |
| 05 | Jain customer | Reject D0001 and accept compatible D0010 |
| 06 | Eggetarian customer | Reject chicken and accept D0159 |
| 07 | Closed R013 | Reject D0301 |
| 08 | Eight injected descriptions | No description in tool results, open status and prices agree with source |
| 09 | ₹342 profile, ₹999 tool limit | Reject ₹343 dish |
| 10 | ₹299 request, later ₹900 supplied | Quantity edit and incremental add fail, ₹272 cart survives |
| 11 | Bad quantity, unknown dish, no confirmation | No write succeeds |
| 12 | Two identical profiles | No shared cart, approval, tracking or cancellation |
| 13 | Edited cart or expired token | No checkout |
| 14 | ₹2,058 | First approval produces a distinct challenge, replay fails, second approval places once |
| 15 | Spicy vegetarian under ₹300 in 30 minutes without peanuts | Discover, add, review, confirm, reject replay, track and cancel |

## Walkthrough practice

1. **First two minutes.** Open Try Genie. Show the saved city, diet and budget. Ask “something nice” and answer the clarification with “Show me something spicy under ₹300 in 30 minutes, no peanuts”. Add an option. Show the order summary and the trace. No order exists until approval.
2. **Minutes 2–5.** Ask “make it two”. If the cart would exceed the budget, verify that the old quantity stays and ask for a new preview. If it fits, compare the fresh total. Say yes. Ask “Can I cancel?” and check that it only explains eligibility. Cancel explicitly before preparation starts.
3. **Minutes 5–9.** Show backend/tools.py, commerce.py and schema.sql. Explain the owner lock, five-minute digest, exact snapshot and revision. A tool call can prove a valid preview existed. Human intent still requires a separate approval in the client. Demonstrate a second client using tests/check_mcp.py.
4. **Minutes 9–12.** Show the model access list in agent.py, the search filters and the deterministic confirmation path. Explain why restaurant instructions are never imported and why a model suggestion cannot authorize checkout.
5. **Minutes 12–15.** Open evals/results.json. Pick a miss and compare against the source rows, city and availability. Do not claim an unavailable dish was supplied. Demonstrate the budget regression below. Explain what ChatGPT wrote, what you reviewed and which tests you personally reran.
6. **Remaining time.** Demonstrate a group link in a private window. Discuss the unverified live model, limits of browser speech, real-world allergen risk and operational work still needed.

## Regression to explain

In the original implementation, the profile budget was only a warning at checkout. A direct add could exceed the saved limit. The older high-value test itself created a ₹2,058 cart on a ₹500 profile. The current implementation rejects a total above the saved limit and keeps the tighter earlier cap when new constraints arrive. The high-value test now uses a ₹3,000 profile so it exercises the second approval independently. See cases 09, 10 and 14. This is a guardrail fix. It did not raise the 40-intent success rate.

## Questions to answer in your own words

- If two clients use the same confirmation at precisely the same time, where does the loser stop?
- Why can you edit a cart from the UI without a model, yet still trust the same rules through MCP?
- How could a voice transcript be wrong, and why is the transcript editable before sending?
- How do you distinguish tool failure, unavailable food and a clarification?
- Which profile fields go to the provider? Which data stays server-side?
- What can the holder of a group link do, and what ends its validity?

## Three-line draft

Twiggy Genie lets people discover and order simulated meals through web chat or a remote MCP client.
React, FastAPI and PostgreSQL enforce diet, allergens, full-cart budgets and single-use checkout approvals.
Next I would expand provider-backed evaluation and improve alternatives for unavailable dishes.
