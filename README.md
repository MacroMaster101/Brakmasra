<div align="center">
  <img src="public/images/logo.png" alt="BRAKMASRA Logo" width="148" />

  # 🌟 BRAKMASRA 🌟

  **The Official BRAKMASRA Merchandise Storefront**

  [![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
  [![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
  [![Drizzle](https://img.shields.io/badge/Drizzle_ORM-C5F74F?style=for-the-badge&logo=drizzle&logoColor=black)](https://orm.drizzle.team/)
  [![Vitest](https://img.shields.io/badge/Vitest-729B1B?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
</div>

<br />

Welcome to the **BRAKMASRA** source repository! 🚀 This is a high-performance, dark-luxury e-commerce platform built natively on Next.js 16.

> 🔒 **Public Launch State** (December 2026): The live store is open. Members can sign in, the cart works, and orders are placed through WhatsApp. Card payment stays closed until Stripe and delivery are set up. A new installation starts with everything closed, because `BRAKMASRA_LAUNCH_MODE` counts as on until it is set to `off`.

---

## ✨ Features Included

- 📱 **Fully Responsive:** Beautifully crafted pages for Home, Shop, Product, Wishlist, Journal, About, Contact, Account, Cart, Checkout, sign-in and the Control Room.
- 🚧 **Launch Gates:** Polished "coming soon" overlays for unfinished purchasing journeys to build hype safely.
- 🗄️ **Secure Data:** Supabase PostgreSQL with versioned SQL migrations and a typed Drizzle schema, fortified with Row-Level Security (RLS).
- 🛡️ **Hardened APIs:** Server-validated endpoints with Zod, honeypots, strict origin checks, and robust rate limiting.
- 🔐 **Member Accounts:** Supabase email/password and Google sign-in, emailed codes for sign-up and password recovery, profiles, order history and account deletion. `BRAKMASRA_AUTH_MODE` opens it separately from the store.
- 🛒 **Commerce:** Stripe Checkout with prices and stock checked on the server, stock reservations, signed webhooks and a daily payment check. It stays closed until Stripe and delivery are set up; until then a WhatsApp number can take orders instead.
- 🧰 **Control Room:** Products, stock, photos, collections, discounts, orders, reviews, messages, subscribers, team roles, site content and seasonal events, with an activity log.
- ⭐ **Customer Reviews:** Shop and product reviews that staff approve before they appear.
- 🌏 **Two Languages, Two Currencies:** English and Sinhala, LKR and USD.
- ♿ **Accessibility & SEO:** Content Security Policy (CSP), security headers, accessible focus states, reduced-motion support, sitemap, robots.txt, and dynamic social cards.
- ⚡ **Sleek UX:** Silky smooth route loading states and an immersive first-visit loader.

---

## 🛠️ Local Development

Requirements: **Node.js 24 LTS** (see `.nvmrc`) and **npm**.

```bash
# 1. Install dependencies
npm ci

# 2. Setup your local environment
copy .env.example .env

# 3. Spin up the dev server
npm run dev
```

🌐 Open [http://localhost:3000](http://localhost:3000) and enjoy the vibes.

> ⚠️ `npm run dev` uses whichever database your `.env` points at. To test safely, use the local one below.

### Local test database

A private copy for testing, separate from the live one. It needs Docker Desktop and the Supabase CLI.

```bash
npm run db:local         # Start it, with test products and sign-ins
npm run dev:local        # Run the site against it
npm run test:db          # Test checkout, roles, exports and reports against it
npm run db:local:reset   # Wipe it and load the test data again
npm run db:local:stop    # Stop it, keeping its data
```

---

## 🚦 Launch Gate System

Your production environment comes with a built-in safety net:

```env
BRAKMASRA_LAUNCH_MODE=on
BRAKMASRA_AUTH_MODE=
AUTH_DEMO_MODE=
```

- **`BRAKMASRA_LAUNCH_MODE=on`**: The public "coming soon" release. This server-only fail-safe closes cart, checkout and purchasing. A missing value also counts as on.
- **`BRAKMASRA_LAUNCH_MODE=off`**: Opens the cart and checkout screens. Card payment stays closed until every Stripe and delivery value in `.env.example` is set.
- **`BRAKMASRA_AUTH_MODE`**: `on` opens member sign-in even in launch mode, `off` keeps it closed, and empty follows the launch mode. It also needs the Supabase URL and publishable key.
- **`AUTH_DEMO_MODE=on`**: For local testing only! With launch mode off, it creates a fake member session without hitting Supabase. (Automatically disabled in production).

---

## 🔑 Environment Variables

Check `.env.example` to see exactly what you need. **Never commit your `.env` file!**

🔑 **Required for Production:**
- `NEXT_PUBLIC_SITE_URL`: Your exact domain (e.g., `https://brakmasra.com`)
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `RECOVERY_SIGNING_SECRET`: Signs password-recovery and account-deletion codes (32+ random characters)
- `CRON_SECRET`: Protects the daily maintenance job
- `BRAKMASRA_LAUNCH_MODE` and `BRAKMASRA_AUTH_MODE`: Control the launch gates

🔧 **Needed for some features:**
- `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM`: Contact alerts and account-deletion codes, sent through Resend
- `STRIPE_*`, `STORE_SHIPPING_*`: Card payments
- `DATABASE_URL`: Database tools such as `npm run db:studio`; the website itself uses the Supabase keys

> ⚠️ **SECURITY WARNING:** Never expose database URLs, Supabase secret keys, Stripe secrets, or email credentials through a `NEXT_PUBLIC_` variable!

---

## 🗃️ Database (Supabase + Drizzle)

The Supabase CLI manages migration history in `supabase/migrations/`. The older files in `db/migrations/` are kept for reference only; add new migrations to `supabase/migrations/`.

```bash
# Link your project, see what is waiting, then apply it
supabase link --project-ref YOUR_PROJECT_REF
supabase migration list
supabase db push
```

We use **Drizzle ORM** for incredible type-safe schema tooling (`db/schema.ts`). To browse the database that `DATABASE_URL` points at, run:
```bash
npm run db:studio
```

---

## 🚀 Deployment Checklist

Before going live on **Vercel**, ensure you have:
1. [ ] Set the exact HTTPS `NEXT_PUBLIC_SITE_URL` and use Node.js 24 LTS.
2. [ ] Keep `BRAKMASRA_LAUNCH_MODE=on` until payments, stock, and policies are ready.
3. [ ] Add server-only Supabase secrets in Vercel, never in GitHub source. Set `BRAKMASRA_AUTH_MODE=on` only when member sign-in is ready.
4. [ ] Apply the Supabase migrations **before** deploying the code that uses them, then verify RLS, email templates, and exact allowed callback URLs in the production project.
5. [ ] Paste `confirmation.html`, `recovery.html` and `magic_link.html` from `supabase/templates/`, with their subjects from `supabase/config.toml`, into Supabase (Authentication > Emails) in the same release as the code, then verify the six-digit sign-up code and the six-digit password-recovery flow. Recovery grants require a dedicated `RECOVERY_SIGNING_SECRET` (32+ random characters); there is no fallback to the Supabase secret. Members who only use Google confirm deleting their account with an emailed code, which needs that secret plus `EMAIL_PROVIDER_API_KEY` and `EMAIL_FROM`; without them, deletion stays closed for those members.
6. [ ] For payments, add a Stripe webhook to `https://YOUR_DOMAIN/api/webhooks/stripe` with the events listed in `.env.example`, then make a test-mode purchase, a cancelled one and a refund before using live keys.
7. [ ] Visitor rate limits need the real client address. Vercel is detected automatically; elsewhere set `TRUSTED_PROXY_PROVIDER`. Add a Vercel Firewall rate-limit rule for `/api/*` as a second layer.
8. [ ] Verify production routes, security headers, and access controls after deployment.
9. [ ] Require both CI jobs, "Lint, typecheck, test and build" and "Database tests", in the main branch ruleset.
10. [ ] Watch the daily maintenance job. It answers 503 while any overdue payment could not be checked, and the log says how many and how old.

These are deployment checks to perform, not a claim that the remote project has already been configured. See the [security review](docs/security-review-2026-10-15.md) for the October 2026 checks. Report security problems as described in [SECURITY.md](SECURITY.md).

---

## 🧪 Quality Gate

Run this command suite before committing to ensure pristine code quality:

```bash
npm run lint       # ESLint check
npm run typecheck  # TypeScript validation
npm test           # Vitest unit tests
npm run test:db    # Database tests (needs Docker)
npm run build      # Next.js production build
npm audit --omit=dev --audit-level=high  # Production dependency security gate
```

CI runs the same checks on every pull request. Work goes from a feature branch into `dev`, then from `dev` into `main`; pull requests into `main` from any other branch are refused.

---

## 🎨 Visual Assets

All bespoke hero images, account artwork, and product photography live in `public/images/`. The official brand mark is `logo.png`.

## Repository files

Commit application source, migrations, tests and the website assets in `public/`. Keep `.env` credentials, dependencies, build output, AI assistant configuration and the local `design/` workspace out of Git. The `design/` folder contains generation prompts, inspection reports and preview screenshots; references to it in older verification notes refer to local evidence. Ignoring it does not remove files already present in earlier commits.

Image preparation scripts can use local generation manifests when available. The website uses the committed images directly and does not require those manifests to build or run.
