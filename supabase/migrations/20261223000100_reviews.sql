-- Reviews written by signed-in members: one per person per product, and one
-- per person about the shop itself (product_id is null). Nothing is public until
-- someone in the Control Room approves it, and an edit goes back to waiting.
-- Deleting the account or the product deletes the review.
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 2 AND 40),
  -- One of the site's drawings, or the account photo as it was when the review was sent,
  -- so a later photo never appears unapproved.
  avatar_url text CHECK (char_length(avatar_url) <= 1000),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- When the member last wrote it. Approving checks this, so nobody can approve words they have not seen.
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (product_id, user_id)
);
CREATE INDEX IF NOT EXISTS reviews_status_idx ON public.reviews (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS reviews_user_idx ON public.reviews (user_id);

-- Only the website's server reads or writes reviews.
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviews FROM anon, authenticated;
GRANT ALL ON public.reviews TO service_role;

-- Whether a paid order on the account contains the product, or anything at all for a shop review.
CREATE OR REPLACE FUNCTION public.review_buyer_verified(p_user_id uuid, p_product_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM orders o
    JOIN order_items i ON i.order_id = o.id
    JOIN product_variants v ON v.id = i.variant_id
    WHERE o.customer_user_id = p_user_id AND o.status IN ('paid', 'fulfilled')
      AND (p_product_id IS NULL OR v.product_id = p_product_id)
  );
$$;
REVOKE ALL ON FUNCTION public.review_buyer_verified(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_buyer_verified(uuid, uuid) TO service_role;

-- What one page shows: totals over every approved review of the product (null
-- for the shop), and the newest ones. Shop and product reviews never mix.
CREATE OR REPLACE FUNCTION public.approved_reviews(p_product_id uuid, p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH approved AS (
    SELECT * FROM reviews WHERE product_id IS NOT DISTINCT FROM p_product_id AND status = 'approved'
  ), newest AS (
    SELECT * FROM approved ORDER BY updated_at DESC, id LIMIT least(greatest(p_limit, 1), 50)
  )
  SELECT jsonb_build_object(
    'count', (SELECT count(*) FROM approved),
    'average', (SELECT round(avg(rating), 1) FROM approved),
    -- How many gave 1, 2, 3, 4 and 5 stars, in that order.
    'stars', (SELECT jsonb_agg((SELECT count(*) FROM approved WHERE rating = star) ORDER BY star) FROM generate_series(1, 5) star),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'name', author_name, 'photo', avatar_url, 'rating', rating, 'body', body, 'date', updated_at,
        'verified', review_buyer_verified(user_id, product_id)) ORDER BY updated_at DESC, id)
      FROM newest
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.approved_reviews(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approved_reviews(uuid, integer) TO service_role;

-- The newest approved product reviews for the home page, only for products on sale.
CREATE OR REPLACE FUNCTION public.latest_product_reviews()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'name', author_name, 'photo', avatar_url, 'rating', rating, 'body', body, 'date', updated_at,
    'verified', review_buyer_verified(user_id, product_id),
    'productName', product_name, 'productSlug', slug) ORDER BY updated_at DESC, id), '[]'::jsonb)
  FROM (
    SELECT r.*, p.name AS product_name, p.slug FROM reviews r JOIN products p ON p.id = r.product_id
    WHERE r.status = 'approved' AND p.status = 'active'
    ORDER BY r.updated_at DESC, r.id LIMIT 12
  ) latest;
$$;
REVOKE ALL ON FUNCTION public.latest_product_reviews() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.latest_product_reviews() TO service_role;
