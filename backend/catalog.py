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
    dish_count: int = 0


class CatalogDish(Dish):
    unavailable_reason: str | None = None


class CatalogMenu(BaseModel):
    restaurant: CatalogRestaurant
    dishes: list[CatalogDish]


RESTAURANT_FIELDS = "id, name, cuisine, city, rating, is_open, price_band"


@router.get("/cities")
def cities():
    return {"cities": sorted(CITIES)}


def _request_token(request: Request) -> str:
    header = request.headers.get("authorization")
    if header:
        return header[7:] if header.lower().startswith("bearer ") else ""
    return request.cookies.get("twiggy", "")


@router.get("/restaurants", response_model=list[CatalogRestaurant])
def restaurants(city: str = Query(max_length=40)):
    city = city.strip().title()
    if city not in CITIES:
        raise HTTPException(422, "Choose a supported city.")
    with connect() as db:
        return db.execute(
            "SELECT r.id, r.name, r.cuisine, r.city, r.rating, r.is_open, r.price_band, "
            "count(d.id)::int AS dish_count "
            "FROM restaurants r LEFT JOIN dishes d ON d.restaurant_id = r.id "
            "WHERE r.city=%s GROUP BY r.id ORDER BY r.is_open DESC, r.rating DESC, r.name, r.id",
            (city,),
        ).fetchall()


@router.get("/restaurants/{restaurant_id}/menu", response_model=CatalogMenu)
def menu(restaurant_id: str, request: Request):
    uid = identity(_request_token(request))
    with connect() as db:
        restaurant = db.execute(
            "SELECT r.id, r.name, r.cuisine, r.city, r.rating, r.is_open, r.price_band, "
            "r.lat, r.lng, (SELECT count(*)::int FROM dishes WHERE restaurant_id=r.id) AS dish_count "
            "FROM restaurants r WHERE r.id=%s",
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
