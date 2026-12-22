import { AuthLoadingState } from "@/components/loading-states";
import { authEnabled } from "@/lib/features";

export default function Loading() {
  return authEnabled ? <AuthLoadingState compact fields={2} /> : <AuthLoadingState compact fields={0} />;
}
