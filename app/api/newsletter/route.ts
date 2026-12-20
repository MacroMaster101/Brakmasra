import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { clientLimit, readJsonBody, requestKey, sameOrigin } from "@/lib/request";
import { getSupabaseServerClient } from "@/lib/supabase";

const schema = z.object({ email: z.email().max(254), consent: z.literal("true"), company: z.string().max(0).optional() });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "Invalid request origin." }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 4096) return NextResponse.json({ message: "Request too large." }, { status: 413 });
  if (!(await rateLimit(requestKey(request, "newsletter"), clientLimit(request.headers, 3), 10 * 60_000)).allowed) return NextResponse.json({ message: "Too many attempts. Please try later." }, { status: 429 });
  const parsed = schema.safeParse(await readJsonBody(request, 4096));
  if (!parsed.success) return NextResponse.json({ message: "Enter a valid email and confirm consent." }, { status: 400 });
  const supabase = getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ message: "Newsletter signup is not configured yet." }, { status: 503 });

  const { error } = await supabase.from("newsletter_subscribers").insert({
    email: parsed.data.email.toLowerCase(),
    consented_at: new Date().toISOString(),
    source: "website",
    status: "pending",
  });

  // An address already on the list gets exactly the same answer as a new one.
  if (error && error.code !== "23505") return NextResponse.json({ message: "Signup could not be saved. Please try again later." }, { status: 503 });
  return NextResponse.json({ message: "Thanks. If this address can be added, it is on the drop-alert waitlist." });
}
