"""Shared commerce rules. All writes serialize on the authenticated user's row."""

import math, secrets, uuid
from pydantic import BaseModel, Field, ConfigDict, field_validator
from psycopg.types.json import Jsonb
from .db import connect, digest, CITIES, Diet, normalize


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Search(Input):
    cuisine: str = Field("", max_length=50)
    city: str = Field("", max_length=40)
    query: str = Field("", max_length=100)
    restaurant_id: str = Field("", max_length=12)
    restaurant_name: str = Field("", max_length=80)
    veg: bool = False
    diet: Diet | None = None
    exclude_allergens: list[str] = Field(default_factory=list, max_length=12)
    max_price: int | None = Field(None, gt=0, le=100000)
    max_total: int | None = Field(None, gt=0, le=100000)
    min_rating: float = Field(0, ge=0, le=5)
    max_eta: int | None = Field(None, gt=0, le=1440)
    min_spice: int = Field(0, ge=0, le=5)
    max_spice: int = Field(5, ge=0, le=5)
    quantity: int = Field(1, strict=True, ge=1, le=50)
    limit: int = Field(10, ge=1, le=50)

    @field_validator("exclude_allergens")
    @classmethod
    def allergy(cls, v):
        return normalize(v)


class Menu(Input):
    restaurant_id: str = Field(pattern=r"^R\d{3}$")


class SwapTarget(Input):
    dish_id: str = Field(pattern=r"^D\d{4}$")
    quantity: int = Field(strict=True, ge=1, le=50)


class Add(Input):
    dish_id: str = Field(pattern=r"^D\d{4}$")
    quantity: int = Field(1, strict=True, ge=1, le=50)
    replace: bool = False
    swap: SwapTarget | None = None
    constraints: Search | None = None


class Edit(Input):
    constraints: Search | None = None
    dish_id: str = Field(pattern=r"^D\d{4}$")
    quantity: int = Field(strict=True, ge=0, le=50)


class Place(Input):
    confirmation_id: str = Field(min_length=20, max_length=100)


class Track(Input):
    order_id: uuid.UUID


class Empty(Input):
    pass


class Dish(BaseModel):
    id: str
    name: str
    restaurant_id: str
    restaurant: str
    cuisine: str
    city: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    rating: float
    restaurant_rating: float
    prep_minutes: int
    eta_minutes: int
    quantity: int = 1
    subtotal: int


class Restaurant(BaseModel):
    id: str
    name: str
    cuisine: str
    city: str
    rating: float
    is_open: bool
    eta_minutes: int
    dishes: list[Dish]


class Cart(BaseModel):
    items: list[Dish]
    total: int
    eta_minutes: int
    address: str
    city: str
    budget: int
    over_budget: bool
    requires_second_confirmation: bool


class Order(Cart):
    order_id: str
    status: str
    placed_at: str


class Result(BaseModel):
    ok: bool = True
    message: str = ""
    code: str = ""
    restaurants: list[Restaurant] | None = None
    dishes: list[Dish] | None = None
    cart: Cart | None = None
    confirmation_id: str | None = None
    expires_in_seconds: int | None = None
    order: Order | None = None
    requires_second_confirmation: bool = False


class Rule(Exception):
    def __init__(self, code, message):
        self.code, self.message = code, message


def require(condition, code, message):
    if not condition:
        raise Rule(code, message)


def safe(d, p, f):
    diets = [p["diet"], f.diet, "veg" if f.veg else None]
    if "jain" in diets and not d["jain_friendly"]:
        return False
    if ("veg" in diets or "jain" in diets) and d["veg_type"] != "veg":
        return False
    if "eggetarian" in diets and d["veg_type"] == "nonveg":
        return False
    return not (set(d["allergens"]) & (set(p["allergens"]) | set(f.exclude_allergens)))


def eta(d, p):
    lat, lng = (p["lat"], p["lng"]) if p["lat"] is not None else CITIES[p["city"]]
    a, b = map(math.radians, (lat, d["lat"]))
    h = (
        math.sin((a - b) / 2) ** 2
        + math.cos(a) * math.cos(b) * math.sin(math.radians(lng - d["lng"]) / 2) ** 2
    )
    return d["prep_minutes"] + math.ceil(
        12742 * math.asin(min(1, math.sqrt(h))) * 60 / 25
    )


