import secrets, os, asyncio, time, json
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request, Depends, Response
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import Field, BaseModel, ValidationError
from psycopg.types.json import Jsonb
from .db import CITIES, Profile, register, login, seed, identity, connect, digest, ROOT
from .commerce import execute, history, Result
from .tools import mcp, Bearer, TOOLS, local_names, public_names
from .agent import chat
from .group import issue, guest, Link, Choice
from .catalog import router as catalog_router

mcp_http = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app):
    await run_in_threadpool(seed)
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="Twiggy Genie", lifespan=lifespan)
limits = defaultdict(deque)
app.include_router(catalog_router)


@app.middleware("http")
async def protect(req: Request, call_next):
    path = req.url.path
    host = req.headers.get("host", "").lower()
    local = any(
        host == h or (host.startswith(h + ":") and host[len(h) + 1 :].isdigit())
        for h in local_names
    )
    if not local and host not in public_names:
        return JSONResponse({"detail": "Host not configured."}, 400)
    origin = req.headers.get("origin")
    if req.method not in ("GET", "HEAD", "OPTIONS") and path.startswith("/api/"):
        if req.headers.get("sec-fetch-site") == "cross-site" or (
            origin
            and origin != "https://" + host
            and not (local and origin == "http://" + host)
        ):
            return JSONResponse({"detail": "Origin rejected."}, 403)
    if path in (
        "/api/login",
        "/api/recover",
        "/api/signup",
        "/api/eval/token",
        "/api/demo",
        "/api/invite",
        "/api/guest/menu",
        "/api/guest/add",
        "/api/chat",
    ):
        now = time.monotonic()
        key = (req.client.host, path)
        q = limits[key]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= (100 if "eval" in path or "chat" in path else 12):
            return JSONResponse({"detail": "Try again in a minute."}, 429)
        q.append(now)
        if len(limits) > 2000:
            for k in list(limits):
                if not limits[k] or limits[k][-1] < now - 60:
                    del limits[k]
    if (
        path.startswith("/api/")
        and req.method in ("POST", "PUT", "PATCH")
        and not req.headers.get("content-type", "").startswith("application/json")
    ):
        return JSONResponse({"detail": "JSON required"}, 415)
    res = await call_next(req)
    headers = {
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Permissions-Policy": "camera=(), geolocation=(), payment=()",
        "X-Request-ID": secrets.token_hex(8),
        "Content-Security-Policy": (
            "default-src 'self'; "
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; "
            "font-src 'self'; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'"
        ),
    }
    if os.getenv("SECURE_COOKIES") == "1":
        headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    res.headers.update(headers)
    if path.startswith(("/api/", "/mcp")):
        res.headers["Cache-Control"] = "no-store"
    return res


@app.exception_handler(ValidationError)
async def bad_data(req, e):
    return JSONResponse({"detail": "Check the supplied fields."}, 422)


from fastapi.exceptions import RequestValidationError

app.add_exception_handler(RequestValidationError, bad_data)


def token(req):
    header = req.headers.get("authorization")
    if header:
        return header[7:] if header.lower().startswith("bearer ") else ""
    return req.cookies.get("twiggy", "")


def user(req: Request):
    uid = identity(token(req))
    if not uid:
        raise HTTPException(401, "Please sign in.")
    return uid


class Login(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=254)
    password: str = Field(min_length=10, max_length=128)


class Signup(Login):
    name: str | None = Field(None, min_length=1, max_length=80, pattern=r"\S")
    profile: Profile | None = None


def session(response, t):
    response.set_cookie(
        "twiggy",
        t,
        httponly=True,
        secure=os.getenv("SECURE_COOKIES") == "1",
        samesite="strict",
        max_age=43200,
    )
    return {"ok": True}


@app.post("/api/signup")
def signup(body: Signup, response: Response):
    key = secrets.token_urlsafe(24)
    uid_token = register(
        body.profile, body.email.lower(), body.password, body.name, key
    )
    return {**session(response, uid_token), "recovery_code": key}


class Recovery(Login):
    recovery_code: str = Field(min_length=20, max_length=80)


@app.post("/api/recover")
def recover(body: Recovery, response: Response):
    from .db import hasher

    key = secrets.token_urlsafe(24)
    with connect() as db:
        row = db.execute(
            "SELECT id FROM users WHERE email=%s AND recovery_hash=%s FOR UPDATE",
            (body.email.lower(), digest(body.recovery_code)),
        ).fetchone()
        if not row:
            raise HTTPException(400, "Invalid email or recovery code.")
        uid = row["id"]
        db.execute(
            "UPDATE users SET password_hash=%s,recovery_hash=%s,revision=revision+1,context=context-'pending' WHERE id=%s",
            (hasher.hash(body.password), digest(key), uid),
        )
        db.execute("DELETE FROM sessions WHERE owner=%s", (uid,))
        db.execute("DELETE FROM previews WHERE owner=%s", (uid,))
    response.delete_cookie("twiggy")
    return {"ok": True, "recovery_code": key}


@app.post("/api/login")
def signin(body: Login, response: Response):
    return session(response, login(body.email.lower(), body.password))


