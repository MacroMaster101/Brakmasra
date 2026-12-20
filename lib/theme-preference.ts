// The head script in app/layout.tsx applies these same rules before the first paint.

export function resolveTheme(darkOnly: boolean, saved: string | null, systemDark: boolean): "light" | "dark" {
  if (darkOnly) return "dark";
  return saved === "light" || saved === "dark" ? saved : systemDark ? "dark" : "light";
}

/** Events only change what is shown, so a visitor's saved choice returns when one ends. */
export function applyThemePreference() {
  const root = document.documentElement;
  try {
    root.dataset.theme = resolveTheme(
      root.dataset.eventTheme === "dark",
      localStorage.getItem("brakmasra_theme"),
      window.matchMedia("(prefers-color-scheme: dark)").matches,
    );
  } catch {
    /* System preference still works through CSS. */
  }
  window.dispatchEvent(new Event("brakmasra-theme"));
}
