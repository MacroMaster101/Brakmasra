"use client";

import { ChevronLeft, Volume2, VolumeX } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useLanguage } from "@/components/language-provider";
import { EventDress } from "@/components/event-dress";
import { MUSIC_VOLUME, musicPlan, musicVolume, type SiteEventId } from "@/lib/site-events";

const MUSIC_PREFERENCE = "brakmasra_music";
const VOLUME_PREFERENCE = "brakmasra_music_volume";
const WELCOME_TITLE = { christmas: "musicWelcomeChristmas", halloween: "musicWelcomeHalloween" } as const;
/** Touch screens have no hover, so the open controls fold back to the disc after this long. */
const REST_AFTER = 3000;
const GESTURES = ["pointerup", "keydown"] as const;

function readSaved(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Use the current session. */
  }
}

/** Runs once the opening screen (lib/splash.ts) has cleared, or straight away when it is not showing. */
function afterSplash(run: () => void) {
  const root = document.documentElement;
  if (!root.dataset.splash) {
    run();
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (root.dataset.splash) return;
    observer.disconnect();
    run();
  });
  observer.observe(root, { attributeFilter: ["data-splash"] });
  return () => observer.disconnect();
}

/**
 * Looping site music on a button tucked into the left edge; it expands with a volume control, then collapses again.
 * A first-time visitor is asked once, after the opening screen, and the answer is remembered. Someone who said yes
 * hears it again on their next visit: browsers block sound until a visitor interacts, so it may wait for their first click.
 */
export function BackgroundMusic({ src, event = null }: { src: string; event?: SiteEventId | null }) {
  const { t } = useLanguage();
  const audio = useRef<HTMLAudioElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const welcome = useRef<HTMLDialogElement>(null);
  const welcomeId = useId();
  const cancelAutostart = useRef(() => {});
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [resting, setResting] = useState(false);
  const [volume, setVolume] = useState(MUSIC_VOLUME);
  const [adjustable, setAdjustable] = useState(true);

  // A removed audio element keeps playing, so leaving for staff or sign-in pages must pause it.
  useEffect(() => {
    const element = audio.current;
    return () => element?.pause();
  }, []);

  // Runs again when an event changes the track, because a new source stops playback.
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    element.volume = musicVolume(readSaved(VOLUME_PREFERENCE));
    const plan = musicPlan(readSaved(MUSIC_PREFERENCE));
    if (plan === "silent") return;
    if (plan === "ask") {
      return afterSplash(() => {
        // Never interrupt someone who is paying.
        if (window.location.pathname.startsWith("/checkout") || !welcome.current || welcome.current.open) return;
        welcome.current.showModal();
        welcome.current.focus();
      });
    }
    const cancel = () => GESTURES.forEach((name) => window.removeEventListener(name, begin));
    function begin(event: Event) {
      // The open button handles its own click; starting here too would make that click pause it.
      if (event.target instanceof Element && event.target.closest(".music-play")) return;
      cancel();
      element?.play().catch(() => {});
    }
    cancelAutostart.current = cancel;
    const stopWaiting = afterSplash(() => {
      GESTURES.forEach((name) => window.addEventListener(name, begin));
      element.play().then(cancel).catch(() => {});
    });
    return () => {
      stopWaiting();
      cancel();
    };
  }, [src]);

  useEffect(() => {
    if (!open || resting || !window.matchMedia("(hover: none)").matches) return;
    let timer: number;
    const rest = () => {
      // Someone using a keyboard keeps the controls they are on.
      if (!player.current?.querySelector(":focus-visible")) setResting(true);
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(rest, REST_AFTER);
    };
    const touch = (event: Event) => {
      if (!player.current?.contains(event.target as Node)) rest();
      else if (event.type === "pointerdown") window.clearTimeout(timer);
      else wait();
    };
    const events = ["pointerdown", "pointerup", "pointercancel", "focusout"] as const;
    wait();
    events.forEach((name) => window.addEventListener(name, touch));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, touch));
    };
  }, [open, resting]);

  const show = () => {
    const element = audio.current;
    if (element) {
      // iPhones ignore volume set by a page, so the slider would do nothing there.
      const saved = musicVolume(readSaved(VOLUME_PREFERENCE));
      element.volume = saved;
      setAdjustable(Math.abs(element.volume - saved) < 0.01);
      setVolume(saved);
    }
    setOpen(true);
    setResting(false);
  };
  const hide = () => {
    setOpen(false);
    mainButton.current?.focus({ preventScroll: true });
  };

  const changeVolume = (value: number) => {
    if (audio.current) audio.current.volume = value;
    setVolume(value);
    save(VOLUME_PREFERENCE, String(value));
  };

  const answer = (wanted: boolean) => {
    save(MUSIC_PREFERENCE, wanted ? "on" : "off");
    welcome.current?.close();
    if (wanted) audio.current?.play().catch(() => {});
  };

  const togglePlaying = () => {
    const element = audio.current;
    if (!element) return;
    cancelAutostart.current();
    if (playing) {
      save(MUSIC_PREFERENCE, "off");
      element.pause();
    } else {
      save(MUSIC_PREFERENCE, "on");
      if (volume === 0) changeVolume(MUSIC_VOLUME);
      element.play().catch(() => {});
    }
  };

  const ready = open && !resting;
  const label = ready ? (playing ? t.musicPause : t.musicPlay) : t.musicShow;
  const percent = Math.round(volume * 100);

  return (
    <>
    <div
      ref={player}
      className={`music-player${open ? " is-open" : ""}${resting ? " is-resting" : ""}${playing ? " is-playing" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) hide();
      }}
    >
      <audio ref={audio} src={src} loop preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button className="music-hide" type="button" aria-label={t.musicHide} onClick={hide}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <button ref={mainButton} className={`music-toggle${ready ? " music-play" : ""}`} type="button" aria-label={label} aria-expanded={ready ? undefined : false} onClick={ready ? togglePlaying : show}>
        {playing && percent > 0 ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        <span className="music-tip" aria-hidden="true">{label}</span>
      </button>
      {adjustable && (
        <div className="music-level">
          <input
            className="music-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent}
            aria-label={t.musicVolume}
            aria-valuetext={`${percent}%`}
            style={{ "--level": `${percent}%` } as CSSProperties}
            onChange={(event) => changeVolume(Number(event.target.value) / 100)}
          />
          <span className="music-percent" aria-hidden="true">{percent}%</span>
        </div>
      )}
    </div>
    <dialog
      ref={welcome}
      className="store-dialog music-welcome"
      tabIndex={-1}
      aria-labelledby={`${welcomeId}-title`}
      aria-describedby={`${welcomeId}-text`}
      onCancel={(event) => {
        event.preventDefault();
        answer(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) answer(false);
      }}
    >
      <div className="music-welcome-body">
        <div className="music-welcome-event" aria-hidden="true"><EventDress event={event} swags={4} /></div>
        <div className="music-record-stand" aria-hidden="true"><div className="music-record" /></div>
        <h2 id={`${welcomeId}-title`}>{t[event ? WELCOME_TITLE[event] : "musicWelcomeTitle"]}</h2>
        <p id={`${welcomeId}-text`}>{t.musicWelcomeText}</p>
        <div className="music-welcome-actions">
          <button className="button button-primary" type="button" onClick={() => answer(true)}>{t.musicWelcomePlay}</button>
          <button className="button button-secondary" type="button" onClick={() => answer(false)}>{t.musicWelcomeSkip}</button>
        </div>
      </div>
    </dialog>
    </>
  );
}
