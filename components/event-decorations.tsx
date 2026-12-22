"use client";

import { useEffect, useRef } from "react";
import { BAT_PATH } from "@/components/event-dress";
import type { SiteEventId } from "@/lib/site-events";

const SNOWFLAKES = Array.from({ length: 18 }, (_, flake) => flake);

/** Snow, plus a small burst of stars wherever a visitor presses a button. */
function ChristmasDecorations() {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const burst = (event: PointerEvent) => {
      if (!layer.current || !(event.target instanceof Element) || !event.target.closest(".button, .icon-button, .product-photo-link")) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      for (let index = 0; index < 10; index += 1) {
        const star = document.createElement("span");
        star.className = "event-star";
        star.style.left = `${event.clientX}px`;
        star.style.top = `${event.clientY}px`;
        layer.current.append(star);
        const turn = (index / 10) * Math.PI * 2;
        const reach = 34 + Math.random() * 34;
        star.animate(
          [
            { transform: "translate(-50%, -50%) scale(0.2)", opacity: 1 },
            { transform: `translate(calc(-50% + ${Math.cos(turn) * reach}px), calc(-50% + ${Math.sin(turn) * reach}px)) scale(1) rotate(90deg)`, opacity: 1, offset: 0.55 },
            { transform: `translate(calc(-50% + ${Math.cos(turn) * reach * 1.2}px), calc(-50% + ${Math.sin(turn) * reach + 26}px)) scale(0) rotate(160deg)`, opacity: 0 },
          ],
          { duration: 700, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        ).finished.catch(() => {}).finally(() => star.remove());
      }
    };
    // Tilt the photo under the pointer, and drift the hero scene behind its models.
    let tilted: HTMLElement | null = null;
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
      const photo = event.target.closest<HTMLElement>(".product-card-image");
      if (tilted && tilted !== photo) ["--tilt-x", "--tilt-y"].forEach((name) => tilted?.style.removeProperty(name));
      tilted = photo;
      if (photo) {
        const box = photo.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        photo.style.setProperty("--tilt-x", `${(0.5 - y) * 9}deg`);
        photo.style.setProperty("--tilt-y", `${(x - 0.5) * 11}deg`);
        photo.style.setProperty("--light-x", `${x * 100}%`);
        photo.style.setProperty("--light-y", `${y * 100}%`);
        return;
      }
      const hero = event.target.closest<HTMLElement>(".campaign-hero");
      hero?.style.setProperty("--drift-x", (event.clientX / window.innerWidth - 0.5).toFixed(3));
      hero?.style.setProperty("--drift-y", (event.clientY / window.innerHeight - 0.5).toFixed(3));
    };
    window.addEventListener("pointerdown", burst, { passive: true });
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", burst);
      window.removeEventListener("pointermove", follow);
    };
  }, []);
  return (
    <div className="event-decorations" data-event-decorations="christmas" aria-hidden="true" ref={layer}>
      {[0, 1, 2, 3].map((glint) => <i className="event-glint" key={glint} />)}
      <b className="event-comet" />
      {SNOWFLAKES.map((flake) => <span className="event-snow" key={flake} />)}
    </div>
  );
}

/** Purely visual, so it is hidden from screen readers and never takes a click. */
export function EventDecorations({ event }: { event: SiteEventId }) {
  if (event === "christmas") {
    return <ChristmasDecorations />;
  }
  return (
    <div className="event-decorations" data-event-decorations={event} aria-hidden="true">
      <div className="event-moon" />
      <div className="event-fog" />
      {[0, 1, 2].map((bat) => (
        <svg className="event-bat" key={bat} viewBox="0 0 64 28"><path d={BAT_PATH} /></svg>
      ))}
    </div>
  );
}
