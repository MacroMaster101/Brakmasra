"use client";

import { ChevronLeft, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLanguage } from "@/components/language-provider";
import { MUSIC_VOLUME, musicAutostarts, musicVolume } from "@/lib/site-events";

const MUSIC_PREFERENCE = "brakmasra_music";
const VOLUME_PREFERENCE = "brakmasra_music_volume";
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

/**
 * Looping site music on a button tucked into the left edge; it expands with a volume control, then collapses again.
 * Browsers block sound until a visitor interacts, so it starts on their first click or key press.
 */
export function BackgroundMusic({ src }: { src: string }) {
  const { t } = useLanguage();
  const audio = useRef<HTMLAudioElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const cancelAutostart = useRef(() => {});
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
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
    if (!musicAutostarts(readSaved(MUSIC_PREFERENCE))) return;
    const cancel = () => GESTURES.forEach((name) => window.removeEventListener(name, begin));
    function begin(event: Event) {
      // The open button handles its own click; starting here too would make that click pause it.
      if (event.target instanceof Element && event.target.closest(".music-play")) return;
      cancel();
      element?.play().catch(() => {});
    }
    cancelAutostart.current = cancel;
    GESTURES.forEach((name) => window.addEventListener(name, begin));
    element.play().then(cancel).catch(() => {});
    return cancel;
  }, [src]);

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

  const label = open ? (playing ? t.musicPause : t.musicPlay) : t.musicShow;
  const percent = Math.round(volume * 100);

  return (
    <div
      className={`music-player${open ? " is-open" : ""}${playing ? " is-playing" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) hide();
      }}
    >
      <audio ref={audio} src={src} loop preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button className="music-hide" type="button" aria-label={t.musicHide} title={t.musicHide} onClick={hide}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <button ref={mainButton} className={`music-toggle${open ? " music-play" : ""}`} type="button" aria-label={label} aria-expanded={open ? undefined : false} onClick={open ? togglePlaying : show}>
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
  );
}
