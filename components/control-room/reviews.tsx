"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Star } from "lucide-react";

import type { ControlRoomActionState } from "@/app/admin/actions";
import { deleteReviewAction, updateReviewStatusAction } from "@/app/admin/review-actions";
import { ActionStatus, EmptyState, SectionGate, SectionPanel, StatusPill } from "@/components/control-room/shared";
import { DeleteForm } from "@/components/control-room/store-shared";
import { useLanguage } from "@/components/language-provider";
import { ReviewAvatar } from "@/components/review-avatar";
import { StarRating } from "@/components/star-rating";
import type { SectionData } from "@/lib/control-room-validation";
import { formatDate, type TextKey } from "@/lib/i18n";
import type { AdminReview } from "@/lib/review-store";
import { REVIEW_STATUSES, type ReviewAbout, type ReviewFilter, type ReviewStatus } from "@/lib/reviews";

export const reviewStatusLabels: Record<ReviewStatus, TextKey> = {
  pending: "crReviewWaiting",
  approved: "crReviewPublished",
  rejected: "crReviewHidden",
};
const tones: Record<ReviewStatus, string> = { pending: "pending", approved: "active", rejected: "off" };
const subjects: { value: ReviewAbout; label: TextKey }[] = [
  { value: "all", label: "crReviewsAll" },
  { value: "shop", label: "crReviewsShop" },
  { value: "items", label: "crReviewsItems" },
];
/** Keeps the other filter when one of them changes. */
function reviewsHref(status: ReviewFilter, about: ReviewAbout) {
  const query = new URLSearchParams();
  if (status !== "pending") query.set("status", status);
  if (about !== "all") query.set("about", about);
  return query.size ? `/admin/reviews?${query}` : "/admin/reviews";
}
const idleState: ControlRoomActionState = { status: "idle", message: "" };

function ReviewDecision({ review }: { review: AdminReview }) {
  const { t } = useLanguage();
  const [state, formAction, pending] = useActionState(updateReviewStatusAction, idleState);
  return (
    <form className="cr-inline-form" action={formAction}>
      <input type="hidden" name="id" value={review.id} />
      <input type="hidden" name="version" value={review.version} />
      {review.status !== "approved" && <button className="button button-primary" type="submit" name="status" value="approved" disabled={pending}>{t.crReviewPublish}</button>}
      {review.status !== "rejected" && <button className="button button-secondary" type="submit" name="status" value="rejected" disabled={pending}>{t.crReviewHide}</button>}
      <ActionStatus state={state} />
    </form>
  );
}

export function ControlRoomReviews({ filter, about, reviews, canDelete }: {
  filter: ReviewFilter;
  about: ReviewAbout;
  reviews: SectionData<AdminReview[]>;
  canDelete: boolean;
}) {
  const { t, lang } = useLanguage();
  const filters: { value: ReviewFilter; label: TextKey }[] = [
    ...REVIEW_STATUSES.map((status) => ({ value: status, label: reviewStatusLabels[status] })),
    { value: "all", label: "crFilterAll" },
  ];

  return (
    <SectionPanel page id="cr-reviews-title" title="crReviewsTitle" desc="crReviewsDesc">
      <nav className="cr-filter" aria-label={t.crReviewsAboutLabel}>
        {subjects.map(({ value, label }) => (
          <Link key={value} href={reviewsHref(filter, value)} aria-current={value === about ? "page" : undefined} scroll={false}>{t[label]}</Link>
        ))}
      </nav>
      <nav className="cr-filter" aria-label={t.crReviewsStatusLabel}>
        {filters.map(({ value, label }) => (
          <Link key={value} href={reviewsHref(value, about)} aria-current={value === filter ? "page" : undefined} scroll={false}>{t[label]}</Link>
        ))}
      </nav>
      <SectionGate data={reviews}>
        {(list) => (list.length === 0
          ? <EmptyState icon={Star} title="crReviewsEmpty" desc="crReviewsEmptyDesc" />
          : (
            <ol className="cr-messages">
              {list.map((review) => (
                <li key={review.id} className="cr-message">
                  <header className="cr-message-head">
                    <ReviewAvatar id={review.id} photo={review.photo} />
                    <div className="cr-message-from">
                      <strong>{review.name}</strong>
                      {review.product
                        ? <Link href={`/shop/${review.product.slug}`} target="_blank">{review.product.name}</Link>
                        : <span>{t.crReviewsShop}</span>}
                    </div>
                    <StatusPill tone={tones[review.status]}>{t[reviewStatusLabels[review.status]]}</StatusPill>
                  </header>
                  <dl className="cr-message-meta">
                    <div><dt>{t.reviewRating}</dt><dd><StarRating rating={review.rating} label={t.reviewStars(review.rating)} /></dd></div>
                    <div><dt>{t.crReceived}</dt><dd><time dateTime={review.version}>{formatDate(review.version, lang)}</time></dd></div>
                  </dl>
                  <p className="cr-message-text">{review.body}</p>
                  <div className="crs-message-actions">
                    <ReviewDecision key={review.version} review={review} />
                    {canDelete && <DeleteForm action={deleteReviewAction} id={review.id} confirm="crReviewDeleteConfirm" compact />}
                  </div>
                </li>
              ))}
            </ol>
          ))}
      </SectionGate>
    </SectionPanel>
  );
}
