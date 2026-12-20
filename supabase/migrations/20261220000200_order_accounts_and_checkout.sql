-- Orders belong to an account, not to an email address, which can change hands.
-- Existing orders stay unlinked: an email alone does not prove who placed them.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS checkout_key uuid UNIQUE,
  ADD COLUMN IF NOT EXISTS checkout_hash text,
  ADD COLUMN IF NOT EXISTS reserved_until timestamptz,
  ADD COLUMN IF NOT EXISTS stock_released_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_issue text;
CREATE INDEX IF NOT EXISTS orders_customer_user_idx ON public.orders (customer_user_id, created_at DESC)
  WHERE customer_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_open_checkout_idx ON public.orders (reserved_until)
  WHERE status = 'pending' AND checkout_key IS NOT NULL;

-- Once linked, an order never moves to another account. Deleting the account unlinks it.
CREATE OR REPLACE FUNCTION public.keep_order_account() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.customer_user_id IS NOT NULL AND NEW.customer_user_id IS NOT NULL
    AND NEW.customer_user_id <> OLD.customer_user_id THEN
    RAISE EXCEPTION 'An order cannot move to another account' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.keep_order_account() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_keep_account ON public.orders;
CREATE TRIGGER orders_keep_account BEFORE UPDATE OF customer_user_id ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.keep_order_account();

-- Every payment message that was acted on, so a repeat changes nothing.
CREATE TABLE IF NOT EXISTS public.payment_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  kind text NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_events FROM anon, authenticated;
GRANT ALL ON public.payment_events TO service_role;

