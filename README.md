# RodaCerta web app

This folder is the project root. It supports Vercel's serverless functions and a Node.js web service on Render.

## Routes

- `/` — public catalog; reads only the public catalog RPC.
- `/gestao.html` — staff login and stock management.
- `/api/config` — returns the Supabase URL and publishable key.
- `/api/identify` — verifies staff access, limits daily usage, and compares a staff photo against up to 24 filtered stock photos.

## Render setup

Create a **Web Service** (not a Static Site), set the service root directory to `live-site`, use `npm install` as the build command and `npm start` as the start command. `server.js` serves the public pages and routes `/api/config` and `/api/identify` to the existing handlers. Set the required environment variables below in the Render dashboard.

For Vercel, keep this folder as the project root; `vercel.json` continues to route `api/*.js` as serverless functions.

## Environment variables (Vercel or Render)

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` — secret; server only
- `OPENAI_API_KEY` — secret; server only
- `OPENAI_VISION_MODEL` — optional; defaults to `gpt-5.4-mini`
- `AI_DAILY_LIMIT` — optional; defaults to `20` per authorized user
- `WHATSAPP_NUMBER` — optional; digits with country code, defaults to the number already provided for the store
- `INSTAGRAM_URL` — optional; full public Instagram profile URL
- `YOUTUBE_URL` — optional; full public YouTube channel URL

For a new Supabase project, run `supabase/schema.sql` and then `supabase/upgrade_inventory_features.sql` in the SQL Editor. For a project that already uses the original schema, run only `upgrade_inventory_features.sql` once. Add staff users to `public.admin_users`; leave public signups disabled.

The upgrade adds a curated starting list of wheel brands from Brazilian retail catalogs and international wheel-brand catalogs. It is intentionally not described as exhaustive; staff can register additional names, with case-insensitive duplicate prevention. Customer Instagram and YouTube buttons appear after those URLs are set in the Render or Vercel environment. The WhatsApp button uses `WHATSAPP_NUMBER` or the previously supplied store number.

The new inventory-cost dashboard calculates on-hand cost from dated stock batches. Existing stock is backfilled as a batch, but old records did not contain purchase cost; those lots start at zero. To fill an old model's missing cost, edit that model and enter its standard cost. That value fills active zero-cost batches while keeping batches with recorded costs unchanged. Future entries should use the actual cost and date for each receipt. Older movements may also lack recorded sale and cost values, so period margins become complete from movements recorded after the upgrade. Reported margin is gross and uses the configured/promotional sale price; it excludes other expenses.

Never place Supabase's secret key or the OpenAI key in client code, Git, or public files.
