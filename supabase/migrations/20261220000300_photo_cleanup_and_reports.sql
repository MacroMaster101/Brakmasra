-- Replaced or removed profile photos are public files until they are deleted,
-- so each one is queued in the same step that stops using it.
CREATE TABLE IF NOT EXISTS public.storage_cleanup (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket text NOT NULL,
  path text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  last_tried_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT storage_cleanup_bucket_path_key UNIQUE (bucket, path)
);
ALTER TABLE public.storage_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storage_cleanup FROM anon, authenticated;
GRANT ALL ON public.storage_cleanup TO service_role;

-- Swaps the photo under a lock and returns the exact one it replaced, so two
-- uploads at once can neither lose a file nor delete the current photo.
CREATE OR REPLACE FUNCTION public.set_avatar_path(p_user_id uuid, p_path text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE previous text;
BEGIN
  IF p_path IS NOT NULL AND (p_path !~ '^[0-9a-f-]{36}/avatar-[0-9]{10,16}\.webp$'
    OR NOT pg_catalog.starts_with(p_path, p_user_id::text || '/')) THEN
    RAISE EXCEPTION 'Invalid photo path' USING ERRCODE = '22023';
  END IF;
  SELECT u.raw_app_meta_data ->> 'avatar_path' INTO previous FROM auth.users u WHERE u.id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account missing' USING ERRCODE = 'P0002'; END IF;
  UPDATE auth.users SET
    raw_app_meta_data = CASE WHEN p_path IS NULL
      THEN COALESCE(raw_app_meta_data, '{}'::jsonb) - 'avatar_path'
      ELSE COALESCE(raw_app_meta_data, '{}'::jsonb) || pg_catalog.jsonb_build_object('avatar_path', p_path) END,
    updated_at = pg_catalog.now()
  WHERE id = p_user_id;
  IF previous IS NULL OR previous = p_path THEN RETURN NULL; END IF;
  INSERT INTO public.storage_cleanup (bucket, path) VALUES ('avatars', previous)
    ON CONFLICT ON CONSTRAINT storage_cleanup_bucket_path_key DO NOTHING;
  RETURN previous;
END; $$;
REVOKE ALL ON FUNCTION public.set_avatar_path(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_avatar_path(uuid, text) TO service_role;

-- Files the daily job should delete. Also finds older profile photos nobody
-- uses any more. A photo that is someone's current one is never returned.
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
  RETURN QUERY
    UPDATE public.storage_cleanup c SET attempts = c.attempts + 1, last_tried_at = pg_catalog.now()
    WHERE c.id IN (
      SELECT q.id FROM public.storage_cleanup q
      WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.raw_app_meta_data ->> 'avatar_path' = q.path)
      ORDER BY q.attempts, q.id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    RETURNING c.id, c.bucket, c.path;
END; $$;
REVOKE ALL ON FUNCTION public.storage_cleanup_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storage_cleanup_due(integer) TO service_role;

-- Control Room charts. Counted here, so the Data API's row limit cannot cut
-- them short. A day starts at midnight in Colombo, as in lib/dashboard-series.ts.
CREATE OR REPLACE FUNCTION public.dashboard_orders_by_day(p_since timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day, d.currency), '[]'::jsonb) FROM (
    SELECT to_char(created_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, upper(trim(currency)) AS currency,
      count(*) AS orders, count(*) FILTER (WHERE status IN ('paid', 'fulfilled')) AS paid,
      coalesce(sum(total_minor) FILTER (WHERE status IN ('paid', 'fulfilled')), 0) AS revenue_minor
    FROM orders WHERE created_at >= p_since GROUP BY 1, 2
  ) d;
$$;
CREATE OR REPLACE FUNCTION public.dashboard_signups_by_day(p_since timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day), '[]'::jsonb) FROM (
    SELECT to_char(consented_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, count(*) AS total
    FROM newsletter_subscribers WHERE consented_at >= p_since AND status <> 'unsubscribed' GROUP BY 1
  ) d;
$$;
CREATE OR REPLACE FUNCTION public.dashboard_messages_by_day(p_since timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day), '[]'::jsonb) FROM (
    SELECT to_char(created_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, count(*) AS total
    FROM contact_messages WHERE created_at >= p_since AND status <> 'spam' GROUP BY 1
  ) d;
$$;
CREATE OR REPLACE FUNCTION public.dashboard_product_sales(p_since timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('day', s.day, 'productId', s.product_id, 'name', p.name, 'quantity', s.quantity,
      'images', (SELECT coalesce(jsonb_agg(i.url ORDER BY i.position, i.id), '[]'::jsonb) FROM product_images i WHERE i.product_id = s.product_id))
    ORDER BY s.day, s.product_id), '[]'::jsonb)
  FROM (
    SELECT to_char(o.created_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS day, v.product_id, sum(i.quantity) AS quantity
    FROM orders o JOIN order_items i ON i.order_id = o.id JOIN product_variants v ON v.id = i.variant_id
    WHERE o.status IN ('paid', 'fulfilled') AND o.created_at >= p_since GROUP BY 1, 2
  ) s JOIN products p ON p.id = s.product_id;
$$;
REVOKE ALL ON FUNCTION public.dashboard_orders_by_day(timestamptz), public.dashboard_signups_by_day(timestamptz),
  public.dashboard_messages_by_day(timestamptz), public.dashboard_product_sales(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_orders_by_day(timestamptz), public.dashboard_signups_by_day(timestamptz),
  public.dashboard_messages_by_day(timestamptz), public.dashboard_product_sales(timestamptz) TO service_role;
