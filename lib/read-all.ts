import "server-only";

const PAGE_SIZE = 200;

type Page = PromiseLike<{ data: unknown; error: { code?: string } | null }>;

/**
 * Reads every row of a list, however long. Each page starts after the last `id`
 * already read, so a row added or removed in between can't hide another one.
 * Build the query ordered by `id` only; sort the result afterwards. Throws when
 * a page can't be read, so a short list is never mistaken for the whole one.
 */
export async function readAll<T extends { id: string }>(page: (after: string | null, size: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.at(-1)?.id ?? null, PAGE_SIZE);
    if (error || !Array.isArray(data)) throw Object.assign(new Error("The list could not be read."), { code: error?.code });
    rows.push(...(data as T[]));
    if (data.length < PAGE_SIZE) return rows;
  }
}
