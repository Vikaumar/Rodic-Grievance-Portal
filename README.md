# Rodic Contractor Grievance Portal

> A full-stack MERN grievance redressal portal for road-project contractors, officers, and administrators. Built with JavaScript and JSX.

[![Open the GitHub repository](https://img.shields.io/badge/GitHub-source-blue?logo=github)](https://github.com/Vikaumar/Rodic-Grievance-Portal)
[![MERN](https://img.shields.io/badge/Stack-MERN-3f9c5a)](https://www.mongodb.com/mern-stack)
[![JavaScript](https://img.shields.io/badge/Language-JavaScript-f7df1e?logo=javascript&logoColor=222)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![React](https://img.shields.io/badge/React-18-149eca?logo=react)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)

The portal turns contractor letters and emails into a routed, auditable workflow with working-day SLAs, private officer notes, notifications, and escalation. It is built for **Assignment 2** of the Rodic Full Stack Developer case study.

## Jump to

- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [Guided demo](#guided-demo)
- [Architecture](#architecture-at-a-glance)
- [Data model](#data-model)
- [Project layout](#project-layout)
- [Grievance workflows](#grievance-workflows)
- [Roles and permissions](#roles-and-permissions)
- [SLA rules](#sla-calendar-and-escalation)
- [API map](#api-map)
- [Configuration](#configuration)
- [Tests and quality checks](#tests-and-quality-checks)
- [Troubleshooting](#troubleshooting)
- [Known boundaries](#known-boundaries)

## Quick start

### Option A: Docker Compose

Requirements: Docker Desktop with Compose enabled.

```powershell
docker compose up --build
```

Open the **[web portal](http://localhost:5173)**. The API gateway health check is at **[localhost:3000/api/health](http://localhost:3000/api/health)**. Compose starts MongoDB, the gateway, identity, grievance, notification, and SLA services, and the web app. The identity service seeds demo users, routing, a holiday, and sample grievances. MongoDB data and uploaded files persist in Docker volumes.

Stop the services with `Ctrl+C`.

### Option B: Run services locally

Requirements: Node.js 22+ and a reachable MongoDB instance.

```powershell
Copy-Item .env.example .env
npm install
```

Set `MONGODB_URI` in `.env`, then run MongoDB and each service in a separate PowerShell terminal. The gateway expects the four API services on ports 3001-3004:

```powershell
$env:PORT = "3001"; npm run dev:auth
```

```powershell
$env:PORT = "3002"; npm run dev:grievance
```

```powershell
$env:PORT = "3003"; npm run dev:notifications
```

```powershell
$env:PORT = "3004"; npm run dev:sla
```

```powershell
npm run dev:gateway
```

```powershell
npm run dev:web
```

The portal is available at [http://localhost:5173](http://localhost:5173). The gateway health endpoint reports whether all four services are ready. To load or refresh demo fixtures against the configured database:

```powershell
npm run seed
```

> Keep `.env` local. It is ignored by Git; `.env.example` contains placeholders and is safe to share.

## Demo accounts

All seeded demo accounts use the local-only password **`RoadDemo2026!`**.
The seed also creates configured routes, the demo holiday, and ten repeatable grievance scenarios across workflow states.

| Role | Email | What to explore |
| --- | --- | --- |
| Contractor - Company Alpha | `contractor@rodic.demo` | Raise and track grievances for the assigned company |
| Contractor - Company Beta | `other-contractor@rodic.demo` | Verify company isolation |
| Level 1 package engineer | `l1@rodic.demo` | Acknowledge, review, request information, add private notes, resolve |
| Level 2 project director | `l2@rodic.demo` | Work on cases escalated to Level 2 |
| Level 3 chief engineer | `l3@rodic.demo` | Work on Level 3 cases and inspect final SLA breaches |
| Administrator | `admin@rodic.demo` | Manage users, packages, routing, holidays, and the development test clock |

These are demo credentials, not production credentials. Replace them and set a strong `JWT_SECRET` before any non-demo deployment.

## Guided demo

1. Sign in as `contractor@rodic.demo` and open **Raise a grievance**.
2. Select an assigned package and a category. Add a subject, description, optional amount/reference, and up to five attachments.
3. If a similar grievance appears, choose **Link and submit** to connect it instead of creating a duplicate.
4. Sign in as `l1@rodic.demo`. Acknowledge the case, start review, request information, or add an officer-only note.
5. Return to the contractor account and reply to the request. The paused SLA resumes with its deadline extended by the paused working days.
6. Resolve the case with a written response. The contractor can accept it or dispute it within the 10-working-day window.
7. Open **Overview** and **Notifications** to inspect the dashboard, audit trail, and status/escalation messages.
8. Use the admin test clock to advance a due case and observe the immediate escalation. The SLA worker also runs a catch-up pass when it starts.

### Panel calendar scenario

The demo holiday list includes **Monday, December 7, 2026**. Set the test clock to **Friday, December 4, 2026 at 17:00 IST**, submit a grievance, and inspect its Level 1 acknowledgement deadline: **Tuesday, December 8 at 17:00 IST**. Place the grievance in **Awaiting contractor**, advance the clock over two working days, reply as the contractor, and check that the deadline moves forward by exactly two working days.

To exercise escalation, advance beyond the current deadline. Changing the development test clock triggers an immediate SLA check; the regular minute poll and startup catch-up remain active. Repeating the check must not duplicate an escalation.

## Architecture at a glance

The browser sends its existing API requests through an Express gateway. The gateway routes identity, grievance, and notification requests to separate API processes; an independent SLA worker handles deadline escalation and auto-close. These services initially share the existing MongoDB database to preserve behavior during the split. Attachments are stored in a Docker volume rather than an external object store.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph BrowserLayer["Browser"]
        Browser["Desktop or mobile browser"]
        Portal["React and JavaScript portal"]
    end
    subgraph ApiLayer["API services"]
        Gateway["Express API gateway"]
        Identity["Identity service"]
        Grievance["Grievance service"]
        Notifications["Notification service"]
        Scheduler["SLA worker"]
    end
    subgraph DataLayer["Data and file storage"]
        Mongo[("MongoDB")]
        Uploads[("Docker uploads volume")]
    end

    Browser -->|"opens the portal"| Portal
    Portal -->|"JSON requests and file uploads"| Gateway
    Gateway -->|"authentication and users"| Identity
    Gateway -->|"case workflow and administration"| Grievance
    Gateway -->|"recipient notifications"| Notifications
    Identity -->|"reads and writes"| Mongo
    Grievance -->|"reads and writes"| Mongo
    Grievance -->|"stores and serves attachments"| Uploads
    Notifications -->|"reads and updates"| Mongo
    Scheduler -->|"claims due deadlines atomically"| Mongo
    Scheduler -->|"records escalation and closure"| Mongo
```

### Technology stack

| Layer | Technology | Version | Purpose |
| --- | --- | --- | --- |
| Web | React, Vite, JavaScript, JSX | 18, 6, ES2022 | Responsive role-based portal |
| UI | Tailwind CSS, Lucide, Recharts | 3.4, 0.468, 2.15 | Styling, icons, and dashboard charts |
| API | Node.js, Express, JavaScript | 22, 4.21, ES2022 | Gateway and independently running domain services |
| Authentication | JSON Web Token, bcryptjs | 9.0, 2.4 | Bearer sessions and password hashing |
| Persistence | MongoDB, Mongoose | 7, 8.9 | Grievances, routing, users, audit, and outbox |
| SLA calendar | Luxon | 3.5 | Working-day calculations in `Asia/Kolkata` |
| Background work | node-cron | 4.6 | Independent SLA worker with minute polling and startup catch-up |
| Attachments | Multer | 2.0 | Validated uploads to local or Docker storage |
| Tests | Jest | 29.7 | Calendar, privacy, and scheduler coverage |
| Local environment | Docker Compose | Compose | One-command MongoDB, gateway, four API services, and web startup |

### Data and architectural decisions

- Identity, grievance, notification, and SLA services currently use one shared MongoDB database. This keeps the first service split compatible with existing data; independent databases and asynchronous event messaging are a future migration.
- MongoDB stores users, packages, package/category routing, grievances, holidays, audit events, notifications, and the development test clock.
- Grievances retain a **routing snapshot** at submission. Updating a route affects new cases, not cases already in progress.
- Deadline polling uses conditional database updates, so concurrent API instances cannot claim the same escalation transition twice. Deadlines are persisted, allowing the scheduler to catch up after a restart.
- Internal notes and their attachments are separate from contractor-visible messages and files. Contractor responses redact private notes and routing identifiers.
- Email is represented as an outbox channel; this demo does not connect to an email provider. In-app messages appear in **Notifications**.
- See the [detailed architecture and component map](docs/architecture.md).

### Data model

| Record | What it stores |
| --- | --- |
| User | Login identity, role, contractor company, and package assignments |
| Project package | Project package identifier, display name, and contractor company |
| Routing | Level 1, Level 2, and Level 3 officers for a package/category pair |
| Grievance | Case details, state, assignment snapshot, attachments, messages, and SLA dates |
| Holiday | A named non-working date used by the business calendar |
| Audit event | Actor, action, field, old/new values, and event time |
| Notification | Recipient, channel, message, and read state |
| Setting | Persistent development controls such as the simulated clock |

### Security boundaries

- Passwords are stored as bcrypt hashes. Login returns an eight-hour JWT, and the login route is rate-limited.
- Contractors are restricted to their company and assigned packages; officers are restricted to grievances assigned to them; admins can manage project-wide settings.
- Internal notes and private attachments require an officer/admin role and are filtered from contractor APIs and history.
- Uploads are limited to five files per request and 10 MB per file; accepted types are PDF, JPEG, PNG, and WebP.

## Grievance workflows

### Status lifecycle

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    Submitted["Submitted"] --> Acknowledged["Acknowledged"]
    Acknowledged --> Review["Under review"]
    Review --> Awaiting["Awaiting contractor"]
    Awaiting --> Review
    Review --> Resolved["Resolved"]
    Acknowledged --> Resolved
    Resolved --> Closed["Closed"]
    Resolved --> Reopened["Reopened"]
    Reopened --> Review
```

### SLA escalation

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    Submit["Contractor submits"] -->|"package and category route"| LevelOne["Level 1"]
    LevelOne -->|"deadline expires"| LevelTwo["Level 2"]
    LevelTwo -->|"deadline expires"| LevelThree["Level 3"]
    LevelThree -->|"final deadline expires"| Breached["Breached"]
    LevelOne -->|"written resolution"| ResolvedState["Resolved"]
    LevelTwo -->|"written resolution"| ResolvedState
    LevelThree -->|"written resolution"| ResolvedState
    ResolvedState -->|"contractor accepts"| ClosedState["Closed"]
    ResolvedState -->|"contractor disputes"| ReopenedState["Reopened"]
    ReopenedState -->|"returns to assigned officer"| AssignedReview["Assigned level review"]
    AssignedReview -->|"continues work"| ResolvedState
    Admin["Administrator"] -->|"maintains routes and holidays"| Routing["Routing and calendar"]
    Routing -->|"used for new cases"| LevelOne
```

### Roles and permissions

| Role | Main capabilities |
| --- | --- |
| Contractor | Create grievances for assigned packages, view only their company's cases, attach files, reply to information requests, accept or dispute resolutions |
| Level 1 officer | Acknowledge, review, request contractor information, add internal notes and attachments, resolve with a written reply |
| Level 2 officer | Receive escalations routed to Level 2, review, request information, add private notes, resolve |
| Level 3 officer | Receive escalations routed to Level 3, review, add private notes, resolve, monitor final SLA breaches |
| Admin | Manage users, packages, package/category routing, holidays, and the development-only test clock; extend active case deadlines with a required reason; view project-wide dashboard data |

## SLA calendar and escalation

| Stage | Target | What happens when its deadline expires |
| --- | --- | --- |
| Level 1 acknowledgement | 2 working days | Escalates to the next configured level if still due |
| Level 1 resolution | 7 working days | Escalates to Level 2 |
| Level 2 resolution | 5 working days | Escalates to Level 3 |
| Level 3 resolution | 5 working days | Marks the grievance as breached |
| Contractor dispute window | 10 working days after resolution | Contractor can accept, or dispute before expiry |
| Auto-close | 10 working days after resolution | Closes automatically if the contractor does not respond |

**Working-day rules:** times use IST; Sundays, the 2nd and 4th Saturdays, and configured holidays are skipped. First, third, and fifth Saturdays count as working days. A submission strictly after 18:00 starts at 09:00 on the next working day; 18:00 exactly is not after the cutoff.

When the status is **Awaiting contractor**, the SLA clock pauses. A contractor reply resumes the workflow and moves the current deadline forward by the paused working days. The case detail shows the original and current deadline.

Admins can extend an active, running SLA by 1-30 working days before its current deadline. Each extension requires a reason and is recorded with the previous deadline, new deadline, administrator, and time. The development test clock remains a separate simulation control; it is persisted in MongoDB and is available under **Settings → Test clock** when `ENABLE_TEST_CLOCK=true` and `NODE_ENV` is not `production`.

## Dashboard and audit trail

Officer and administrator dashboards provide:

- Open grievances by resolution level and category
- Ageing buckets: 0-7, 8-15, 16-30, and over 30 working days
- Breach rate by currently assigned officer
- Average resolution time in working days
- Submission and resolution activity over the last four months

The activity history groups user actions and important SLA milestones (escalations, final breaches, and automatic closures) into concise entries rather than listing each changed field. Full field-level audit records remain stored. Contractor-facing history omits internal-note events and routing identifiers. When a deadline escalation moves a case out of an officer's active queue, the former assignee sees a read-only handoff summary on both the dashboard and Grievances page, including the reason, missed deadline, transfer time, and any admin extension that led to the missed deadline. This does not restore access to the case details.

## API map

All endpoints except health and login require a bearer token unless marked otherwise. Access is additionally scoped by role, assigned officer, or contractor company.

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Gateway and downstream service readiness |
| `POST /api/auth/login` | Public | Authenticate and return an 8-hour JWT |
| `GET /api/auth/me` | Signed in | Return the current user |
| `GET /api/grievances` | Signed in | List company-scoped or assigned grievances |
| `POST /api/grievances` | Contractor | Create and route a grievance |
| `GET /api/grievances/duplicates` | Contractor | Find possible matching cases |
| `GET /api/grievances/:id` | Signed in | Read an accessible grievance and its visible history |
| `POST /api/grievances/:id/actions` | Signed in | Acknowledge, review, pause, reply, resolve, close, or dispute |
| `POST /api/grievances/:id/deadline-extensions` | Admin | Extend an active SLA by 1-30 working days with a required reason |
| `/api/grievances/:id/attachments` | Signed in | Add or download accessible public attachments |
| `/api/grievances/:id/internal-notes` | Officer or admin | Add private notes and private attachments |
| `GET /api/grievances/:id/history` | Signed in | Read privacy-filtered user activity summaries |
| `/api/notifications` | Signed in | Read and mark recipient-scoped notifications |
| `GET /api/dashboard` | Officer or admin | Load operational metrics and former-assignee handoff summaries |
| `/api/admin/holidays`, `/api/admin/routing`, `/api/admin/users`, `/api/admin/packages` | Admin | Manage project configuration |
| `/api/admin/test-clock` | Admin in development | Read, set, or clear the simulated server time |

## Configuration

Copy `.env.example` to `.env` for local development. Do not commit the real `.env` file.

| Variable | Example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Test clock is unavailable in production |
| `PORT` | `3000` | Port for a service process; Compose uses port 3000 inside each container |
| `SERVICE_ROLE` | `monolith` | Optional API process role: `auth`, `grievance`, `notifications`, or `sla`; Compose sets this per service |
| `MONGODB_URI` | `mongodb://localhost:27017/grievances` | Local MongoDB or an Atlas connection string |
| `JWT_SECRET` | `replace-this-with-a-long-random-secret` | Use a long, unique secret outside the local demo |
| `UPLOAD_DIR` | `./uploads` | Attachment storage directory |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed web origin |
| `ENABLE_TEST_CLOCK` | `true` | Enables the development-only test clock |
| `VITE_API_URL` | `http://localhost:3000` | Optional web app API origin; set in `apps/web/.env` or the Vite process environment |

### MongoDB Atlas checklist

1. Confirm the Atlas cluster is running and the database user credentials are valid.
2. Allow the current public IP under **Network Access**.
3. Check that the network/firewall permits outbound MongoDB traffic.
4. URL-encode special characters in the database user's password within the URI.
5. Keep the URI only in `.env` or your hosting provider's secret settings; never paste it into source control or public issue reports.

The gateway health check returns `503` while any service is unavailable. Each API service retries its MongoDB connection with capped backoff and reports readiness only after initialization.

## Tests and quality checks

```powershell
npm test
npm run build
npm audit
```

The Jest suite covers:

- Working-day calculations for holidays, Saturdays, after-cutoff submissions, and paused clocks
- Contractor/company authorization and private-note/routing privacy boundaries
- Conditional escalation claims when scheduler runs compete

The frontend is production-built with Vite. The application source is plain JavaScript and JSX; no TypeScript compiler or type definitions are required. Browser end-to-end coverage is not currently included.

## Project layout

| Path | Contents |
| --- | --- |
| `apps/web/src/` | React JSX portal screens, client-side API calls, and styles |
| `apps/gateway/src/server.js` | Public API gateway and health aggregation |
| `apps/api/src/app.js` | API routes guarded by the selected service role |
| `apps/api/src/service-roles.js` | Maps API routes to their owning service |
| `apps/api/src/calendar.js` | IST working-day and SLA deadline calculations |
| `apps/api/src/scheduler.js` | SLA service escalation, final breach, and auto-close processing |
| `apps/api/src/models.js` | MongoDB/Mongoose domain schemas |
| `apps/api/src/*.test.js` | Calendar, privacy, and scheduler tests |
| `docker-compose.yml` | Local MongoDB, gateway, domain services, web app, and persistent volumes |
| `docs/architecture.md` | Detailed architecture and component relationship diagrams |

## Troubleshooting

<details>
<summary><strong>Login says “Failed to fetch” or cannot reach the API</strong></summary>

Check that MongoDB and the API are running. Open [the API health check](http://localhost:3000/api/health); the web app uses `http://localhost:3000` by default. If using a custom API host, set `VITE_API_URL` for the web app and restart Vite.

</details>

<details>
<summary><strong>The API reports MongoDB as unavailable</strong></summary>

For local MongoDB, confirm the database service is running and `MONGODB_URI` points to the correct host and port. For Atlas, check cluster status, IP access rules, credentials, and firewall access using the checklist above. A temporary Atlas/network issue is reported as `503`; the API retries connection attempts automatically.

</details>

<details>
<summary><strong>A case appears in the wrong officer dashboard</strong></summary>

Routing is chosen by package and category when the grievance is submitted. The selected officer sequence is snapshotted on the case, so editing the routing table only changes future grievances. Acknowledging a Level 1 case does not escalate it; it stays with Level 1 until the relevant SLA deadline expires.

</details>

<details>
<summary><strong>The test clock or seeded holiday is missing</strong></summary>

The test clock requires `ENABLE_TEST_CLOCK=true` and a non-production `NODE_ENV`. Demo users, routing, sample cases, and the December 7, 2026 holiday are initialized by the seed process after a database connection succeeds. Run `npm run seed` to reapply demo fixtures.

</details>

## Known boundaries

- Rodic's assigned variant (A, B, C, or D in the case-study PDF) was not included in the materials available for this implementation. Variant-specific behavior is therefore not assumed.
- Email is stored as an outbox channel, but no live email provider is configured.
- Optional stretch work is not included: PDF acknowledgement letters, contractor satisfaction ratings, and Excel register export.
- Attachments are limited to five per request and 10 MB per file; accepted types are PDF, JPEG, PNG, and WebP.
- Docker Compose uses local demo credentials and a development JWT secret. Do not deploy those values.

## Detailed documentation

- [Application architecture and component relationships](docs/architecture.md)
- [Source repository](https://github.com/Vikaumar/Rodic-Grievance-Portal)
