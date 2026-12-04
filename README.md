# Rodic Contractor Grievance Portal

A full-stack grievance redressal demo for the Assignment 2 case study. The portal gives contractors a private company-scoped register and gives project officers and admins a routed workflow with working-day SLAs, pause/resume support, escalation, audit history, and notifications.

## Run locally

Requirements: Docker Desktop with Docker Compose.

```powershell
docker compose up --build
```

Open the frontend at [http://localhost:5173](http://localhost:5173). The API health check is at [http://localhost:3000/api/health](http://localhost:3000/api/health). MongoDB, sample records, users, routing, and the demo holiday are initialized automatically. Stop with `Ctrl+C`; data persists in Docker volumes.

To run the application directly instead, install Node.js 22+, start MongoDB, copy `.env.example` to `.env`, then run:

```powershell
npm install
npm run dev:api
npm run dev:web
```

The direct commands run in separate terminals. For a test seed against a running MongoDB, use `npm run seed`.

The API starts listening even if MongoDB is temporarily unreachable, then retries the database connection with a delay that grows to 30 seconds. Check `http://localhost:3000/api/health`: a `503` with `"database":"unavailable"` means the API is up but cannot currently reach MongoDB. For Atlas, verify the cluster is active, your current public IP is allowed in **Network Access**, and the URI uses a MongoDB database user's credentials. IP allowlist changes or network/firewall restrictions can make Atlas connectivity intermittent; allow outbound access to Atlas on port `27017`.

## Demo accounts

All demo accounts use `RoadDemo2026!`:

| Role | Email |
| --- | --- |
| Contractor (Company Alpha) | `contractor@rodic.demo` |
| Contractor (Company Beta; privacy test account) | `other-contractor@rodic.demo` |
| Level 1 package engineer | `l1@rodic.demo` |
| Level 2 project director | `l2@rodic.demo` |
| Level 3 chief engineer | `l3@rodic.demo` |
| Admin | `admin@rodic.demo` |

Change demo credentials and `JWT_SECRET` before deploying anywhere beyond a local demo. The included Docker Compose credentials are for local evaluation only.

## Architecture

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, Recharts, and Lucide icons.
- **API:** Node.js 22, Express, TypeScript, JWT authentication, and Mongoose.
- **Database:** MongoDB. Grievances snapshot the route selected at submission so later routing edits do not reassign existing cases.
- **SLA calendar:** Luxon in `Asia/Kolkata`. Sundays, 2nd/4th Saturdays, and database holidays are non-working days.
- **Automation:** `node-cron` polls persistent deadlines each minute and runs a catch-up pass at API startup. A conditional `findOneAndUpdate` checks the grievance's current level, status, and due date before moving it; competing workers can only advance the same deadline once.
- **Uploads:** Multer saves PDF/JPEG/PNG/WebP attachments to a Docker volume. The API checks grievance access before serving a file.
- **Tests:** Jest unit tests for calendar edge cases and authorization/privacy rules; scheduler checks cover atomic claim conditions.

### One-command startup

Docker Compose starts MongoDB, the API, and Vite. The API waits for MongoDB's health check, upserts demo accounts/packages/routing/holiday data, and adds a stable set of sample grievances spanning both contractors, all three officer levels, and submitted, in-review, awaiting-contractor, resolved, closed, and breached states. Sample records are inserted only once and are not overwritten on restart. The scheduler uses stored dates rather than in-memory timers, so it can catch up after a restart. Multiple API instances may poll; the database compare-and-set conditions make each escalation transition idempotent.

## Core behavior

- Contractors can create grievances only for their assigned packages and can view only their own company's grievance data.
- Officers can see cases currently assigned to them; admins can administer the full register.
- Officer-only notes and their attachments are stored separately from contractor-visible messages and attachments. Contractor grievance and history responses redact internal notes and routing metadata; no contractor endpoint returns an internal-note body.
- SLA starts with Level 1 acknowledgement due in 2 working days and Level 1 resolution due in 7 working days. Each escalated level receives 5 working days.
- A grievance in `Awaiting contractor` is excluded from overdue processing. On contractor response, its current deadline and related SLA deadline are shifted by the working days paused.
- A resolved case can be accepted or disputed within 10 working days. Without a contractor response, a persisted deadline is auto-closed by the scheduler.
- Each status change and escalation generates in-app and email-channel outbox entries; the UI presents the in-app notifications.
- The officer dashboard displays active cases by level and category, working-day ageing, breach rate by currently assigned officer, and average working-day resolution time.
- Workflow audit history records changes to status, ownership, deadlines, pause state, and escalation fields with old/new values. Public replies, attachments, and private-note actions are also recorded with appropriate visibility; contractor history excludes private notes and routing identifiers.
- Similar-subject cases by the same company, package, and category within 30 days are detected using token Jaccard similarity, then the contractor can link the new record to an earlier grievance.
- Admins can manage users, packages, category/package routing, holidays, and the development test clock.

## Test clock and panel scenario

The development-only test clock is persisted in MongoDB and is used by deadline calculations and background processing. Admins can set it in **Settings → Test clock**. It is not available when `NODE_ENV=production`.

The seeded holiday is Monday, December 7, 2026. A quick calendar check is to submit at Friday, December 4, 2026, 17:00 IST and inspect the Level 1 acknowledgement deadline. You can then place a case in **Awaiting contractor**, advance the test clock over two working days, reply as the contractor, and verify that the deadline shifts forward by two working days. Advance past each due time and allow the minute poll or restart the API to verify catch-up and single escalation per level.

## Assumptions and boundaries

- At or before 18:00, the SLA retains the submission's time of day while adding working dates. Submissions strictly after 18:00 start at 09:00 on the next working day, with the deadline at the end of the final counted working day (18:00).
- First and third Saturdays are working days; second and fourth Saturdays are not. A fifth Saturday is treated as working.
- Paused-day counting excludes the day the information request was made and includes each working date through the contractor's reply date.
- The Rodic-assigned variant has not been provided. Variant-specific behavior remains unimplemented until assigned; no variant is silently assumed.
- Email is represented in the outbox; this demo does not connect to a real email provider.
- Attachments are limited to 10 MB per file and the API accepts PDF, JPEG, PNG, and WebP.
- Stretch features (PDF acknowledgement letter, satisfaction rating, Excel export) are intentionally deferred until the required workflow and tests are complete.

## API outline

- `POST /api/auth/login` — authenticate and return an eight-hour bearer token.
- `/api/grievances` — list/create company-scoped grievances; details and actions are under `/api/grievances/:id`.
- `POST /api/grievances/:id/actions` — acknowledge, start review, request information, reply, resolve, accept, or dispute.
- `/api/grievances/:id/internal-notes` — officer-only notes and private attachments.
- `/api/notifications` — recipient-scoped in-app outbox view.
- `/api/dashboard` — officer/admin metrics.
- `/api/admin/holidays`, `/api/admin/routing`, `/api/admin/users`, `/api/admin/packages`, `/api/admin/test-clock` — administrator controls.

## Validation

```powershell
npm test
npm run build
```
