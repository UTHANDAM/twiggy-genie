"""One-use, add-only invitation. A guest never receives account or cart data."""

import secrets
from fastapi import HTTPException
from pydantic import BaseModel, Field
from .commerce import Add, Search, Rule, cart, change, menu, Menu, safe
from .db import connect, digest


class Link(BaseModel):
    code: str = Field(pattern=r"^[\w-]{43}$")


class Choice(Link):
    dish_id: str = Field(pattern=r"^D\d{4}$")


def issue(uid):
    with connect() as db:
        u = db.execute("SELECT * FROM users WHERE id=%s FOR UPDATE", (uid,)).fetchone()
        if not cart(db, u).items:
            raise HTTPException(409, "Add your first dish before inviting a friend.")
        key = secrets.token_urlsafe(32)
        db.execute(
            """INSERT INTO invites VALUES(%s,%s,%s,now()+interval '10 minutes')
        ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest,revision=excluded.revision,expires=excluded.expires""",
            (uid, digest(key), u["revision"]),
        )
        return {"code": key}


def guest(body):
    try:
        with connect() as db:
            key = digest(body.code)
            u = db.execute(
                """SELECT u.* FROM users u JOIN invites i ON i.owner=u.id
             WHERE i.digest=%s AND i.revision=u.revision AND i.expires>now() FOR UPDATE OF u""",
                (key,),
            ).fetchone()
            if (
                not u
                or not db.execute(
                    "select 1 from invites where owner=%s and digest=%s and expires>clock_timestamp() for update",
                    (u["id"], key),
                ).fetchone()
            ):
                raise HTTPException(410, "That invitation expired or the cart changed.")
            c = cart(db, u)
            f = Search.model_validate(u["context"].get("constraints", {}))
            p = u["profile"]
            remaining = min(p["budget"], f.max_total or p["budget"]) - c.total
            options = menu(db, p, Menu(restaurant_id=c.items[0].restaurant_id)).dishes
            eligible = [
                d
                for d in options
                if safe(d.model_dump(), p, f)
                and d.price <= remaining
                and (not f.max_eta or d.eta_minutes <= f.max_eta)
            ]
            if isinstance(body, Choice):
                if not any(d.id == body.dish_id for d in eligible):
                    raise HTTPException(409, "Choose a dish from this invitation.")
                change(db, u, Add(dish_id=body.dish_id, constraints=Search()))
                db.execute("DELETE FROM invites WHERE owner=%s", (u["id"],))
                return {"ok": True}
            return {"dishes": [d.model_dump() for d in eligible]}
    except Rule as e:
        raise HTTPException(409, e.message)
