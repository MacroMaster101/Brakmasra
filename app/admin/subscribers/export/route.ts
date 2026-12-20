import { NextResponse } from "next/server";

import { controlRoomLimit, viewerWith } from "@/app/admin/action-helpers";
import { authDemoMode } from "@/lib/features";
import { csvCell } from "@/lib/store-admin-validation";
import { getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function notFound() {
  return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

/**
 * Downloads subscribers as CSV for Owner and Web Dev: confirmed ones, or with
 * `?list=all` the full waitlist record. Everyone else gets a plain 404.
 */
export async function GET(request: Request) {
  const viewer = await viewerWith("manage_newsletter");
  if (!viewer || authDemoMode) return notFound();

  const attempt = await controlRoomLimit("subscriber-export", 10, 60 * 60_000, viewer.id);
  if (!attempt.allowed) return new NextResponse("Too many exports. Try again later.", { status: 429 });

  const supabase = getSupabaseServerClient();
  if (!supabase) return new NextResponse("Control Room data is not connected yet.", { status: 503 });

  // Only confirmed addresses may be mailed, so that is what a plain download gives.
  const list = new URL(request.url).searchParams.get("list") === "all" ? "all" : "confirmed";
  const rows: string[] = ["email,status,consented_at,source"];
  try {
    // One read of the whole list, recorded in the activity log in the same step.
    const { data, error } = await supabase.rpc("admin_export_subscribers", {
      p_actor_id: viewer.id,
      p_actor_email: viewer.email,
      p_list: list,
    });
    if (error || !Array.isArray(data?.rows) || data.rows.length !== data.count) throw new Error("incomplete");
    for (const row of data.rows as unknown[][]) rows.push(row.map((value) => csvCell(String(value ?? ""))).join(","));
  } catch {
    return new NextResponse("The export could not be created. Please try again.", { status: 500 });
  }

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${rows.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="brakmasra-${list === "all" ? "waitlist" : "confirmed-subscribers"}-${date}.csv"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(rows.length - 1),
      "X-Robots-Tag": "noindex",
    },
  });
}
