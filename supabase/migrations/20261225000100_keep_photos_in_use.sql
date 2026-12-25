-- Deleting a product or one of its photos also deleted the file when a page, a
-- journal story or another product still showed it. This is now the one check for
-- that, used by the Control Room before it deletes and by the daily job.

-- Which of these files are still used. Website content counts in every saved copy:
-- published, draft, or a story in the trash that can be restored. Saved addresses
-- write a space as %20.
CREATE OR REPLACE FUNCTION public.stored_files_in_use(p_bucket text, p_paths text[]) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.path FROM (
    SELECT DISTINCT p AS path, pg_catalog.replace(p, ' ', '%20') AS address FROM pg_catalog.unnest(p_paths) p
  ) f
  WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.raw_app_meta_data ->> 'avatar_path' = f.path)
    OR (p_bucket = 'product-images' AND (
      EXISTS (SELECT 1 FROM public.product_images i
        WHERE pg_catalog.strpos(i.url, f.path) > 0 OR pg_catalog.strpos(i.url, f.address) > 0)
      OR EXISTS (SELECT 1 FROM public.site_settings s
        WHERE pg_catalog.strpos(s.value::text, f.path) > 0 OR pg_catalog.strpos(s.value::text, f.address) > 0)
    ));
$$;
REVOKE ALL ON FUNCTION public.stored_files_in_use(text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stored_files_in_use(text, text[]) TO service_role;

-- As before, except that a file waiting in the queue is skipped for as long as
-- anything uses it. It stays queued, so it goes once nothing does.
CREATE OR REPLACE FUNCTION public.storage_cleanup_due(p_limit integer)
RETURNS TABLE (cleanup_id bigint, file_bucket text, file_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.storage_cleanup (bucket, path)
    SELECT 'avatars', o.name FROM storage.objects o
    WHERE o.bucket_id = 'avatars' AND o.created_at < pg_catalog.now() - INTERVAL '1 hour'
      AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.raw_app_meta_data ->> 'avatar_path' = o.name)
    LIMIT 1000
    ON CONFLICT ON CONSTRAINT storage_cleanup_bucket_path_key DO NOTHING;
  -- Only names this site gives its own uploads: <product id>/<time>-<random>.webp
  INSERT INTO public.storage_cleanup (bucket, path)
    SELECT 'product-images', o.name FROM storage.objects o
    WHERE o.bucket_id = 'product-images' AND o.created_at < pg_catalog.now() - INTERVAL '1 hour'
      AND o.name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9]{10,16}-[0-9a-f]{8}\.webp$'
      AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id::text = pg_catalog.split_part(o.name, '/', 1))
      AND NOT EXISTS (SELECT 1 FROM public.product_images i WHERE pg_catalog.strpos(i.url, o.name) > 0)
      AND NOT EXISTS (SELECT 1 FROM public.site_settings s WHERE pg_catalog.strpos(s.value::text, o.name) > 0)
    LIMIT 1000
    ON CONFLICT ON CONSTRAINT storage_cleanup_bucket_path_key DO NOTHING;
  RETURN QUERY
    UPDATE public.storage_cleanup c SET attempts = c.attempts + 1, last_tried_at = pg_catalog.now()
    WHERE c.id IN (
      SELECT q.id FROM public.storage_cleanup q
      WHERE NOT EXISTS (SELECT 1 FROM public.stored_files_in_use(q.bucket, ARRAY[q.path]))
      ORDER BY q.attempts, q.id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    RETURNING c.id, c.bucket, c.path;
END; $$;
REVOKE ALL ON FUNCTION public.storage_cleanup_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storage_cleanup_due(integer) TO service_role;
