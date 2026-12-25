import { LegalView } from "@/components/legal-view";
import { localizedMetadata } from "@/lib/page-seo";

export const generateMetadata = () => localizedMetadata({
  title: "Terms of Service",
  description: "The rules for using the BRAKMASRA website and member accounts.",
  path: "/terms",
}, { title: "සේවා කොන්දේසි", description: "BRAKMASRA වෙබ් අඩවිය සහ සාමාජික ගිණුම් භාවිත කිරීමේ නීති." });

export default function TermsPage() {
  return <LegalView document="terms" />;
}
