import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Flame,
  MapPin,
  Minus,
  Plus,
  Search,
  Star,
  Store,
  X,
} from "lucide-react";
import type { Dish } from "./main";

type Restaurant = {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  is_open: boolean;
  price_band: number;
  dish_count?: number;
};
type MenuDish = Dish & {
  jain_friendly: boolean;
  unavailable_reason: string | null;
};
type Menu = { restaurant: Restaurant; dishes: MenuDish[] };

export function CityPicker({
  city,
  cities,
  change,
  disabled,
  tone = "light",
}: {
  city: string;
  cities: string[];
  change: (city: string) => void;
  disabled?: boolean;
  tone?: "light" | "dark";
}) {
  return (
    <label className={`city-picker ${tone}`}>
      <MapPin size={15} className="city-pin" aria-hidden="true" />
      <select
        aria-label="Delivery city"
        value={city}
        disabled={disabled}
        onChange={(event) => change(event.target.value)}
      >
        {cities.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="city-chevron" aria-hidden="true" />
    </label>
  );
}

export function Catalog({
  city,
  canOrder,
  busy,
  cartItems = [],
  add,
  updateQty,
  signIn,
}: {
  city: string;
  canOrder: boolean;
  busy?: boolean;
  cartItems?: Dish[];
  add?: (dish: Dish) => void;
  updateQty?: (dish: Dish, quantity: number) => void;
  signIn?: () => void;
}) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selected, select] = useState<string>();
  const [menu, setMenu] = useState<Menu>();
  const [query, search] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [dishQuery, setDishQuery] = useState("");
  const [dishFilter, setDishFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 180);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const path = selected
      ? "/restaurants/" + encodeURIComponent(selected) + "/menu"
      : "/restaurants?city=" + encodeURIComponent(city);
    setLoading(true);
    setError("");
    async function load() {
      try {
        const response = await fetch("/api/catalog" + path, { signal: controller.signal });
        if (!response.ok) throw Error();
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (selected) setMenu(result);
        else setRestaurants(result);
      } catch {
        if (!controller.signal.aborted) setError("The catalog could not load.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [city, selected, attempt]);

  const cuisines = useMemo(
    () => Array.from(new Set(restaurants.map((r) => r.cuisine))).sort(),
    [restaurants],
  );
  const openCount = useMemo(() => restaurants.filter((r) => r.is_open).length, [restaurants]);

  const matchingRestaurants = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return restaurants.filter((restaurant) => {
      if (openOnly && !restaurant.is_open) return false;
      if (cuisine && restaurant.cuisine !== cuisine) return false;
      if (q && !(restaurant.name + " " + restaurant.cuisine).toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [restaurants, openOnly, cuisine, debouncedQuery]);

  const matchingDishes = useMemo(() => {
    if (!menu) return [];
    const q = dishQuery.trim().toLowerCase();
    return menu.dishes.filter((dish) => {
      if (q && !dish.name.toLowerCase().includes(q)) return false;
      if (dishFilter === "veg" && dish.veg_type !== "veg") return false;
      if (dishFilter === "jain" && !dish.jain_friendly) return false;
      if (dishFilter === "egg" && dish.veg_type !== "egg") return false;
      if (dishFilter === "nonveg" && dish.veg_type !== "nonveg") return false;
      if (dishFilter === "spicy" && dish.spice_level < 4) return false;
      return true;
    });
  }, [menu, dishQuery, dishFilter]);

  const cartQty = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) map.set(item.id, item.quantity);
    return map;
  }, [cartItems]);

  const resetRestaurantFilters = () => {
    search("");
    setDebouncedQuery("");
    setCuisine("");
    setOpenOnly(false);
  };

  return (
    <div className="catalog">
      {selected ? (
        <>
          <button
            className="back-link"
            onClick={() => {
              select(undefined);
              setMenu(undefined);
              setDishQuery("");
              setDishFilter("all");
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" /> All restaurants in {city}
          </button>
          {menu && (
            <div className="restaurant-banner">
              <div className="restaurant-banner-copy">
                <p className="catalog-eyebrow">
                  {menu.restaurant.cuisine} · {menu.restaurant.city} ·{" "}
                  {"₹".repeat(Math.max(1, Math.min(3, menu.restaurant.price_band || 2)))}
                </p>
                <h1>{menu.restaurant.name}</h1>
                <div className="restaurant-banner-meta">
                  <span className="rating-badge">
                    <Star size={14} aria-hidden="true" /> {menu.restaurant.rating.toFixed(1)}
                  </span>
                  <span>{menu.dishes.length} dishes</span>
                  <Status open={menu.restaurant.is_open} />
                </div>
              </div>
              {!menu.restaurant.is_open && (
                <div className="closed-banner" role="status">
                  This restaurant is currently closed. Full menu is shown for browsing only.
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="catalog-heading">
            <div>
              <p className="catalog-eyebrow">Delivery in {city}</p>
              <h1>Explore restaurants</h1>
            </div>
            {!loading && !error && (
              <div className="catalog-stats">
                <span>{openCount} open</span>
                {restaurants.length - openCount > 0 && (
                  <span className="muted-stat">{restaurants.length - openCount} closed</span>
                )}
                <span className="muted-stat">{restaurants.length} total</span>
              </div>
            )}
          </div>

          <div className="catalog-toolbar">
            <label className="catalog-search">
              <Search size={17} aria-hidden="true" />
              <input
                aria-label="Search restaurants or cuisines"
                placeholder="Search restaurants or cuisines"
                value={query}
                onChange={(event) => search(event.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    search("");
                    setDebouncedQuery("");
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </label>
            <button
              type="button"
              className={openOnly ? "filter-chip active" : "filter-chip"}
              aria-pressed={openOnly}
              onClick={() => setOpenOnly((v) => !v)}
            >
              Open only
            </button>
          </div>

          {cuisines.length > 0 && (
            <div className="chip-rail" role="group" aria-label="Filter by cuisine">
              <button
                type="button"
                className={!cuisine ? "filter-chip active" : "filter-chip"}
                aria-pressed={!cuisine}
                onClick={() => setCuisine("")}
              >
                All cuisines
              </button>
              {cuisines.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cuisine === c ? "filter-chip active" : "filter-chip"}
                  aria-pressed={cuisine === c}
                  onClick={() => setCuisine(cuisine === c ? "" : c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {loading ? (
        <div className="catalog-skeleton" role="status" aria-label={`Loading ${selected ? "menu" : "restaurants"}`}>
          <div className="skeleton-row" />
          <div className="skeleton-row short" />
          <div className="skeleton-row" />
          <span>Loading {selected ? "menu" : "restaurants"}…</span>
        </div>
      ) : error ? (
        <div role="alert" className="catalog-error">
          {error}{" "}
          <button className="filter-chip" onClick={() => retry(attempt + 1)}>
            Try again
          </button>
        </div>
      ) : selected ? (
        menu && (
          <>
            <div className="menu-header-row">
              <h2>
                Full menu{" "}
                <span className="menu-count">
                  {matchingDishes.length === menu.dishes.length
                    ? `${menu.dishes.length} dishes`
                    : `${matchingDishes.length} of ${menu.dishes.length} dishes`}
                </span>
              </h2>
              {!canOrder && signIn && (
                <button className="signin-inline" onClick={signIn}>
                  Sign in to order <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="catalog-toolbar menu-toolbar">
              <label className="catalog-search">
                <Search size={16} aria-hidden="true" />
                <input
                  aria-label="Search dishes in this menu"
                  placeholder="Search dishes in this menu"
                  value={dishQuery}
                  onChange={(e) => setDishQuery(e.target.value)}
                />
                {dishQuery && (
                  <button
                    type="button"
                    className="search-clear"
                    aria-label="Clear dish search"
                    onClick={() => setDishQuery("")}
                  >
                    <X size={15} />
                  </button>
                )}
              </label>
            </div>

            <div className="chip-rail" role="group" aria-label="Filter dishes">
              {[
                ["all", "All"],
                ["veg", "Veg"],
                ["jain", "Jain-friendly"],
                ["egg", "Egg"],
                ["nonveg", "Non-veg"],
                ["spicy", "Spicy 4+"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={dishFilter === id ? "filter-chip active" : "filter-chip"}
                  aria-pressed={dishFilter === id}
                  onClick={() => setDishFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {matchingDishes.length === 0 ? (
              <div className="empty-catalog">
                <p>No dishes match those filters.</p>
                <button
                  className="filter-chip"
                  onClick={() => {
                    setDishQuery("");
                    setDishFilter("all");
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="menu-list">
                {matchingDishes.map((dish) => {
                  const qty = cartQty.get(dish.id) ?? 0;
                  return (
                    <article
                      key={dish.id}
                      className={dish.unavailable_reason ? "menu-row muted-row" : "menu-row"}
                    >
                      <div className="menu-info">
                        <div className="menu-title-line">
                          <DietMark type={dish.veg_type} />
                          <h3>{dish.name}</h3>
                          <span className="id-pill">{dish.id}</span>
                          {dish.jain_friendly && <span className="tag-pill jain">Jain</span>}
                        </div>
                        <div className="menu-meta-line">
                          <span>{dietLabel(dish.veg_type)}</span>
                          <span className="spice-meter" title={`Spice level ${dish.spice_level} of 5`}>
                            <Flame size={13} aria-hidden="true" />
                            Spice {dish.spice_level}/5
                          </span>
                          <span className="rating-inline">
                            <Star size={12} aria-hidden="true" /> {dish.rating.toFixed(1)}
                          </span>
                          <span>
                            <Clock size={12} aria-hidden="true" /> {dish.eta_minutes} min
                          </span>
                        </div>
                        <div className="allergen-row">
                          {dish.allergens.length > 0 ? (
                            dish.allergens.map((a) => (
                              <span key={a} className="allergen-pill">
                                Contains {a.replaceAll("_", " ")}
                              </span>
                            ))
                          ) : (
                            <span className="allergen-pill safe">No listed allergens</span>
                          )}
                        </div>
                        {dish.unavailable_reason && (
                          <small className="unavailable">{dish.unavailable_reason}</small>
                        )}
                      </div>
                      <div className="menu-price">
                        <strong>₹{dish.price.toLocaleString("en-IN")}</strong>
                        {canOrder &&
                          (qty > 0 && updateQty && !dish.unavailable_reason ? (
                            <div className="inline-stepper" aria-label={`Quantity for ${dish.name}`}>
                              <button
                                disabled={busy}
                                aria-label={`Decrease ${dish.name}`}
                                onClick={() => updateQty(dish, qty - 1)}
                              >
                                <Minus size={14} />
                              </button>
                              <span>{qty}</span>
                              <button
                                disabled={busy}
                                aria-label={`Increase ${dish.name}`}
                                onClick={() => updateQty(dish, qty + 1)}
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          ) : (
                            <button
                              className="add"
                              disabled={busy || !!dish.unavailable_reason}
                              aria-label={"Add " + dish.name}
                              onClick={() => add?.(dish)}
                            >
                              <Plus size={15} /> Add
                            </button>
                          ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )
      ) : (
        <div className="restaurant-grid">
          {!matchingRestaurants.length && (
            <div className="empty-catalog">
              <Store size={28} aria-hidden="true" />
              <p>No restaurants match your search.</p>
              <button className="filter-chip" onClick={resetRestaurantFilters}>
                Clear filters
              </button>
            </div>
          )}
          {matchingRestaurants.map((restaurant) => (
            <button
              key={restaurant.id}
              className={restaurant.is_open ? "restaurant-card" : "restaurant-card closed-card"}
              onClick={() => select(restaurant.id)}
            >
              <div className="restaurant-meta">
                <Status open={restaurant.is_open} />
                <span className="rating-badge">
                  <Star size={13} aria-hidden="true" /> {restaurant.rating.toFixed(1)}
                </span>
              </div>
              <strong>{restaurant.name}</strong>
              <span className="restaurant-cuisine">
                {restaurant.cuisine} · {"₹".repeat(Math.max(1, Math.min(3, restaurant.price_band || 2)))}
              </span>
              <span className="restaurant-foot">
                <small>{restaurant.id} · {restaurant.dish_count ? `${restaurant.dish_count} dishes` : "Full menu"}</small>
                <span className="view-menu-link">
                  Menu <ArrowRight size={15} aria-hidden="true" />
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Status({ open }: { open: boolean }) {
  return (
    <span className={open ? "service-status serving" : "service-status"}>
      {open ? "Open" : "Closed"}
    </span>
  );
}

function DietMark({ type }: { type: string }) {
  const label = dietLabel(type);
  return (
    <span className={`diet-mark ${type}`} title={label} aria-label={label}>
      <i />
    </span>
  );
}

function dietLabel(type: string) {
  return (
    ({ veg: "Vegetarian", egg: "Egg", nonveg: "Non-vegetarian" } as Record<string, string>)[
      type
    ] ?? type
  );
}
