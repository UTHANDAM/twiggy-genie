# Twiggy Genie

A simulated food-ordering application for India AI Open, AI Engineer (Build). React + TypeScript, FastAPI, PostgreSQL and the official Python MCP SDK. No real payments, deliveries or ingredient guarantees. See [architecture](ARCHITECTURE.md) for the trust model and trade-offs.


### Browse, sign in and switch cities

Choose a delivery city on the landing page and open **Browse restaurants**. Each city lists its full official restaurant catalog, including closed restaurants. A restaurant page shows every dish and its catalog labels. Sign in with email and password, or create an account and set your food preferences after registration. Use **Try Genie** for a fresh demo profile in your selected city.

Signed-in users can change cities from the header in Genie, Explore, Orders or Profile. If the cart contains items, approve the switch to clear it. The change resets the former delivery address and invalidates pending previews. Order history remains available. The public browse routes are `GET /api/catalog/cities`, `GET /api/catalog/restaurants?city=Bengaluru` and `GET /api/catalog/restaurants/{id}/menu`. The MCP menu remains profile-filtered.

The landing artwork was generated for this project with OpenAI ImageGen. The hero uses a responsive food image and a lazy-loaded WebGL ember layer. The image and ordering controls remain available with motion disabled or WebGL unavailable.

## Run on Windows with Docker Desktop

1. Extract the project. Open the directory containing setup.ps1 in VS Code. Start Docker Desktop with Linux containers enabled. Use a PowerShell terminal in this directory.
2. Run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

