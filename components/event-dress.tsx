import type { CSSProperties } from "react";
import type { SiteEventId } from "@/lib/site-events";

export const BAT_PATH = "M32 8 30 4 29 9C25 8 21 5 14 1 15 6 12 9 8 9 8 12 5 14 0 14 7 16 11 20 13 25 16 21 19 20 22 22 23 19 26 18 29 19 30 22 31 24 32 27 33 24 34 22 35 19 38 18 41 19 42 22 45 20 48 21 51 25 53 20 57 16 64 14 59 14 56 12 56 9 52 9 49 6 50 1 43 5 39 8 35 9L34 4Z";

const SWAG = 240;
const BULBS = [{ x: 0, y: 6 }, { x: 48, y: 28 }, { x: 96, y: 38 }, { x: 144, y: 38 }, { x: 192, y: 28 }];

/** A string of bulbs along the top edge, centred, as many swags as the space can need. */
function StringLights({ swags }: { swags: number }) {
  return (
    <svg className="event-string" width={SWAG * swags} height="76" viewBox={`0 0 ${SWAG * swags} 76`}>
      {Array.from({ length: swags }, (_, swag) => (
        <g key={swag} transform={`translate(${swag * SWAG} 0)`}>
          <path className="event-cord" d={`M0 4Q${SWAG / 2} 70 ${SWAG} 4`} />
          {BULBS.map(({ x, y }, bulb) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path className="event-cap" d="M-3 0h6v6h-6z" />
              <path className="event-bulb" style={{ "--blink": `${((swag * 5 + bulb) % 4) * -0.6}s` } as CSSProperties} d="M-4 6C-9 13-6 21 0 26 6 21 9 13 4 6Z" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}

/** What an event adds to the opening screen and the music welcome. No event, nothing added. */
export function EventDress({ event, swags }: { event: SiteEventId | null; swags: number }) {
  if (event === "christmas") return <StringLights swags={swags} />;
  if (event === "halloween") {
    return (
      <>
        {[0, 1, 2, 3].map((bat) => (
          <svg className="event-dress-bat" key={bat} viewBox="0 0 64 28"><path d={BAT_PATH} /></svg>
        ))}
      </>
    );
  }
  return null;
}
