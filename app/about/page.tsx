import { AboutView } from "@/components/about-view";
import { localizedMetadata } from "@/lib/page-seo";

export const generateMetadata = () => localizedMetadata({
  title: "About",
  description:
    "The story behind BRAKMASRA: paranormal investigations, psychological horror, and the official store.",
  path: "/about",
}, { title: "අප ගැන", description: "BRAKMASRA පිටුපස කතාව සහ නිල වෙළඳසැල." });

// Official YouTube channel link
const channelUrl = "https://www.youtube.com/@Brakmasra";

export default function AboutPage() {
  return <AboutView channelUrl={channelUrl} />;
}