SQL = """SELECT d.*,r.name restaurant,r.city,r.cuisine,r.rating restaurant_rating,r.is_open,r.lat,r.lng
FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id """


def details(d, p, n=1):
    return Dish(
        **{**d, "eta_minutes": eta(d, p), "quantity": n, "subtotal": d["price"] * n}
    )


def matches(d, p, f):
    return (
        d["is_open"]
        and d["city"] == p["city"]
        and safe(d, p, f)
        and (not f.city or f.city.lower() == p["city"].lower())
        and (not f.restaurant_id or d["restaurant_id"] == f.restaurant_id.upper())
        and f.restaurant_name.lower() in d["restaurant"].lower()
        and f.cuisine.lower() in d["cuisine"].lower()
        and all(w in d["name"].lower() for w in f.query.lower().split())
        and f.min_spice <= d["spice_level"] <= f.max_spice
        and d["restaurant_rating"] >= f.min_rating
        and (not f.max_price or d["price"] <= f.max_price)
        and (not f.max_total or d["price"] * f.quantity <= f.max_total)
        and (not f.max_eta or eta(d, p) <= f.max_eta)
    )


def search(db, p, f):
    rows = db.execute(SQL + "WHERE r.city=%s ORDER BY d.id", (p["city"],)).fetchall()
    dishes = [
        details(d, p, f.quantity)
        for d in rows
        if matches(d, p, f) and d["price"] * f.quantity <= p["budget"]
    ]
    dishes.sort(key=lambda d: (-d.rating, d.eta_minutes, d.price, d.id))
    groups = {}
    for d in dishes:
        if d.restaurant_id not in groups:
            groups[d.restaurant_id] = Restaurant(
                id=d.restaurant_id,
                name=d.restaurant,
                cuisine=d.cuisine,
                city=d.city,
                rating=d.restaurant_rating,
                is_open=True,
                eta_minutes=d.eta_minutes,
                dishes=[],
            )
        g = groups[d.restaurant_id]
        g.eta_minutes = min(g.eta_minutes, d.eta_minutes)
        if len(g.dishes) < 5:
            g.dishes.append(d)
    return Result(
        restaurants=list(groups.values())[: f.limit],
        dishes=dishes[: f.limit],
        message="" if dishes else "No matching dishes in your city.",
    )


def menu(db, p, a):
    rows = db.execute(
        SQL + "WHERE r.id=%s ORDER BY d.id", (a.restaurant_id,)
    ).fetchall()
    require(
        rows and rows[0]["city"] == p["city"],
        "unavailable",
        "Restaurant unavailable in your city.",
    )
    require(rows[0]["is_open"], "closed", "This restaurant is closed.")
    return Result(dishes=[details(d, p) for d in rows if safe(d, p, Search())])


def cart(db, u, f=None):
    p = u["profile"]
    f = f or Search.model_validate(u["context"].get("constraints", {}))
    rows = db.execute(
        SQL.replace("SELECT d.*,", "SELECT c.quantity,d.*,")
        + " JOIN carts c ON c.dish_id=d.id WHERE c.owner=%s ORDER BY d.id",
        (u["id"],),
    ).fetchall()
    items = []
    for d in rows:
        require(
            d["is_open"] and d["city"] == p["city"],
            "closed",
            "Restaurant closed or outside your city.",
        )
        require(
            safe(d, p, f),
            "restricted",
            "This item conflicts with your diet or allergens.",
        )
        require(
            not f.max_eta or eta(d, p) <= f.max_eta,
            "eta",
            "Delivery exceeds your time limit.",
        )
        items.append(details(d, p, d["quantity"]))
    total = sum(d.subtotal for d in items)
    require(
        total <= p["budget"],
        "budget",
        f"₹{total} exceeds your saved ₹{p['budget']} budget. Change it in Profile to spend more.",
    )
    require(
        not f.max_total or total <= f.max_total,
        "budget",
        "Cart exceeds your requested total.",
    )
    return Cart(
        items=items,
        total=total,
        eta_minutes=max((d.eta_minutes for d in items), default=0),
        address=p["address"] or p["city"] + " · city centre (estimate)",
        city=p["city"],
        budget=p["budget"],
        over_budget=total > p["budget"],
        requires_second_confirmation=total > 2000,
    )


