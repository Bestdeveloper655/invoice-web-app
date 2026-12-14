# Invoice API

FastAPI, Postgres, and headless Chromium for PDFs. See the README one level up
for setup; interactive docs are at http://localhost:8000/docs.

## Routes

| Path | Who | Purpose |
| --- | --- | --- |
| `GET /health`, `GET /config` | Anyone | Liveness; which optional features are on |
| `POST /render`, `POST /totals` | Anyone | Invoice JSON to PDF; authoritative totals |
| `GET /share/{token}`, `.../pdf` | Link holder | Read-only view of a saved invoice |
| `/auth/*` | Anyone | Sign up, sign in, Google, password reset, profile |
| `/invoices/*` | Signed in | History, saving, status, duplicate, PDF, email |
| `/account/*` | Signed in | Data export and account deletion |
| `/ai/*` | Signed in | Text, photo or PDF to invoice; improve a description |
| `/clients/*` | Pro | Saved clients |
| `/admin/*` | Admin | Usage figures, users, changing a plan |

## Commands

```bash
pytest -q
ruff check .
alembic upgrade head
python -m app.cli make-admin you@example.com
python -m app.cli purge        # drop expired limits and tokens; run daily
```

## Layout

```
app/
├── main.py              App, browser lifespan, error tracking
├── config.py            Settings (env-driven)
├── models.py            Tables
├── schemas/invoice.py   The invoice contract, shared with the editor and AI
├── auth/                Passwords, sessions, rate limits
├── routers/             One file per group of routes above
├── services/            Money, totals, invoices, plans, mail, AI
├── pdf/renderer.py      Jinja -> Chromium -> PDF
└── templates/           The invoice document
```

## Things to know

**Money is integers, never floats.** Every amount is in the currency's minor
units (cents, paisa, fils). `services/money.py` owns the conversion and
formatting; `services/totals.py` owns the arithmetic. Both are covered by tests
because a preview and a PDF disagreeing by a cent is the worst bug this product
can ship.

**Chromium renders untrusted input.** It runs offline with scripts disabled, and
the schema accepts only an embedded PNG or JPEG as a logo. Keep both: a URL there
would be fetched from inside our network.

**Filter by owner.** Anything that reads a user's data goes through
`current_user` and filters on `user.id`. Fetching by id alone is how one customer
ends up reading another's invoices.
