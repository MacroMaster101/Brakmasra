import { notFound } from "next/navigation";
import { readCatalog } from "@/lib/store";

type Props = { children: React.ReactNode; params: Promise<{ slug: string }> };

/** Runs before the loading outline starts the response, so a missing product answers 404 and not 200. */
export default async function ProductLayout({ children, params }: Props) {
  const [{ slug }, catalog] = await Promise.all([params, readCatalog()]);
  // An unreadable catalogue is not a missing product: the page explains that itself.
  if (catalog.available && !catalog.items.some((item) => item.slug === slug)) notFound();
  return children;
}
