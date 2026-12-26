# NEXUS ITSM Platform (Enterprise 2026 Edition)

An enterprise-grade IT Service Management (ITSM) and Helpdesk Ticketing System built for 2026 standards, matching the capabilities of platforms like ServiceNow, Jira Service Management, and Freshservice.

---

## 🚀 Key Highlights & Architecture

- **Frontend:** React 19+ / TypeScript, Vite, Tailwind CSS, Lucide React, TanStack Query, Zustand, React Hook Form, Recharts, Socket.IO Client.
- **Backend:** NestJS 10+ / TypeScript, Modular Architecture, RESTful API + WebSocket Gateway.
- **Database:** Firebase Firestore (Cloud Database & NoSQL real-time document store) + Firebase Auth & Storage.
- **Caching & Rate Limiting:** Redis 7.
- **Security:** Argon2id password hashing, JWT access & refresh token rotation, Role-Based Access Control (RBAC), Helmet, Audit Logging Interceptor.

---

## 👥 Built-in Personas & Test Credentials

The database can be seeded with a full enterprise org chart. All default accounts use password: `Admin@123`

| Role | Email | Capabilities |
|---|---|---|
| **System Administrator** | `admin@itsm.local` | Full tenant administration, SLA policy authoring, RBAC, all audit trails |
| **IT Manager** | `it.manager@itsm.local` | Cross-department visibility, technician capacity, CAB approvals, reports |
| **IT Support Agent (L2)** | `sarah.agent@itsm.local` | Accept tickets, internal notes, SLA timers, resolve/escalate incidents |
| **IT Support Agent (L1)** | `david.tech@itsm.local` | Frontline queue triage, password resets, basic hardware assignments |
| **Department Manager** | `finance.head@itsm.local` | Approve purchase/service catalog requests, review departmental tickets |
| **Employee (End User)** | `alice.user@itsm.local` | Self-service catalog, raise tickets with AI copilot, track personal issues |

---

## 🛠️ Complete ITIL Modules Included

1. **Operations Dashboard:** Live KPIs, MTTA (Mean Time to Acknowledge), MTTR (Mean Time to Resolve), SLA compliance rates, 14-day ticket trajectory, status distribution donut chart, technician workload tracker.
2. **Advanced Ticket Lifecycle:** State machine validation (`NEW` → `ASSIGNED` → `IN_PROGRESS` → `PENDING` → `RESOLVED` → `CLOSED`), impact/urgency priority matrix auto-calculation (P1–P4), internal notes vs. public replies.
3. **Enterprise SLA Engine:** 24/7 critical policies vs. business hours policies (Mon-Fri 09:00-18:00), automatic timer pausing during pending user states, breach alerting.
4. **Major Incident Management:** Severity classification (Critical/High), incident commander assignment, ticket association, impacted services blast-radius tracking.
5. **Problem Management & KEDB:** Root-cause analysis (RCA), permanent fixes, and searchable Known Error Database (KEDB).
6. **Change Management (RFC & CAB):** Standard, Normal, and Emergency changes with risk assessment, rollback plan validation, and Change Advisory Board approval workflows.
7. **Self-Service Catalog:** Pre-built hardware/software request catalog with multi-tier approval flows.
8. **IT Asset Management (ITAM):** Laptops, workstations, switches, monitors, and licenses with QR code generation and ticket association.
9. **Knowledge Base:** Internal SOPs, search with relevance scoring, and helpful/not-helpful employee feedback loops.
10. **AI Copilot:** Automatic ticket categorization, priority recommendation, NLP sentiment analysis, agent workload assignment suggestion, and ticket executive summaries.
11. **Security & Audit Logs:** Every write/update operation is automatically captured in `audit_logs` with actor details, timestamps, IP address, and payload diffs.

---

## 🏁 Quickstart Guide

### 1. Prerequisites
- Node.js 20+
- Redis (optional, local fallback supported)
- Firebase Project credentials (or emulator)

### 2. Configure Environment

**Backend (`backend/.env`):**
```env
PORT=3000
JWT_SECRET=super-secret-jwt-key-2026
JWT_REFRESH_SECRET=super-secret-refresh-key-2026
FIREBASE_PROJECT_ID=itsm-platform-dev
REDIS_HOST=localhost
REDIS_PORT=6379
```

### 3. Run Both Backend & Frontend Simultaneously (Recommended)
From the root directory:
```bash
npm run dev
```
Or on Windows:
```cmd
dev.bat
```
> If you also want the dedicated **IT Admin Portal** running on port 5174 at the same time:
> ```bash
> npm run dev:all
> # or dev-all.bat
> ```

---

