import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { JournalArticle } from "@/components/journal-view";
import { journalPosts } from "@/data/journal";
import { getPublicContent } from "@/lib/content";
import { articleJsonLd, breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() { return journalPosts.map(({ slug }) => ({ slug })); }

export async function generateMetadata({ params }: Props) {
  const slug = (await params).slug;
  const post = (await getPublicContent()).posts.find((item) => item.slug === slug);
  if (!post) notFound();
  return pageMetadata({ title: post.copy.en.title, description: post.copy.en.excerpt, path: `/blog/${post.slug}`, images: [post.image] });
}

export default async function BlogArticlePage({ params }: Props) {
  const slug = (await params).slug;
  const post = (await getPublicContent()).posts.find((item) => item.slug === slug);
  if (!post) notFound();
  return (
    <>
      <JsonLd data={[articleJsonLd(post), breadcrumbJsonLd([{ name: "Journal", path: "/blog" }, { name: post.copy.en.title, path: `/blog/${post.slug}` }])]} />
      <JournalArticle post={post} />
    </>
  );
}
