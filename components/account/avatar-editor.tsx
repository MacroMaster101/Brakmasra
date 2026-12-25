"use client";

import Link from "next/link";
import { useEffect, useId, useState, useTransition, type ChangeEvent } from "react";
import { Trash2, Upload } from "lucide-react";

import type { AccountActionState } from "@/app/account/actions";
import { removeAvatarAction, uploadAvatarAction } from "@/app/account/avatar-actions";
import { FormStatus } from "@/components/account/form-status";
import { initialAccountState } from "@/components/account/use-account-form";
import { AvatarPhoto } from "@/components/avatar-photo";
import { AvatarPicker } from "@/components/avatar-picker";
import { useLanguage } from "@/components/language-provider";
import { AVATAR_TYPES, DRAWN_AVATARS, drawnAvatar, randomOther } from "@/lib/avatar";
import type { TextKey } from "@/lib/i18n";
import type { AvatarSource, Member } from "@/lib/member";
import { photoFormData, preparePhoto } from "@/lib/shrink-photo";

type AvatarEditorProps = {
  member: Pick<Member, "name" | "email" | "initials" | "avatarUrl">;
  source: AvatarSource | null;
};

/** Shown but not saved yet: one of the site's drawings, or a photo from the device. */
type Preview = { drawing: number } | { url: string; blob: Blob };

/** Who is signed in, and the picture shown for them. */
export function AvatarEditor({ member, source }: AvatarEditorProps) {
  const { t } = useLanguage();
  const inputId = useId();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pickError, setPickError] = useState<TextKey | null>(null);
  const [state, setState] = useState<AccountActionState>(initialAccountState);
  const [busy, startTransition] = useTransition();
  const drawing = preview && "drawing" in preview ? preview.drawing : null;

  // Frees the preview's memory when it is replaced or the page closes.
  useEffect(() => () => {
    if (preview && "url" in preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  function show(next: Preview | null) {
    setState(initialAccountState);
    setPickError(null);
    setPreview(next);
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Lets the same file be picked again after Cancel.
    event.target.value = "";
    if (!file) return;
    const blob = await preparePhoto(file);
    if (typeof blob === "string") {
      setState(initialAccountState);
      setPickError(blob);
    } else show({ url: URL.createObjectURL(blob), blob });
  }

  function random() {
    show({ drawing: randomOther(DRAWN_AVATARS, drawing) });
  }

  /** A drawing is saved the same way as a photo of one's own. */
  async function toUpload(chosen: Preview): Promise<Blob | TextKey> {
    if ("blob" in chosen) return chosen.blob;
    const response = await fetch(drawnAvatar(chosen.drawing));
    return response.ok ? preparePhoto(await response.blob()) : "accountPhotoErrorRead";
  }

  function save() {
    if (!preview) return;
    startTransition(async () => {
      const blob = await toUpload(preview).catch((): TextKey => "accountPhotoErrorRead");
      if (typeof blob === "string") return setPickError(blob);
      const result = await uploadAvatarAction(initialAccountState, photoFormData(blob));
      setState(result);
      if (result.status === "success") setPreview(null);
    });
  }

  function remove() {
    setPickError(null);
    startTransition(async () => setState(await removeAvatarAction()));
  }

  return (
    <section className="account-section avatar-editor" aria-label={t.accountPhotoTitle}>
      <AvatarPicker label={drawing ? t.avatarDrawing(drawing) : ""} disabled={busy} onRandom={random}>
        <AvatarPhoto
          className="avatar-editor-photo"
          src={drawing ? drawnAvatar(drawing) : preview && "url" in preview ? preview.url : member.avatarUrl}
          initials={member.initials}
        />
      </AvatarPicker>

      <div className="avatar-editor-body">
        <strong className="avatar-editor-name">{member.name}</strong>
        <p className="avatar-editor-email">
          <span>{member.email}</span>
          <Link className="account-inline-link" href="/account/settings" replace scroll={false}>{t.accountChangeEmailLink}</Link>
        </p>
        <div className="avatar-editor-actions">
          <button className="button button-primary" type="button" onClick={save} disabled={busy || !preview}>{busy && preview ? t.accountSavePending : t.avatarSelect}</button>
          {preview && <button className="avatar-editor-link" type="button" onClick={() => show(null)} disabled={busy}>{t.accountPhotoCancel}</button>}
          <span>
            <input id={inputId} className="sr-only" type="file" accept={AVATAR_TYPES.join(",")} disabled={busy} onChange={onPick} />
            <label className="avatar-editor-link" htmlFor={inputId} aria-disabled={busy}><Upload aria-hidden="true" />{t.accountPhotoUpload}</label>
          </span>
          {source === "upload" && !preview && (
            <button className="avatar-editor-link" type="button" onClick={remove} disabled={busy}><Trash2 aria-hidden="true" />{busy ? t.accountPhotoRemoving : t.accountPhotoRemove}</button>
          )}
        </div>
        <p className="avatar-editor-help">{preview ? t.accountPhotoPreviewNote : t.accountPhotoHelp}</p>
        {pickError ? (
          <p className="auth-status account-form-status is-error" role="alert">{t[pickError]}</p>
        ) : (
          <FormStatus state={state} />
        )}
      </div>
    </section>
  );
}
