"use client";

import { useEffect } from "react";
import { isSamePageLink, parseScrollPosition, scrollStorageKey } from "@/lib/scroll-position";

/** Restore reloads, and open links to a section, after streamed content is ready; leave other route and history scrolling to Next/browser. */
export function ScrollRestoration() {
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "auto";
    const key = () => scrollStorageKey(location.pathname, location.search);
    let target: number | null = null;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === "reload") {
      try { target = parseScrollPosition(sessionStorage.getItem(key())); } catch { /* Native restoration still works. */ }
    }

    // A link such as /#reviews: the browser looks for the section before it has streamed in, and gives up.
    let section = "";
    if (navigation?.type === "navigate") {
      try { section = decodeURIComponent(location.hash.slice(1)); } catch { /* Not a section on this page. */ }
    }

    let restoring = target !== null || section !== "";
    let saveFrame = 0;
    let restoreFrame = 0;
    let resizeObserver: ResizeObserver | undefined;
    let mutationObserver: MutationObserver | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const persist = () => {
      if (restoring) return;
      try { sessionStorage.setItem(key(), String(window.scrollY)); } catch { /* Storage is optional. */ }
    };
    const stopRestoring = () => {
      restoring = false;
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      cancelAnimationFrame(restoreFrame);
      clearTimeout(deadline);
      window.removeEventListener("load", scheduleRestore);
      window.removeEventListener("wheel", stopRestoring);
      window.removeEventListener("touchstart", stopRestoring);
      window.removeEventListener("pointerdown", stopRestoring);
      window.removeEventListener("keydown", stopRestoring);
    };
    const restore = () => {
      if (!restoring) return;
      if (document.querySelector('main [aria-busy="true"]')) return;
      if (target === null) {
        const element = document.getElementById(section);
        element?.scrollIntoView({ behavior: "instant" });
        if (element && document.readyState === "complete") stopRestoring();
        return;
      }
      if (document.documentElement.scrollHeight - innerHeight < target) return;
      window.scrollTo({ top: target, behavior: "instant" });
      if (document.readyState === "complete") stopRestoring();
    };
    function scheduleRestore() {
      cancelAnimationFrame(restoreFrame);
      restoreFrame = requestAnimationFrame(restore);
    }
    if (restoring) {
      resizeObserver = new ResizeObserver(scheduleRestore);
      resizeObserver.observe(document.body);
      mutationObserver = new MutationObserver(scheduleRestore);
      mutationObserver.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
      window.addEventListener("load", scheduleRestore);
      window.addEventListener("wheel", stopRestoring, { passive: true });
      window.addEventListener("touchstart", stopRestoring, { passive: true });
      window.addEventListener("pointerdown", stopRestoring, { passive: true });
      window.addEventListener("keydown", stopRestoring);
      deadline = setTimeout(() => {
        if (restoring && target !== null) window.scrollTo({ top: target, behavior: "instant" });
        stopRestoring();
      }, 5000);
      scheduleRestore();
    }
    const onScroll = () => {
      cancelAnimationFrame(saveFrame);
      saveFrame = requestAnimationFrame(persist);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") persist(); };
    // Next.js does not scroll for a link to the page already open, such as the logo on the home page.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      if (!isSamePageLink(link.href, location.href)) return;
      stopRestoring();
      // After the phone menu has closed. Instant, because the page refresh behind the link cuts a smooth scroll short.
      setTimeout(() => window.scrollTo({ top: 0, behavior: "instant" }), 0);
    };
    document.addEventListener("click", onClick);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      persist();
      stopRestoring();
      cancelAnimationFrame(saveFrame);
      document.removeEventListener("click", onClick);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onVisibility);
      window.history.scrollRestoration = previous;
    };
  }, []);
  return null;
}
