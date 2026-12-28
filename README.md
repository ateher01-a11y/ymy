# YMY portal

Global B2B marketplace for industry, trade and logistics: catalog, tenders (requests for supply), logistics offers with hot trips, and deals with built-in delivery and payment.

## Stack
Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · PostgreSQL · Prisma 6.

## Run locally
```bash
cp .env.example .env        # set DATABASE_URL
npm install
npx prisma migrate dev      # create tables
npm run seed                # demo data (fictional companies)
npm run dev                 # http://localhost:3000 → redirects to /en or /ru
```

## Deploy to your own server
See [deploy/README.ru.md](deploy/README.ru.md): one script (`deploy/install.sh`) sets up Node.js, PostgreSQL, pm2, nginx with HTTPS and cron on a clean Ubuntu/Debian VPS; `deploy/update.sh` updates the site.

## Structure
- `prisma/schema.prisma` — data model: companies, products with volume price tiers, tenders and bids, logistics offers, deals, currency rates.
- `src/app/[lang]/` — pages per locale (en, ru, zh, de, es, it, fr, tr, ar with RTL, pt): home, catalog, tenders, logistics.
- `src/dictionaries/` — UI translations.
- `src/config/site.ts` — brand and currencies (brand is configurable for regional versions).
- `src/proxy.ts` — redirects `/` to the visitor's language.

## Roadmap
1. Skeleton ✓ · 2. Companies and sign-in · 3. Catalog · 4. Tenders · 5. Logistics · 6. Deal · 7. Trust and admin · 8. Payments
