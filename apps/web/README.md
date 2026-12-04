# SchoolWarden web + mobile app

React + TypeScript + Vite + Tailwind, installable as a phone app (PWA). One codebase for every role:
a bottom tab bar on phones, a sidebar on laptops. English and Hindi on every screen.

| Role | Screens |
| --- | --- |
| Parent | Home (today's status, attendance %, rank, latest results), attendance calendar, marks, apply for leave, first-login DPDP consent |
| Teacher | Home, marks entry (draft → save → publish + lock), request a change to a published mark |
| Class teacher | + tick register (confirm before absences alert parents), leave approvals |
| Principal | Dashboard (present today, registers in, long absences, class-wise week), approve mark changes and leave, performance (class × subject, grade bands, top / need help) |
| Accountant | Signs in; fees arrive in Phase 2 |

**Data rule (same as the architecture doc):** screens read straight from Supabase, and RLS decides what each
user sees. Every write with a business rule goes through the API (`apps/api`), which runs it as the signed-in user.

## Run locally

```bash
cd apps/web
cp .env.example .env.local   # Supabase URL + publishable key, API URL
npm install
npm run dev                  # http://localhost:5173
```

Sign-in is phone OTP. With the seeded demo users, add the test numbers in Supabase
(Authentication → Sign In / Providers → Phone → test OTPs, code `123456`):
`919000000001` principal, `…002` class teacher 7A, `…003` English/Hindi teacher, `…004` accountant,
`…011` parent of Aarav, `…012` parent of Diya and Kabir.

## Build and deploy

`npm run build` writes `dist/` (static files plus a service worker). Cloudflare Pages serves it; `public/_redirects`
sends every path to `index.html` so deep links work. Set the three `VITE_*` variables per environment in Pages.
