# Fu Jen Housing

Housing platform for international students at Fu Jen Catholic University (class project, AI-Assisted Digital Product Development, imMBA).
By Jorge Del Solar · 戴喬治 · F15382021. Not an official Fu Jen University service.

## Stack
- Static single-page app: `index.html`, `assets/app.js`, `assets/styles.css` (vanilla JS, hash routes).
- Vendored libraries in `vendor/`: supabase-js v2, Leaflet 1.9 (OpenStreetMap tiles).
- Backend: Supabase project `fujen-housing` (Postgres + Auth + Storage), protected by Row Level Security.
- Deploy: GitHub → Vercel (no build step).

Only the publishable key is used in the browser. Never put a `sb_secret_*` key in this repo.

## Roles
| Role | Can |
|---|---|
| Visitor | Browse/search approved listings, see details and map |
| Student | + save favourites, request viewings, track/cancel them |
| Landlord | + publish/edit/archive own listings (go to review), accept/decline/complete viewings |
| Admin (housing office) | + moderation queue, approve/reject, verify landlords, change roles, suspend users, dashboard, CSV export, activity log |

## Demo accounts (password `FuJen2026!`)
- student@fujenhousing.demo – Ana García (student)
- student2@fujenhousing.demo – Lukas Weber (student)
- landlord@fujenhousing.demo – Lin Mei-Hua (verified landlord)
- landlord2@fujenhousing.demo – David Chen (landlord)
- admin@fujenhousing.demo – Housing Office Admin

## External APIs (keyless, called from the browser)
| API | Where | Value | Refresh |
|---|---|---|---|
| [Frankfurter](https://frankfurter.dev) `GET api.frankfurter.dev/v2/rates?base=TWD&quotes=…` | Find a home, listing page, Saved homes (💱 selector) | Rent and deposit also shown in the student's currency | Cached 60 min in localStorage, auto re-fetch, Refresh button, stale warning |
| [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) `POST overpass-api.de/api/interpreter` | Listing page → "What's nearby" + map icons | Nearest MRT, bus stop, convenience store, supermarket, food, clinic, laundromat with walking time | Cached 24 h per listing, Refresh button, backup server (kumi.systems) |

Both use the same pipeline: request → `response.ok` check → `json()` → render → `catch`, with a timeout, a loading state and an error state with Retry.

## Management dashboard (`#/admin`, admin only)
- KPIs: viewing requests, acceptance rate, new listings, new users (all for the selected period) and average live rent. Definitions are in the "KPI definitions" panel.
- Charts: line (activity over time, per day/week/month), pie (viewing requests by status), bar (demand by district, average rent by type, most viewed). Hover tooltips and "View data" tables.
- Start/end date filter with presets (7, 30, 90 days, this month, all time); alerts for pending listings, unanswered requests (> 48 h) and unverified landlords.
- Read-only (SELECT only). Access is enforced by Row Level Security (`is_admin()`), not only by the page. Auto-refresh every 60 s.

## Main workflow
Landlord publishes → Admin approves → Student searches → Student requests viewing → Landlord accepts → Student sees status + contact → Landlord marks visited.

## Database
See `sql/` for the schema (tables `profiles`, `listings`, `viewings`, `favorites`, `notifications`, `activity_log`, triggers and RLS policies).
