# Invoice Generator

A no-signup invoice generator: fill in a form, watch a live preview, download a
PDF. Built to the spec in `invoice-generator-feature-spec.md.pdf`.

This repo currently contains the **fast slice** — editor, live preview, and PDF
download. Accounts, ads, billing, and the AI features are later phases; the
schema and totals engine here are what they attach to.

## Run it

Two services. Both need to be running, and both live in the `invoice` conda env
— Node 22 is installed there alongside Python, so a single `conda activate`
covers each terminal.

```bash
# Terminal 1 — API (PDF rendering + authoritative totals)
conda activate invoice
cd api && uvicorn app.main:app --reload --port 8000

# Terminal 2 — web app
conda activate invoice
cd web && npm run dev
```

Open http://localhost:3000. API docs are at http://localhost:8000/docs.

## Layout

```
api/    FastAPI + headless Chromium — see api/README.md
web/    Next.js 15 App Router + TypeScript + Tailwind
```

## The two things that matter most

**Money is never a float.** Every amount is an integer in the currency's minor
units (cents, paisa, fils). The arithmetic exists twice — `api/app/services/`
in Python and `web/src/lib/invoice/` in TypeScript — because the preview must
update as you type while the PDF must be rendered server-side. Both implement
the same rules and both are covered by tests. **If you change one, change the
other**, and keep `POST /totals` as the tiebreaker: the server is the
authority, the client is an optimistic mirror.

**The invoice layout also exists twice** — `api/app/templates/invoice.html` for
the PDF and `web/src/components/InvoicePreview.tsx` for the preview. This is
deliberate for now but is technical debt, not a design: the intended end state
is a Next.js `/print` route that Playwright navigates to, so one React
component drives both. Until then, treat any visual divergence as a bug.

## Known follow-ups

- **Playwright needs a real container** — the API cannot run on serverless.
  `api/Dockerfile` targets Railway / Fly / Render.
- Next.js is on 15.5.x. Node 22 also satisfies Next 16, so that upgrade is
  available whenever it's worth the churn — there's no pressure to take it.
- Rounding convention: discount applies to the subtotal, then tax is charged on
  the discounted amount. Confirm this matches your market before launch.