### 4. Run Individually (Alternative)
**Backend:**
```bash
cd backend
npm install
npm run seed
npm run start:dev
```
*API will run at `http://localhost:3000` (Swagger docs at `http://localhost:3000/api/docs`)*

**Frontend:**
```bash
cd frontend
npm install
npm run dev          # Staff portal at http://localhost:5173
npm run dev:admin    # IT Admin portal at http://localhost:5174
```

---

## 🐳 Docker Deployment
```bash
docker-compose up --build
```
This boots up Redis, NestJS Backend, and the React Frontend simultaneously.

---

## Railway hosting (frontend + backend on one platform)

Use one Railway project with four services:

| Service | Root directory | Purpose |
|---|---|---|
| `backend` | `backend` | NestJS API + WebSockets |
| `frontend-desk` | `frontend` | Employee portal |
| `frontend-admin` | `frontend` | IT Management Console |
| `frontend-hod` | `frontend` | HOD portal |

Firebase stays the database. Redis is optional; the API already falls back to in-memory token storage.

### 1. Put this folder on GitHub
Railway deploys from a GitHub repository. This workspace is not a git repo yet, so create one and push the project first.

### 2. Create the Railway project
1. Open [https://railway.app](https://railway.app) and create a new project from the GitHub repo.
2. Add four services from the same repo.
3. For each service, set **Root Directory** as in the table above.
4. Generate a public domain for every service.

### 3. Backend variables
Copy the existing backend secrets into the Railway `backend` service:

```env
NODE_ENV=production
JWT_SECRET=...
JWT_REFRESH_SECRET=...
FIREBASE_PROJECT_ID=...
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY=...
FIREBASE_STORAGE_BUCKET=...
CORS_ORIGIN=https://YOUR-DESK.up.railway.app,https://YOUR-ADMIN.up.railway.app,https://YOUR-HOD.up.railway.app
```

Do not set `PORT`. Railway provides it.

### 4. Frontend variables
Set these on **each** frontend service **before** the first successful build. Vite writes them into the static files at build time.

Shared on all three frontends:

```env
VITE_API_URL=https://YOUR-BACKEND.up.railway.app/api
VITE_SOCKET_URL=https://YOUR-BACKEND.up.railway.app
VITE_DESK_URL=https://YOUR-DESK.up.railway.app
VITE_ADMIN_URL=https://YOUR-ADMIN.up.railway.app
VITE_HOD_URL=https://YOUR-HOD.up.railway.app
```

Portal mode:

- `frontend-desk`: `VITE_PORTAL_MODE=5173`
- `frontend-admin`: `VITE_PORTAL_MODE=5174`
- `frontend-hod`: `VITE_PORTAL_MODE=5175`

If a frontend was built before these values were set, trigger a **Redeploy** so Vite rebuilds with the Railway URLs.

### 5. Check the live URLs
- API health: `https://YOUR-BACKEND.up.railway.app/api/health`
- Swagger: `https://YOUR-BACKEND.up.railway.app/api/docs`
- Employee portal, IT console, and HOD portal: the three frontend domains

After the first deploy, replace the placeholder Railway URLs in `CORS_ORIGIN` and the `VITE_*` values with the real generated domains, then redeploy the frontends.

---

## Firestore quota and cost controls

The app is tuned to stay inside the Firebase Spark (free) daily Firestore quota:

- RMM device status, session heartbeats, telemetry persistence, owner/asset lookups, alert checks, and overview responses are cached in memory; unchanged telemetry is flushed at most every 15 minutes.
- High-frequency telemetry endpoints (`/rmm/session-checkin`, `/rmm/session-offline`, `/rmm/report-error`, `/rmm/agent/*`) and notification read-state changes are excluded from audit-log writes.
- Notifications and unread counts are cached per user and invalidated on writes; role fan-out uses a targeted `role in [...]` query instead of reading the entire `users` collection.
- Ticket status counts use Firestore aggregation counts with short server-side caching; frontend polling is WebSocket-first, visibility-aware, and runs at much longer fallback intervals.

Firestore's Spark daily read/write/delete limits are hard quotas and cannot be made unlimited from application code. If usage still exceeds the free quota, enable billing on the Firebase project (Blaze plan), which keeps a free usage allowance and charges only for overages.

---

## Windows desktop app

An installable Tauri v2 desktop shell for the hosted portal lives in [`desktop/`](desktop/README.md). It runs in the system tray, can launch at startup, and supports signed automatic updates.

```powershell
cd desktop
npm install
npm run build
```

The NSIS installer is written to `desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/SCI ITSM_1.0.0_x64-setup.exe` (or under `target/release/bundle/nsis/` when building without `--target`). See [`desktop/README.md`](desktop/README.md) for update signing, the GitHub release workflow, and portal URL overrides.

