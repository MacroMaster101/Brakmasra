import type { CSSProperties } from "react";
import { EventDress } from "@/components/event-dress";
import type { SiteEventId } from "@/lib/site-events";

/* Photo prints around the emblem: where each rests, its tilt, and which way it flies when the screen opens. */
const PRINTS = [
  { name: "caged-freedom", x: "13%", y: "24%", tilt: "-9deg", size: 1, out: ["-40vw", "-30vh"] },
  { name: "paradise-lost", x: "86%", y: "21%", tilt: "8deg", size: 0.82, out: ["40vw", "-34vh"] },
  { name: "vigorous-archangel", x: "17%", y: "79%", tilt: "7deg", size: 0.78, out: ["-38vw", "34vh"] },
  { name: "intoxicated-medusa", x: "84%", y: "77%", tilt: "-7deg", size: 1.06, out: ["42vw", "30vh"] },
];
/* Embers drift up from the light behind the three figures. */
const EMBERS = Array.from({ length: 18 }, (_, i) => ({
  x: `${8 + ((i * 37) % 86)}%`,
  size: `${3 + (i % 3) * 2}px`,
  sway: `${((i * 29) % 90) - 45}px`,
  time: `${3.4 + ((i * 7) % 5) * 0.5}s`,
  delay: `${-((i * 0.83) % 4).toFixed(2)}s`,
}));

/** Opening screen, dressed for the running event. Hidden unless the head script in lib/splash.ts turns it on. */
export function SplashScreen({ event }: { event: SiteEventId | null }) {
  return (
    <div className="splash" aria-hidden="true">
      {["top", "bottom"].map((half) => (
        <div className={`splash-half is-${half}`} key={half}>
          <div className="splash-emblem" />
          {event === "christmas" && <div className="splash-hat" />}
          <p className="splash-name">BRAKMASRA</p>
        </div>
      ))}
      <div className="splash-embers">
        {EMBERS.map(({ x, size, sway, time, delay }) => (
          <span key={x} style={{ "--x": x, "--size": size, "--sway": sway, "--time": time, "--delay": delay } as CSSProperties} />
        ))}
      </div>
      {PRINTS.map(({ name, x, y, tilt, size, out }, i) => (
        <div className="splash-print" key={name} style={{ "--x": x, "--y": y, "--tilt": tilt, "--scale": size, "--out-x": out[0], "--out-y": out[1], "--turn": i } as CSSProperties}>
          <div className={`splash-photo is-${name}`} />
        </div>
      ))}
      <div className="splash-event"><EventDress event={event} swags={15} /></div>
      <div className="splash-cut" />
    </div>
  );
}