def change(db, u, a):
    uid = u["id"]
    ctx = u["context"]
    f = Search.model_validate(ctx.get("constraints", {}))
    if a.constraints:
        new = a.constraints
        new.exclude_allergens = sorted(set(f.exclude_allergens + new.exclude_allergens))
        if f.diet in ("jain", "veg", "eggetarian") and (
            not new.diet
            or ["nonveg", "eggetarian", "veg", "jain"].index(new.diet)
            < ["nonveg", "eggetarian", "veg", "jain"].index(f.diet)
        ):
            new.diet = f.diet
        new.veg = f.veg or new.veg
        if f.max_total and (not new.max_total or new.max_total > f.max_total):
            new.max_total = f.max_total
        if f.max_eta and (not new.max_eta or new.max_eta > f.max_eta):
            new.max_eta = f.max_eta
        f = new
    if isinstance(a, Add):
        row = db.execute(SQL + "WHERE d.id=%s", (a.dish_id,)).fetchone()
        require(row, "not_found", "Unknown dish.")
        require(
            row["is_open"] and row["city"] == u["profile"]["city"],
            "unavailable",
            "Restaurant closed or outside your city.",
        )
        require(
            safe(row, u["profile"], f),
            "restricted",
            "Blocked by diet or allergen restrictions.",
        )
        require(
            matches(row, u["profile"], f),
            "constraints",
            "Dish does not match the requested filters.",
        )
        if a.swap:
            require(
                not a.replace and a.swap.dish_id != a.dish_id,
                "swap_target", "Choose a different dish to swap.",
            )
            removed = db.execute(
                "DELETE FROM carts WHERE owner=%s AND dish_id=%s AND quantity=%s RETURNING dish_id",
                (uid, a.swap.dish_id, a.swap.quantity),
            ).fetchone()
            require(removed, "changed", "The dish changed. Review your cart and try again.")
        elif a.replace:
            db.execute("DELETE FROM carts WHERE owner=%s", (uid,))
        other = db.execute(
            "SELECT 1 FROM carts c JOIN dishes d ON d.id=c.dish_id WHERE owner=%s AND restaurant_id<>%s",
            (uid, row["restaurant_id"]),
        ).fetchone()
        require(
            not other,
            "different_restaurant",
            "Your cart is from another restaurant. Remove its items first.",
        )
        n = db.execute(
            "SELECT quantity FROM carts WHERE owner=%s AND dish_id=%s", (uid, a.dish_id)
        ).fetchone()
        quantity = a.quantity + (n["quantity"] if n else 0)
    else:
        quantity = a.quantity
        require(
            db.execute(
                "SELECT 1 FROM carts WHERE owner=%s AND dish_id=%s", (uid, a.dish_id)
            ).fetchone(),
            "not_found",
            "Item not in cart.",
        )
    require(quantity <= 50, "quantity", "Maximum 50 of each dish.")
    if quantity:
        db.execute(
            "INSERT INTO carts VALUES(%s,%s,%s) ON CONFLICT(owner,dish_id) DO UPDATE SET quantity=excluded.quantity",
            (uid, a.dish_id, quantity),
        )
    else:
        db.execute("DELETE FROM carts WHERE owner=%s AND dish_id=%s", (uid, a.dish_id))
    c = cart(db, u, f)
    ctx = {"constraints": f.model_dump()} if c.items else {}
    db.execute(
        "UPDATE users SET revision=revision+1,context=%s WHERE id=%s", (Jsonb(ctx), uid)
    )
    return Result(cart=c)


