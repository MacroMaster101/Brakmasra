import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron";
import { stripeConnection } from "@/lib/payment-settings";
import { reconcileCheckouts } from "@/lib/payments";
import { retryStorageCleanup } from "@/lib/storage-cleanup";
import { getSupabaseServerClient } from "@/lib/supabase";

async function unfinishedChanges(supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>) {
  // Control Room changes that never reported back within 15 minutes.
  const { count, error } = await supabase.from("admin_audit_logs").select("id", { count: "exact", head: true })
    .eq("outcome", "started").lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
  return error ? null : count ?? 0;
}

// Daily job scheduled in vercel.json. Clears expired rate-limit rows, retries
// file deletions, settles payments Stripe's messages missed, and counts Control
// Room changes that need a check. The result holds counts only. The database
// query itself counts as database activity, which stops a free-plan Supabase
// project from being paused after a quiet week.
export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ message: "Database is not configured." }, { status: 503 });

  // One failed job must not stop the others.
  const [pruned, files, checkouts, changesToCheck] = await Promise.all([
    Promise.resolve(supabase.rpc("prune_rate_limits")).then(({ error }) => !error, () => false),
    retryStorageCleanup(supabase).catch(() => null),
    reconcileCheckouts(supabase, stripeConnection()?.stripe ?? null).catch(() => null),
    unfinishedChanges(supabase).catch(() => null),
  ]);
  // Payments nobody could check are a failure, so the run shows as one in the job's history.
  const failed = !pruned || !files || !checkouts || checkouts.unresolved > 0 || changesToCheck === null;
  if (changesToCheck) console.error("Control Room changes need a check", { event: "audit_unfinished", count: changesToCheck });
  if (files?.waiting) console.error("Stored files are still waiting to be deleted", { event: "storage_cleanup_waiting", count: files.waiting });

  return NextResponse.json(
    { message: failed ? "Maintenance failed." : "Maintenance complete.", files, checkouts, changesToCheck },
    { status: failed ? 503 : 200 },
  );
}
