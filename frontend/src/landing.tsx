import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight, Clock, ShieldCheck, Sparkles } from "lucide-react";

const Embers = lazy(() => import("./embers"));

export function Landing({ brand, city, browse, signIn, tryGenie, busy, error }: {
  brand: React.ReactNode;
  city: React.ReactNode;
  browse: () => void;
  signIn: () => void;
  tryGenie: () => void;
  busy: boolean;
  error: string;
}) {
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAnimate(!motion.matches);
    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, []);
  return (
    <main className="landing">
      <div className="landing-mast">
        {brand}
        <div>{city}<button onClick={signIn}>Sign in <ArrowRight size={16} /></button></div>
      </div>
      <section className="landing-hero">
        <div className="landing-copy">
          <h1>What are you <em>craving?</em></h1>
          <p>Find dinner by city, or tell Genie what sounds good. It works with your budget, diet and delivery time.</p>
          <div className="landing-actions">
            <button className="landing-cta" onClick={browse}>Browse restaurants <ArrowRight size={18} /></button>
            <button className="landing-secondary" disabled={busy} onClick={tryGenie}>
              <Sparkles size={17} /> {busy ? "Opening…" : "Try Genie"}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="hero-stage" aria-hidden="true" onPointerMove={(event) => {
          if (!animate || event.pointerType !== "mouse") return;
          const stage = event.currentTarget;
          const bounds = stage.getBoundingClientRect();
          stage.style.setProperty("--turn", ((event.clientX - bounds.left) / bounds.width - 0.5) * 12 + "deg");
          stage.style.setProperty("--tilt", ((event.clientY - bounds.top) / bounds.height - 0.5) * -10 + "deg");
        }} onPointerLeave={(event) => {
          event.currentTarget.style.removeProperty("--turn");
          event.currentTarget.style.removeProperty("--tilt");
        }}>
          <div className="hero-food">
            <div className="plate-base" />
            <div className="plate-rim" />
            <div className="plate-surface" />
          </div>
          {animate && <Suspense><Embers /></Suspense>}
        </div>
      </section>
      <section className="landing-story">
        <div className="ingredient-shot" aria-hidden="true" />
        <div>
          <h2>Dinner on your terms.</h2>
          <p>Explore 120 restaurants across six cities. See the full menu, including spice levels, prices and listed allergens.</p>
          <button className="landing-secondary" onClick={browse}>Explore the menus <ArrowRight size={18} /></button>
        </div>
      </section>
      <section className="landing-order">
        <div>
          <h2>Ask for what you want.</h2>
          <p>Genie can compare dishes, change quantities and show your cart before you decide.</p>
          <button className="landing-cta" disabled={busy} onClick={tryGenie}>Try Genie <ArrowRight size={18} /></button>
        </div>
        <div className="landing-example">
          <p>“Something vegetarian and spicy, under ₹300.”</p>
          <span><Clock size={16} /> See the estimated delivery time</span>
          <span><ShieldCheck size={16} /> Review your cart before ordering</span>
        </div>
      </section>
      <div className="landing-footer">Twiggy Genie · Simulated orders</div>
    </main>
  );
}