@app.post("/api/logout")
def logout(req: Request, response: Response):
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE digest=%s", (digest(token(req)),))
    response.delete_cookie("twiggy")
    return {"ok": True}


@app.post("/api/demo")
def demo(response: Response):
    return session(
        response, register(Profile(city="Bengaluru", diet="veg", allergens=["peanut"]))
    )


@app.post("/api/eval/token")
def eval_token(profile: Profile):
    return {"token": register(profile)}


@app.get("/api/health")
def health():
    with connect() as db:
        return {
            "ok": db.execute("SELECT count(*) n FROM dishes").fetchone()["n"] == 3000
        }


@app.get("/api/profile")
def profile(uid=Depends(user)):
    with connect() as db:
        return db.execute("SELECT profile FROM users WHERE id=%s", (uid,)).fetchone()[
            "profile"
        ]


@app.put("/api/profile")
def update(body: Profile, uid=Depends(user)):
    with connect() as db:
        db.execute(
            "UPDATE users SET profile=%s,setup_complete=true,revision=revision+1,context='{}' WHERE id=%s",
            (Jsonb(body.model_dump()), uid),
        )
        clear_checkout(db, uid)
    return body



def account_state(uid):
    with connect() as db:
        return db.execute(
            "SELECT setup_complete FROM users WHERE id=%s", (uid,)
        ).fetchone()["setup_complete"]


@app.get("/api/account")
def account(uid=Depends(user)):
    with connect() as db:
        return db.execute(
            "SELECT profile, setup_complete FROM users WHERE id=%s", (uid,)
        ).fetchone()


class CityChange(BaseModel):
    city: str = Field(min_length=1, max_length=40)
    confirmed_revision: int | None = Field(None, ge=0)


def clear_checkout(db, uid):
    for table in ("carts", "previews", "invites"):
        db.execute(f"DELETE FROM {table} WHERE owner=%s", (uid,))


@app.put("/api/profile/city")
def switch_city(body: CityChange, uid=Depends(user)):
    city = body.city.strip().title()
    if city not in CITIES:
        raise HTTPException(422, "Choose a supported city.")
    with connect() as db:
        row = db.execute(
            "SELECT profile, revision FROM users WHERE id=%s FOR UPDATE", (uid,)
        ).fetchone()
        profile = row["profile"]
        if city == profile["city"]:
            return {"profile": profile}
        has_items = db.execute(
            "SELECT 1 FROM carts WHERE owner=%s LIMIT 1", (uid,)
        ).fetchone()
        if has_items and body.confirmed_revision != row["revision"]:
            return {"confirmation_required": True, "revision": row["revision"]}
        profile.update(city=city, address="", lat=None, lng=None)
        db.execute(
            "UPDATE users SET profile=%s,revision=revision+1,context='{}' WHERE id=%s",
            (Jsonb(profile), uid),
        )
        clear_checkout(db, uid)
        return {"profile": profile}


@app.get("/api/orders")
def orders(uid=Depends(user)):
    return history(uid)


@app.get("/api/orders/stream")
async def tracking(req: Request, uid=Depends(user)):
    async def events():
        prev = None
        for _ in range(90):
            if (
                await req.is_disconnected()
                or await run_in_threadpool(identity, token(req)) != uid
            ):
                break
            data = await run_in_threadpool(history, uid)
            if prev != data:
                yield "data: " + json.dumps([o.model_dump() for o in data]) + "\n\n"
                prev = data
            else:
                yield ": keepalive\n\n"
            await asyncio.sleep(3)

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


def route(name, model):
    def handle(body, uid=Depends(user)):
        return execute(uid, name, body)

    handle.__annotations__["body"] = model
    app.post(
        "/api/" + name,
        response_model=Result,
        response_model_exclude_none=True,
        name=name,
    )(handle)


for name, (model, _) in TOOLS.items():
    route(name, model)

class Message(BaseModel):
    text: str = Field(
        min_length=1,
        max_length=800,
    )


@app.post("/api/chat")
async def ask(body: Message, req: Request, uid=Depends(user)):
    if not await run_in_threadpool(account_state, uid):
        raise HTTPException(409, "Complete your food preferences first.")

    async def events():
        try:
            async for event in chat(uid, token(req), body.text.strip()):
                yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"
        except Exception:
            yield 'data: {"type":"error","message":"Could not complete this request. Check your cart and orders before retrying."}\n\n'

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


@app.post("/api/invite")
def invite(uid=Depends(user)):
    return issue(uid)


@app.delete("/api/invite")
def revoke(uid=Depends(user)):
    with connect() as db:
        db.execute("DELETE FROM invites WHERE owner=%s", (uid,))
    return {"ok": True}


@app.post("/api/guest/menu")
def options(body: Link):
    return guest(body)


@app.post("/api/guest/add")
def contribute(body: Choice):
    return guest(body)


# Keep the SDK endpoint exact, without a trailing-slash redirect.
app.add_route("/mcp", Bearer(mcp_http), methods=["GET", "POST", "DELETE"])
if (ROOT / "frontend/dist").exists():
    app.mount(
        "/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="website"
    )
