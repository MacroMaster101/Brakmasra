-- Test data for the LOCAL database only. "supabase db reset" and "npm run db:local" load it;
-- "supabase db push" leaves it out, as long as nobody adds --include-seed.

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('caged-freedom-tee', 'Caged Freedom Tee', 'Oversized washed-black tee with a blindfolded, chain-bound nun, blackletter “Caged Freedom” artwork, and a verse about breaking the chains we cannot see.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 0, true, 'නොපෙනෙන දම්වැල් බිඳ දැමීම ගැන වදනක් සහිත, ඇස් බැඳි, දම්වැල්වලින් වෙළුණු කන්‍යා සොහොයුරියකගේ “Caged Freedom” චිත්‍රයක් ඇති, සේදූ කළු පැහැති ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-1-' || s, s, 'Washed black', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Caged Freedom Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/caged-freedom.webp', '/images/models/front-man-black.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('look-for-the-light-tee', 'Look for the Light Tee', 'Oversized white tee with a fiery, cinematic survival-story collage and the line “When you’re lost in the darkness, look for the light.”', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 1, true, '“When you’re lost in the darkness, look for the light” යන වදන සහ ගිනිගත් සිනමාත්මක කොලාජ් චිත්‍රයක් සහිත සුදු ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-2-' || s, s, 'White', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Look for the Light Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/look-for-the-light.webp', '/images/models/front-woman-white.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('silent-faith-tee', 'Silent Faith Tee', 'Oversized washed-black tee with a hushing marble statue, glowing pink eyes, “Faith” and rose tattoos, and a Latin verse beneath.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 2, true, 'රෝස පැහැයෙන් දිලෙන දෑස්, “Faith” සහ රෝස මල් පච්ච සහිත, නිහඬ වන්නැයි සංඥා කරන කිරිගරුඬ ප්‍රතිමාවක් සහ ලතින් වදනක් ඇති, සේදූ කළු පැහැති ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-3-' || s, s, 'Washed black', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Silent Faith Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/silent-faith.webp', '/images/models/front-man-black.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('paradise-lost-tee', 'Paradise Lost Tee', 'Oversized white tee with a cracked marble bust, a red rose, and a torn-poster collage under a brush-script “Paradise Lost” headline.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 3, true, 'පින්සලෙන් ලියූ “Paradise Lost” මාතෘකාවක් යටතේ, ඉරිතැලුණු කිරිගරුඬ ප්‍රතිමාවක්, රතු රෝස මලක් සහ ඉරුණු පෝස්ටර් කොලාජ් චිත්‍රයක් සහිත සුදු ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-4-' || s, s, 'White', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Paradise Lost Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/paradise-lost.webp', '/images/models/front-woman-white.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('vigorous-archangel-tee', 'Vigorous Archangel Tee', 'Oversized white tee with a sword-wielding archangel statue framed by bold red “Vigorous” type and “Celestial Grace” details.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 4, false, 'තද රතු “Vigorous” අකුරු සහ “Celestial Grace” විස්තර මැද, කඩුවක් දරන අග්‍ර දේවදූත ප්‍රතිමාවක් සහිත සුදු ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-5-' || s, s, 'White', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Vigorous Archangel Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/vigorous-archangel.webp', '/images/models/front-man-white.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('naga-guard-tee', 'Naga Guard Tee', 'Oversized white tee with an ornate mythical Naga serpent coiled through red slashes and graffiti “Naga Guards” tags.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 5, false, 'රතු ඉරි සහ “Naga Guards” ග්‍රැෆිටි අකුරු හරහා දඟර ගැසුණු, අලංකාර කැටයම් සහිත මිථ්‍යා නාගයෙකුගේ චිත්‍රයක් ඇති සුදු ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-6-' || s, s, 'White', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Naga Guard Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/naga-guard.webp', '/images/models/front-woman-white.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('intoxicated-medusa-tee', 'Intoxicated Medusa Tee', 'Oversized washed-black tee with a cracked stone Medusa crowned in vivid green serpents above blackletter “Intoxicated” type.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 6, false, 'දීප්තිමත් කොළ පැහැ සර්පයින්ගෙන් ඔටුනු පැළඳි, ඉරිතැලුණු ගල් මෙඩූසා හිසක් සහ “Intoxicated” අකුරු සහිත, සේදූ කළු පැහැති ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-7-' || s, s, 'Washed black', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Intoxicated Medusa Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/intoxicated-medusa.webp', '/images/models/front-man-black.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('ruthless-tee', 'Ruthless Tee', 'Oversized black tee with a skeletal ribcage wound by a teal serpent under a “Ruthless” headline.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 7, false, '“Ruthless” මාතෘකාව යටතේ, නිල්-කොළ පැහැ සර්පයෙකු වෙළී ඇති ඇටසැකිලි ඉළ ඇට කූඩුවක චිත්‍රයක් සහිත කළු ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-8-' || s, s, 'Black', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Ruthless Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/ruthless.webp', '/images/models/front-woman-black.webp']) WITH ORDINALITY AS u(url, n);

WITH p AS (
  INSERT INTO public.products (slug, name, description, currency, price_minor, fabric, care, status, category, badge, position, featured, si_description, si_fabric, si_care)
  VALUES ('eternal-watcher-tee', 'Eternal Watcher Tee', 'Oversized washed-black tee with a blood-red eye gripped by dripping tentacles, “Eternal Watcher” script, and the BRAKMASRA mark.', 'LKR', 250000, 'Cotton jersey', '["Cold wash inside out","Line dry","Do not iron the print"]'::jsonb, 'active', 'Apparel', 'NEW', 8, false, 'ගලා හැලෙන ස්පර්ශාංගවලින් වෙළුණු ලේ-රතු ඇසක්, “Eternal Watcher” අකුරු සහ BRAKMASRA සලකුණ සහිත, සේදූ කළු පැහැති ඕවර්සයිස් ටී-ෂර්ට් එකක්.', 'කපු ජර්සි රෙදි', '["ඇතුළත පිටතට හරවා සීතල ජලයෙන් සෝදන්න","වැලක එල්ලා වියළන්න","මුද්‍රණය මත ස්ත්‍රික්ක නොකරන්න"]'::jsonb)
  ON CONFLICT (slug) DO NOTHING RETURNING id
), v AS (
  INSERT INTO public.product_variants (product_id, sku, size, color, inventory)
  SELECT id, 'TEST-9-' || s, s, 'Washed black', 10 FROM p, unnest(ARRAY['S', 'M', 'L', 'XL', '2XL']) AS s
)
INSERT INTO public.product_images (product_id, url, alt_text, position)
SELECT id, u.url, 'Eternal Watcher Tee worn by a model', (u.n - 1)::int FROM p, unnest(ARRAY['/images/models/eternal-watcher.webp', '/images/models/front-man-black.webp']) WITH ORDINALITY AS u(url, n);

INSERT INTO public.contact_messages (name, email, topic, message) VALUES
  ('Test Customer', 'customer@example.com', 'order', 'This is a test message in the local database.');
INSERT INTO public.newsletter_subscribers (email, consented_at, status) VALUES
  ('reader@example.com', now(), 'active') ON CONFLICT DO NOTHING;
