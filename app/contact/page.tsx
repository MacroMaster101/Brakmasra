import { ContactView } from "@/components/contact-view";
import { localizedMetadata } from "@/lib/page-seo";

export const generateMetadata = () => localizedMetadata({
  title: "Contact",
  description: "Contact BRAKMASRA about orders, general questions, or business inquiries.",
  path: "/contact",
}, { title: "සම්බන්ධ වන්න", description: "ඇණවුම්, සාමාන්‍ය ප්‍රශ්න හෝ ව්‍යාපාරික විමසීම් සඳහා BRAKMASRA අමතන්න." });

export default function ContactPage() {
  return <ContactView />;
}
