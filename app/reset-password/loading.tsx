import { AuthLoadingState } from "@/components/loading-states";
import { authEnabled } from "@/lib/features";

export default function Loading() {
  return authEnabled ? <AuthLoadingState titleKey="resetTitle" descriptionKey="resetDesc" fields={2} /> : <AuthLoadingState fields={0} />;
}