def new_preview(db, u, c, second=False):
    token = secrets.token_urlsafe(32)
    db.execute(
        """INSERT INTO previews(digest,owner,revision,snapshot,expires,second_step)
    VALUES(%s,%s,%s,%s,clock_timestamp()+interval '5 minutes',%s)""",
        (digest(token), u["id"], u["revision"], Jsonb(c.model_dump()), second),
    )
    return Result(
        cart=c,
        confirmation_id=token,
        expires_in_seconds=300,
        requires_second_confirmation=c.requires_second_confirmation and not second,
        message="Confirm again: the total is above ₹2,000."
        if second
        else "Review the cart and ask for explicit approval.",
    )


def checkout(db, u, a):
    uid = u["id"]
    prev = db.execute(
        """SELECT * FROM previews WHERE owner=%s AND digest=%s AND NOT used
                    AND expires>clock_timestamp() FOR UPDATE""",
        (uid, digest(a.confirmation_id)),
    ).fetchone()
    require(
        prev and prev["revision"] == u["revision"],
        "invalid_confirmation",
        "Invalid or expired preview. Review the cart again.",
    )
    c = cart(db, u)
    require(
        c.items and c.model_dump() == prev["snapshot"],
        "changed",
        "Cart changed. Review again.",
    )
    db.execute("UPDATE previews SET used=true WHERE digest=%s", (prev["digest"],))
    if c.requires_second_confirmation and not prev["second_step"]:
        db.execute("UPDATE users SET revision=revision+1 WHERE id=%s", (uid,))
        u["revision"] += 1
        return new_preview(db, u, c, True)
    row = db.execute(
        "INSERT INTO orders(id,owner,snapshot) VALUES(%s,%s,%s) RETURNING *",
        (uuid.uuid4(), uid, Jsonb(c.model_dump())),
    ).fetchone()
    db.execute("DELETE FROM carts WHERE owner=%s", (uid,))
    db.execute("UPDATE users SET context='{}',revision=revision+1 WHERE id=%s", (uid,))
    return Result(order=order(row), message="Simulated order placed.")


STATES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]


def order(row):
    from datetime import datetime, timezone

    age = (datetime.now(timezone.utc) - row["placed"]).total_seconds()
    status = "CANCELLED" if row["cancelled"] else STATES[min(4, max(0, int(age // 30)))]
    return Order(
        **row["snapshot"],
        status=status,
        order_id=str(row["id"]),
        placed_at=row["placed"].isoformat(),
    )


def history(uid):
    with connect() as db:
        return [
            order(x)
            for x in db.execute(
                "SELECT * FROM orders WHERE owner=%s ORDER BY placed DESC LIMIT 30",
                (uid,),
            )
        ]


def execute(uid, name, a):
    try:
        with connect() as db:
            u = db.execute(
                "SELECT * FROM users WHERE id=%s FOR UPDATE", (uid,)
            ).fetchone()
            require(u, "auth", "Session expired.")
            require(u["setup_complete"], "setup_required", "Complete your food preferences first.")
            if name == "search_restaurants":
                return search(db, u["profile"], a)
            if name == "get_menu":
                return menu(db, u["profile"], a)
            if name == "view_cart":
                return Result(cart=cart(db, u))
            if name in ("add_to_cart", "update_cart"):
                return change(db, u, a)
            if name == "preview_order":
                c = cart(db, u)
                require(c.items, "empty", "Your cart is empty.")
                db.execute("UPDATE users SET revision=revision+1 WHERE id=%s", (uid,))
                u["revision"] += 1
                return new_preview(db, u, c)
            if name == "place_order":
                return checkout(db, u, a)
            if name in ("track_order", "cancel_order"):
                row = db.execute(
                    "SELECT * FROM orders WHERE owner=%s AND id=%s FOR UPDATE",
                    (uid, a.order_id),
                ).fetchone()
                require(row, "not_found", "Order not found.")
                if name == "cancel_order":
                    require(
                        order(row).status in ("PLACED", "ACCEPTED"),
                        "too_late",
                        "Only placed or accepted orders can be cancelled.",
                    )
                    db.execute(
                        "UPDATE orders SET cancelled=true WHERE id=%s", (row["id"],)
                    )
                    row["cancelled"] = True
                return Result(order=order(row))
            raise Rule("unknown", "Unknown tool.")
    except Rule as e:
        return Result(ok=False, code=e.code, message=e.message)
