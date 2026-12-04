# Architecture Diagram

This document summarizes the implemented web, gateway, API-service, scheduler, and persistence boundaries for the Rodic Contractor Grievance Portal.

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph ClientLayer["Client Layer"]
        Browser["Desktop or mobile browser"]
        Portal["React and JavaScript portal"]
    end
    subgraph AppLayer["API Services"]
        Gateway["Express API gateway"]
        Identity["Identity service"]
        Grievance["Grievance service"]
        Notifications["Notification service"]
        Scheduler["SLA worker"]
    end
    subgraph DataLayer["Data and Files"]
        Database[("MongoDB")]
        Attachments[("Docker uploads volume")]
    end

    Browser -->|"opens the portal"| Portal
    Portal -->|"JSON requests and file uploads"| Gateway
    Gateway -->|"authentication and users"| Identity
    Gateway -->|"case workflow and configuration"| Grievance
    Gateway -->|"recipient notifications"| Notifications
    Identity -->|"reads and writes"| Database
    Grievance -->|"reads and writes"| Database
    Notifications -->|"reads and updates"| Database
    Grievance -->|"stores and serves files"| Attachments
    Scheduler -->|"claims due deadlines atomically"| Database
    Scheduler -->|"records escalation and closure"| Database
```

### Technology Stack Summary

| Layer | Technology | Version | Purpose |
| --- | --- | --- | --- |
| Web client | React, Vite, JavaScript, JSX | 18, 6, ES2022 | Role-based browser application |
| UI and charts | Tailwind CSS, Lucide, Recharts | 3.4, 0.468, 2.15 | Layout, icons, dashboards |
| API runtime | Node.js, Express, JavaScript | 22, 4.21, ES2022 | Gateway and independently running domain services |
| Authentication | JSON Web Token, bcryptjs | 9.0, 2.4 | Bearer authentication and password hashing |
| Data access | MongoDB, Mongoose | 7 in Compose, 8.9 | Persistent workflow and configuration data |
| SLA and jobs | Luxon, node-cron | 3.5, 4.6 | IST working-day math and deadline polling |
| Uploads | Multer | 2.0 | Validated PDF and image attachments |
| Tests | Jest | 29.7 | Calendar, authorization, privacy, and scheduler tests |
| Local runtime | Docker Compose | Compose | Gateway, identity, grievance, notification, SLA, MongoDB, and web |

### Data Storage & External Services

Identity, grievance, notification, and SLA processes currently share the existing MongoDB database to preserve behavior and data during the initial split. MongoDB stores users, packages, category/package routing, grievances, holidays, audit events, notifications, and the development test clock. Attachment bytes are written to the configured upload directory, which is a persistent Docker volume in Compose. There is no external cache, message broker, object store, or email provider; email notifications are represented by outbox records.

### Key Architectural Decisions

- Each grievance stores a routing snapshot so routing edits affect new submissions without changing existing assignments.
- SLA deadlines are persisted and processed by a startup catch-up plus a one-minute scheduler. Conditional MongoDB updates make each competing escalation claim single-winner.
- Internal notes and their files are stored separately and excluded from contractor-facing responses and history.
- The gateway preserves the existing `/api` contract and routes requests to independently started service processes. `SERVICE_ROLE` restricts each process to its owned API routes, and only the gateway is exposed by Docker Compose.
- Service processes intentionally share MongoDB in this first migration. This avoids changing data ownership semantics; separate databases and broker-based events are not implemented yet.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph cPresentation["Presentation"]
        cPortal["React portal pages"]
        cClient["Fetch API client"]
    end
    subgraph cGatewayLayer["Gateway"]
        cGateway["Express API gateway"]
    end
    subgraph cApiLayer["Domain services"]
        cIdentity["Identity service"]
        cGrievance["Grievance service"]
        cNotification["Notification service"]
        cScheduler["SLA worker"]
    end
    subgraph cWorkflow["Grievance workflow"]
        cAuth["JWT and role middleware"]
        cActions["Grievance actions"]
        cCalendar["IST workday calendar"]
        cAudit["Audit and outbox writes"]
        cUploads["Multer upload handling"]
    end
    subgraph cPersistence["Persistence"]
        cModels["Mongoose models"]
        cMongo[("MongoDB")]
        cDisk[("Uploads directory or volume")]
    end

    cPortal -->|"calls"| cClient
    cClient -->|"HTTP and form data"| cGateway
    cGateway -->|"login and user management"| cIdentity
    cGateway -->|"cases and configuration"| cGrievance
    cGateway -->|"in-app notifications"| cNotification
    cGrievance -->|"authenticates and authorizes"| cAuth
    cGrievance -->|"runs actions"| cActions
    cActions -->|"calculates deadlines"| cCalendar
    cActions -->|"records changes and messages"| cAudit
    cIdentity -->|"reads and writes users"| cModels
    cGrievance -->|"reads and writes domain records"| cModels
    cNotification -->|"reads and updates notifications"| cModels
    cActions -->|"reads and writes documents"| cModels
    cScheduler -->|"uses working-day rules"| cCalendar
    cScheduler -->|"claims and advances cases"| cModels
    cUploads -->|"stores file bytes"| cDisk
    cGrievance -->|"checks file access"| cUploads
    cAudit -->|"persists audit and outbox records"| cModels
    cModels -->|"queries and updates"| cMongo
    cAuth -.->|"protects grievance routes"| cGrievance
```

### Component Inventory

| Component | Layer | Type | Responsibility |
| --- | --- | --- | --- |
| React portal pages | Presentation | React components | Login, dashboards, grievance forms, detail drawer, admin screens |
| Fetch API client | Presentation | HTTP client helper | Sends JSON or multipart requests with bearer authentication |
| Express API gateway | Edge | HTTP gateway | Preserves public API paths, routes requests to service processes, aggregates health |
| Identity service | API | HTTP service role | Handles login, current identity, and admin user management |
| Grievance service | API | HTTP service role | Handles grievances, dashboards, project configuration, and uploads |
| Notification service | API | HTTP service role | Handles recipient-scoped notification reads and updates |
| SLA worker | Background work | Service role | Runs startup catch-up and minute-based deadline processing |
| JWT and role middleware | API security | Middleware | Validates bearer tokens and restricts role-specific operations |
| Grievance routes | API | REST routes | Lists, creates, reads, and mutates company- or officer-scoped cases |
| Admin routes | API | REST routes | Manages holidays, routing, packages, and development test clock |
| User management routes | API | REST routes | Creates and lists users through the identity service |
| Notifications routes | API | REST routes | Returns and updates recipient-scoped notifications |
| Dashboard routes | API | REST routes | Returns operational metrics for officers and administrators |
| Grievance actions | Business logic | Workflow service | Enforces state transitions, pause/resume, resolve, close, and dispute rules |
| IST workday calendar | Business logic | Date utility | Calculates deadlines while skipping configured non-working dates |
| Cron SLA scheduler | Background work | Scheduled worker | Runs only in the SLA service; escalates, marks final breaches, and auto-closes resolved cases |
| Audit and outbox writes | Cross-cutting | Persistence operations | Records old/new values and in-app/email-channel messages |
| Multer upload handling | Infrastructure | Upload middleware | Validates file type and size, stores attachments, checks access before download |
| Mongoose models | Data access | ODM schemas | Defines users, grievances, routing, holidays, audit, notifications, and settings |
| MongoDB | Data | Shared document database | Persists all service data and configuration across restarts |
| Upload directory or volume | Data | File storage | Persists contractor and officer attachments |
