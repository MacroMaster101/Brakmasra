"use client";

import { useState } from "react";

import { drawnAvatar, drawnAvatarFor } from "@/lib/avatar";

/** A reviewer's picture. Without one, or when it no longer loads, the review keeps one of the site's drawings. */
export function ReviewAvatar({ id, photo }: { id: string; photo: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = photo && failed !== photo ? photo : drawnAvatar(drawnAvatarFor(id));
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote photos; next/image allows no remote hosts here.
    <img className="review-avatar" src={src} alt="" width={52} height={52} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(photo)} />
  );
}
