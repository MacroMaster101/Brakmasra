import "server-only";

import type { getSupabaseServerClient } from "@/lib/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseServerClient>>;

async function remove(supabase: Admin, bucket: string, paths: string[]) {
  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) return false;
  const cleared = await supabase.from("storage_cleanup").delete().eq("bucket", bucket).in("path", paths);
  return !cleared.error;
}

/**
 * Deletes the files nothing uses any more. They are queued first, so a failed
 * delete is tried again by the daily job instead of leaving a public file. A
 * file a page, story or product still shows is kept, and stays queued so the
 * daily job deletes it once nothing does. Returns false if anything went wrong.
 */
export async function deleteStoredFiles(supabase: Admin, bucket: string, paths: string[]) {
  if (!paths.length) return true;
  try {
    const queued = await supabase.from("storage_cleanup")
      .upsert(paths.map((path) => ({ bucket, path })), { onConflict: "bucket,path", ignoreDuplicates: true });
    const used = await supabase.rpc("stored_files_in_use", { p_bucket: bucket, p_paths: paths });
    const unused = used.error || !Array.isArray(used.data) ? null : paths.filter((path) => !used.data.includes(path));
    // Without an answer nothing is deleted now.
    const removed = unused !== null && (!unused.length || await remove(supabase, bucket, unused));
    if (!removed) console.error("Stored files could not be deleted", { bucket, files: paths.length, queued: !queued.error });
    return removed;
  } catch {
    console.error("Stored files could not be deleted", { bucket, files: paths.length });
    return false;
  }
}

/** The daily retry. Returns how many files were deleted and how many still wait, or null if the queue could not be read. */
export async function retryStorageCleanup(supabase: Admin, limit = 500) {
  const { data, error } = await supabase.rpc("storage_cleanup_due", { p_limit: limit });
  if (error || !Array.isArray(data)) return null;
  const buckets = new Map<string, string[]>();
  for (const { file_bucket: bucket, file_path: path } of data as { file_bucket: string; file_path: string }[]) {
    buckets.set(bucket, [...(buckets.get(bucket) ?? []), path]);
  }
  let deleted = 0;
  for (const [bucket, paths] of buckets) {
    if (await remove(supabase, bucket, paths).catch(() => false)) deleted += paths.length;
  }
  return { deleted, waiting: data.length - deleted };
}
