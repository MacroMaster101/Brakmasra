"use client";

import { BadgeCheck, Star, Upload } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { startTransition, useActionState, useRef, useState, useTransition, type ChangeEvent, type CSSProperties, type FormEvent } from "react";

import { uploadAvatarAction } from "@/app/account/avatar-actions";
import { deleteOwnReviewAction, saveReviewAction, type ReviewActionState } from "@/app/shop/review-actions";
import { useLanguage } from "@/components/language-provider";
import { AvatarPicker } from "@/components/avatar-picker";
import { ReviewAvatar } from "@/components/review-avatar";
import { StarRating } from "@/components/star-rating";
import { AVATAR_TYPES, DRAWN_AVATARS, drawnAvatar, drawnAvatarFor, randomOther } from "@/lib/avatar";
import { formatDate, localizeServerMessage, type TextKey } from "@/lib/i18n";
import { ACCOUNT_PHOTO, RATINGS, REVIEW_BODY_MAX, REVIEW_BODY_MIN, REVIEW_NAME_MAX, SHOP_SUBJECT, type ItemReview, type OwnReview, type PublicReview, type ReviewStatus, type ReviewSummary } from "@/lib/reviews";
import { photoFormData, preparePhoto } from "@/lib/shrink-photo";

/** Who is looking: a visitor, or a member with the review they already wrote (null if none yet). */
export type Reviewer = { own: OwnReview | null; accountName: string; accountPhoto: string | null } | null;

const idle: ReviewActionState = { status: "idle", message: "" };
const ownStatus: Record<ReviewStatus, TextKey> = { pending: "reviewOwnPending", approved: "reviewOwnApproved", rejected: "reviewOwnRejected" };

