import type { Metadata } from "next";

import { loadSection, noIndex, requireControlRoom } from "@/app/admin/access";
import { ControlRoomReviews } from "@/components/control-room/reviews";
import { listReviews } from "@/lib/review-store";
import { parseReviewAbout, parseReviewFilter } from "@/lib/reviews";
import { can } from "@/lib/roles";

export const metadata: Metadata = { title: "Reviews", robots: noIndex };
export const dynamic = "force-dynamic";

export default async function ControlRoomReviewsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireControlRoom("moderate_reviews", "/admin/reviews");
  const query = await searchParams;
  const filter = parseReviewFilter(query.status);
  const about = parseReviewAbout(query.about);
  const reviews = await loadSection(() => listReviews(filter, about));

  return <ControlRoomReviews filter={filter} about={about} reviews={reviews} canDelete={can(viewer.role, "manage_reviews")} />;
}
