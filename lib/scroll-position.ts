/** Query variants such as saved pieces and colour filters have independent positions. */
export function scrollStorageKey(pathname: string, search = "") {
  return `brakmasra_scroll_${pathname}${search}`;
}

/* Runs in the page head. A refresh part-way down moves the page before the header is ready to notice,
   so this marks the page as scrolled until header.tsx takes over with data-scrolled. */
export const headerScrollScript = `addEventListener('scroll',function(){document.documentElement.toggleAttribute('data-past-top',scrollY>36)},{passive:true});`;

export function parseScrollPosition(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const position = Number(value);
  return Number.isFinite(position) && position >= 0 ? position : null;
}
