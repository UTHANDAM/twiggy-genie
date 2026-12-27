import os, json, hashlib, secrets, uuid
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from dotenv import load_dotenv
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import HTTPException
from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator
from typing import Literal

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
def city_centers():
    coordinates = {}
    restaurants = json.loads(
        (ROOT / "data" / "restaurants.json").read_text(encoding="utf-8")
    )
    for restaurant in restaurants:
        coordinates.setdefault(restaurant["city"], []).append(
            (restaurant["lat"], restaurant["lng"])
        )
    return {
        city: (
            sum(lat for lat, _ in points) / len(points),
            sum(lng for _, lng in points) / len(points),
        )
        for city, points in coordinates.items()
    }


CITIES = city_centers()
ALLERGENS = {"peanut", "tree_nut", "dairy", "egg", "gluten", "soy", "shellfish"}
Diet = Literal["veg", "jain", "nonveg", "eggetarian"]


def normalize(values):
    out = sorted({x.strip().lower().replace(" ", "_").rstrip("s") for x in values})
    aliases = {
        "milk": "dairy",
        "groundnut": "peanut",
        "tree-nut": "tree_nut",
        "wheat": "gluten",
        "soya": "soy",
        "shrimp": "shellfish",
        "prawn": "shellfish",
    }
    out = sorted({aliases.get(a, a) for a in out})
    if "nut" in out:
        out = sorted(set(out) - {"nut"} | {"tree_nut", "peanut"})
    if not set(out) <= ALLERGENS:
        raise ValueError(
            "Unknown allergen. Choose from " + ", ".join(sorted(ALLERGENS))
        )
    return out


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    city: str
    diet: Diet
    budget: int = Field(default=500, ge=1, le=100000)
    allergens: list[str] = Field(default_factory=list, max_length=12)
    address: str = Field(default="", max_length=180)
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)

    @field_validator("city")
    @classmethod
    def city_name(cls, v):
        if v.title() not in CITIES:
            raise ValueError("Unsupported city")
        return v.title()

    @field_validator("allergens")
    @classmethod
    def allergy(cls, v):
        return normalize(v)

    @model_validator(mode="after")
    def location(self):
        if (self.lat is None) != (self.lng is None):
            raise ValueError("Supply both coordinates")
        if (
            self.lat is not None
            and max(
                abs(self.lat - CITIES[self.city][0]),
                abs(self.lng - CITIES[self.city][1]),
            )
            > 0.5
        ):
            raise ValueError("Coordinates outside delivery area")
        return self


def connect():
    return psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=8
    )


def seed():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(59813)")
        db.execute((ROOT / "backend/schema.sql").read_text(encoding="utf-8"))
        for table in ["restaurants", "dishes"]:
            rows = json.loads(
                (ROOT / "data" / f"{table}.json").read_text(encoding="utf-8")
            )
            if db.execute(f"SELECT count(*) n FROM {table}").fetchone()["n"] == len(
                rows
            ):
                continue
            columns = [k for k in rows[0] if k != "description"]
            with db.cursor() as cur:
                cur.executemany(
                    f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join(['%s'] * len(columns))}) ON CONFLICT DO NOTHING",
                    [[r[k] for k in columns] for r in rows],
                )
        db.execute("DELETE FROM sessions WHERE expires<now()")
        db.execute("DELETE FROM previews WHERE expires<now()-interval '1 day'")
        db.execute(
            "DELETE FROM users WHERE email IS NULL AND created<now()-interval '1 day'"
        )


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


hasher = PasswordHasher(time_cost=2, memory_cost=32768, parallelism=1)


def new_session(db, uid, minutes):
    token = secrets.token_urlsafe(32)
    db.execute(
        "INSERT INTO sessions VALUES(%s,%s,now()+%s*interval '1 minute')",
        (digest(token), uid, minutes),
    )
    return token


def register(profile, email=None, password=None, name=None, recovery=None):
    uid = uuid.uuid4()
    ph = hasher.hash(password) if password else None
    with connect() as db:
        if not db.execute(
            "INSERT INTO users(id,email,password_hash,profile,display_name,recovery_hash,setup_complete) VALUES(%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id",
            (
                uid,
                email,
                ph,
                Jsonb((profile or Profile(city="Bengaluru", diet="veg")).model_dump()),
                name,
                digest(recovery) if recovery else None,
                profile is not None,
            ),
        ).fetchone():
            raise HTTPException(409, "Account already exists")
        return new_session(db, uid, 720 if email else 60)


def login(email, password):
    with connect() as db:
        row = db.execute(
            "SELECT id,password_hash FROM users WHERE email=%s FOR UPDATE", (email,)
        ).fetchone()
        try:
            if not row or not hasher.verify(row["password_hash"], password):
                raise VerificationError()
        except VerificationError:
            raise HTTPException(401, "Invalid email or password")
        return new_session(db, row["id"], 720)


def identity(token):
    if not token or len(token) > 128:
        return None
    with connect() as db:
        row = db.execute(
            "SELECT owner FROM sessions WHERE digest=%s AND expires>now()",
            (digest(token),),
        ).fetchone()
        return row["owner"] if row else None
