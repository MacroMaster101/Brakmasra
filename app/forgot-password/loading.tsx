import { AuthLoadingState } from "@/components/loading-states";
import { authEnabled } from "@/lib/features";

export default function Loading() {
  return authEnabled ? <AuthLoadingState fields={1} /> : <AuthLoadingState fields={0} />;
}