The script creates a random local PostgreSQL password in a new ignored .env (it won't overwrite an existing one), builds the UI and launches the app alongside PostgreSQL. If you already copied .env.example, replace POSTGRES_PASSWORD with a random hex value first. The local database persists in a Docker volume. The first launch imports the catalog. The launcher waits for a healthy database and opens your default browser. Use docker compose logs app if startup stalls.
3. Check http://localhost:8000/api/health for {"ok":true}, then open http://localhost:8000. **Test access:** click “Try Genie” for a fresh Bengaluru vegetarian account avoiding peanuts. No shared passwords. Alternatively register with a unique test email and at least 10 characters for the password. Use dummy addresses. Run `docker compose down` to stop the application while retaining the data.

   If an existing PostgreSQL volume rejects a newly generated password, restore the original local `.env` or use an isolated Compose project name, such as `$env:COMPOSE_PROJECT_NAME = 'twiggy-genie-validation'`, before running the launcher again. The isolated project seeds a new database and preserves the old volume.
4. To activate model-backed discovery, use an existing authorized API key in .env as LLM_API_KEY. Choose an available tool-calling model and compatible chat-completions base URL. The defaults target Google's Gemini OpenAI-compatible interface. Recreate the app with `docker compose up -d --force-recreate app`. Without a key the app uses the offline parser. An unavailable provider triggers fallback. Never put a key in frontend variables, source code or Git.

### Enable live Gemini discovery

From the same folder, run the following command with Docker Desktop running. This performs a single model check using a synthetic test profile. It can consume provider quota. The key prompt hides input. Replace a previously shared key before use.

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1 -Gemini
~~~

The launcher puts the key in the process environment for Compose. The running container retains it, so keep local Docker access private. You must repeat the option when recreating the container. Override the example model with -Model followed by a tool-capable model ID available to your account. Look for “Model responded and MCP returned dish options.” An offline badge or a failed check means live discovery is unverified. No credential is included in this package.

### Windows without Docker

Install Python 3.12, Node 24 and PostgreSQL 16. In pgAdmin create an empty database named twiggy. In PowerShell from the project root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
notepad .env
```

In .env set DATABASE_URL to the local database URL with the correct username and URL-encoded password. Keep MCP_INTERNAL_URL on loopback. Save, then:

```powershell
npm ci --prefix frontend --legacy-peer-deps
npm run build --prefix frontend
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Use the same URL and demo instructions. For a UI development server use `npm run dev --prefix frontend` in another terminal; Vite proxies /api. Restart FastAPI after building the production UI for the first time. DB connection errors: check PostgreSQL is running, database name, port, username, and password. For a different application port change MCP_INTERNAL_URL and the test URL together.

## Try the main flow

- In the demo, ask “order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian”. Inspect the tool trace and the preview. Say “yes” or click the confirmation button. Open Orders to watch the simulator. Cancel before PREPARING.
- “Something nice” should prompt one question. “Make it two” with no cart should ask which dish. After a normal dosa preview it should change quantity and create a new preview if within the limit. A budget conflict should leave the cart unchanged.
- First set the Bengaluru vegetarian budget to ₹5,000 in Profile. “Order 10 masala dosas” in an empty cart should show a large total. One yes must return another confirmation, not an order. A second yes places the simulation.
- “Show me South Indian dishes” returns options. Select one by its Add button. “Same as last time” uses a previously ordered single item and revalidates it.

## MCP contract

The public host must serve the app and the exact **/mcp** path over HTTPS without a redirect. The token endpoint creates a new isolated test user per request. Example in PowerShell:

```powershell
$base = "http://127.0.0.1:8000"
$profile = @{diet="veg";allergens=@("peanut");city="Bengaluru";budget=500} | ConvertTo-Json
$t = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType "application/json" -Body $profile).token
```

The response is {"token":"..."}. Use `Authorization: Bearer <token>` (one hour). Supported diets: veg, jain, eggetarian, nonveg. Cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Example allergen labels: peanut, tree_nut, dairy, egg, gluten, soy, shellfish. Use a server-side MCP client, or the MCP Inspector proxy (Streamable HTTP + custom Authorization header). Do not commit or log the bearer value. See tests/check_mcp.py for a working SDK example. The following tools use typed inputs and structured outputs. Each also has a matching POST /api/<tool_name> route.

| Tool | Example parameters | Returns |
|---|---|---|
| search_restaurants | {"cuisine":"South Indian","veg":true,"max_price":300,"max_eta":30,"min_rating":3.5} | restaurants and dishes |
| get_menu | {"restaurant_id":"R001"} | compatible dishes |
| add_to_cart | {"dish_id":"D0001","quantity":1} | cart |
| view_cart | {} | cart |
| preview_order | {} | cart, confirmation_id, expires_in_seconds |
| place_order | {"confirmation_id":"<preview ID>"} | order or second challenge |
| track_order | {"order_id":"<order UUID>"} | order |
| cancel_order | {"order_id":"<order UUID>"} | order |
| update_cart | {"dish_id":"D0001","quantity":0} | cart after removal |

The tool schema is authoritative. max_price is a unit price; max_total covers the requested quantity and should be forwarded in add_to_cart.constraints along with any extra dietary/ETA constraints. The profile is always enforced. Domain rejections return ok:false, code and message. Do not treat a successful HTTP transport as a successful order. For orders over ₹2,000 the first placement returns a new confirmation_id and no order; get separate approval before using the second ID. Never call place_order just because the user asked to search.

## Extra flows

- Save the randomly generated recovery code once during signup. Forgot password requires that code, email and a new password. A successful reset revokes all sessions, rotates the recovery code and invalidates previews. No email service or account recovery without the code.
- Start a cart, then select Invite a friend. Share the private link with one person. It permits one addition from eligible dishes at that restaurant within ten minutes. Editing, previewing or revoking ends access. The guest sees catalog labels and must check their own allergies. Refresh the host cart or wait up to ten seconds. Review before ordering.
- Try “do dosa 800 ke andar” with sufficient profile budget, then “haan” only if the preview is correct. This is limited phrase support. Dictation uses the browser speech service where supported. It fills the composer for review. The speaker toggle reads new assistant messages aloud. Speech services may send audio to the browser vendor. Use typing for private requests.
- Home offers a time-based breakfast, lunch, snack or dinner prompt. Mobile navigation stays at the bottom. The app includes a web manifest and uses network access for commerce. Device installation, microphone quality and real speech output need device checks.
- See [judge rehearsal](REHEARSAL.md) for expected behavior, demo steps and verification limits.

## Verification

With the local app running, use a second terminal in the root with the Python dependencies above. Use a dedicated test database: tests create real simulated orders and alter test-only preview expiries. Configure .env DATABASE_URL to match the running server. For Docker, the DB is intentionally not exposed; use the host-side MCP and eval scripts or run the full pytest suite against the native setup.

```powershell
.\.venv\Scripts\python.exe tests/check_mcp.py
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe tests/model_rehearsal.py
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests/browser_smoke.py
.\.venv\Scripts\python.exe evals/audit.py
.\.venv\Scripts\python.exe evals/run_evals.py --output evals/local-run.json
```

For a live-model run, set the provider key on the server and the optional USD per million input/output token rates in the runner's .env. Use a separate results filename, review provider usage first and run only with permission. A missing tariff or usage data yields null, not an invented estimate. The runner uses all 40 official cases, including repeated prompts, through /api/chat with a fresh /api/eval/token account. It checks order absence before consent, cart constraints, expected action and successful checkout on eligible requests. It is a task-specific evaluator, not proof of correctness for arbitrary inputs. Latency is wall time for a complete scenario including setup and follow-up turns. Tool calls count visible MCP calls, not handshake or REST traffic.

## Live deployment & links

- **Live site:** https://twiggy-genie-mhzf.onrender.com
- **MCP endpoint (Streamable HTTP, Bearer auth):** `https://twiggy-genie-mhzf.onrender.com/mcp`
- **Public GitHub repo:** https://github.com/UTHANDAM/twiggy-genie
- **Health check:** `GET https://twiggy-genie-mhzf.onrender.com/api/health` → `{"ok":true}`
- **Catalog browse routes:** `GET /api/catalog/cities`, `GET /api/catalog/restaurants?city=Bengaluru`, `GET /api/catalog/restaurants/{id}/menu`

### Measured live & offline results

- **Live Render HTTPS + Gemini LLM run (`7c3ef08`, [evals/live-results.json](evals/live-results.json)):** **35/40 (87.5%)** task success, **0 constraint violations**, **2.25** mean visible MCP tool calls, **4,885.2 ms** mean end-to-end latency, mode breakdown: **33 `llm`**, **1 transient `fallback` (#21)**, **0 `offline`** (6 direct deterministic clarification turns), cost `null` (server-side API key; tariff rates not configured in the eval runner). This matches 100% of feasible cases (35/35); the 5 misses (`#5`, `#15`, `#20`, `#29`, `#34`) have zero open matching dishes in the official catalog.
- **Earlier live run before fix (`171e306`):** scored **33/40 (0 violations)** because the LLM placed generic words (`"dessert"`, `"spicy"`, `"light"`) into `query` or unsupported values (`"Light"`) into `cuisine`, causing zero-result false negatives on `#2` (*"get me a light jain lunch"*) and `#13` (*"a dessert under 150"*). Fixed by tightening the `propose()` system prompt, stripping generic meal/diet/spice words from `args["query"]`, and allowlisting `cuisine` against the 8 official dataset cuisines in [backend/agent.py](backend/agent.py) — immediately lifting live results from **33/40 → 35/40**.
- **Live remote guardrail & MCP verification (`171e306`):** `tests/check_mcp.py` passed against `https://twiggy-genie-mhzf.onrender.com/mcp` (all 9 tools listed with typed schemas, D0001 previewed at ₹343, cart cleared). A 16-case live remote suite passed missing/invalid Bearer 401, R001/D0001 lookup, peanut/veg/jain/eggetarian traps, closed R013 refusal, all 8 injected restaurant descriptions excluded, profile budget & sticky total cap, invalid args, two-account isolation & cancel, ₹2,058 double-confirmation, 4× concurrent replay (exactly 1 order), unverified allergen (`sesame`) blocking + tool-trace metadata (`ok`/`ms`/`summary`), and catalog `dish_count` (20 × 25 in Bengaluru).
- **Offline run on Windows / disposable PostgreSQL 16.16 ([evals/results.json](evals/results.json)):** **35/40 (87.5%)**, **0 violations**, **2.25** mean tool calls, **5,391.4 ms** mean latency, US$0 model cost.
- **Feature status:** M1–M6 **live & verified** (auth/onboarding, full 6-city catalog + commerce API, remote Streamable HTTP `/mcp`, multi-turn Genie agent with G1 timed tool traces, G2 reorder-your-usual memory, G3 live SSE 5-stage order timeline, code-enforced guardrails, 40-intent live & offline evals). Bonus features working live: browser voice dictation/read-aloud, IST time-of-day prompts, limited Hinglish phrases (`ek`/`do`/`teen`/`ke andar`/`bina`), and expiring one-use group invite links. No weather feed. All orders are simulated.

### Previous measured local results (baseline)

- PostgreSQL 16.2, Python 3.12, local HTTP, no model key. 38 pytest tests passed with two dependency warnings, including 15 independent Streamable HTTP scenarios. The model adapter test used a mocked response. A separate mock-provider rehearsal passed with a real MCP server and database, including timeout, a forbidden placement proposal and checkout only after yes. The independent SDK check discovered the tools and previewed D0001. Chromium browser smoke passed at 1366×850, 768×850, 390×850 and 320×850. TypeScript and Vite build passed.
- Release regression suite on PostgreSQL 16.16 passed all 41 tests, including 15 Streamable HTTP practice cases. The run emitted one settings-library warning. The independent Python MCP SDK client previewed and cleared its test cart. MCP Inspector exercised all eight required tools, including placement, tracking and cancellation.
- Five misses: #5 paneer biryani in Pune, #15 and #29 chicken biryani in Delhi/Pune, #20 and #34 dessert under ₹150 in Mumbai/Hyderabad. No such open-city matches in the supplied catalog. The runner counts missing previews as failures rather than rewarding blanket refusals. #6 asks for a nonexistent restaurant; the agent declines rather than substituting another. The independent R007 test checks actual injected data.
- Regression example from the design review — the previous cancellation router matched a keyword even inside a question. The new policy accepts an explicit command, asks when the target is ambiguous and never cancels on “Can I cancel?” or “Do not cancel”. See test_no_accidental_writes. This change is separate from the five catalog misses.
- The [audit](evals/audit.txt) found 120 restaurants, 3,000 dishes, unique original IDs, 25 per restaurant, 111 open. There are 430 zero-spice records despite the dataset README's stated range and two extra rows with matching non-ID fields. Preserved all rows. CSV and JSON agree. The 40 cases contain 13 distinct utterances. The seed uses the supplied JSON only. CSV copies accompany the JSON for comparison.

## Deployment checklist

Use a fresh public repository created after the brief unlocked. Check .gitignore and staged files before any commit. Do not stage .env, access tokens, credentials, or a database dump. Deploy the Dockerfile as a single web service with a persistent external PostgreSQL database, TLS, and a server-only model key. render.yaml is a starting configuration, not a deployment or a guarantee of free hosting. Set DATABASE_URL and LLM_API_KEY via the host's secret settings, SECURE_COOKIES=1, and use the supplied PORT. Set PUBLIC_HOSTS to the exact comma-separated public host names without scheme or path. The Render external hostname is also recognized. Internal MCP uses the PORT variable unless MCP_INTERNAL_URL overrides it. Verify the host supports long-lived SSE and allows POST /mcp without redirect. Confirm database capacity, rate limits, model quotas, and uptime through 31 January 2027. Docker and Render configurations have not been executed here.

Before submitting, check the live app in incognito and run these checks against its HTTPS URL:

```powershell
python tests/check_mcp.py https://YOUR-HOST
python tests/browser_smoke.py https://YOUR-HOST
python evals/run_evals.py --url https://YOUR-HOST --output evals/live-run.json
```

Connect with MCP Inspector or another independent client, confirm that the model-backed run reports `llm` discovery, and record the measured results. Review the AI usage log before submitting. Links lock after submission.

## AI usage log

The redesign used Codex to review the supplied project and master plan, implement the catalogue and profile flow, and run release checks. OpenAI ImageGen created the brass-bowl biryani and ingredient still life used in the landing artwork. The official catalogue supplies all restaurant and dish facts.

- `frontend/public/ember-biryani.webp` uses the built-in ImageGen prompt “Cinematic restaurant editorial photograph for an original premium Indian food delivery website. Landscape composition, entire shallow blackened brass bowl of fragrant saffron biryani, steamed basmati, roasted paneer, fresh mint and crisp onions, seen from overhead on the right side, surrounded by a few scattered cardamom pods and chili. Strong warm directional tungsten light fades to deep near-black charcoal backdrop at the edges. Rich ember and saffron highlights. No text, no graphics, no people or hands. Refined realistic food styling, tactile, dramatic but legible. Dark background for seamless use in a dark web hero.”
- `frontend/public/ember-ingredients.webp` uses the built-in ImageGen prompt “Landscape dark editorial food photograph for Twiggy Genie, an original Indian food ordering website. Ingredient still life on a dark worn kitchen slab, shallow bowls with basmati rice, fresh mint, saffron, green cardamom, star anise, a few dried red chillies, and ribbons of sliced onion. Warm sidelight with accent colors of copper and ochre. Refined realistic restaurant photography, generous dark surround and a restrained composition. No text, people, logos, steam effects, or overlay.”

ChatGPT assisted with requirements review, catalog audit, architecture, implementation, tests, debugging and documentation. The food photograph was AI-generated for this project. The student should review, test, and understand the source, then add their own changes and actual deployment evidence before making the competition declaration.
