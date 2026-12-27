import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, MapPin, Plus, Search, Star } from "lucide-react";
import type { Dish } from "./main";

type Restaurant = {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  is_open: boolean;
};
type MenuDish = Dish & {
  jain_friendly: boolean;
  unavailable_reason: string | null;
};
type Menu = { restaurant: Restaurant; dishes: MenuDish[] };

export function CityPicker({
  city, cities, change, disabled,
}: {
  city: string;
  cities: string[];
  change: (city: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="city-picker">
      <MapPin size={17} aria-hidden="true" />
      <select aria-label="Delivery city" value={city} disabled={disabled}
        onChange={(event) => change(event.target.value)}>
        {cities.map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>
  );
}

export function Catalog({ city, canOrder, busy, add, signIn }: {
  city: string;
  canOrder: boolean;
  busy?: boolean;
  add?: (dish: Dish) => void;
  signIn?: () => void;
}) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selected, select] = useState<string>();
  const [menu, setMenu] = useState<Menu>();
  const [query, search] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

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

  const matching = restaurants.filter((restaurant) =>
    (restaurant.name + " " + restaurant.cuisine).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="catalog">
      {selected ? (
        <>
          <button className="back-link" onClick={() => { select(undefined); setMenu(undefined); }}>
            <ArrowLeft size={18} /> All restaurants in {city}
          </button>
          {menu && (
            <div className="catalog-heading">
              <div>
                <p>{menu.restaurant.cuisine} · {menu.restaurant.city}</p>
                <h1>{menu.restaurant.name}</h1>
              </div>
              <Status open={menu.restaurant.is_open} />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="catalog-heading">
            <div><p>Delivery in {city}</p><h1>Explore restaurants</h1></div>
            {!loading && !error && <span>{restaurants.length} restaurants</span>}
          </div>
          <label className="catalog-search">
            <Search size={19} />
            <input aria-label="Search restaurants or cuisines" placeholder="Search restaurants or cuisines"
              value={query} onChange={(event) => search(event.target.value)} />
          </label>
        </>
      )}
      {loading ? <p role="status">Loading {selected ? "menu" : "restaurants"}…</p>
        : error ? <div role="alert">{error} <button onClick={() => retry(attempt + 1)}>Try again</button></div>
        : selected ? menu && (
          <>
            <h2>Full menu <span className="menu-count">{menu.dishes.length} dishes</span></h2>
            {!canOrder && signIn && <button className="back-link" onClick={signIn}>Sign in to order <ArrowRight size={16} /></button>}
            <div className="menu-list">
              {menu.dishes.map((dish) => (
                <article key={dish.id} className="menu-row">
                  <div>
                    <h3>{dish.name}</h3>
                    <small>{dish.jain_friendly ? "Jain-friendly" : dietLabel(dish.veg_type)} · Spice {dish.spice_level}/5 · {dish.eta_minutes} min</small>
                    <small>{dish.allergens.length ? "Contains " + dish.allergens.map((a) => a.replaceAll("_", " ")).join(", ") : "No listed allergens"}</small>
                    {dish.unavailable_reason && <small className="unavailable">{dish.unavailable_reason}</small>}
                  </div>
                  <div className="menu-price">
                    <strong>₹{dish.price.toLocaleString("en-IN")}</strong>
                    {canOrder && <button className="add" disabled={busy || !!dish.unavailable_reason}
                      aria-label={"Add " + dish.name} onClick={() => add?.(dish)}>
                      <Plus size={15} /> Add
                    </button>}
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="restaurant-grid">
            {!matching.length && <p>No restaurants match your search.</p>}
            {matching.map((restaurant) => (
              <button key={restaurant.id} className="restaurant-card" onClick={() => select(restaurant.id)}>
                <div className="restaurant-meta">
                  <Status open={restaurant.is_open} />
                  <span><Star size={14} aria-hidden="true" /> {restaurant.rating.toFixed(1)}</span>
                </div>
                <strong>{restaurant.name}</strong>
                <span className="restaurant-meta">{restaurant.cuisine}<ArrowRight size={17} aria-hidden="true" /></span>
              </button>
            ))}
          </div>
        )}
    </div>
  );
}

function Status({ open }: { open: boolean }) {
  return <span className={open ? "service-status serving" : "service-status"}>{open ? "Open" : "Closed"}</span>;
}

function dietLabel(type: string) {
  return ({ veg: "Vegetarian", egg: "Egg", nonveg: "Non-vegetarian" } as Record<string, string>)[type] ?? type;
}
