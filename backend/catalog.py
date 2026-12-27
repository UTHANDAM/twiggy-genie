"""Public catalogue views. Ordering eligibility is always enforced by commerce."""

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from .commerce import Dish, Search, details, safe
from .db import CITIES, Profile, connect, identity

router = APIRouter(prefix="/api/catalog")


class CatalogRestaurant(BaseModel):
    id: str
    name: str
    cuisine: str
    city: str
    rating: float
    is_open: bool
    price_band: int


class CatalogDish(Dish):
    unavailable_reason: str | None = None


class CatalogMenu(BaseModel):
    restaurant: CatalogRestaurant
    dishes: list[CatalogDish]


RESTAURANT_FIELDS = "id, name, cuisine, city, rating, is_open, price_band"


@router.get("/cities")
def cities():
    return {"cities": sorted(CITIES)}


@router.get("/restaurants", response_model=list[CatalogRestaurant])
def restaurants(city: str = Query(max_length=40)):
    city = city.strip().title()
    if city not in CITIES:
        raise HTTPException(422, "Choose a supported city.")
    with connect() as db:
        return db.execute(
            f"SELECT {RESTAURANT_FIELDS} FROM restaurants "
            "WHERE city=%s ORDER BY is_open DESC, rating DESC, name, id",
            (city,),
        ).fetchall()


@router.get("/restaurants/{restaurant_id}/menu", response_model=CatalogMenu)
def menu(restaurant_id: str, request: Request):
    uid = identity(request.cookies.get("twiggy", ""))
    with connect() as db:
        restaurant = db.execute(
            f"SELECT {RESTAURANT_FIELDS}, lat, lng FROM restaurants WHERE id=%s",
            (restaurant_id,),
        ).fetchone()
        if not restaurant:
            raise HTTPException(404, "Restaurant not found.")
        account = (
            db.execute(
                "SELECT profile, setup_complete FROM users WHERE id=%s", (uid,)
            ).fetchone()
            if uid else None
        )
        profile = account["profile"] if account and account["setup_complete"] else None
        location = profile if profile and profile["city"] == restaurant["city"] else (
            Profile(city=restaurant["city"], diet="nonveg").model_dump()
        )
        rows = db.execute(
            "SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level, "
            "allergens, price, prep_minutes, rating FROM dishes "
            "WHERE restaurant_id=%s ORDER BY name, id",
            (restaurant_id,),
        ).fetchall()
        return CatalogMenu(
            restaurant=CatalogRestaurant(**restaurant),
            dishes=[
                catalog_dish(row, restaurant, location, profile)
                for row in rows
            ],
        )


def catalog_dish(row, restaurant, location, profile):
    dish = {
        **row,
        "restaurant": restaurant["name"],
        "restaurant_rating": restaurant["rating"],
        **{key: restaurant[key] for key in ("city", "cuisine", "lat", "lng")},
    }
    reason = None
    if not restaurant["is_open"]:
        reason = "Restaurant closed"
    elif profile:
        if profile["city"] != restaurant["city"]:
            reason = "Outside your delivery city"
        elif not safe(dish, profile, Search()):
            reason = "Conflicts with your diet or allergens"
        elif row["price"] > profile["budget"]:
            reason = "Above your default budget"
    return CatalogDish(**details(dish, location).model_dump(), unavailable_reason=reason)
