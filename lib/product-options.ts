import type { Language } from "@/lib/i18n";

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];

function sizeRank(size: string) {
  // XXL and XXXL are other ways to write 2XL and 3XL.
  const name = size.trim().toUpperCase().replace(/^(X{2,})L$/, (_, xs: string) => `${xs.length}XL`);
  const rank = SIZE_ORDER.indexOf(name);
  return rank < 0 ? SIZE_ORDER.length : rank;
}

/** Small to large. The database returns the size edited last at the end, so the order is set here. */
export function compareSizes(a: string, b: string) {
  return sizeRank(a) - sizeRank(b) || a.localeCompare(b, "en", { numeric: true });
}

/** Sizes in order, and colours within a size in a steady order. */
export function compareOptions(a: { size: string | null; color: string | null }, b: { size: string | null; color: string | null }) {
  return compareSizes(a.size ?? "", b.size ?? "") || (a.color ?? "").localeCompare(b.color ?? "", "en");
}

export function optionKey(size: string, color: string) {
  return `${size}|${color}`;
}

const SINHALA_COLORS: Record<string, string> = {
  black: "කළු",
  white: "සුදු",
  "washed black": "සේදූ කළු",
  grey: "අළු",
  gray: "අළු",
  navy: "තද නිල්",
  brown: "දුඹුරු",
  green: "කොළ",
  red: "රතු",
  beige: "බේජ්",
};

/** The colour name to show. Orders keep the stored English name. */
export function colorLabel(color: string, lang: Language) {
  return (lang === "si" && SINHALA_COLORS[color.trim().toLowerCase()]) || color;
}
