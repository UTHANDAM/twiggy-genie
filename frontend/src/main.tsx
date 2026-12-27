import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Mic,
  Volume2,
  VolumeX,
  ArrowUp,
  ShoppingBag,
  MapPin,
  ChefHat,
  Sparkles,
  Utensils,
  UserRound,
  Clock,
  Star,
  Check,
  CheckCircle2,
  AlertTriangle,
  Minus,
  Plus,
  LogOut,
  X,
  NotebookText,
  MessageCircle,
  ArrowRight,
  ShieldCheck,
  Trash2,
  Copy,
  RotateCcw,
  Square,
  Terminal,
  Eye,
  EyeOff,
} from "lucide-react";
import { Catalog, CityPicker } from "./catalog";
import { Landing } from "./landing";
import "./style.css";

type Profile = {
  city: string;
  diet: string;
  address: string;
  allergens: string[];
  budget: number;
  lat: number | null;
  lng: number | null;
};
export type Dish = {
  name: string;
  id: string;
  price: number;
  quantity: number;
  subtotal: number;
  restaurant: string;
  restaurant_id: string;
  veg_type: string;
  spice_level: number;
  eta_minutes: number;
  rating: number;
  allergens: string[];
};
type Cart = {
  items: Dish[];
  total: number;
  eta_minutes: number;
  address: string;
  city?: string;
  over_budget: boolean;
  requires_second_confirmation?: boolean;
};
type Order = Cart & { order_id: string; status: string; placed_at: string };
type ToolCall = {
  name: string;
  ok?: boolean;
  ms?: number;
  summary?: string;
};
type Reply = {
  message: string;
  action?: string;
  cart?: Cart;
  dishes?: Dish[];
  order?: Order;
  tools?: ToolCall[];
  user?: boolean;
  mode?: string;
  statusUpdate?: boolean;
};

const cities = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const diets: Record<string, string> = {
  veg: "Vegetarian",
  nonveg: "Non-vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
};
const allergens = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "soy",
  "shellfish",
];
const STAGES = [
  ["PLACED", "Placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Preparing"],
  ["OUT_FOR_DELIVERY", "Out for delivery"],
  ["DELIVERED", "Delivered"],
] as const;

const empty: Profile = {
  city: "Bengaluru",
  diet: "veg",
  allergens: [],
  budget: 500,
  address: "",
  lat: null,
  lng: null,
};

const money = (x: number) => "₹" + x.toLocaleString("en-IN");

async function api(path: string, body?: unknown, method = "POST") {
  const r = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const d = await r.json();
  if (!r.ok || d.ok === false)
    throw Error(d.detail || d.message || "Request failed");
  return d;
}

