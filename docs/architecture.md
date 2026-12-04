# Architecture Diagram

This document summarizes the implemented web, API, scheduler, and persistence boundaries for the Rodic Contractor Grievance Portal. It describes the current code rather than a proposed future design.

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph ClientLayer["Client Layer"]
        Browser["Desktop or mobile browser"]
        Portal["React and JavaScript portal"]
    end
    subgraph AppLayer["Application Layer"]
        Api["Express REST API"]
        Access["JWT role and company checks"]
        Workflow["Grievance actions and dashboard"]
        Scheduler["Persistent SLA scheduler"]
    end
    subgraph DataLayer["Data and Files"]
        Database[("MongoDB")]
        Attachments[("Docker uploads volume")]
    end

    Browser -->|"opens the portal"| Portal
    Portal -->|"JSON requests and file uploads"| Api
    Api -->|"validates identity and scope"| Access
    Access -->|"authorized request"| Workflow
    Workflow -->|"reads and writes records"| Database
    Workflow -->|"stores and serves files"| Attachments
    Scheduler -->|"claims due deadlines atomically"| Database
    Scheduler -->|"records escalation and closure"| Database
```

### Technology Stack Summary

| Layer | Technology | Version | Purpose |
| --- | --- | --- | --- |
| Web client | React, Vite, JavaScript, JSX | 18, 6, ES2022 | Role-based browser application |
| UI and charts | Tailwind CSS, Lucide, Recharts | 3.4, 0.468, 2.15 | Layout, icons, dashboards |
| API runtime | Node.js, Express, JavaScript | 22, 4.21, ES2022 | REST API and workflow entry points |
| Authentication | JSON Web Token, bcryptjs | 9.0, 2.4 | Bearer authentication and password hashing |
| Data access | MongoDB, Mongoose | 7 in Compose, 8.9 | Persistent workflow and configuration data |
| SLA and jobs | Luxon, node-cron | 3.5, 4.6 | IST working-day math and deadline polling |
| Uploads | Multer | 2.0 | Validated PDF and image attachments |
| Tests | Jest | 29.7 | Calendar, authorization, privacy, and scheduler tests |
| Local runtime | Docker Compose | Compose | Reproducible local services and volumes |

### Data Storage & External Services

MongoDB stores users, packages, category/package routing, grievances, holidays, audit events, notifications, and the development test clock. Attachment bytes are written to the configured upload directory, which is a persistent Docker volume in Compose. There is no external cache, message broker, object store, or email provider; email notifications are represented by outbox records.

### Key Architectural Decisions

- Each grievance stores a routing snapshot so routing edits affect new submissions without changing existing assignments.
- SLA deadlines are persisted and processed by a startup catch-up plus a one-minute scheduler. Conditional MongoDB updates make each competing escalation claim single-winner.
- Internal notes and their files are stored separately and excluded from contractor-facing responses and history.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph cPresentation["Presentation"]
        cPortal["React portal pages"]
        cClient["Fetch API client"]
    end
    subgraph cApiLayer["API routes and middleware"]
        cExpress["Express application"]
        cAuth["JWT and role middleware"]
        cGrievances["Grievance routes"]
        cAdmin["Admin routes"]
        cInbox["Notifications and dashboard routes"]
    end
    subgraph cServices["Workflow services"]
        cActions["Grievance actions"]
        cCalendar["IST workday calendar"]
        cScheduler["Cron SLA scheduler"]
        cAudit["Audit and outbox writes"]
        cUploads["Multer upload handling"]
    end
    subgraph cPersistence["Persistence"]
        cModels["Mongoose models"]
        cMongo[("MongoDB")]
        cDisk[("Uploads directory or volume")]
    end

    cPortal -->|"calls"| cClient
    cClient -->|"HTTP and form data"| cExpress
    cExpress -->|"authenticates requests"| cAuth
    cAuth -->|"allows scoped requests"| cGrievances
    cAuth -->|"allows administrator requests"| cAdmin
    cAuth -->|"allows signed-in requests"| cInbox
    cGrievances -->|"runs actions"| cActions
    cActions -->|"calculates deadlines"| cCalendar
    cActions -->|"records changes and messages"| cAudit
    cAdmin -->|"updates configuration"| cModels
    cInbox -->|"reads recipient data and metrics"| cModels
    cActions -->|"reads and writes documents"| cModels
    cScheduler -->|"uses working-day rules"| cCalendar
    cScheduler -->|"claims and advances cases"| cModels
    cUploads -->|"stores file bytes"| cDisk
    cGrievances -->|"checks file access"| cUploads
    cAudit -->|"persists audit and outbox records"| cModels
    cModels -->|"queries and updates"| cMongo
    cAuth -.->|"protects"| cGrievances
    cAuth -.->|"protects"| cAdmin
    cAuth -.->|"protects"| cInbox
```

### Component Inventory

| Component | Layer | Type | Responsibility |
| --- | --- | --- | --- |
| React portal pages | Presentation | React components | Login, dashboards, grievance forms, detail drawer, admin screens |
| Fetch API client | Presentation | HTTP client helper | Sends JSON or multipart requests with bearer authentication |
| Express application | API | HTTP application | Registers routes, JSON handling, CORS, and error responses |
| JWT and role middleware | API security | Middleware | Validates bearer tokens and restricts role-specific operations |
| Grievance routes | API | REST routes | Lists, creates, reads, and mutates company- or officer-scoped cases |
| Admin routes | API | REST routes | Manages holidays, routing, users, packages, and test clock |
| Notifications and dashboard routes | API | REST routes | Returns recipient notifications and project metrics |
| Grievance actions | Business logic | Workflow service | Enforces state transitions, pause/resume, resolve, close, and dispute rules |
| IST workday calendar | Business logic | Date utility | Calculates deadlines while skipping configured non-working dates |
| Cron SLA scheduler | Background work | Scheduled worker | Escalates, marks final breaches, and auto-closes resolved cases |
| Audit and outbox writes | Cross-cutting | Persistence operations | Records old/new values and in-app/email-channel messages |
| Multer upload handling | Infrastructure | Upload middleware | Validates file type and size, stores attachments, checks access before download |
| Mongoose models | Data access | ODM schemas | Defines users, grievances, routing, holidays, audit, notifications, and settings |
| MongoDB | Data | Document database | Persists workflow state and configuration across restarts |
| Upload directory or volume | Data | File storage | Persists contractor and officer attachments |
