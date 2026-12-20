import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { translations } from "@/lib/i18n";
import { musicAutostarts, musicTrack, MUSIC_TRACK, musicVolume } from "@/lib/site-events";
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

  it("starts by default but stays silent once a visitor has muted it", () => {
    expect(musicAutostarts(null)).toBe(true);
    expect(musicAutostarts("on")).toBe(true);
    expect(musicAutostarts("off")).toBe(false);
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
    for (const key of ["musicPause", "musicShow", "musicHide", "musicVolume"] as const) {
      expect(translations.si[key]).not.toBe(translations.en[key]);
    }
  });

  it("stays off staff and sign-in pages", () => {
    expect(read("components/site-frame.tsx")).toContain("!isFocusedAuthPage && !isDashboard && <BackgroundMusic src={musicTrack(activeEvent)} />");
  });

  it("serves audio without running the session proxy", () => {
    expect(read("proxy.ts")).toMatch(/\|mp3\)\$/);
  });
});
