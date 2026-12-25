import { JournalView } from "@/components/journal-view";
import { localizedMetadata } from "@/lib/page-seo";

export const generateMetadata = () => localizedMetadata({
  title: "Journal", description: "BRAKMASRA stories on personal style, graphic artwork, and caring for your favourite tees.", path: "/blog",
  images: ["/images/about/courtyard-campaign.webp"],
}, { title: "සඟරාව", description: "පෞද්ගලික විලාසිතාව, ග්‍රැෆික් කලාව සහ ඔබේ ප්‍රියතම ටී-ෂර්ට් රැකබලා ගැනීම ගැන BRAKMASRA කතා." });

export default function BlogPage() { return <JournalView />; }
