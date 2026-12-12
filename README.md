# Virtual Bookshop Web

Frontend dashboard for the Virtual Bookshop API.

## Stack

- React 19
- TypeScript
- Vite

This setup is a strong default for your use case: fast startup, simple deployment, and easy API integration while still feeling modern.

## API Requirements

The app expects the backend API to be running locally and available at:

- http://localhost:3000

The frontend calls the backend directly at `http://localhost:3000`.
Backend CORS should allow `http://localhost:5173` during local development.

Swagger docs:

- http://localhost:3000/api-docs/

To target a different backend URL, set:

- VITE_API_BASE_URL

You now have a local env file in the project root:

- .env

Current default:

- VITE_API_BASE_URL=http://localhost:3000

Example:

```powershell
$env:VITE_API_BASE_URL="http://localhost:4000"; npm run dev
```

Customer reservation hours behavior:

- Must be positive.
- If omitted, defaults to 24 hours in the UI.
- Backend is the source of truth for max reservation-hours limits.

## Run Locally

```powershell
npm install
npm run dev
```

Open:

- http://localhost:5173

## Build

```powershell
npm run build
npm run preview
```

## Deployment (Render)

This app uses React Router with browser history. To support page refresh on nested routes (for example `/admin/catalog`), Render must rewrite all paths to `index.html`.

If deploying via blueprint, this repository already includes `render.yaml` with the required rewrite:

```yaml
routes:
	- type: rewrite
		source: /*
		destination: /index.html
```

If your Render service was created manually (without blueprint):

1. Open your service in the Render dashboard.
2. Go to Redirects/Rewrites.
3. Add a rewrite rule: source `/*` -> destination `/index.html` (Rewrite/200).

Without this rewrite, direct URL entry or browser refresh on nested pages will return a 404.

## Current Features

- Public book collection with self-service reservations
- Quick Sale screen for stewards: tap books, then take full payment, a deposit, or reserve only
- Orders & Balances: search a member to see what they paid, what is left to complete, or what the bookshop owes them; take payments and record refunds
- Books (catalogue, Excel stock upload, thumbnails), Stock, Reports (sales, cash taken, stock overview) and Staff Users
- Responsive layout: bottom tab bar and card layouts on phones, two-column layouts on tablets and desktops

## Routes

- / (public book collection)
- /login
- /admin/sell
- /admin/reservations
- /admin/catalog
- /admin/stock
- /admin/reconciliation
- /admin/staff-users

## Page addresses and refresh

This is a single-page app, so the host has to answer every page address (for example `/admin/catalog`) with `index.html`.

- The build writes a copy of `index.html` at each page address (see `PAGE_ROUTES` in `vite.config.ts`), plus `404.html`. A refresh or a direct link therefore works on any static host with no extra settings. Add new routes to that list.
- `render.yaml` also declares a rewrite of `/*` to `/index.html`. It only takes effect if the Render service was created from the blueprint. Otherwise add it by hand: Render dashboard > the static site > Redirects/Rewrites > Source `/*`, Destination `/index.html`, Action Rewrite.
