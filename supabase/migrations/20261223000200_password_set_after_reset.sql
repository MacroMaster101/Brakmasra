-- Accounts made with Google that later set a password through "Forgot
-- password" were not marked as having one, so the site skipped the
-- current-password check. Accounts that only use Google have no password hash.
UPDATE auth.users u
SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('password_set', true)
WHERE COALESCE(u.encrypted_password, '') <> ''
  AND COALESCE(u.raw_app_meta_data ->> 'password_set', '') <> 'true'
  AND NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'email');
