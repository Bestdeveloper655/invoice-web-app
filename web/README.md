# Web app

Next.js 16 (App Router), TypeScript and Tailwind. See the README one level up for
setup.

```bash
npm run dev          # http://localhost:3000, expects the API on :8000
npm test             # money rules, with Node's own test runner
npm run typecheck
npm run lint
npm run build
```

The browser only ever talks to `/api`, which `next.config.ts` proxies to the API
so that the session cookie stays on one hostname.

To add a guide, put a markdown file in `content/guides` with `title`,
`description` and `updated` at the top. Its page, index entry and sitemap entry
follow from that.
