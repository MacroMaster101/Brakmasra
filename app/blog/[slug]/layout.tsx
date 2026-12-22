import { notFound } from "next/navigation";
import { getPublicContent } from "@/lib/content";

type Props = { children: React.ReactNode; params: Promise<{ slug: string }> };

/** Runs before the loading outline starts the response, so a missing post answers 404 and not 200. */
export default async function ArticleLayout({ children, params }: Props) {
  const [{ slug }, { posts }] = await Promise.all([params, getPublicContent()]);
  if (!posts.some((post) => post.slug === slug)) notFound();
  return children;
}
