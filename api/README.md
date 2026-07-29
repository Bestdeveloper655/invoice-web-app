# Invoice API

PDF rendering and totals for the invoice generator. FastAPI + headless Chromium.

## Run

```bash
conda activate invoice
uvicorn app.main:app --reload --port 8000
```

Docs at http://localhost:8000/docs.

## Endpoints

| Method | Path      | Purpose                                        |
| ------ | --------- | ---------------------------------------------- |
| `GET`  | `/health` | Liveness, plus whether Chromium is connected   |
| `POST` | `/render` | Invoice JSON → PDF bytes (A4 or Letter)        |
| `POST` | `/totals` | Invoice JSON → authoritative computed totals   |

## Test

```bash
pytest -q
```

## Layout

```
app/
├── main.py              FastAPI app, CORS, browser lifespan
├── config.py            Settings (env-driven)
├── schemas/invoice.py   The invoice contract — shared with the editor and AI
├── services/money.py    Minor-unit arithmetic and formatting
├── services/totals.py   The totals engine
├── pdf/renderer.py      Jinja → Chromium → PDF
└── templates/           Interim invoice template
```

## Two things to know

**Money is integers, never floats.** Every amount is in the currency's minor
units (cents, paisa, fils). `services/money.py` owns the conversion and
formatting; `services/totals.py` owns the arithmetic. Both are covered by tests
because a preview and a PDF disagreeing by a cent is the worst bug this product
can ship.

**The Jinja template is temporary.** It produces a real PDF today, but it
duplicates the layout the Next.js preview will also need. Once the editor
exists, `pdf/renderer.py:render_html` should be replaced by Playwright
navigating to the app's `/print` route, so a single React component drives both
the preview and the PDF. Nothing outside that file depends on how the PDF is
made.
