-- Fixes from the 24 December 2026 review: stale stock forms, late payments with
-- no stock, payment checks that fall behind, and photos of deleted products.

-- Each option may carry "expected", the count the form was opened with (null for
-- a new option). Counts nobody edited are left alone, and an edit is refused when
-- the count moved meanwhile, so a checkout's reservation is never overwritten.
-- { "removed": "M|Black" } marks an option the person took off the product.
-- Without any "expected" the counts are absolute, as before: that keeps the
-- previous release working while this one is deployed.
CREATE OR REPLACE FUNCTION public.admin_save_product(p_id uuid, p_product jsonb, p_variants jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  result_id uuid;
  item jsonb;
  stored product_variants%ROWTYPE;
  obsolete record;
  checked boolean;
  wanted integer;
  seen integer;
BEGIN
  IF jsonb_typeof(p_variants) IS DISTINCT FROM 'array' OR jsonb_array_length(p_variants) > 288
    OR (SELECT count(*) FROM jsonb_array_elements(p_variants) v WHERE NOT v ? 'removed') NOT BETWEEN 1 AND 144 THEN
    RAISE EXCEPTION 'Invalid variants' USING ERRCODE = '22023';
  END IF;
  checked := EXISTS (SELECT 1 FROM jsonb_array_elements(p_variants) v WHERE v ? 'expected');
  IF p_id IS NULL THEN
    INSERT INTO products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, coming_soon, featured, position, si_description, si_fabric, si_care, discount_kind, discount_value, alternate_price_minor)
    VALUES (p_product->>'slug', p_product->>'name', p_product->>'description', coalesce(p_product->>'currency','LKR'), (p_product->>'price_minor')::integer,
      p_product->>'fabric', p_product->'care', p_product->>'status', p_product->>'category', p_product->>'badge',
      (p_product->>'coming_soon')::boolean, (p_product->>'featured')::boolean, (p_product->>'position')::integer,
      p_product->>'si_description', p_product->>'si_fabric', p_product->'si_care', coalesce(p_product->>'discount_kind','none'), coalesce((p_product->>'discount_value')::integer,0), (p_product->>'alternate_price_minor')::integer) RETURNING id INTO result_id;
  ELSE
    UPDATE products SET slug=p_product->>'slug', name=p_product->>'name', description=p_product->>'description',
      alternate_price_minor=CASE WHEN p_product ? 'alternate_price_minor' THEN (p_product->>'alternate_price_minor')::integer ELSE alternate_price_minor END, currency=coalesce(p_product->>'currency',currency), discount_kind=coalesce(p_product->>'discount_kind',discount_kind), discount_value=coalesce((p_product->>'discount_value')::integer,discount_value), price_minor=(p_product->>'price_minor')::integer, fabric=p_product->>'fabric', care=p_product->'care',
      status=p_product->>'status', category=p_product->>'category', badge=p_product->>'badge',
      coming_soon=(p_product->>'coming_soon')::boolean, featured=(p_product->>'featured')::boolean,
      position=(p_product->>'position')::integer, si_description=p_product->>'si_description',
      si_fabric=p_product->>'si_fabric', si_care=p_product->'si_care', updated_at=now()
    WHERE id=p_id RETURNING id INTO result_id;
    IF result_id IS NULL THEN RAISE EXCEPTION 'Product missing' USING ERRCODE='P0002'; END IF;
  END IF;
  -- Updating the product serializes edits; these locks hold off checkouts, in the
  -- same order checkouts take them.
  PERFORM 1 FROM product_variants WHERE product_id=result_id ORDER BY id FOR UPDATE;
  FOR item IN SELECT value FROM jsonb_array_elements(p_variants) WHERE NOT value ? 'removed' LOOP
    wanted := (item->>'inventory')::integer;
    seen := (item->>'expected')::integer;
    IF wanted IS NULL OR wanted < 0 THEN RAISE EXCEPTION 'Negative inventory' USING ERRCODE='22023'; END IF;
    SELECT * INTO stored FROM product_variants WHERE product_id=result_id
      AND coalesce(size,'')=coalesce(item->>'size','') AND coalesce(color,'')=coalesce(item->>'color','') ORDER BY active DESC, id LIMIT 1;
    IF checked THEN
      -- Added or removed by someone else since the form was opened.
      IF coalesce(stored.active, false) IS DISTINCT FROM (seen IS NOT NULL) THEN
        RAISE EXCEPTION 'Stock changed' USING ERRCODE='P0001', DETAIL='stock_changed';
      END IF;
      CONTINUE WHEN wanted = seen;
      IF stored.inventory <> seen THEN
        RAISE EXCEPTION 'Stock changed' USING ERRCODE='P0001', DETAIL='stock_changed';
      END IF;
    END IF;
    IF stored.id IS NULL THEN
      INSERT INTO product_variants(product_id,sku,size,color,inventory,active)
      VALUES(result_id,'SKU-'||gen_random_uuid()::text,nullif(item->>'size',''),nullif(item->>'color',''),wanted,true);
    ELSE
      UPDATE product_variants SET inventory=wanted,active=true WHERE id=stored.id;
    END IF;
  END LOOP;
  FOR obsolete IN SELECT v.id, v.active, coalesce(v.size,'') || '|' || coalesce(v.color,'') AS label FROM product_variants v WHERE v.product_id=result_id AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_variants) desired WHERE NOT desired ? 'removed' AND coalesce(v.size,'')=coalesce(desired->>'size','') AND coalesce(v.color,'')=coalesce(desired->>'color','')
  ) LOOP
    -- An option this form never showed was added by someone else: keep it.
    IF checked AND obsolete.active AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_variants) gone WHERE gone->>'removed' = obsolete.label
    ) THEN
      RAISE EXCEPTION 'Stock changed' USING ERRCODE='P0001', DETAIL='stock_changed';
    END IF;
    BEGIN
      DELETE FROM product_variants WHERE id=obsolete.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE product_variants SET active=false,inventory=0 WHERE id=obsolete.id;
    END;
  END LOOP;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_save_product(uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_product(uuid,jsonb,jsonb) TO service_role;

-- When the daily job last failed to settle an order, and when to try it again.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reconcile_failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reconcile_tried_at timestamptz,
  ADD COLUMN IF NOT EXISTS reconcile_after timestamptz;

-- Staff edits, as before, except that an order whose stock is missing can't be
-- marked fulfilled until admin_resolve_order_stock() has recorded a decision.
CREATE OR REPLACE FUNCTION public.admin_update_order(
  p_actor_id uuid, p_actor_email text, p_public_id text, p_revision timestamptz,
  p_status text, p_tracking_number text, p_admin_note text
) RETURNS text LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE target orders%ROWTYPE; online boolean;
BEGIN
  SELECT * INTO target FROM orders WHERE public_id = p_public_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF target.updated_at IS DISTINCT FROM p_revision THEN RETURN 'stale'; END IF;
  online := target.payment_provider IS NOT NULL;
  IF p_status IS DISTINCT FROM target.status AND NOT coalesce(
    (target.status = 'paid' AND p_status = 'fulfilled') OR (target.status = 'fulfilled' AND p_status = 'paid')
    -- Money for an online order is confirmed by the payment provider, never typed in.
    OR (NOT online AND target.status = 'pending' AND p_status IN ('paid', 'cancelled'))
    OR (NOT online AND target.status IN ('paid', 'fulfilled') AND p_status = 'refunded'), false
  ) THEN RETURN 'not_allowed'; END IF;
  IF p_status = 'fulfilled' AND target.status <> 'fulfilled' AND target.payment_issue IS NOT NULL THEN RETURN 'unresolved'; END IF;
  UPDATE orders SET status = p_status, tracking_number = p_tracking_number, admin_note = p_admin_note,
    paid_at = CASE WHEN target.status = 'pending' AND p_status = 'paid' THEN now() ELSE paid_at END,
    updated_at = greatest(clock_timestamp(), target.updated_at + interval '1 microsecond')
    WHERE id = target.id;
  INSERT INTO admin_audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('order.update', 'order', p_public_id, jsonb_build_object(
    'actor_id', p_actor_id, 'actor_email', p_actor_email, 'from', target.status, 'to', p_status));
  RETURN 'updated';
END; $$;
REVOKE ALL ON FUNCTION public.admin_update_order(uuid, text, text, timestamptz, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_order(uuid, text, text, timestamptz, text, text, text) TO service_role;

-- Settles an order that was paid after its stock was sold. 'reallocate' takes the
-- items from stock; 'manual' records why it can be sent without that. Clearing
-- the issue under the order's lock means it can only ever happen once.
CREATE OR REPLACE FUNCTION public.admin_resolve_order_stock(
  p_actor_id uuid, p_actor_email text, p_public_id text, p_revision timestamptz, p_method text, p_note text
) RETURNS text LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE target orders%ROWTYPE; reason text := nullif(trim(p_note), '');
BEGIN
  IF p_method IS NULL OR p_method NOT IN ('reallocate', 'manual') THEN
    RAISE EXCEPTION 'Invalid resolution' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO target FROM orders WHERE public_id = p_public_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF target.updated_at IS DISTINCT FROM p_revision THEN RETURN 'stale'; END IF;
  IF target.status <> 'paid' OR target.payment_issue IS DISTINCT FROM 'stock_unavailable' THEN RETURN 'not_allowed'; END IF;
  IF p_method = 'manual' AND reason IS NULL THEN RETURN 'note_required'; END IF;
  IF p_method = 'reallocate' THEN
    PERFORM 1 FROM product_variants
      WHERE id IN (SELECT variant_id FROM order_items WHERE order_id = target.id) ORDER BY id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM order_items i JOIN product_variants v ON v.id = i.variant_id
      WHERE i.order_id = target.id GROUP BY v.id, v.inventory HAVING v.inventory < sum(i.quantity)
    ) THEN RETURN 'out_of_stock'; END IF;
    UPDATE product_variants v SET inventory = v.inventory - i.quantity
      FROM (SELECT variant_id, sum(quantity)::integer AS quantity FROM order_items WHERE order_id = target.id GROUP BY variant_id) i
      WHERE v.id = i.variant_id;
  END IF;
  UPDATE orders SET payment_issue = NULL,
    stock_released_at = CASE WHEN p_method = 'reallocate' THEN NULL ELSE stock_released_at END,
    updated_at = greatest(clock_timestamp(), target.updated_at + interval '1 microsecond')
    WHERE id = target.id;
  INSERT INTO admin_audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('order.stock.resolve', 'order', p_public_id, jsonb_build_object(
    'actor_id', p_actor_id, 'actor_email', p_actor_email, 'method', p_method, 'note', reason));
  RETURN 'resolved';
END; $$;
REVOKE ALL ON FUNCTION public.admin_resolve_order_stock(uuid, text, text, timestamptz, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_order_stock(uuid, text, text, timestamptz, text, text) TO service_role;

-- Files the daily job should delete. Also finds older profile photos nobody uses,
-- and photos left behind by deleted products. A file still in use, by an account,
-- a product or the site's editable pages, is never picked up by that search.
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
      WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.raw_app_meta_data ->> 'avatar_path' = q.path)
        AND NOT (q.bucket = 'product-images' AND EXISTS (SELECT 1 FROM public.product_images i WHERE pg_catalog.strpos(i.url, q.path) > 0))
      ORDER BY q.attempts, q.id LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    RETURNING c.id, c.bucket, c.path;
END; $$;
REVOKE ALL ON FUNCTION public.storage_cleanup_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storage_cleanup_due(integer) TO service_role;
