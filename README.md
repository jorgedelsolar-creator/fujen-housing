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

## Main workflow
Landlord publishes → Admin approves → Student searches → Student requests viewing → Landlord accepts → Student sees status + contact → Landlord marks visited.

## Database
See `sql/` for the schema (tables `profiles`, `listings`, `viewings`, `favorites`, `notifications`, `activity_log`, triggers and RLS policies).
