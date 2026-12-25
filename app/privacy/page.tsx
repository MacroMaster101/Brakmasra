import { LegalView } from "@/components/legal-view";
import { localizedMetadata } from "@/lib/page-seo";

export const generateMetadata = () => localizedMetadata({
  title: "Privacy Policy",
  description: "What BRAKMASRA collects when you use the site, why, and the choices you have.",
  path: "/privacy",
}, { title: "රහස්‍යතා ප්‍රතිපත්තිය", description: "ඔබ වෙබ් අඩවිය භාවිත කරන විට BRAKMASRA රැස් කරන දේ, ඒ ඇයි, සහ ඔබට ඇති තේරීම්." });

export default function PrivacyPage() {
  return <LegalView document="privacy" />;
}
