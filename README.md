# Invoice Generator

Create and download PDF invoices, quotes, credit notes and purchase orders with
no signup. An account adds saved documents, share links, email and AI. Built to the spec in
`invoice-generator-feature-spec.md.pdf`.

## Run it

Two services, plus Postgres for anything involving an account. Guests can make
and download invoices without a database.

```bash
# Once
cd api && pip install -r requirements.txt && playwright install chromium
cp .env.example .env          # then set DATABASE_URL and JWT_SECRET
alembic upgrade head
cd ../web && npm install

# Terminal 1: API
cd api && uvicorn app.main:app --reload --port 8000

# Terminal 2: web app
cd web && npm run dev
```

Open http://localhost:3000. API docs are at http://localhost:8000/docs.

Python 3.11+ and Node 22.18+. Each service's `.env.example` explains its
settings. Optional features stay hidden or switched off until they have
credentials: paying for Pro, AI, email, Google sign-in, ads, visitor counts and
error tracking.

To make yourself an admin, sign up and then run
`cd api && python -m app.cli make-admin you@example.com`. The dashboard is at
`/admin`, and is also where an account can be put on Pro by hand.

## Test it

```bash
cd api && pytest              # add TEST_DATABASE_URL to include the database tests
cd web && npm test && npm run typecheck && npm run lint
```

The database tests are the ones that check one user can't reach another's
invoices and that plan limits hold. `api/tests/conftest.py` says how to run them.

## Layout

```
api/    FastAPI + headless Chromium. See api/README.md
web/    Next.js 16 App Router + TypeScript + Tailwind
        content/guides/  one markdown file per guide page
```

## What to know before changing things

**Money is never a float.** Every amount is an integer in the currency's minor
units (cents, paisa, fils). The arithmetic exists twice, in
`api/app/services/` and `web/src/lib/invoice/`, because the preview must update
as you type while the PDF is made on the server. **If you change one, change the
other.** The server is the authority.

**The invoice's markup exists twice too**, in `api/app/templates/invoice.html`
and `web/src/components/InvoiceDocument.tsx`. They share one stylesheet:
`api/app/templates/invoice.css`, copied to `web/src/styles/invoice.css`. A test
fails if the copies differ.

**A saved invoice is a snapshot.** Its totals, parties and logo are stored with
it and don't change when the account's details do.

**The printed words are in one file**, `api/app/templates/labels.json`, copied to
`web/src/lib/invoice/labels.json` and checked the same way. Add a language there
and it appears everywhere. The translations have not been checked by native
speakers.

**A team works in its owner's account.** Routes that touch invoices, clients or
limits depend on `Account`, which is the owner when a member calls. Use
`CurrentUser` only for what belongs to the person. See
`api/app/services/teams.py`.

**Pro comes from two places**: a subscription, or a gift from an admin. They are
kept apart, so ending one doesn't touch the other. Stripe's or Paddle's copy of a
subscription is the real one; `api/app/services/billing.py` stores what it last
told us. It must cope with events that repeat and arrive out of order. What is
particular to each is in `stripe.py` and `paddle.py` beside it.

**Plan limits are enforced in the API**, through `api/app/services/plans.py`.
Use `user.is_pro`, never `user.plan`: a plan can have expired.

## Deploying

- The API needs a real container because it runs Chromium. `api/Dockerfile`
  suits Railway, Fly or Render. Run `alembic upgrade head` in the same image on
  each release, and `python -m app.cli purge` daily.
- Recurring invoices are made by a timer inside the API, which is safe with more
  than one copy running. If your host puts the API to sleep, set
  `RECURRING_POLL_MINUTES=0` and run `python -m app.cli run-recurring` on a
  schedule instead.
- Point an uptime monitor at `/api/ready`. It answers 503 if the database or the
  PDF browser is down. Use `/health` for the host's own restart check.
- Set `APP_BASE_URL` to the https address, and a real `JWT_SECRET`.
- Set `TRUSTED_PROXY_HOPS`. `api/.env.example` explains how to count.
- Set `API_ORIGIN` and `NEXT_PUBLIC_SITE_URL` when building the web app.

- To sell Pro, follow the Stripe or the Paddle steps in `api/.env.example`. Do a
  whole purchase in test mode before going live: buy, cancel, change your mind, and
  let a renewal fail. Stripe needs a business in a country it supports. Both look
  after sales tax, as long as `STRIPE_TAX` is left as `managed`.

## Not built yet

- **Legal review.** `/privacy` and `/terms` are drafts and say so. Set `REVIEWED`
  in `web/src/components/LegalPage.tsx` once they have been checked.
- **Marking invoices paid by themselves.** A payment link is the user's own, from
  their own provider, so nothing tells this app when it has been used.
- **The app's own screens in other languages.** Only the documents are translated.

Rounding convention: the discount applies to the subtotal, then tax is charged on
the discounted amount. Confirm this suits your market before launch.
