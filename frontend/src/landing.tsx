import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Store,
  Terminal,
} from "lucide-react";

const Embers = lazy(() => import("./embers"));

export function Landing({
  brand,
  city,
  cityName,
  cities,
  selectCity,
  browse,
  signIn,
  tryGenie,
  busy,
  error,
}: {
  brand: React.ReactNode;
  city: React.ReactNode;
  cityName: string;
  cities: string[];
  selectCity: (city: string) => void;
  browse: () => void;
  signIn: () => void;
  tryGenie: () => void;
  busy: boolean;
  error: string;
}) {
  const [animate, setAnimate] = useState(false);
  const [scrollP, setScrollP] = useState(0);
  const [scene, setScene] = useState(0);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAnimate(!motion.matches);
    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      rootRef.current?.style.setProperty("--scroll", p.toFixed(4));
      setScrollP(p);
      setScene(p < 0.32 ? 0 : p < 0.68 ? 1 : 2);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const heroZoom = animate ? 1 + Math.min(scrollP, 0.4) * 0.14 : 1;
  const heroTurn = animate ? scrollP * 18 : 0;

  return (
    <main ref={rootRef} className="landing">
      <header className="landing-mast">
        <div className="landing-mast-inner">
          {brand}
          <div className="landing-mast-actions">
            {city}
            <button className="mast-link" onClick={browse}>
              Restaurants
            </button>
            <button className="mast-signin" onClick={signIn}>
              Sign in <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <section id="scene-open" className="landing-hero" aria-label="Twiggy Genie introduction">
        {animate && (
          <Suspense fallback={null}>
            <Embers scrollProgress={scrollP} />
          </Suspense>
        )}
        <div className="hero-spotlight" aria-hidden="true" />
        <div className="landing-hero-grid">
          <div className="landing-copy">
            <div className="eyebrow">
              <Sparkles size={14} aria-hidden="true" /> AI food concierge · Remote MCP
            </div>
            <h1>
              What are
              <br />
              you <em>craving?</em>
            </h1>
            <p>
              Browse every restaurant and full menu across six cities, or tell Genie your budget,
              diet and delivery time. Confirm every order before it places.
            </p>
            <div className="landing-actions">
              <button className="landing-cta" onClick={browse}>
                Browse restaurants <ArrowRight size={18} aria-hidden="true" />
              </button>
              <button className="landing-secondary" disabled={busy} onClick={tryGenie}>
                <Sparkles size={16} aria-hidden="true" />
                {busy ? "Opening…" : "Try Genie"}
              </button>
            </div>
            {error && <p className="landing-error" role="alert">{error}</p>}
            <div className="hero-cities" aria-label="Quick city selection">
              {cities.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={c === cityName ? "city-pill active" : "city-pill"}
                  onClick={() => {
                    selectCity(c);
                    browse();
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div
            className="hero-stage"
            onPointerMove={(event) => {
              if (!animate || event.pointerType !== "mouse") return;
              const stage = event.currentTarget;
              const bounds = stage.getBoundingClientRect();
              const x = (event.clientX - bounds.left) / bounds.width - 0.5;
              const y = (event.clientY - bounds.top) / bounds.height - 0.5;
              stage.style.setProperty("--turn", (x * 16).toFixed(2) + "deg");
              stage.style.setProperty("--tilt", (y * -14).toFixed(2) + "deg");
            }}
            onPointerLeave={(event) => {
              event.currentTarget.style.removeProperty("--turn");
              event.currentTarget.style.removeProperty("--tilt");
            }}
          >
            <div className="orbit-ring orbit-outer" aria-hidden="true" />
            <div className="orbit-ring orbit-inner" aria-hidden="true" />
            <div
              className="hero-food"
              style={{
                transform: `scale(${heroZoom.toFixed(3)}) rotateX(calc(16deg + var(--tilt, 0deg))) rotateY(calc(-10deg + ${heroTurn.toFixed(2)}deg + var(--turn, 0deg)))`,
              }}
            >
              <div className="plate-shadow" aria-hidden="true" />
              <div className="plate-base" aria-hidden="true" />
              <div className="plate-rim" aria-hidden="true" />
              <div className="plate-collar" aria-hidden="true" />
              <div className="plate-surface" role="img" aria-label="Original artwork of a saffron paneer biryani in a blackened brass bowl" />
              <div className="plate-sheen" aria-hidden="true" />
            </div>

            <div className="hero-float-card">
              <span className="float-eyebrow">EXAMPLE · BENGALURU · D2114</span>
              <strong>Mysore Masala Dosa</strong>
              <small>Regular · Sweet Corner 85 · Veg · Spice 4/5</small>
              <div className="float-meta">
                <b>₹272</b>
                <span>
                  <Clock size={13} aria-hidden="true" /> City est. 17 min
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="scene-rail" aria-hidden="true">
          <span className={scene === 0 ? "active" : ""}>01 Open</span>
          <span className={scene === 1 ? "active" : ""}>02 Discover</span>
          <span className={scene === 2 ? "active" : ""}>03 Review</span>
        </div>
      </section>

      <section id="scene-discover" className="landing-story">
        <div className="story-visual">
          <div
            className="ingredient-frame"
            style={{
              transform: animate
                ? `translateY(${((0.5 - scrollP) * 28).toFixed(1)}px)`
                : "none",
            }}
          >
            <img
              src="/ember-ingredients.webp"
              alt="Original still life of basmati rice, mint, saffron, cardamom, star anise, dried red chillies and sliced onion"
              loading="lazy"
            />
            <div className="story-badge">
              <span>120 restaurants</span>
              <span>3,000 dishes</span>
              <span>6 cities</span>
            </div>
          </div>
        </div>

        <div className="story-panel">
          <span className="section-kicker">02 / DISCOVER SAFELY</span>
          <h2>Say what you feel like. Genie checks the rules.</h2>
          <p>
            Dietary preferences, allergens, delivery ETA and budgets are enforced in code against
            the official catalog before any dish enters your cart.
          </p>

          <div className="demo-pipeline" aria-label="Illustrative Genie ordering example">
            <div className="demo-user-msg">
              “Something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.”
            </div>
            <div className="demo-trace">
              <span>
                <Terminal size={13} aria-hidden="true" /> search_restaurants
              </span>
              <span className="demo-ok">
                <CheckCircle2 size={13} aria-hidden="true" /> 5 safe matches
              </span>
            </div>
            <div className="demo-result-card">
              <div>
                <span className="float-eyebrow">ILLUSTRATIVE EXAMPLE · D2114</span>
                <strong>Mysore Masala Dosa (Regular)</strong>
                <small>Sweet Corner 85 · South Indian · Vegetarian · No listed allergens</small>
              </div>
              <div className="demo-price">
                <b>₹272</b>
                <small>Spice 4/5 · City est. 17 min</small>
              </div>
            </div>
          </div>

          <div className="landing-actions">
            <button className="landing-cta" disabled={busy} onClick={tryGenie}>
              Try this in Genie <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button className="landing-secondary" onClick={browse}>
              Explore {cityName} menus
            </button>
          </div>
        </div>
      </section>

      <section id="scene-review" className="landing-review-band">
        <div className="landing-review-inner">
          <div className="review-copy">
            <span className="section-kicker dark">03 / REVIEW &amp; CONFIRM</span>
            <h2>Every order waits for your explicit yes.</h2>
            <p>
              Whether you browse menus, chat with Genie, or connect Claude, Cursor or MCP Inspector
              to <code>/mcp</code>, checkout runs through the exact same PostgreSQL confirmation
              rules.
            </p>
            <div className="pillar-grid">
              <div className="pillar">
                <ShieldCheck size={20} aria-hidden="true" />
                <div>
                  <strong>Guardrails in code</strong>
                  <small>
                    Allergens, diets, closed restaurants and full-cart budgets reject unsafe writes
                    even on direct MCP calls.
                  </small>
                </div>
              </div>
              <div className="pillar">
                <Lock size={20} aria-hidden="true" />
                <div>
                  <strong>Single-use confirmation ID</strong>
                  <small>
                    Bound to your user, cart revision and exact snapshot for 5 minutes. Orders
                    above ₹2,000 require a second yes.
                  </small>
                </div>
              </div>
              <div className="pillar">
                <Radio size={20} aria-hidden="true" />
                <div>
                  <strong>Live order tracking</strong>
                  <small>
                    Server-sent events push PLACED → ACCEPTED → PREPARING → OUT FOR DELIVERY →
                    DELIVERED in real time.
                  </small>
                </div>
              </div>
            </div>
          </div>

          <div className="review-preview-card" aria-label="Illustrative checkout review">
            <div className="review-card-top">
              <span>EXAMPLE REVIEW</span>
              <span className="review-chip">5-min lock</span>
            </div>
            <h3>Review your order</h3>
            <div className="review-line">
              <span>1 × Mysore Masala Dosa (Regular)</span>
              <b>₹272</b>
            </div>
            <div className="review-line muted">
              <span>Sweet Corner 85 · Bengaluru (city estimate)</span>
              <span>17 min</span>
            </div>
            <div className="review-total">
              <span>Total</span>
              <b>₹272</b>
            </div>
            <div className="review-note">
              <ShieldCheck size={15} aria-hidden="true" />
              Orders above ₹2,000 pause for a separate second confirmation.
            </div>
            <button className="review-cta" disabled={busy} onClick={tryGenie}>
              {busy ? "Opening demo…" : "Open real ordering demo · Try Genie"}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button className="review-link" onClick={browse}>
              <Store size={15} aria-hidden="true" /> Browse all 120 restaurants without signing in
            </button>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div>
            <strong>Twiggy Genie</strong>
            <span>Simulated ordering · Official 6-city catalog · No real payments</span>
          </div>
          <div className="landing-footer-links">
            <button onClick={browse}>Explore all menus</button>
            <button onClick={signIn}>Account sign in</button>
            <button disabled={busy} onClick={tryGenie}>Open demo</button>
          </div>
        </div>
      </footer>
    </main>
  );
}
