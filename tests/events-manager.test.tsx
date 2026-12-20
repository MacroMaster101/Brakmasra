import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { translations } from "@/lib/i18n";
vi.mock("@/app/admin/event-actions", () => ({ setActiveEventAction: vi.fn() }));
vi.mock("@/components/language-provider", () => ({ useLanguage: () => ({ t: translations.en, lang: "en", setLang: vi.fn() }) }));
import { EventsManager } from "@/components/control-room/events-manager";

const t = translations.en;
const revision = "2026-10-31T00:00:00.000Z";
const render = (active: "halloween" | null) => renderToStaticMarkup(<EventsManager setting={{ kind: "ready", data: { active, revision } }} />);

describe("Events page", () => {
  it("offers to turn Halloween on when no event runs", () => {
    const html = render(null);
    expect(html).toContain(t.crEventHalloween);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('name="event" value="halloween"');
    expect(html).toContain(`name="revision" value="${revision}"`);
    expect(html).toContain(t.crOff);
  });

  it("offers to turn Halloween off while it runs", () => {
    const html = render("halloween");
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('name="event" value=""');
    expect(html).toContain(t.crOn);
  });

  it("explains the dark-mode effect, in both languages", () => {
    expect(render(null)).toContain(t.crEventsDarkNote);
    for (const key of ["crTabEvents", "crEventsDesc", "crEventHalloween", "crEventHalloweenDesc", "crEventsDarkNote", "eventHalloweenBanner", "crAuditEventActivate", "crAuditEventDeactivate"] as const) {
      expect(translations.si[key]).not.toBe(translations.en[key]);
    }
  });

  it("shows no switch when the setting cannot be loaded", () => {
    const html = renderToStaticMarkup(<EventsManager setting={{ kind: "error" }} />);
    expect(html).not.toContain('role="switch"');
  });
});
