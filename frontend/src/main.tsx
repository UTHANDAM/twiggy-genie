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
  Search,
  Utensils,
  UserRound,
  Clock,
  Star,
  Check,
  ChevronDown,
  Minus,
  Plus,
  LogOut,
  X,
  NotebookText,
  MessageCircle,
  ArrowRight,
  ShieldCheck,
  Trash2,
} from "lucide-react";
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
type Dish = {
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
  over_budget: boolean;
};
type Order = Cart & { order_id: string; status: string; placed_at: string };
type Reply = {
  message: string;
  action?: string;
  cart?: Cart;
  dishes?: Dish[];
  order?: Order;
  tools?: string[];
  user?: boolean;
  mode?: string;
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
function Settings({ p, set }: { p: Profile; set: (p: Profile) => void }) {
  return (
    <div className="fields">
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
      <label className="wide">
        Delivery address
        <input
          placeholder="Demo address or city centre"
          value={p.address}
          onChange={(e) => set({ ...p, address: e.target.value })}
          maxLength={180}
        />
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
      <details>
        <summary>Delivery coordinates</summary>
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
      </details>
      <div className="wide">
        Avoid allergens
        <div className="chips">
          {allergens.map((a) => (
            <button
              type="button"
              key={a}
              aria-pressed={p.allergens.includes(a)}
              onClick={() =>
                set({
                  ...p,
                  allergens: p.allergens.includes(a)
                    ? p.allergens.filter((x) => x !== a)
                    : [...p.allergens, a],
                })
              }
            >
              {a.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
function Brand() {
  return (
    <div className="brand">
      <span>
        <ChefHat size={26} />
      </span>
      Twiggy <em>Genie</em>
    </div>
  );
}
function Login({ done }: { done: () => void }) {
  const [view, go] = useState("home"),
    [p, set] = useState(empty),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [key, save] = useState(""),
    [shown, toggle] = useState(false);
  const signup = view === "join",
    reset = view === "reset";
  function move(next: string) {
    go(next);
    err("");
    toggle(false);
    window.scrollTo(0, 0);
  }
  async function submit(path: string, data: unknown) {
    wait(true);
    err("");
    try {
      const result = await api(path, data);
      if (result.recovery_code) save(result.recovery_code);
      else done();
    } catch (e) {
      err(String(e));
    } finally {
      wait(false);
    }
  }
  if (view === "home")
    return (
      <main className="welcome">
        <div className="cinema" aria-hidden="true">
          <div className="platter" />
          <div className="halo" />
          {Array.from({ length: 16 }, (_, i) => (
            <i
              key={i}
              style={{
                left: 41 + ((i * 23) % 58) + "%",
                bottom: ((i * 31) % 80) + "%",
                animationDelay: -i * 0.63 + "s",
              }}
            />
          ))}
        </div>
        <div className="mast">
          <Brand />
          <button onClick={() => move("login")}>
            Sign in <ArrowRight size={17} />
          </button>
        </div>
        <section className="opening">
          <div className="kicker">
            <Sparkles size={16} /> YOUR AI FOOD CONCIERGE
          </div>
          <h1>
            What are
            <br />
            you <em>craving?</em>
          </h1>
          <p>
            Tell Genie your tastes, budget and time.
            <br />
            Find a meal that fits, then confirm every bite.
          </p>
          <div className="start">
            <button disabled={busy} onClick={() => submit("demo", {})}>
              {busy ? "Opening…" : "Try Genie"} <ArrowRight size={19} />
            </button>
            <button onClick={() => move("join")}>Create account</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <div className="credit">
          <span>
            06 cities &nbsp; / &nbsp; 120 restaurants &nbsp; / &nbsp; 3,000
            dishes
          </span>
          <span>One-hour private demo · Simulated orders</span>
        </div>
      </main>
    );
  return (
    <main className="login">
      <div className="photo">
        <Brand />
        <div>
          <small>FOOD ORDERING, SIMPLIFIED</small>
          <h1>
            Good food.
            <br />
            Just ask.
          </h1>
        </div>
      </div>
      {key ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save("");
            if (reset) move("login");
            else done();
          }}
        >
          <ShieldCheck size={35} />
          <h2>Save your recovery code</h2>
          <p>
            Keep this private in your password manager. You’ll need it to reset
            your password. This code is shown once and replaces any previous
            code.
          </p>
          <code style={{ overflowWrap: "anywhere", userSelect: "all" }}>
            {key}
          </code>
          <button className="primary">
            {reset ? "Continue to sign in" : "Continue to Genie"}
          </button>
        </form>
      ) : (
        <form
          key={view}
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            if ((signup || reset) && data.password !== data.repeat)
              return err("Passwords do not match.");
            delete data.repeat;
            submit(
              signup ? "signup" : reset ? "recover" : "login",
              signup ? { ...data, profile: p } : data,
            );
          }}
        >
          <Brand />
          <button type="button" onClick={() => move("home")}>
            ← Home
          </button>
          <h2>
            {signup
              ? "Create your account"
              : reset
                ? "Reset password"
                : "Welcome back"}
          </h2>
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
          <button type="button" onClick={() => toggle(!shown)}>
            {shown ? "Hide password" : "Show password"}
          </button>
          {signup && <Settings p={p} set={set} />}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {signup ? "Create account" : reset ? "Reset password" : "Sign in"}{" "}
            <ArrowRight size={17} />
          </button>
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
          <small>Competition demo · No real payments or deliveries</small>
        </form>
      )}
    </main>
  );
}
function Item({ d, add }: { d: Dish; add?: () => void }) {
  return (
    <div className="item">
      <div>
        <b>{d.name}</b>
        <small>
          {d.restaurant} · {d.veg_type} · Spice {d.spice_level}/5
        </small>
        <small>
          {d.allergens.length
            ? "Contains " + d.allergens.join(", ")
            : "No listed allergens"}
        </small>
      </div>
      <div className="price">
        <b>{money(d.price)}</b>
        <small>
          <Star size={13} /> {d.rating} · {d.eta_minutes} min
        </small>
        {add && (
          <button className="add" onClick={add}>
            <Plus size={15} /> Add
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
      <div>
        <span>Total</span>
        <b>{money(c.total)}</b>
      </div>
      <small>
        {c.address} · {c.eta_minutes} min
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
            ? "Choose one dish. Only the host can review and place the order. Check the listed allergens for yourself."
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
    <main style={{ maxWidth: 640, margin: "4vh auto", padding: 20 }}>
      <Brand />
      <h1>Join a group order</h1>
      <p role="status">{notice}</p>
      {rows.map((d) => (
        <article key={d.id}>
          <Item d={d} add={busy ? undefined : () => add(d)} />
        </article>
      ))}
      <a href="/">Back to Twiggy</a>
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
      <small role="status">{status}</small>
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
    [page, go] = useState("Genie"),
    [error, err] = useState(""),
    [messages, update] = useState<Reply[]>([]),
    [text, write] = useState(""),
    [busy, wait] = useState(false),
    [trace, show] = useState<string[]>([]),
    [hits, results] = useState<Dish[]>([]),
    [drawer, open] = useState(false),
    [mode, model] = useState(""),
    [filter, filters] = useState({
      query: "",
      cuisine: "",
      max_price: "",
      max_eta: "",
      min_rating: "",
    });
  const bottom = useRef<HTMLDivElement>(null);
  const refresh = async () => {
    const r = await api("view_cart", {});
    cartSet(r.cart);
  };
  const load = async () => {
    try {
      const value = await api("profile");
      set(value);
      editP(value);
      await refresh();
    } catch {
      set(null);
    }
  };
  useEffect(() => {
    load();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") open(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  useEffect(() => {
    if (!p) return;
    const source = new EventSource("/api/orders/stream");
    source.onmessage = (e) => orderSet(JSON.parse(e.data));
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => {
      source.close();
      clearInterval(timer);
    };
  }, [p]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages, trace]);
  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    wait(true);
    err("");
    go("Genie");
    open(false);
    write("");
    show([]);
    update((m) => [...m, { user: true, message: q }]);
    const tools: string[] = [];
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: q }),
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
          if (e.type === "tool") {
            tools.push(e.name);
            show([...tools]);
          }
          if (e.type === "model") model(e.mode);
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
            update((m) => [...m, { ...e, tools }]);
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
      err(String(e));
    } finally {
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
  const search = () =>
    act(async () => {
      const args = Object.fromEntries(
        Object.entries(filter).filter(([, v]) => v),
      );
      results((await api("search_restaurants", { ...args, limit: 30 })).dishes);
    });
  useEffect(() => {
    if (page === "Explore" && p) search();
  }, [page, p]);
  if (p === undefined)
    return (
      <main className="loading">
        <Brand />
      </main>
    );
  if (!p) return <Login done={load} />;
  const preview = messages.at(-1)?.action;
  const nav = [
    ["Genie", MessageCircle],
    ["Explore", Utensils],
    ["Orders", NotebookText],
    ["Profile", UserRound],
  ] as const;
  return (
    <>
      <header>
        <Brand />
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "selected" : ""}
              onClick={() => {
                go(name);
                open(false);
                err("");
              }}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
        </nav>
        <button className="location" onClick={() => go("Profile")}>
          <MapPin size={16} />
          {p.city}
          <ChevronDown size={14} />
        </button>
        <button className="mobilecart" onClick={() => open(!drawer)}>
          <ShoppingBag size={19} />
          {cart?.items.length}
        </button>
        <button
          title="Sign out"
          aria-label="Sign out"
          onClick={() =>
            act(async () => {
              await api("logout", {});
              location.reload();
            })
          }
        >
          <LogOut size={18} />
        </button>
      </header>
      <main className="layout">
        <section className="content">
          {error && (
            <div role="alert">
              {error}{" "}
              <button onClick={() => err("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {page === "Genie" && (
            <>
              <div className="chat">
                {!messages.length && (
                  <>
                    <div className="hero">
                      <div>
                        <small>
                          <Sparkles size={16} /> YOUR FOOD ASSISTANT
                        </small>
                        <h1>
                          What are you
                          <br />
                          craving today?
                        </h1>
                        <p>
                          {diets[p.diet]} · {money(p.budget)} budget
                        </p>
                      </div>
                    </div>
                    <h3>Try asking Genie</h3>
                    <div className="suggestions">
                      {[
                        "Something spicy under ₹300",
                        timely(),
                        "Find me a dessert",
                        "Show me South Indian dishes",
                      ].map((x) => (
                        <button key={x} onClick={() => send(x)}>
                          {x}
                          <ArrowRight size={16} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {messages.map((m, i) => (
                  <article key={i} className={m.user ? "user" : "genie"}>
                    {!m.user && (
                      <small>
                        <Sparkles size={15} /> Genie
                      </small>
                    )}
                    {m.message}
                    {!!m.tools?.length && (
                      <details>
                        <summary>{m.tools.length} tool calls</summary>
                        {m.tools.join(" → ")}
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
                    {m.order && (
                      <>
                        <b>
                          {(
                            orders.find((o) => o.order_id === m.order?.order_id)
                              ?.status ?? m.order.status
                          ).replaceAll("_", " ")}
                        </b>
                        <Summary c={m.order} />
                      </>
                    )}
                  </article>
                ))}
                {busy && (
                  <p aria-live="polite">
                    {trace.at(-1)?.replaceAll("_", " ") || "Finding a match"}…
                  </p>
                )}
                {(preview === "preview" || preview === "confirm_again") &&
                  !busy && (
                    <div className="confirm">
                      <button onClick={() => send("No")}>Not yet</button>
                      <button className="primary" onClick={() => send("Yes")}>
                        <Check size={17} />
                        {preview === "preview"
                          ? "Yes, place order"
                          : "Yes, confirm again"}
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
                  placeholder="Tell Genie what you’d like…"
                  maxLength={800}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                />
                {Recognition && (
                  <button
                    type="button"
                    aria-label="Dictate message"
                    title="Dictate, then check and send"
                    disabled={busy || listening}
                    onClick={dictate}
                  >
                    <Mic size={17} />
                    {listening ? "…" : ""}
                  </button>
                )}
                {"speechSynthesis" in window && (
                  <button
                    type="button"
                    aria-label="Read replies aloud"
                    aria-pressed={voice}
                    onClick={() => {
                      speechSynthesis.cancel();
                      speak(!voice);
                    }}
                  >
                    {voice ? <Volume2 size={17} /> : <VolumeX size={17} />}
                  </button>
                )}
                <button disabled={!text.trim() || busy} aria-label="Send">
                  <ArrowUp size={22} />
                </button>
              </form>
              <small className="note">
                Simulated orders ·{" "}
                {mode === "offline" || mode === "fallback"
                  ? "Offline assistant · "
                  : ""}
                Allergen checks use catalog labels only.
              </small>
            </>
          )}
          {page === "Explore" && (
            <>
              <h2>Explore {p.city}</h2>
              <form
                className="filters"
                onSubmit={(e) => {
                  e.preventDefault();
                  search();
                }}
              >
                <input
                  aria-label="Dish name"
                  value={filter.query}
                  onChange={(e) =>
                    filters({ ...filter, query: e.target.value })
                  }
                  placeholder="Search for a dish"
                />
                <select
                  aria-label="Cuisine"
                  value={filter.cuisine}
                  onChange={(e) =>
                    filters({ ...filter, cuisine: e.target.value })
                  }
                >
                  <option value="">All cuisines</option>
                  {[
                    "South Indian",
                    "North Indian",
                    "Street Food",
                    "Chinese",
                    "Healthy",
                    "Biryani",
                    "Seafood",
                    "Desserts",
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {(["max_price", "max_eta", "min_rating"] as const).map(
                  (k, i) => (
                    <input
                      key={k}
                      type="number"
                      min="1"
                      step={i === 2 ? 0.1 : 1}
                      max={i === 2 ? 5 : undefined}
                      aria-label={k}
                      placeholder={["Max ₹", "Max minutes", "Min rating"][i]}
                      value={filter[k]}
                      onChange={(e) =>
                        filters({ ...filter, [k]: e.target.value })
                      }
                    />
                  ),
                )}
                <button className="primary">
                  <Search size={16} />
                  Search
                </button>
              </form>
              {hits.length === 0 && !busy && (
                <p>No matches. Try another dish or filter.</p>
              )}
              {hits.map((d) => (
                <Item
                  key={d.id}
                  d={d}
                  add={() =>
                    act(async () => {
                      cartSet(
                        (await api("add_to_cart", { dish_id: d.id })).cart,
                      );
                      open(true);
                    })
                  }
                />
              ))}
            </>
          )}
          {page === "Orders" && (
            <>
              <h2>Your orders</h2>
              {!orders.length && <p>Nothing ordered yet.</p>}
              {orders.map((o) => (
                <article key={o.order_id}>
                  <small>
                    {new Date(o.placed_at).toLocaleString("en-IN")} ·{" "}
                    {o.order_id.slice(0, 8)}
                  </small>
                  <b>{o.status.replaceAll("_", " ")}</b>
                  <Summary c={o} />
                  {["PLACED", "ACCEPTED"].includes(o.status) && (
                    <button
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
                </article>
              ))}
            </>
          )}
          {page === "Profile" && (
            <>
              <h2>Food preferences</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  act(async () => {
                    const v = await api("profile", edit, "PUT");
                    set(v);
                    update([]);
                    await refresh();
                    go("Genie");
                  });
                }}
              >
                <Settings p={edit} set={editP} />
                <p>
                  Saving clears your cart and active preview. Without
                  coordinates, ETA uses the city centre.
                </p>
                <button className="primary">Save preferences</button>
              </form>
            </>
          )}
        </section>
        <aside className={drawer ? "open" : ""}>
          <div className="top">
            <h2>
              <ShoppingBag size={23} /> Your cart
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
            <MapPin size={17} />
            {p.address || p.city + " · city centre"}
          </div>
          {cart?.items.length ? (
            <>
              {cart.items.map((d) => (
                <div key={d.id} className="line">
                  <Item d={d} />
                  <div className="counter">
                    <button
                      disabled={busy}
                      aria-label="Decrease"
                      onClick={() => editCart(d, d.quantity - 1)}
                    >
                      <Minus size={15} />
                    </button>
                    {d.quantity}
                    <button
                      disabled={busy}
                      aria-label="Increase"
                      onClick={() => editCart(d, d.quantity + 1)}
                    >
                      <Plus size={15} />
                    </button>
                    <button aria-label="Remove" onClick={() => editCart(d, 0)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
              <Invite cart={cart} />
              <div className="total">
                <span>Total</span>
                <b>{money(cart.total)}</b>
              </div>
              <p>
                <Clock size={16} /> Estimated {cart.eta_minutes} min
              </p>
              <button
                className="primary"
                onClick={() => send("Preview order")}
                disabled={busy}
              >
                Review order <ArrowRight size={17} />
              </button>
            </>
          ) : (
            <div className="empty">
              <ShoppingBag size={32} />
              <b>Your cart is empty</b>
              <p>Ask Genie or explore the menu.</p>
              <button
                onClick={() => {
                  go("Explore");
                  open(false);
                }}
              >
                Explore dishes <ArrowRight size={16} />
              </button>
            </div>
          )}
          <footer>
            <ShieldCheck size={20} />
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
      </main>
    </>
  );
}
const invitation = location.hash.slice(6);
createRoot(document.getElementById("root")!).render(
  location.hash.startsWith("#join=") ? <Guest code={invitation} /> : <App />,
);