function Settings({
  p,
  set,
  showCity,
}: {
  p: Profile;
  set: (p: Profile) => void;
  showCity: boolean;
}) {
  return (
    <div className="fields">
      {showCity && (
        <label>
          City
          <select
            value={p.city}
            onChange={(e) =>
              set({
                ...p,
                city: e.target.value,
                lat: null,
                lng: null,
                address: "",
              })
            }
          >
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Diet
        <select
          value={p.diet}
          onChange={(e) => set({ ...p, diet: e.target.value })}
        >
          {Object.entries(diets).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Default budget (₹)
        <input
          type="number"
          min={1}
          max={100000}
          value={p.budget}
          onChange={(e) => set({ ...p, budget: +e.target.value })}
        />
      </label>
      <label className="wide">
        Delivery address
        <input
          placeholder="Demo address or leave blank for city centre estimate"
          value={p.address}
          onChange={(e) => set({ ...p, address: e.target.value })}
          maxLength={180}
        />
      </label>
      <details className="wide coord-details">
        <summary>Optional delivery coordinates (overrides city centre ETA)</summary>
        <div className="coord-grid">
          {(["lat", "lng"] as const).map((k) => (
            <label key={k}>
              {k === "lat" ? "Latitude" : "Longitude"}
              <input
                type="number"
                step="any"
                value={p[k] ?? ""}
                onChange={(e) =>
                  set({ ...p, [k]: e.target.value ? +e.target.value : null })
                }
              />
            </label>
          ))}
        </div>
      </details>
      <div className="wide">
        <span className="field-label">Avoid allergens</span>
        <div className="chips">
          {allergens.map((a) => {
            const active = p.allergens.includes(a);
            return (
              <button
                type="button"
                key={a}
                aria-pressed={active}
                onClick={() =>
                  set({
                    ...p,
                    allergens: active
                      ? p.allergens.filter((x) => x !== a)
                      : [...p.allergens, a],
                  })
                }
              >
                {active && <Check size={14} aria-hidden="true" />}
                {a.replace("_", " ")}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={light ? "brand light" : "brand"}>
      <span>
        <ChefHat size={20} aria-hidden="true" />
      </span>
      Twiggy <em>Genie</em>
    </div>
  );
}

function OrderTimeline({ status }: { status: string }) {
  if (status === "CANCELLED") {
    return (
      <div className="timeline-cancelled">
        <X size={15} aria-hidden="true" /> CANCELLED — order stopped before preparation
      </div>
    );
  }
  const idx = STAGES.findIndex(([key]) => key === status);
  const current = idx === -1 ? 0 : idx;
  return (
    <ol className="order-timeline" aria-label="Order status timeline">
      {STAGES.map(([key, label], i) => {
        const state = i < current ? "done" : i === current ? "current" : "pending";
        return (
          <li key={key} className={`stage ${state}`}>
            <span className="stage-dot" aria-hidden="true">
              {state === "done" ? <Check size={11} /> : null}
            </span>
            <span className="stage-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Login({
  done,
  city,
  cityList,
  changeCity,
}: {
  done: (page?: string) => void;
  city: string;
  cityList: string[];
  changeCity: (city: string) => void;
}) {
  const [view, go] = useState("home"),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [key, save] = useState(""),
    [copied, setCopied] = useState(false),
    [shown, toggle] = useState(false);
  const signup = view === "join",
    reset = view === "reset";

  function move(next: string) {
    go(next);
    err("");
    toggle(false);
    setCopied(false);
    window.scrollTo(0, 0);
  }

  async function submit(path: string, data: unknown) {
    wait(true);
    err("");
    try {
      const result = await api(path, data);
      if (result.recovery_code) save(result.recovery_code);
      else {
        if (path === "demo" && city !== empty.city)
          await api("profile/city", { city }, "PUT");
        done(path === "demo" ? "Genie" : undefined);
      }
    } catch (e) {
      err(String(e));
    } finally {
      wait(false);
    }
  }

  const darkPicker = (
    <CityPicker city={city} cities={cityList} change={changeCity} tone="dark" />
  );
  const lightPicker = (
    <CityPicker city={city} cities={cityList} change={changeCity} tone="light" />
  );

  if (view === "home")
    return (
      <Landing
        brand={<Brand light />}
        city={darkPicker}
        cityName={city}
        cities={cityList}
        selectCity={changeCity}
        browse={() => move("browse")}
        signIn={() => move("login")}
        tryGenie={() => submit("demo", {})}
        busy={busy}
        error={error}
      />
    );

  if (view === "browse")
    return (
      <>
        <header className="public-header">
          <button
            className="home-btn"
            aria-label="Twiggy Genie home"
            onClick={() => move("home")}
          >
            <Brand />
          </button>
          <div className="public-header-right">
            {lightPicker}
            <button className="signin-pill" onClick={() => move("login")}>
              Sign in <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </header>
        <main className="public-catalog">
          <Catalog
            key={city}
            city={city}
            canOrder={false}
            signIn={() => move("login")}
          />
        </main>
      </>
    );

  return (
    <main className="auth-shell">
      <div className="login-card">
        <div className="photo">
          <Brand light />
          <div className="photo-plate" aria-hidden="true">
            <img src="/ember-biryani.webp" alt="" />
          </div>
          <div className="photo-caption">
            <small>FOOD ORDERING, SIMPLIFIED</small>
            <h1>
              Good food.
              <br />
              Just ask.
            </h1>
            <p>
              Sign in with your account credentials. Configure city, diet and
              allergens separately after registration.
            </p>
          </div>
        </div>

        {key ? (
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              save("");
              if (reset) move("login");
              else done();
            }}
          >
            <div className="recovery-icon">
              <ShieldCheck size={32} aria-hidden="true" />
            </div>
            <h2>Save your recovery code</h2>
            <p>
              Store this private code in your password manager. You’ll need it to
              reset your password. It is shown once and replaces any previous code.
            </p>
            <div className="code-box">
              <code>{key}</code>
              <button
                type="button"
                className="filter-chip"
                onClick={() => {
                  navigator.clipboard?.writeText(key).then(() => setCopied(true));
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <button className="primary">
              {reset ? "Continue to sign in" : "Continue to preferences"}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        ) : (
          <form
            key={view}
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              if ((signup || reset) && data.password !== data.repeat)
                return err("Passwords do not match.");
              delete data.repeat;
              submit(signup ? "signup" : reset ? "recover" : "login", data);
            }}
          >
            <div className="auth-top-bar">
              <button type="button" className="back-link" onClick={() => move("home")}>
                ← Home
              </button>
              <button
                type="button"
                className="filter-chip"
                disabled={busy}
                onClick={() => submit("demo", {})}
              >
                <Sparkles size={14} aria-hidden="true" />
                {busy ? "Opening…" : "Try demo"}
              </button>
            </div>
            <h2>
              {signup
                ? "Create your account"
                : reset
                  ? "Reset password"
                  : "Welcome back"}
            </h2>
            <p className="auth-subtitle">
              {signup
                ? "Step 1 of 2 — Account credentials only. Food preferences come next."
                : reset
                  ? "Enter your email, single-use recovery code and new password."
                  : "Sign in to access your saved profile, cart and Genie assistant."}
            </p>
            {signup && (
              <label>
                Full name
                <input required name="name" autoComplete="name" maxLength={80} />
              </label>
            )}
            <label>
              Email
              <input type="email" name="email" required autoComplete="email" />
            </label>
            {reset && (
              <label>
                Single-use recovery code
                <input
                  required
                  name="recovery_code"
                  autoComplete="off"
                  minLength={20}
                />
              </label>
            )}
            <label>
              {reset ? "New password" : "Password"}
              <div className="password-field">
                <input
                  type={shown ? "text" : "password"}
                  minLength={10}
                  maxLength={128}
                  required
                  name="password"
                  placeholder="At least 10 characters"
                  autoComplete={
                    signup || reset ? "new-password" : "current-password"
                  }
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={shown ? "Hide password" : "Show password"}
                  onClick={() => toggle(!shown)}
                >
                  {shown ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {(signup || reset) && (
              <label>
                Repeat password
                <input
                  type={shown ? "text" : "password"}
                  name="repeat"
                  required
                  autoComplete="new-password"
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {signup ? "Create account" : reset ? "Reset password" : "Sign in"}{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <div className="auth-links">
              {view === "login" && (
                <button type="button" onClick={() => move("reset")}>
                  Forgot password?
                </button>
              )}
              <button
                type="button"
                onClick={() => move(view === "login" ? "join" : "login")}
              >
                {view === "login"
                  ? "New to Twiggy? Create an account"
                  : "Already registered? Sign in"}
              </button>
            </div>
            <small className="auth-note">
              Competition demo · No real payments or deliveries
            </small>
          </form>
        )}
      </div>
    </main>
  );
}

function Item({ d, add }: { d: Dish; add?: () => void }) {
  return (
    <div className="item">
      <div className="item-copy">
        <b>{d.name}</b>
        <small>
          {d.restaurant} · {d.veg_type} · Spice {d.spice_level}/5
        </small>
        <small>
          {d.allergens.length
            ? "Contains " + d.allergens.map((a) => a.replace("_", " ")).join(", ")
            : "No listed allergens"}
        </small>
      </div>
      <div className="price">
        <b>{money(d.price)}</b>
        <small>
          <Star size={12} aria-hidden="true" /> {d.rating} · {d.eta_minutes} min
        </small>
        {add && (
          <button className="add" onClick={add}>
            <Plus size={14} aria-hidden="true" /> Add
          </button>
        )}
      </div>
    </div>
  );
}

function Summary({ c }: { c: Cart }) {
  return (
    <div className="summary">
      {c.items.map((d) => (
        <div key={d.id}>
          <span>
            {d.quantity} × {d.name}
          </span>
          <b>{money(d.subtotal)}</b>
        </div>
      ))}
      <div className="summary-total">
        <span>Total</span>
        <b>{money(c.total)}</b>
      </div>
      <small>
        <MapPin size={12} aria-hidden="true" /> {c.address} · {c.eta_minutes} min
      </small>
      {c.over_budget && <p role="alert">Above your default budget</p>}
    </div>
  );
}

function Guest({ code }: { code: string }) {
  const [rows, set] = useState<Dish[]>([]),
    [notice, say] = useState("Loading dishes…"),
    [busy, wait] = useState(false);
  useEffect(() => {
    api("guest/menu", { code })
      .then((x) => {
        set(x.dishes);
        say(
          x.dishes.length
            ? "Choose one dish. Only the host can review and place the order. Check listed allergens for yourself."
            : "No additional dishes fit the current cart.",
        );
      })
      .catch((e) => say(String(e)));
  }, [code]);
  async function add(d: Dish) {
    wait(true);
    try {
      await api("guest/add", { code, dish_id: d.id });
      set([]);
      say(d.name + " added. The host can now review the cart.");
    } catch (e) {
      say(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="guest-shell">
      <Brand />
      <h1>Join a group order</h1>
      <p role="status">{notice}</p>
      {rows.map((d) => (
        <article key={d.id}>
          <Item d={d} add={busy ? undefined : () => add(d)} />
        </article>
      ))}
      <a className="back-link" href="/">
        ← Back to Twiggy Genie
      </a>
    </main>
  );
}

function Invite({ cart }: { cart: Cart }) {
  const [url, set] = useState(""),
    [status, say] = useState("");
  useEffect(() => {
    set("");
    say("");
  }, [JSON.stringify(cart)]);
  return (
    <div className="invite">
      <button
        onClick={async () => {
          try {
            if (url) {
              await api("invite", {}, "DELETE");
              set("");
              say("Link revoked.");
            } else {
              const { code } = await api("invite", {});
              set(location.origin + "/#join=" + code);
              say(
                "Share privately. One friend can add one item for 10 minutes, until you edit or preview.",
              );
            }
          } catch (e) {
            say(String(e));
          }
        }}
      >
        {url ? "Revoke invitation" : "Invite a friend"}
      </button>
      {url && (
        <input
          aria-label="Private invite link"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
      )}
      {status && <small role="status">{status}</small>}
    </div>
  );
}

function timely() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return hour < 11
    ? "Show me dosa for breakfast"
    : hour < 16
      ? "Show me a thali for lunch"
      : hour < 19
        ? "Show me street food for a snack"
        : "Show me biryani for dinner";
}

function App() {
  const [voice, speak] = useState(false),
    [listening, listen] = useState(false);
  const Recognition =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;

  function dictate() {
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.onresult = (event: any) =>
      write(event.results[0][0].transcript);
    recognition.onerror = () =>
      err("Could not hear you. Check microphone access or type your request.");
    recognition.onend = () => listen(false);
    try {
      recognition.start();
      listen(true);
    } catch {
      listen(false);
      err("Microphone unavailable.");
    }
  }

  const [p, set] = useState<Profile | null>(),
    [edit, editP] = useState(empty),
    [cart, cartSet] = useState<Cart>(),
    [orders, orderSet] = useState<Order[]>([]),
    [streamLive, setStreamLive] = useState<"live" | "reconnecting">("reconnecting"),
    [page, go] = useState("Genie"),
    [error, err] = useState(""),
    [messages, update] = useState<Reply[]>([]),
    [text, write] = useState(""),
    [busy, wait] = useState(false),
    [trace, show] = useState<string[]>([]),
    [drawer, open] = useState(false),
    [mode, model] = useState(""),
    [ready, setReady] = useState(false),
    [guestCity, setGuestCity] = useState(() => {
      const saved = localStorage.getItem("twiggy-city") ?? "";
      return cities.includes(saved) ? saved : empty.city;
    }),
    [cityList, setCityList] = useState(cities),
    [cityChange, confirmCity] = useState<{ city: string; revision: number }>();

  const bottom = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevStatusesRef = useRef<Map<string, string>>(new Map());

  const refresh = async () => {
    const r = await api("view_cart", {});
    cartSet(r.cart);
  };

  const load = async (next = "Genie") => {
    try {
      const account = await api("account");
      const value = account.profile as Profile;
      set(value);
      setReady(account.setup_complete);
      editP(account.setup_complete ? value : { ...value, city: guestCity });
      go(account.setup_complete ? next : "Profile");
      if (account.setup_complete) await refresh().catch((e) => err(String(e)));
    } catch {
      set(null);
    }
  };

  useEffect(() => {
    void load();
    api("catalog/cities")
      .then((result) => setCityList(result.cities))
      .catch(() => {});
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") open(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  useEffect(() => {
    if (!p || !ready) return;
    const source = new EventSource("/api/orders/stream");
    source.onopen = () => setStreamLive("live");
    source.onerror = () => setStreamLive("reconnecting");
    source.onmessage = (e) => {
      setStreamLive("live");
      const next: Order[] = JSON.parse(e.data);
      const prevMap = prevStatusesRef.current;
      if (prevMap.size > 0) {
        for (const o of next) {
          const prev = prevMap.get(o.order_id);
          if (prev && prev !== o.status) {
            update((m) => [
              ...m,
              {
                message: `Order ${o.order_id.slice(0, 8)} updated: ${o.status.replaceAll("_", " ")}.`,
                statusUpdate: true,
              },
            ]);
          }
        }
      }
      prevStatusesRef.current = new Map(next.map((o) => [o.order_id, o.status]));
      orderSet(next);
    };
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => {
      source.close();
      clearInterval(timer);
    };
  }, [p, ready]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages, trace]);

  const stopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const send = async (q: string) => {
    if (!q.trim() || busy || !ready || cityChange) return;
    wait(true);
    err("");
    go("Genie");
    open(false);
    write("");
    show([]);
    update((m) => [...m, { user: true, message: q }]);
    const tools: ToolCall[] = [];
    const controller = new AbortController();
    abortRef.current = controller;
    let turnMode = "";

    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: q }),
        signal: controller.signal,
      });
      if (!r.ok || !r.body)
        throw Error("Please check your session and try again.");
      let complete = false;
      const stream = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { value, done } = await stream.read();
        if (done) break;
        buffer += value;
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        for (const frame of frames) {
          if (!frame.startsWith("data: ")) continue;
          const e = JSON.parse(frame.slice(6));
          if (e.type === "tool_start") {
            show((prev) => [...prev, e.name]);
          }
          if (e.type === "tool") {
            tools.push({
              name: e.name,
              ok: e.ok,
              ms: e.ms,
              summary: e.summary,
            });
            show(tools.map((t) => t.name));
          }
          if (e.type === "model") {
            model(e.mode);
            turnMode = e.mode;
          }
          if (e.type === "delta")
            show((t) => [
              ...t.slice(0, -1),
              (t.at(-1)?.startsWith("✦") ? t.at(-1) : "✦ ") + e.text,
            ]);
          if (e.type === "error") throw Error(e.message);
          if (e.type === "reply") {
            complete = true;
            if (voice && e.message) {
              speechSynthesis.cancel();
              speechSynthesis.speak(new SpeechSynthesisUtterance(e.message));
            }
            show([]);
            update((m) => [
              ...m,
              { ...e, tools, mode: turnMode || mode || undefined },
            ]);
            if (e.order)
              orderSet((list) => [
                e.order,
                ...list.filter((o) => o.order_id !== e.order.order_id),
              ]);
          }
        }
      }
      if (!complete)
        throw Error(
          "Connection interrupted. Review your cart and orders before retrying.",
        );
      await refresh();
    } catch (e) {
      await refresh().catch(() => {});
      if ((e as Error).name === "AbortError") {
        update((m) => [
          ...m,
          { message: "Stopped. Check your cart before retrying." },
        ]);
      } else {
        err(String(e));
      }
    } finally {
      abortRef.current = null;
      wait(false);
      show([]);
    }
  };

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    wait(true);
    err("");
    try {
      await fn();
    } catch (e) {
      err(String(e));
    } finally {
      wait(false);
    }
  };

  const editCart = (d: Dish, n: number) =>
    act(async () => {
      cartSet((await api("update_cart", { dish_id: d.id, quantity: n })).cart);
      update((m) => [
        ...m,
        { message: "Cart updated. Review it again before ordering." },
      ]);
    });

  const switchCity = (city: string, revision?: number) => {
    if (!ready) {
      editP({ ...edit, city, address: "", lat: null, lng: null });
      return;
    }
    void act(async () => {
      const result = await api(
        "profile/city",
        { city, confirmed_revision: revision },
        "PUT",
      );
      if (result.confirmation_required) {
        confirmCity({ city, revision: result.revision });
        return;
      }
      confirmCity(undefined);
      set(result.profile);
      editP(result.profile);
      update([]);
      show([]);
      open(false);
      await refresh();
    });
  };

  if (p === undefined)
    return (
      <main className="loading">
        <Brand />
      </main>
    );

  if (!p)
    return (
      <Login
        done={load}
        city={guestCity}
        cityList={cityList}
        changeCity={(city) => {
          localStorage.setItem("twiggy-city", city);
          setGuestCity(city);
        }}
      />
    );

  const lastReply = messages.at(-1);
  const preview = lastReply?.action;
  const previewTotal = lastReply?.cart?.total ?? cart?.total ?? 0;
  const lastOrder = orders.find((o) => o.items.length === 1 && o.city === p.city);
  const nav = [
    ["Genie", MessageCircle],
    ["Explore", Utensils],
    ["Orders", NotebookText],
    ["Profile", UserRound],
  ] as const;
  const visibleNav = ready
    ? nav
    : nav.filter(([name]) => name === "Explore" || name === "Profile");

  return (
    <>
      <header className="app-header">
        <Brand />
        <nav aria-label="Primary navigation">
          {visibleNav.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "selected" : ""}
              onClick={() => {
                go(name);
                open(false);
                err("");
              }}
            >
              <Icon size={16} aria-hidden="true" />
              {name}
            </button>
          ))}
        </nav>
        <div className="header-right">
          <CityPicker
            city={ready ? p.city : edit.city}
            cities={cityList}
            disabled={busy || !!cityChange}
            change={switchCity}
            tone="light"
          />
          {ready && (
            <button
              className="mobilecart"
              aria-label="Open cart"
              onClick={() => open(!drawer)}
            >
              <ShoppingBag size={18} aria-hidden="true" />
              <span>{cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0}</span>
            </button>
          )}
          <button
            className="signout-btn"
            title="Sign out"
            aria-label="Sign out"
            onClick={() =>
              act(async () => {
                await api("logout", {});
                location.reload();
              })
            }
          >
            <LogOut size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className={ready ? "layout" : "layout account-setup"}>
        <section className="content">
          {cityChange && (
            <div className="city-confirm" role="group" aria-label="Confirm city change">
              <p>
                <strong>Switch to {cityChange.city}?</strong> This clears your
                cart and any pending order preview. Order history is kept.
              </p>
              <div className="city-confirm-actions">
                <button
                  className="filter-chip"
                  disabled={busy}
                  onClick={() => confirmCity(undefined)}
                >
                  Keep {p.city}
                </button>
                <button
                  className="danger-btn"
                  disabled={busy}
                  onClick={() =>
                    switchCity(cityChange.city, cityChange.revision)
                  }
                >
                  Clear cart and switch
                </button>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="inline-alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => err("")}>
                <X size={16} />
              </button>
            </div>
          )}

          {page === "Genie" && ready && (
            <>
              <div className="chat">
                {!messages.length && (
                  <>
                    <div className="hero">
                      <div className="hero-inner">
                        <div className="hero-badge-row">
                          <small className="hero-kicker">
                            <Sparkles size={14} aria-hidden="true" /> YOUR AI FOOD
                            CONCIERGE
                          </small>
                          {mode && (
                            <span className={`mode-badge ${mode}`}>
                              {mode === "llm"
                                ? "Gemini LLM"
                                : mode === "fallback"
                                  ? "Fallback parser"
                                  : "Offline parser"}
                            </span>
                          )}
                        </div>
                        <h1>
                          What are you
                          <br />
                          craving today?
                        </h1>
                        <div className="hero-pills">
                          <span>{p.city}</span>
                          <span>{diets[p.diet]}</span>
                          <span>{money(p.budget)} budget</span>
                          {p.allergens.length > 0 && (
                            <span>No {p.allergens.join(", ")}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {lastOrder && (
                      <button
                        className="memory-card"
                        onClick={() => send("Same as last time")}
                      >
                        <div>
                          <small>
                            <RotateCcw size={13} aria-hidden="true" /> ORDER YOUR
                            USUAL
                          </small>
                          <strong>
                            {lastOrder.items[0].quantity} ×{" "}
                            {lastOrder.items[0].name}
                          </strong>
                          <span>
                            {lastOrder.items[0].restaurant} · rechecked against
                            your current profile
                          </span>
                        </div>
                        <ArrowRight size={17} aria-hidden="true" />
                      </button>
                    )}

                    <h3 className="suggestions-title">Try asking Genie</h3>
                    <div className="suggestions">
                      {[
                        "Something spicy under ₹300 in 30 minutes",
                        timely(),
                        "Find me a dessert",
                        "Show me South Indian dishes",
                      ].map((x) => (
                        <button key={x} onClick={() => send(x)}>
                          <span>{x}</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {messages.map((m, i) => {
                  const totalMs = m.tools?.reduce(
                    (acc, t) => acc + (t.ms ?? 0),
                    0,
                  );
                  return (
                    <article
                      key={i}
                      className={
                        m.user
                          ? "user"
                          : m.statusUpdate
                            ? "status-toast"
                            : "genie"
                      }
                    >
                      {!m.user && !m.statusUpdate && (
                        <div className="msg-head">
                          <small>
                            <Sparkles size={14} aria-hidden="true" /> Genie
                          </small>
                          {m.mode && (
                            <span className={`mode-badge tiny ${m.mode}`}>
                              {m.mode === "llm"
                                ? "LLM"
                                : m.mode === "fallback"
                                  ? "Fallback"
                                  : "Offline"}
                            </span>
                          )}
                        </div>
                      )}
                      <p className="msg-body">{m.message}</p>

                      {!!m.tools?.length && (
                        <details className="tool-trace">
                          <summary>
                            <Terminal size={13} aria-hidden="true" />
                            What Genie checked · {m.tools.length} tool
                            {m.tools.length !== 1 ? "s" : ""}
                            {totalMs ? ` · ${Math.round(totalMs)} ms` : ""}
                          </summary>
                          <ul>
                            {m.tools.map((t, idx) => (
                              <li key={idx} className={t.ok === false ? "blocked" : ""}>
                                <span className="tool-name">
                                  {t.ok === false ? (
                                    <AlertTriangle size={12} aria-hidden="true" />
                                  ) : (
                                    <CheckCircle2 size={12} aria-hidden="true" />
                                  )}
                                  {t.name.replaceAll("_", " ")}
                                </span>
                                <span className="tool-summary">{t.summary ?? ""}</span>
                                {t.ms !== undefined && (
                                  <span className="tool-ms">{Math.round(t.ms)} ms</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}

                      {m.dishes?.map((d) => (
                        <Item
                          key={d.id}
                          d={d}
                          add={
                            i === messages.length - 1
                              ? () => send("Add " + d.id)
                              : undefined
                          }
                        />
                      ))}

                      {m.cart && <Summary c={m.cart} />}

                      {m.action === "confirm_again" && (
                        <div className="high-value-banner" role="alert">
                          <AlertTriangle size={16} aria-hidden="true" />
                          High-value order above ₹2,000 — separate second
                          confirmation required.
                        </div>
                      )}

                      {m.order && (
                        <div className="chat-order-block">
                          <div className="chat-order-status">
                            <b>
                              {(
                                orders.find(
                                  (o) => o.order_id === m.order?.order_id,
                                )?.status ?? m.order.status
                              ).replaceAll("_", " ")}
                            </b>
                            <small>ID {m.order.order_id.slice(0, 8)}</small>
                          </div>
                          <OrderTimeline
                            status={
                              orders.find(
                                (o) => o.order_id === m.order?.order_id,
                              )?.status ?? m.order.status
                            }
                          />
                          <Summary c={m.order} />
                        </div>
                      )}
                    </article>
                  );
                })}

                {busy && (
                  <div className="live-activity" aria-live="polite">
                    <span className="pulse-dot" aria-hidden="true" />
                    <span>
                      {trace.at(-1)?.replaceAll("_", " ") || "Thinking"}…
                    </span>
                    <button
                      type="button"
                      className="stop-btn"
                      onClick={stopStream}
                    >
                      <Square size={12} aria-hidden="true" /> Stop
                    </button>
                  </div>
                )}

                {(preview === "preview" || preview === "confirm_again") &&
                  !busy && (
                    <div className="confirm">
                      <button
                        className="filter-chip"
                        onClick={() => send("No")}
                      >
                        Not yet
                      </button>
                      <button className="primary" onClick={() => send("Yes")}>
                        <Check size={17} aria-hidden="true" />
                        {preview === "preview"
                          ? `Yes, place order${previewTotal ? ` · ${money(previewTotal)}` : ""}`
                          : `Yes, confirm again${previewTotal ? ` · ${money(previewTotal)}` : ""}`}
                      </button>
                    </div>
                  )}
                <div ref={bottom} />
              </div>

              <form
                className="compose"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(text);
                }}
              >
                <input
                  aria-label="Ask Genie"
                  placeholder="Tell Genie what you’d like (e.g. spicy veg under ₹300)…"
                  maxLength={800}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                />
                {Recognition && (
                  <button
                    type="button"
                    className="compose-icon"
                    aria-label="Dictate message"
                    title="Dictate, then check and send"
                    disabled={busy || listening}
                    onClick={dictate}
                  >
                    <Mic size={17} aria-hidden="true" />
                  </button>
                )}
                {"speechSynthesis" in window && (
                  <button
                    type="button"
                    className="compose-icon"
                    aria-label="Read replies aloud"
                    aria-pressed={voice}
                    onClick={() => {
                      speechSynthesis.cancel();
                      speak(!voice);
                    }}
                  >
                    {voice ? (
                      <Volume2 size={17} aria-hidden="true" />
                    ) : (
                      <VolumeX size={17} aria-hidden="true" />
                    )}
                  </button>
                )}
                <button
                  className="compose-send"
                  disabled={!text.trim() || busy}
                  aria-label="Send"
                >
                  <ArrowUp size={20} aria-hidden="true" />
                </button>
              </form>
              <small className="note">
                Simulated orders ·{" "}
                {mode === "offline" || mode === "fallback"
                  ? "Offline assistant · "
                  : mode === "llm"
                    ? "Gemini LLM active · "
                    : ""}
                Allergen checks use catalog labels only.
              </small>
            </>
          )}

          {page === "Explore" && (
            <>
              {!ready && (
                <button className="back-link" onClick={() => go("Profile")}>
                  Complete your food preferences to order{" "}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              <Catalog
                key={ready ? p.city : edit.city}
                city={ready ? p.city : edit.city}
                canOrder={ready}
                busy={busy || !!cityChange}
                cartItems={cart?.items ?? []}
                add={(dish) => {
                  void act(async () => {
                    const result = await api("add_to_cart", {
                      dish_id: dish.id,
                    });
                    cartSet(result.cart);
                    update((m) => [
                      ...m,
                      {
                        message:
                          dish.name +
                          " added. Review your cart before ordering.",
                      },
                    ]);
                  });
                }}
                updateQty={editCart}
              />
            </>
          )}

          {page === "Orders" && (
            <div className="orders-view">
              <div className="orders-head">
                <h2>Your orders</h2>
                <span className={`sse-pill ${streamLive}`}>
                  <i aria-hidden="true" />
                  {streamLive === "live" ? "Live updates" : "Reconnecting…"}
                </span>
              </div>
              <p className="orders-note">
                Simulated lifecycle advances every 30 seconds: Placed → Accepted
                → Preparing → Out for delivery → Delivered. Cancel before
                Preparing.
              </p>
              {!orders.length && (
                <div className="empty-catalog">
                  <NotebookText size={28} aria-hidden="true" />
                  <p>Nothing ordered yet.</p>
                  <button className="filter-chip" onClick={() => go("Explore")}>
                    Browse restaurants
                  </button>
                </div>
              )}
              {orders.map((o) => (
                <article key={o.order_id} className="order-card">
                  <div className="order-card-top">
                    <div>
                      <b>{o.status.replaceAll("_", " ")}</b>
                      <small>
                        {new Date(o.placed_at).toLocaleString("en-IN")} · ID{" "}
                        {o.order_id.slice(0, 8)}
                      </small>
                    </div>
                    <strong className="order-card-total">
                      {money(o.total)}
                    </strong>
                  </div>
                  <OrderTimeline status={o.status} />
                  <Summary c={o} />
                  <div className="order-card-actions">
                    {["PLACED", "ACCEPTED"].includes(o.status) && (
                      <button
                        className="danger-btn outline"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            const r = await api("cancel_order", {
                              order_id: o.order_id,
                            });
                            orderSet((list) =>
                              list.map((x) =>
                                x.order_id === o.order_id ? r.order : x,
                              ),
                            );
                          })
                        }
                      >
                        Cancel order
                      </button>
                    )}
                    {o.items.length === 1 && o.city === p.city && (
                      <button
                        className="filter-chip"
                        disabled={busy}
                        onClick={() => send(`Reorder ${o.order_id}`)}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Reorder in
                        Genie
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {page === "Profile" && (
            <div className="profile-view">
              {!ready && (
                <ol className="onboarding-steps" aria-label="Setup progress">
                  <li className="done">1 Account created</li>
                  <li className="current">2 Food preferences</li>
                  <li>3 Start ordering</li>
                </ol>
              )}
              <h2>
                {ready ? "Food preferences" : "Set up your food preferences"}
              </h2>
              <p>
                These rules are enforced across manual browsing, Genie chat and
                remote MCP tools.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  act(async () => {
                    const v = await api("profile", edit, "PUT");
                    set(v);
                    editP(v);
                    setReady(true);
                    update([]);
                    await refresh();
                    go("Genie");
                  });
                }}
              >
                <Settings p={edit} set={editP} showCity={!ready} />
                {ready && (
                  <p className="profile-hint">
                    Saving clears your current cart and any active preview.
                  </p>
                )}
                <p className="profile-hint">
                  Delivery ETA uses the city centre reference when coordinates
                  are blank.
                </p>
                <button className="primary" disabled={busy}>
                  Save preferences
                </button>
              </form>
            </div>
          )}
        </section>

        {ready && (
          <aside className={drawer ? "open" : ""} aria-label="Your cart">
            <div className="top">
              <h2>
                <ShoppingBag size={20} aria-hidden="true" /> Your cart
              </h2>
              <button
                className="mobilecart"
                onClick={() => open(false)}
                aria-label="Close cart"
              >
                <X />
              </button>
            </div>
            <div className="address">
              <MapPin size={15} aria-hidden="true" />
              <span>{p.address || p.city + " · city centre (estimate)"}</span>
            </div>
            {cart?.items.length ? (
              <>
                <div className="cart-items">
                  {cart.items.map((d) => (
                    <div key={d.id} className="line">
                      <Item d={d} />
                      <div className="counter">
                        <button
                          disabled={busy}
                          aria-label="Decrease"
                          onClick={() => editCart(d, d.quantity - 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <span>{d.quantity}</span>
                        <button
                          disabled={busy}
                          aria-label="Increase"
                          onClick={() => editCart(d, d.quantity + 1)}
                        >
                          <Plus size={14} />
                        </button>
                        <button
                          aria-label="Remove"
                          onClick={() => editCart(d, 0)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <Invite cart={cart} />
                <div className="total">
                  <span>Total</span>
                  <b>{money(cart.total)}</b>
                </div>
                <p className="cart-eta">
                  <Clock size={15} aria-hidden="true" /> Estimated{" "}
                  {cart.eta_minutes} min
                </p>
                {cart.requires_second_confirmation && (
                  <p className="high-value-note">
                    Above ₹2,000 — requires a second confirmation.
                  </p>
                )}
                <button
                  className="primary"
                  onClick={() => send("Preview order")}
                  disabled={busy}
                >
                  Review order <ArrowRight size={17} aria-hidden="true" />
                </button>
              </>
            ) : (
              <div className="empty">
                <ShoppingBag size={30} aria-hidden="true" />
                <b>Your cart is empty</b>
                <p>Ask Genie or explore the full city menus.</p>
                <button
                  className="filter-chip"
                  onClick={() => {
                    go("Explore");
                    open(false);
                  }}
                >
                  Explore dishes <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            )}
            <footer>
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <b>{diets[p.diet]}</b>
                <small>
                  {p.allergens.length
                    ? "Avoiding " + p.allergens.join(", ")
                    : "No saved allergens"}
                </small>
              </div>
            </footer>
          </aside>
        )}
      </main>

      {ready && !drawer && !!cart?.items.length && page === "Explore" && (
        <button
          className="mobile-cart-bar"
          onClick={() => open(true)}
        >
          <span>
            {cart.items.reduce((s, i) => s + i.quantity, 0)} item
            {cart.items.reduce((s, i) => s + i.quantity, 0) !== 1 ? "s" : ""} ·{" "}
            {money(cart.total)}
          </span>
          <span>
            View cart <ArrowRight size={15} aria-hidden="true" />
          </span>
        </button>
      )}
    </>
  );
}

const invitation = location.hash.slice(6);
createRoot(document.getElementById("root")!).render(
  location.hash.startsWith("#join=") ? <Guest code={invitation} /> : <App />,
);
