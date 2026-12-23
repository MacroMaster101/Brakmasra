import { Star } from "lucide-react";

import { RATINGS } from "@/lib/reviews";

/** Five stars, filled to the nearest whole star. `label` is what screen readers hear. */
export function StarRating({ rating, label }: { rating: number; label: string }) {
  return (
    <span className="star-rating" role="img" aria-label={label}>
      {RATINGS.map((star) => <Star key={star} aria-hidden="true" className={star <= Math.round(rating) ? "is-on" : undefined} />)}
    </span>
  );
}
