-- Sensitive changes are on record before they happen. A change made in several
-- requests is logged as "started" first, then "done" or "failed"; one left at
-- "started" needs a person to look at it.
ALTER TABLE public.admin_audit_logs ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'done';
ALTER TABLE public.admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_outcome_check;
ALTER TABLE public.admin_audit_logs ADD CONSTRAINT admin_audit_logs_outcome_check
  CHECK (outcome IN ('started', 'done', 'failed'));

-- The one place a role is changed. Both accounts are locked in a fixed order,
-- so overlapping changes wait for each other and are judged on current roles.
-- Keep the rules in step with assignableRoles() in lib/roles.ts.
CREATE OR REPLACE FUNCTION public.admin_change_role(p_actor uuid, p_target uuid, p_expected text, p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  person record;
  actor_role text;
  actor_email text;
  current_role_name text;
  target_email text;
  target_found boolean := false;
BEGIN
  IF p_role IS NOT NULL AND p_role NOT IN ('owner', 'staff', 'supporter') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'forbidden');
  END IF;
  FOR person IN
    SELECT u.id, u.email, u.banned_until, u.deleted_at,
      CASE u.raw_app_meta_data ->> 'role'
        WHEN 'web_dev' THEN 'web_dev' WHEN 'owner' THEN 'owner'
        WHEN 'staff' THEN 'staff' WHEN 'admin' THEN 'staff'
        WHEN 'supporter' THEN 'supporter' WHEN 'support' THEN 'supporter'
      END AS role
    FROM auth.users u WHERE u.id IN (p_actor, p_target) ORDER BY u.id FOR UPDATE
  LOOP
    IF person.id = p_actor AND person.deleted_at IS NULL
      AND (person.banned_until IS NULL OR person.banned_until < pg_catalog.now()) THEN
      actor_role := person.role;
      actor_email := person.email;
    END IF;
    IF person.id = p_target AND person.deleted_at IS NULL THEN
      target_found := true;
      current_role_name := person.role;
      target_email := person.email;
    END IF;
  END LOOP;

  IF p_actor = p_target OR actor_role IS NULL OR actor_role NOT IN ('web_dev', 'owner') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'forbidden');
  END IF;
  IF NOT target_found THEN RETURN pg_catalog.jsonb_build_object('outcome', 'missing'); END IF;
  IF current_role_name IS DISTINCT FROM p_expected THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'stale', 'role', current_role_name);
  END IF;
  IF current_role_name = 'web_dev'
    OR (actor_role = 'owner' AND (current_role_name = 'owner' OR p_role = 'owner')) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'forbidden');
  END IF;
  IF current_role_name IS NOT DISTINCT FROM p_role THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'same', 'role', current_role_name);
  END IF;

  UPDATE auth.users SET
    raw_app_meta_data = CASE WHEN p_role IS NULL
      THEN COALESCE(raw_app_meta_data, '{}'::jsonb) - 'role'
      ELSE COALESCE(raw_app_meta_data, '{}'::jsonb) || pg_catalog.jsonb_build_object('role', p_role) END,
    updated_at = pg_catalog.now()
  WHERE id = p_target;
  INSERT INTO public.admin_audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('role.change', 'user', p_target::text, pg_catalog.jsonb_build_object(
    'actor_id', p_actor, 'actor_email', actor_email, 'target_email', target_email, 'from', current_role_name, 'to', p_role));
  RETURN pg_catalog.jsonb_build_object('outcome', 'changed', 'role', p_role);
END; $$;
REVOKE ALL ON FUNCTION public.admin_change_role(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_change_role(uuid, uuid, text, text) TO service_role;

-- One statement reads the whole list, so nothing is skipped or repeated while
-- people join or leave, and the export is on record before the file exists.
CREATE OR REPLACE FUNCTION public.admin_export_subscribers(p_actor_id uuid, p_actor_email text, p_list text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE exported jsonb; total integer;
BEGIN
  IF p_list IS NULL OR p_list NOT IN ('confirmed', 'all') THEN RAISE EXCEPTION 'Invalid list' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_array(email, status, consented_at, source) ORDER BY consented_at, id), '[]'::jsonb), count(*)
    INTO exported, total
    FROM newsletter_subscribers WHERE p_list = 'all' OR status = 'active';
  INSERT INTO admin_audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('subscriber.export', 'newsletter_subscriber', p_list,
    jsonb_build_object('actor_id', p_actor_id, 'actor_email', p_actor_email, 'rows', total));
  RETURN jsonb_build_object('count', total, 'rows', exported);
END; $$;
REVOKE ALL ON FUNCTION public.admin_export_subscribers(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_export_subscribers(uuid, text, text) TO service_role;

-- The whole starter collection arrives, or none of it, so a failure can be retried.
CREATE OR REPLACE FUNCTION public.admin_import_products(p_actor_id uuid, p_actor_email text, p_products jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE item jsonb; new_id uuid;
BEGIN
  IF jsonb_typeof(p_products) IS DISTINCT FROM 'array' OR jsonb_array_length(p_products) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid products' USING ERRCODE = '22023';
  END IF;
  -- A second import, or a product being created, waits here.
  LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM products) THEN RETURN 'not_empty'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_products) LOOP
    INSERT INTO products (id, slug, name, description, currency, price_minor, fabric, care, status, category, badge,
      coming_soon, featured, position, si_description, si_fabric, si_care)
    SELECT coalesce(p.id, gen_random_uuid()), p.slug, p.name, p.description, p.currency, p.price_minor, p.fabric, p.care, 'active', p.category, p.badge,
      p.coming_soon, p.featured, p.position, p.si_description, p.si_fabric, p.si_care
    FROM jsonb_populate_record(NULL::products, item->'product') p
    RETURNING id INTO new_id;
    INSERT INTO product_variants (product_id, sku, size, color, inventory, active)
      SELECT new_id, v->>'sku', v->>'size', v->>'color', (v->>'inventory')::integer, true
      FROM jsonb_array_elements(item->'variants') v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product without stock options' USING ERRCODE = '22023'; END IF;
    INSERT INTO product_images (product_id, url, alt_text, position)
      SELECT new_id, i.value->>'url', i.value->>'alt_text', (i.ordinality - 1)::integer
      FROM jsonb_array_elements(item->'images') WITH ORDINALITY i;
  END LOOP;
  INSERT INTO admin_audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('product.import', 'product', 'starter',
    jsonb_build_object('actor_id', p_actor_id, 'actor_email', p_actor_email, 'count', jsonb_array_length(p_products)));
  RETURN 'imported';
END; $$;
REVOKE ALL ON FUNCTION public.admin_import_products(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_import_products(uuid, text, jsonb) TO service_role;
