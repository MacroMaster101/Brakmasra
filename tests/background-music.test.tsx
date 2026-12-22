import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { translations } from "@/lib/i18n";
import { musicPlan, musicTrack, MUSIC_TRACK, musicVolume, type SiteEventId } from "@/lib/site-events";
vi.mock("@/components/language-provider", () => ({ useLanguage: () => ({ t: translations.en, lang: "en", setLang: vi.fn() }) }));
import { BackgroundMusic } from "@/components/background-music";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("background music", () => {
  it("plays the site track normally and the event's own track during an event", () => {
    expect(musicTrack(null)).toBe("/audio/site-theme.mp3");
    expect(musicTrack("halloween")).toBe("/audio/halloween-theme.mp3");
    expect(musicTrack("christmas")).toBe("/audio/christmas-theme.mp3");
    expect(MUSIC_TRACK).toBe("/audio/site-theme.mp3");
  });

  it("ships the site and Halloween tracks as the files the owner chose", () => {
    expect(statSync(resolve(process.cwd(), "public/audio/site-theme.mp3")).size).toBe(551040);
    expect(statSync(resolve(process.cwd(), "public/audio/halloween-theme.mp3")).size).toBe(636133);
  });

  it("asks a first-time visitor and remembers the answer for the next visit", () => {
    expect(musicPlan(null)).toBe("ask");
    expect(musicPlan("on")).toBe("play");
    expect(musicPlan("off")).toBe("silent");
    const html = renderToStaticMarkup(<BackgroundMusic src="/audio/site-theme.mp3" />);
    expect(html).toContain(translations.en.musicWelcomePlay);
    expect(html).toContain(translations.en.musicWelcomeSkip);
    expect(html).not.toMatch(/<dialog[^>]* open/);
  });

  it("dresses the welcome for the running event only", () => {
    const render = (event: SiteEventId | null) => renderToStaticMarkup(<BackgroundMusic src="/audio/site-theme.mp3" event={event} />);
    expect(render("christmas")).toContain("event-string");
    expect(render("christmas")).toContain(translations.en.musicWelcomeChristmas);
    expect(render("halloween")).toContain("event-dress-bat");
    expect(render("halloween")).toContain(translations.en.musicWelcomeHalloween);
    expect(render(null)).toContain(translations.en.musicWelcomeTitle);
    expect(render(null)).not.toMatch(/event-string|event-dress-bat/);
  });

  it("keeps the visitor's volume and falls back to a quiet one", () => {
    expect(musicVolume("0.6")).toBe(0.6);
    expect(musicVolume("0")).toBe(0);
    for (const bad of [null, "", "loud", "-1", "7"]) expect(musicVolume(bad)).toBe(0.25);
  });

  it("loads nothing until needed, loops, and offers a labelled control", () => {
    const html = renderToStaticMarkup(<BackgroundMusic src="/audio/site-theme.mp3" />);
    expect(html).toContain('src="/audio/site-theme.mp3"');
    expect(html).toContain('preload="none"');
    expect(html).toContain("loop");
    expect(html).toContain(`aria-label="${translations.en.musicShow}"`);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('type="range"');
    expect(translations.si.musicPlay).not.toBe(translations.en.musicPlay);
    for (const key of ["musicPause", "musicShow", "musicHide", "musicVolume", "musicWelcomeTitle", "musicWelcomeText", "musicWelcomePlay", "musicWelcomeSkip"] as const) {
      expect(translations.si[key]).not.toBe(translations.en[key]);
    }
  });

  it("stays off staff and sign-in pages", () => {
    expect(read("components/site-frame.tsx")).toContain("!isFocusedAuthPage && !isDashboard && <BackgroundMusic src={musicTrack(activeEvent)} event={activeEvent} />");
  });

  it("serves audio without running the session proxy", () => {
    expect(read("proxy.ts")).toMatch(/\|mp3\)\$/);
  });
});
