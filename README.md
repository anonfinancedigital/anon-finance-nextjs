This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Tests

```bash
npm run test:unit   # Vitest, *.test.ts
npm run test:int    # Vitest, *.int.test.ts (single thread, uses .env.test)
npx playwright install chromium   # once, downloads the browser for e2e
npm run e2e         # Playwright on next build && next start (port 3100, .env.test)
```

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy

Production lives in a separate repo/remote (`anonfinancedigital/anon-finance-nextjs`), deployed on Vercel, with Postgres on Neon. This working repo (`raphaelburiti/orcamento`) is the dev/personal one.

```bash
git remote -v
# origin -> raphaelburiti/orcamento        (this repo, dev)
# anon   -> anonfinancedigital/anon-finance-nextjs  (production)
```

To ship a feature branch to production:

1. Push the branch to `anon`: `git push anon <branch>`.
2. Open/merge a PR on `anonfinancedigital/anon-finance-nextjs` against `anon/main` (`gh pr create --repo anonfinancedigital/anon-finance-nextjs --base main --head <branch>` — requires a GitHub account that's a collaborator there; the default `gh` login may not be). Merging triggers the Vercel deploy.
3. If the branch added a Drizzle migration, run it against the **production** database before/alongside the deploy — Vercel's build does not run migrations automatically:
   ```bash
   DATABASE_URL="<production connection string from console.neon.tech, production branch>" npm run db:migrate
   ```
   Verify with a quick check in the Neon SQL editor, e.g. `select to_regclass('public.<new_table>');`.

The easiest way to deploy a Next.js app from scratch is the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme). Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