function RatingField({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
  const { t } = useLanguage();
  return (
    <fieldset className="review-rating-field">
      <legend>{t.reviewRating}</legend>
      <div>
        {RATINGS.map((star) => (
          <label key={star} className={star <= value ? "is-on" : undefined}>
            <input type="radio" name="rating" value={star} required checked={value === star} onChange={() => onChange(star)} />
            <Star aria-hidden="true" />
            <span className="sr-only">{t.reviewStars(star)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The account's photo, one of the site's drawings, or a new upload, which becomes the account's photo. */
function AvatarField({ accountPhoto, taken, value, onChange }: { accountPhoto: string | null; taken: ReadonlySet<string | null>; value: string; onChange: (avatar: string) => void }) {
  const { t, lang } = useLanguage();
  const [error, setError] = useState("");
  const [uploading, startUpload] = useTransition();
  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    startUpload(async () => {
      const photo = await preparePhoto(file);
      if (typeof photo === "string") return setError(t[photo] as string);
      const result = await uploadAvatarAction({ status: "idle", message: "" }, photoFormData(photo));
      setError(result.status === "error" ? localizeServerMessage(result.message, lang) : "");
      if (result.status === "success") onChange(ACCOUNT_PHOTO);
    });
  };
  // Drawings other reviewers here already have are left out, so no two look alike.
  const free = DRAWN_AVATARS.filter((id) => !taken.has(drawnAvatar(id)) || value === String(id));
  const drawings = (free.length > 5 ? free : DRAWN_AVATARS).map((id) => ({ avatar: String(id), src: drawnAvatar(id), label: t.avatarDrawing(id) }));
  const chosen = value === ACCOUNT_PHOTO && accountPhoto
    ? { avatar: ACCOUNT_PHOTO, src: accountPhoto, label: t.reviewPictureAccount }
    : drawings.find((drawing) => drawing.avatar === value) ?? drawings[0];
  return (
    <fieldset className="review-field review-picture-field" aria-describedby="review-picture-hint">
      <legend>{t.reviewPicture}</legend>
      <input type="hidden" name="avatar" value={chosen.avatar} />
      <AvatarPicker label={chosen.label} disabled={uploading} onRandom={() => onChange(randomOther(drawings, chosen).avatar)}>
        <ReviewAvatar id={chosen.avatar} photo={chosen.src} />
      </AvatarPicker>
      {accountPhoto && chosen.avatar !== ACCOUNT_PHOTO && <button className="review-upload" type="button" disabled={uploading} onClick={() => onChange(ACCOUNT_PHOTO)}>{t.reviewPictureUseAccount}</button>}
      <label className="review-upload" aria-disabled={uploading}>
        <input className="sr-only" type="file" accept={AVATAR_TYPES.join(",")} onChange={upload} disabled={uploading} />
        <Upload aria-hidden="true" />{uploading ? t.accountPhotoUploading : t.reviewPictureUpload}
      </label>
      <small id="review-picture-hint">{t.reviewPictureHint}</small>
      {error && <p className="form-status is-error" role="alert">{error}</p>}
    </fieldset>
  );
}

function ReviewForm({ subject, own, accountName, accountPhoto, taken, action, pending, onCancel }: {
  subject: string;
  own: OwnReview | null;
  accountName: string;
  accountPhoto: string | null;
  taken: ReadonlySet<string | null>;
  action: (data: FormData) => void;
  pending: boolean;
  onCancel?: () => void;
}) {
  const { t } = useLanguage();
  const [rating, setRating] = useState(own?.rating ?? 0);
  const [useAccount, setUseAccount] = useState(accountName !== "" && (!own || own.name === accountName));
  const drawing = String(drawnAvatarFor(accountName || subject, taken));
  const [avatar, setAvatar] = useState(() => {
    const drawn = DRAWN_AVATARS.find((id) => drawnAvatar(id) === own?.photo);
    return drawn ? String(drawn) : accountPhoto && (own ? own.photo : accountName) ? ACCOUNT_PHOTO : drawing;
  });
  // Someone hiding their name rarely wants their face shown; they can still pick it again.
  const useOtherName = () => { setUseAccount(false); if (avatar === ACCOUNT_PHOTO) setAvatar(drawing); };
  // Submitted by hand so a refused review keeps everything the member typed.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
  return (
    <form className="review-form" action={action} onSubmit={submit}>
      <input type="hidden" name="productId" value={subject} />
      <RatingField value={rating} onChange={setRating} />
      <fieldset className="review-field review-name-field" aria-describedby="review-name-hint">
        <legend>{t.reviewName}</legend>
        {accountName && <>
          <label><input type="radio" name="nameFrom" value="account" checked={useAccount} onChange={() => setUseAccount(true)} /><span>{t.reviewNameAccount(accountName)}</span></label>
          <label><input type="radio" name="nameFrom" value="other" checked={!useAccount} onChange={useOtherName} /><span>{t.reviewNameOther}</span></label>
        </>}
        {useAccount
          ? <input key="account" type="hidden" name="name" value={accountName} />
          : <input key="other" name="name" required minLength={2} maxLength={REVIEW_NAME_MAX} defaultValue={own && own.name !== accountName ? own.name : ""} autoComplete="off" aria-label={t.reviewName} placeholder={t.reviewNamePlaceholder} />}
        <small id="review-name-hint">{t.reviewNameHint}</small>
      </fieldset>
      <AvatarField accountPhoto={accountPhoto} taken={taken} value={avatar} onChange={setAvatar} />
      <label className="review-field"><span>{t.reviewBody}</span>
        <textarea name="body" required minLength={REVIEW_BODY_MIN} maxLength={REVIEW_BODY_MAX} rows={5} defaultValue={own?.body} placeholder={subject === SHOP_SUBJECT ? t.reviewShopPlaceholder : t.reviewBodyPlaceholder} />
      </label>
      <div className="review-actions">
        <button className="button button-primary" type="submit" disabled={pending}>{pending ? t.reviewSending : t.reviewSend}</button>
        {onCancel && <button className="button button-secondary" type="button" onClick={onCancel} disabled={pending}>{t.reviewCancel}</button>}
      </div>
    </form>
  );
}

function MemberReview({ subject, own, accountName, accountPhoto, taken }: { subject: string; taken: ReadonlySet<string | null> } & NonNullable<Reviewer>) {
  const { t, lang } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [state, run, pending] = useActionState(async (previous: ReviewActionState, request: { remove: boolean; data: FormData }) => {
    const result = await (request.remove ? deleteOwnReviewAction : saveReviewAction)(previous, request.data);
    if (result.status === "success") { setEditing(false); setConfirming(false); }
    return result;
  }, idle);
  const save = (data: FormData) => run({ remove: false, data });
  const remove = () => {
    const data = new FormData();
    data.set("productId", subject);
    startTransition(() => run({ remove: true, data }));
  };

  return (
    <div className="review-own">
      <h3>{own ? t.reviewYours : subject === SHOP_SUBJECT ? t.reviewShopWrite : t.reviewWrite}</h3>
      {own && !editing ? <>
        <StarRating rating={own.rating} label={t.reviewStars(own.rating)} />
        <p className="review-text">{own.body}</p>
        <p className="review-own-status">{t[ownStatus[own.status]]}</p>
        {confirming ? <div className="review-actions" role="group" aria-label={t.reviewDeleteConfirm}>
          <p>{t.reviewDeleteConfirm}</p>
          <button className="button button-primary" type="button" onClick={remove} disabled={pending}>{t.reviewDelete}</button>
          <button className="button button-secondary" type="button" onClick={() => setConfirming(false)} disabled={pending}>{t.reviewCancel}</button>
        </div> : <div className="review-actions">
          <button className="button button-secondary" type="button" onClick={() => setEditing(true)}>{t.reviewEdit}</button>
          <button className="button button-secondary" type="button" onClick={() => setConfirming(true)}>{t.reviewDelete}</button>
        </div>}
      </> : own ? <ReviewForm subject={subject} own={own} accountName={accountName} accountPhoto={accountPhoto} taken={taken} action={save} pending={pending} onCancel={() => setEditing(false)} />
        : <>
          <p>{t.reviewPrompt}</p>
          <details className="review-write">
            <summary className="button button-primary">{t.reviewStart}</summary>
            <ReviewForm subject={subject} own={null} accountName={accountName} accountPhoto={accountPhoto} taken={taken} action={save} pending={pending} />
          </details>
        </>}
      <p className={`form-status${state.status === "error" ? " is-error" : ""}`} role="status">{localizeServerMessage(state.message, lang)}</p>
    </div>
  );
}

/** Longer reviews open in place, so one of them never stretches the whole row. */
function ReviewText({ body }: { body: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const long = body.length > 240 || body.split("\n").length > 5;
  return <>
    <p className={`review-text${long && !open ? " is-short" : ""}`}>{body}</p>
    {long && <button className="review-more" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t.reviewLess : t.reviewMore}</button>}
  </>;
}

function ReviewCard({ review, product }: { review: PublicReview; product?: Pick<ItemReview, "productName" | "productSlug" | "productImage"> }) {
  const { t, lang } = useLanguage();
  return (
    <li className="review-card" tabIndex={-1}>
      <div className="review-author">
        <ReviewAvatar id={review.id} photo={review.photo} />
        <div>
          <strong>{review.name}</strong>
          {review.verified && <span><BadgeCheck aria-hidden="true" />{t.reviewVerified}</span>}
        </div>
      </div>
      <p className="review-rated"><StarRating rating={review.rating} label={t.reviewStars(review.rating)} /><time dateTime={review.date}>{formatDate(review.date, lang)}</time></p>
      {product ? <p className="review-text is-short">{review.body}</p> : <ReviewText body={review.body} />}
      {product && <Link className="review-product" href={`/shop/${product.productSlug}#reviews`}>
        {product.productImage && <Image src={product.productImage} alt="" width={56} height={56} />}
        <span>{product.productName}</span>
      </Link>}
    </li>
  );
}

/** Enough cards to be worth moving; fewer stand still in a row. */
const MOVING_REVIEWS = 4;

/** The newest reviews of items, kept apart from reviews of the shop and linking to each item. */
export function ItemReviews({ reviews }: { reviews: ItemReview[] }) {
  const { t } = useLanguage();
  if (reviews.length === 0) return null;
  const moving = reviews.length >= MOVING_REVIEWS;
  const cards = reviews.map((review) => <ReviewCard key={review.id} review={review} product={review} />);
  return (
    <section className="item-reviews" aria-labelledby="item-reviews-title">
      <div className="page-shell">
        <h2 id="item-reviews-title">{t.reviewsItemsTitle}</h2>
      </div>
      {/* Two identical rows make the loop seamless; the copy is hidden from keyboards and screen readers. */}
      {moving ? <div className="review-wall" style={{ "--review-time": `${reviews.length * 7}s` } as CSSProperties}>
        <ul>{cards}</ul>
        <ul aria-hidden="true" inert>{cards}</ul>
      </div> : <div className="page-shell"><ul className="review-list">{cards}</ul></div>}
    </section>
  );
}

/** The average, and how many people gave each number of stars. */
function ReviewTotals({ reviews, average }: { reviews: ReviewSummary; average: number }) {
  const { t } = useLanguage();
  return (
    <div className="review-totals">
      <div className="review-average">
        <strong>{average.toFixed(1)}</strong>
        <div><StarRating rating={average} label={t.reviewStars(average)} /><span>{t.reviewCount(reviews.count)}</span></div>
      </div>
      <ul>
        {[...RATINGS].reverse().map((star) => {
          const count = reviews.stars[star - 1] ?? 0;
          return (
            <li key={star}>
              <span className="sr-only">{t.reviewStars(star)}: {t.reviewCount(count)}</span>
              <span aria-hidden="true">{star}<Star /></span>
              <svg aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none"><rect width={(count / reviews.count) * 100} height="8" /></svg>
              <span aria-hidden="true">{count}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const PAGE = 6;

/** Reviews of one product, or of the shop itself when `product` is null. */
export function ReviewsSection({ product, reviews, reviewer, canWrite }: {
  product: { id: string; slug: string } | null;
  /** Null when they could not be read. */
  reviews: ReviewSummary | null;
  reviewer: Reviewer;
  canWrite: boolean;
}) {
  const { t } = useLanguage();
  const [shown, setShown] = useState(PAGE);
  const taken = new Set(reviews?.items.map((review) => review.photo));
  const list = useRef<HTMLUListElement>(null);
  // The button may be gone after the last page, so the keyboard moves to the first new review.
  const showMore = () => { setShown(shown + PAGE); requestAnimationFrame(() => (list.current?.children[shown] as HTMLElement | undefined)?.focus({ preventScroll: true })); };
  const showFewer = () => { setShown(PAGE); document.getElementById("reviews")?.scrollIntoView(); };
  const back = product ? `/shop/${product.slug}#reviews` : "/#reviews";
  return (
    <section className="product-reviews" id="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title">{product ? t.reviewsTitle : t.reviewsShopTitle}</h2>
      <div className="product-reviews-top">
        {!reviews ? <p className="review-note">{t.reviewsUnavailable}</p>
          : reviews.average === null ? <p className="review-note">{product ? t.reviewsEmpty : t.reviewsShopEmpty}</p>
            : <ReviewTotals reviews={reviews} average={reviews.average} />}
        {canWrite && (reviewer
          ? <MemberReview subject={product?.id ?? SHOP_SUBJECT} {...reviewer} taken={taken} />
          : <div className="review-own">
            <h3>{product ? t.reviewWrite : t.reviewShopWrite}</h3>
            <p>{product ? t.reviewSignInDesc : t.reviewShopSignInDesc}</p>
            <p className="review-why">{t.reviewSignInWhy}</p>
            <Link className="button button-primary" href={`/login?next=${encodeURIComponent(back)}`}>{t.reviewSignIn}</Link>
          </div>)}
      </div>
      {reviews && reviews.items.length > 0 && <ul className="review-list" ref={list}>{reviews.items.slice(0, shown).map((review) => <ReviewCard key={review.id} review={review} />)}</ul>}
      {reviews && reviews.items.length > PAGE && <div className="review-paging">
        {reviews.items.length > shown && <button className="button button-secondary" type="button" onClick={showMore}>{t.reviewsShowMore}</button>}
        {shown > PAGE && <button className="button button-secondary" type="button" onClick={showFewer}>{t.reviewsShowFewer}</button>}
      </div>}
    </section>
  );
}