-- Puts a checkout's stock back once. The caller holds the order's lock.
CREATE OR REPLACE FUNCTION public.release_order_stock(p_order_id uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE orders SET stock_released_at = now()
    WHERE id = p_order_id AND reserved_until IS NOT NULL AND stock_released_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  -- Always the same lock order, so two checkouts cannot block each other.
  PERFORM 1 FROM product_variants
    WHERE id IN (SELECT variant_id FROM order_items WHERE order_id = p_order_id) ORDER BY id FOR UPDATE;
  UPDATE product_variants v SET inventory = v.inventory + i.quantity
    FROM (SELECT variant_id, sum(quantity)::integer AS quantity FROM order_items WHERE order_id = p_order_id GROUP BY variant_id) i
    WHERE v.id = i.variant_id;
END; $$;
REVOKE ALL ON FUNCTION public.release_order_stock(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_order_stock(uuid) TO service_role;

-- Takes stock and writes the order together. The same key returns the same order.
CREATE OR REPLACE FUNCTION public.checkout_create_order(
  p_key uuid, p_hash text, p_user_id uuid, p_email text, p_currency text, p_provider text,
  p_shipping_minor integer, p_hold_minutes integer, p_lines jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE existing orders%ROWTYPE; line record; subtotal bigint := 0; made orders%ROWTYPE;
BEGIN
  IF p_key IS NULL OR p_shipping_minor < 0 OR p_hold_minutes NOT BETWEEN 31 AND 1440
    OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid checkout' USING ERRCODE = '22023';
  END IF;
  -- A double click waits for the first request, then finds its order.
  PERFORM pg_advisory_xact_lock(hashtextextended('checkout:' || p_key::text, 0));
  SELECT * INTO existing FROM orders WHERE checkout_key = p_key;
  IF FOUND THEN
    IF existing.checkout_hash IS DISTINCT FROM p_hash THEN RETURN jsonb_build_object('outcome', 'key_reused'); END IF;
    RETURN jsonb_build_object('outcome', 'existing', 'id', existing.id, 'publicId', existing.public_id, 'status', existing.status,
      'sessionId', existing.payment_session_id, 'totalMinor', existing.total_minor,
      'reservedUntil', extract(epoch FROM existing.reserved_until)::bigint);
  END IF;

  FOR line IN
    SELECT (l->>'variantId')::uuid AS variant_id, (l->>'quantity')::integer AS quantity, (l->>'unitPriceMinor')::integer AS price
    FROM jsonb_array_elements(p_lines) l ORDER BY 1
  LOOP
    IF line.quantity IS NULL OR line.quantity NOT BETWEEN 1 AND 100 OR line.price IS NULL OR line.price <= 0 THEN
      RAISE EXCEPTION 'Invalid line' USING ERRCODE = '22023';
    END IF;
    -- The condition and the subtraction are one step, so the last item sells once.
    UPDATE product_variants v SET inventory = v.inventory - line.quantity
      FROM products p
      WHERE v.id = line.variant_id AND p.id = v.product_id AND v.active AND v.inventory >= line.quantity
        AND p.status = 'active' AND NOT p.coming_soon;
    IF NOT FOUND THEN RAISE EXCEPTION 'Out of stock' USING ERRCODE = 'P0001', DETAIL = 'out_of_stock'; END IF;
    subtotal := subtotal + line.price::bigint * line.quantity;
  END LOOP;

  INSERT INTO orders (public_id, status, currency, subtotal_minor, shipping_minor, total_minor, customer_email, customer_user_id,
    payment_provider, checkout_key, checkout_hash, reserved_until)
  VALUES ('BRK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), 'pending', p_currency,
    subtotal::integer, p_shipping_minor, (subtotal + p_shipping_minor)::integer, lower(trim(p_email)), p_user_id,
    p_provider, p_key, p_hash, now() + make_interval(mins => p_hold_minutes))
  RETURNING * INTO made;
  INSERT INTO order_items (order_id, variant_id, product_name, variant_label, quantity, unit_price_minor)
    SELECT made.id, v.id, p.name, coalesce(nullif(concat_ws(' / ', nullif(v.size, ''), nullif(v.color, '')), ''), v.sku),
      (l->>'quantity')::integer, (l->>'unitPriceMinor')::integer
    FROM jsonb_array_elements(p_lines) l
      JOIN product_variants v ON v.id = (l->>'variantId')::uuid JOIN products p ON p.id = v.product_id;
  RETURN jsonb_build_object('outcome', 'created', 'id', made.id, 'publicId', made.public_id, 'status', made.status,
    'sessionId', NULL, 'totalMinor', made.total_minor, 'reservedUntil', extract(epoch FROM made.reserved_until)::bigint);
END; $$;
REVOKE ALL ON FUNCTION public.checkout_create_order(uuid, text, uuid, text, text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_create_order(uuid, text, uuid, text, text, text, integer, integer, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.checkout_attach_session(p_order_id uuid, p_session_id text) RETURNS boolean
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE orders SET payment_session_id = p_session_id, updated_at = now()
    WHERE id = p_order_id
      AND (payment_session_id = p_session_id OR (payment_session_id IS NULL AND status = 'pending'));
  RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.checkout_attach_session(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_attach_session(uuid, text) TO service_role;

-- Cancels checkouts that never reached the payment page. With an order ID, only
-- that one, straight away; without, every one whose hold has run out.
CREATE OR REPLACE FUNCTION public.checkout_release_unstarted(p_order_id uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE stale record; released integer := 0;
BEGIN
  FOR stale IN
    SELECT id FROM orders
    WHERE status = 'pending' AND checkout_key IS NOT NULL AND payment_session_id IS NULL AND payment_issue IS NULL
      AND (id = p_order_id OR (p_order_id IS NULL AND reserved_until < now()))
    ORDER BY id LIMIT 200 FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = stale.id;
    PERFORM release_order_stock(stale.id);
    released := released + 1;
  END LOOP;
  RETURN released;
END; $$;
REVOKE ALL ON FUNCTION public.checkout_release_unstarted(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_release_unstarted(uuid) TO service_role;

-- The only way an online order becomes paid, expired or refunded. Call it only
-- with facts verified by the payment provider.
CREATE OR REPLACE FUNCTION public.checkout_apply_payment(
  p_provider text, p_event_id text, p_kind text, p_order_id uuid, p_session_id text,
  p_amount_minor bigint, p_currency text, p_reference text, p_shipping jsonb
) RETURNS text LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE target orders%ROWTYPE; result text; issue text;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('paid', 'expired', 'refunded') THEN
    RAISE EXCEPTION 'Invalid payment event' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO target FROM orders
    WHERE id = p_order_id AND payment_provider = p_provider AND checkout_key IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown_order'; END IF;
  IF EXISTS (SELECT 1 FROM payment_events WHERE provider = p_provider AND event_id = p_event_id) THEN RETURN 'duplicate'; END IF;
  IF p_kind <> 'refunded' AND target.payment_session_id IS NOT NULL AND target.payment_session_id IS DISTINCT FROM p_session_id THEN
    RETURN 'wrong_session';
  END IF;

  IF p_kind = 'paid' THEN
    IF target.status IN ('paid', 'fulfilled', 'refunded') THEN result := 'already';
    ELSIF p_amount_minor IS DISTINCT FROM target.total_minor::bigint
      OR upper(p_currency) IS DISTINCT FROM upper(trim(target.currency)) THEN
      UPDATE orders SET payment_issue = 'amount_mismatch', payment_session_id = p_session_id,
        payment_reference = p_reference, updated_at = now() WHERE id = target.id;
      result := 'amount_mismatch';
    ELSE
      -- Paid after the hold ended: take the stock again if it is still there.
      IF target.stock_released_at IS NOT NULL THEN
        PERFORM 1 FROM product_variants
          WHERE id IN (SELECT variant_id FROM order_items WHERE order_id = target.id) ORDER BY id FOR UPDATE;
        IF EXISTS (
          SELECT 1 FROM order_items i JOIN product_variants v ON v.id = i.variant_id
          WHERE i.order_id = target.id GROUP BY v.id, v.inventory HAVING v.inventory < sum(i.quantity)
        ) THEN
          issue := 'stock_unavailable';
        ELSE
          UPDATE product_variants v SET inventory = v.inventory - i.quantity
            FROM (SELECT variant_id, sum(quantity)::integer AS quantity FROM order_items WHERE order_id = target.id GROUP BY variant_id) i
            WHERE v.id = i.variant_id;
          UPDATE orders SET stock_released_at = NULL WHERE id = target.id;
        END IF;
      END IF;
      UPDATE orders SET status = 'paid', paid_at = now(), payment_session_id = p_session_id, payment_reference = p_reference,
        shipping_address = coalesce(p_shipping, shipping_address), payment_issue = issue, updated_at = now() WHERE id = target.id;
      result := coalesce(issue, 'paid');
    END IF;
  ELSIF p_kind = 'expired' THEN
    IF target.status <> 'pending' OR target.payment_issue IS NOT NULL THEN result := 'already';
    ELSE
      UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = target.id;
      PERFORM release_order_stock(target.id);
      result := 'released';
    END IF;
  ELSE
    -- A payment whose amount did not match was never accepted, so refunding it closes the order.
    IF target.payment_issue = 'amount_mismatch' AND target.status = 'pending' THEN
      UPDATE orders SET status = 'refunded', updated_at = now() WHERE id = target.id;
      PERFORM release_order_stock(target.id);
      result := 'refunded';
    -- The refund message can overtake the payment message: ask for it again later.
    ELSIF target.status IN ('pending', 'cancelled') THEN RETURN 'not_paid_yet';
    ELSIF target.status = 'refunded' THEN result := 'already';
    ELSE
      -- Stock is not put back: the shirt may already be on its way.
      UPDATE orders SET status = 'refunded', updated_at = now() WHERE id = target.id;
      result := 'refunded';
    END IF;
  END IF;
  INSERT INTO payment_events (provider, event_id, kind, order_id, outcome)
  VALUES (p_provider, p_event_id, p_kind, target.id, result);
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.checkout_apply_payment(text, text, text, uuid, text, bigint, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_apply_payment(text, text, text, uuid, text, bigint, text, text, jsonb) TO service_role;

-- Staff edits. p_revision is the updated_at the person was looking at. Keep the
-- allowed steps in step with nextOrderStatuses() in lib/order-status.ts.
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
