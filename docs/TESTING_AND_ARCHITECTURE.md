# Scholarrio - Architecture, Testing, and Load-Balancing Plan

This document describes the current Scholarrio system architecture and the practical way to run unit, integration, and load-balancing/performance tests. It is based on the code in this repository (`main`).

## 1. System Architecture (Current)

### 1.1 Product Scope and Roles

Scholarrio is a scholarship discovery and application workspace for students (Pakistan-focused catalogue), with staff workspaces.

| Role | Main surface | Capabilities |
|---|---|---|
| `student` | `/dashboard`, `/scholarships`, `/saved`, `/tracker`, `/templates`, `/advisor`, etc. | Onboarding/profile, scholarship match/browse, save/track applications, documents/templates, AI advisor, notifications/billing/referral. |
| `consultant` | `/consultant/*` | Manage owned scholarships, view engaged applicants, acknowledge warnings, profile/settings (TOTP supported). |
| `super_admin` | `/admin/*` | Catalogue/CSV import, users, consultants, templates, announcements, payments, audit, settings, warnings, data quality. |

Auth is cookie-based (HTTP-only access + refresh cookies) with CSRF protection. Staff logins support TOTP 2FA + recovery codes.

### 1.2 Runtime Topology

#### Local (Docker Compose)
`docker-compose.yml` runs 3 services:

```text
Browser
  -> Next.js frontend container (:3000, node:22-alpine)
       -> /api/* rewrite (next.config.mjs) -> FastAPI backend (:8000, python:3.12-slim)
            -> PostgreSQL 16 (:5432, named volume pgdata)
            -> DATA_DIR (/data CSV/uploads)
            -> AI provider adapter (mock/gemini)
```

- `db`: `postgres:16-alpine`, healthchecked with `pg_isready`.
- `backend`: runs `alembic upgrade head`, `scripts.seed_templates`, then `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
- `frontend`: Next.js production server; rewrites `/api/:path*` to `BACKEND_URL` (default `http://backend:8000`).

#### Production (as configured)
- Frontend: Vercel (`frontend/vercel.json`, Next.js build). `next.config.mjs` requires `BACKEND_URL` on Vercel and disallows public localhost backend; it also requires `NEXT_PUBLIC_API_URL` to be empty on Vercel so `/api` stays same-origin.
- Backend: Railway Docker deploy (`backend/railway.toml`, `backend/Dockerfile.railway`). Pre-deploy runs Alembic + template seed; runtime starts a single Uvicorn process; healthcheck `GET /ready`.
- Database: PostgreSQL (production `DATABASE_URL` must be Postgres; validated by `validate_production_config()`).
- Reverse proxy example: `nginx.conf.example` forwards `/api/` and `/` (single backend/frontend target, no load-balancing pool).

### 1.3 Backend Architecture (FastAPI)

Entry point: `backend/app/main.py`

```text
HTTP Request
  -> CORS middleware
  -> Security headers middleware (HSTS in production)
  -> SlowAPI middleware/rate-limit handler
  -> CSRF middleware (unsafe methods require valid double-submit token; webhook path exempt)
  -> Router (contract/validation)
  -> Dependency/auth (get_current_user / role checks / DB session)
  -> Service layer (business rules)
  -> SQLAlchemy model / DB
  -> JSON response (errors normalized to {detail, code})
```

Key backend areas:
- `app/routers/` - HTTP contracts: `auth`, `onboarding`, `scholarships`, `student_data`, `users`, `notifications`, `documents`, `ai`, `referral`, `visa`, `billing`, `public`, `admin`, `consultant`.
- `app/services/` - business logic: `matching.py`, `gpa.py`, `csv_import.py`, `audit.py`, `auth_guard.py`, `entitlements.py`, `settings.py`, `templates_seed.py`, AI providers/registry, etc.
- `app/models/` - SQLAlchemy models (users/profiles/scholarships/applications/documents/chat/payments/audit/auth tokens etc.).
- `app/core/` - config, security (JWT/bcrypt/TOTP), CSRF, deps, rate limit.
- `app/db/` - engine/session/base; Alembic migrations in `backend/alembic/`.
- `backend/scripts/` - admin/consultant creation, CSV import, template seed, SQLite->Postgres migration.

Important API behaviors:
- `GET /health` - liveness.
- `GET /ready` - readiness (executes `SELECT 1`).
- CSRF cookie/header: `csrftoken` / `X-CSRF-Token` for unsafe methods.
- Rate limits (SlowAPI): e.g. login/admin login/consultant login/register/forgot-password endpoints are limited.
- Login lockout: failed attempts tracked in `auth_attempts` (`auth_guard.py`); lockout window/max attempts enforced.

### 1.4 Frontend Architecture (Next.js App Router)

- `frontend/src/app/` - routes/layouts (public, student, admin, consultant).
- `frontend/src/proxy.ts` - edge/middleware-style route guard. Redirects unauthenticated users when protected route cookie `access_token` is missing (`/login`, `/admin/login`, `/consultant/login` with `next=`).
- `frontend/src/lib/api.ts` - API client:
  - sends credentials + JSON;
  - auto-attaches CSRF token for unsafe methods;
  - retries once on 401 via `/api/auth/refresh` (except auth endpoints);
  - handles CSRF failure retry and role-mismatch redirect;
  - ends session on unrecoverable auth failure.
- `frontend/src/lib/serverApi.ts` - server-side public fetch with small in-process cache/fallback for marketing data.
- `frontend/src/admin/api.ts` - typed admin API wrapper.
- Styling/UI: Tailwind v4 + app CSS + shared components.

### 1.5 Data Model (Main Entities)

Core tables/models:
- `users`, `profiles`
- `scholarships`, `university_country`, `saved_scholarships`, `applications`, `checklist_items`
- `documents`, `document_versions`, `templates`
- `chat_sessions`, `chat_messages`
- `notifications`
- `refresh_tokens`, `revoked_access_tokens` (jti denylist), `auth_attempts`, `auth_tokens`
- `payments/subscription-related models`, `referrals`
- `consultant_warnings`, `audit_logs`, `settings`

Key scholarship fields for matching/import: `scholarship_id`, `level`, `host_country`, `fields_list`, `ielts_tier`, `is_active`, `deadline_date`, `selection_ratio_percent`, `source_file`, `application_url`, `source_data`.

### 1.6 Key Request Flows

#### Auth/Login
1. Client posts credentials to `/api/auth/login|admin/login|consultant/login`.
2. Backend checks lockout, verifies bcrypt password, validates role/verification/TOTP.
3. Backend issues access+refresh cookies, stores refresh token hash, updates `last_login_at`, writes audit where applicable.
4. Frontend caches session user and routes to dashboard.

#### Scholarship Match
1. Client posts profile/filters to `/api/scholarships/match`.
2. Backend loads active scholarships + profile.
3. `services/matching.py` normalizes level/GPA/IELTS, applies hard filters (level, IELTS cap, country, field) and ranks (selection ratio, deadline, funding).
4. API returns paginated eligible results + facets/fallback metadata.

#### CSV Import (Admin)
1. Admin uploads CSV (dry-run or import).
2. `csv_import.py` parses rows, maps/detects country, extracts URL/deadline/IELTS/fields/docs, upserts by `scholarship_id`.
3. Import stores `source_file`; same-source import preserves hidden/active state as designed; reimport updates rows.
4. Audit log records import summary. Public stats/landing count reflects DB active scholarships.

### 1.7 Deployment/Config Notes

Critical env vars:
- Backend: `APP_ENV`, `SECRET_KEY` (>=32 chars in prod), `DATABASE_URL` (Postgres in prod), `FRONTEND_ORIGINS`, `FRONTEND_BASE_URL`, `DATA_DIR`, `TRUST_PROXY_HEADERS`, `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS`, SMTP/AI/Google/payment vars.
- Frontend: `BACKEND_URL` (server rewrite target), `NEXT_PUBLIC_API_URL` (must be empty on Vercel same-origin setup), Google client ID.

Security controls present: CSRF double-submit, rate limiting, bcrypt password hashing, JWT access/refresh with token version + revoked JTI, login lockout, role checks, security headers, CORS allowlist.

### 1.8 Architecture Risks Relevant to Testing

- Single backend process/container by default (Railway start command uses one Uvicorn process; no replica config in repo).
- SlowAPI limiter uses in-memory storage by default; limits are not shared across multiple backend instances.
- `serverApi.ts` has an in-process cache; backend has normal process-local behavior unless external cache is added.
- Frontend depends on same-origin `/api` rewrite in production; wrong `BACKEND_URL`/origin config breaks auth/cookies/CSRF.
- CSV import upserts by `scholarship_id` (same ID updates, not inserts).
- Some features are partial/planned (payments/email/provider-specific paths) - tests should distinguish "not implemented" from regressions.

## 2. Unit Testing

### 2.1 Existing Unit-Focused Tests

Current backend tests under `backend/app/tests/` include unit-oriented coverage:
- `test_matching.py` - matching rules.
- `test_gpa.py` - GPA normalization/cap logic.
- `test_csv_import.py` - CSV parsing/import behavior.
- `test_auth.py` (auth rules), `test_security.py`, `test_hardening.py`.
- `test_production_config.py` - config validation.
- `test_email.py`, `test_gemini_provider.py`, `test_health.py`.

(Several files are API/integration-style too; see section 3.)

### 2.2 Run Unit/Backend Tests

From repo root (Docker-based, preferred):
```bash
make test-backend
```
This runs:
```bash
docker compose exec -T backend python -m ruff check app scripts alembic
docker compose exec -T backend python -m pytest --cov=app.services --cov-fail-under=80
```

Local (inside backend venv), from `backend/`:
```bash
python -m ruff check app scripts alembic
python -m pytest
python -m pytest --cov=app.services --cov-fail-under=80
```

Targeted tests:
```bash
python -m pytest app/tests/test_matching.py -q
python -m pytest app/tests/test_csv_import.py -q
python -m pytest app/tests/test_gpa.py -q
```

### 2.3 Unit Test Guidelines

- Test pure service functions first (`services/matching.py`, `services/gpa.py`, CSV helpers).
- Cover edge cases: missing/unknown country, invalid URL/date, IELTS/GPA boundaries, duplicate scholarship IDs, inactive rows, role/permission guards.
- Keep unit tests deterministic (no real network/real SMTP/real Gemini). Mock providers.
- For bug fixes, add a failing regression test before/with the fix.

## 3. Integration Testing

### 3.1 Existing Integration/API Tests

API tests use FastAPI `TestClient` with isolated SQLite test DB fixtures (see `conftest.py`/helpers):
- `test_auth.py`, `test_admin.py`, `test_admin_content.py`, `test_consultant.py`
- `test_matching_api.py`, `test_student_data.py`, `test_documents.py`
- `test_ai.py`, `test_billing`/payment-related tests if present, `test_health.py`
- `test_security.py`, `test_hardening.py`

These validate route contracts, auth/role enforcement, DB side effects, and response shapes.

### 3.2 Run Integration Tests

Run the whole backend suite (contains both unit + integration):
```bash
make test-backend
```

Or run API-focused files:
```bash
cd backend
python -m pytest app/tests/test_auth.py app/tests/test_admin.py app/tests/test_matching_api.py app/tests/test_student_data.py -q
```

Frontend integration/build checks:
```bash
make test-frontend
# or
cd frontend
npm run lint
npm run build
```

### 3.3 Recommended Real-Environment Integration Pass

SQLite tests are fast but do not fully represent PostgreSQL behavior. Before release, also run against Postgres:

```bash
docker compose up -d --build
make migrate
make seed
make test
```

Manual API smoke (examples):
```bash
curl -i http://localhost:8000/health
curl -i http://localhost:8000/ready
curl -i http://localhost:8000/api/public/stats
```

Admin CSV smoke:
1. Login as super admin.
2. Dry-run CSV import.
3. Import CSV.
4. Confirm response counts (`inserted/updated/skipped/catalogue_total`).
5. Confirm `/admin/scholarships` list + `/api/public/stats` + student browse/match show rows.

### 3.4 Integration Gaps to Add

- Postgres-backed CI job (real `DATABASE_URL`).
- Migration smoke: fresh DB -> `alembic upgrade head` -> seed templates/import.
- Auth flow across browser + API (Playwright): login, CSRF, refresh on 401, logout revocation.
- CSV import idempotency test (same file twice => updates, no duplicate rows).
- Role boundary tests (student cannot access admin/consultant endpoints; consultant ownership boundaries).

## 4. Load Balancing / Performance Testing

### 4.1 Current State (Important)

This repo does **not** currently define a real load balancer:
- `nginx.conf.example` is a single reverse proxy.
- `docker-compose.yml` runs one `backend` and one `frontend` container.
- Railway config starts one Uvicorn process.

So load-balancing testing has two parts:
1. **Concurrency/performance testing of current single-instance deployment** (baseline).
2. **Load-balancer validation** after deploying >=2 backend replicas behind an LB.

### 4.2 What to Validate

Functional under load:
- `/health` and `/ready` return 200 consistently.
- Login/session works (cookies, CSRF, refresh).
- Scholarship browse/match/admin list return correct data under concurrent reads.
- CSV import behaves correctly (no duplicate IDs, correct counts).
- No 5xx spikes, no DB connection exhaustion.

Load-balancer specific (when replicas exist):
- Traffic distributes across instances.
- No sticky-session requirement for app correctness (auth uses cookies/JWT + DB-backed refresh/revocation).
- One instance failure does not break all requests (failover).
- Rate limiting behavior is understood (in-memory limiter is per-instance unless centralized storage is added).
- In-process caches do not serve stale critical data beyond acceptable window.

### 4.3 Prerequisites for Real LB Test

Create a test topology (example): `nginx` -> `backend1`, `backend2` -> `postgres`.

Example Nginx upstream (test only):
```nginx
upstream scholarrio_api {
    least_conn;
    server backend1:8000;
    server backend2:8000;
}

server {
    listen 80;
    location /api/ { proxy_pass http://scholarrio_api; }
    location /health { proxy_pass http://scholarrio_api/health; }
    location /ready { proxy_pass http://scholarrio_api/ready; }
}
```

For local Compose scale testing, also make backend stateless and ensure DB/secret/env are shared. Do not expose conflicting host ports per replica; put replicas behind one LB port.

### 4.4 Tools

- `k6` (recommended): scripted HTTP load tests with thresholds.
- `Locust`: Python-based user-flow load tests.
- `hey`/`ab`: quick ad-hoc concurrency smoke.
- Docker stats / Railway metrics / Postgres stats: CPU, memory, connections, p95 latency.

### 4.5 Baseline Scenarios (Single Instance)

Run against staging/local:

1. **Health/readiness smoke**
```bash
hey -n 1000 -c 50 http://localhost:8000/health
hey -n 1000 -c 20 http://localhost:8000/ready
```

2. **Public read load**
```bash
hey -n 2000 -c 50 http://localhost:8000/api/public/stats
```

3. **Authenticated browse/match load** (k6/Locust)
- 80% GET browse/list/search
- 15% POST match
- 5% auth refresh/session checks
- Ramp: 1 -> 20 -> 50 virtual users, hold 10-15 min.

4. **Admin list load**
- Concurrent GET `/api/admin/scholarships`, `/api/admin/users`, `/api/admin/stats` after login.

### 4.6 Load-Balancing Scenarios (2+ Replicas)

1. **Distribution**
- Send steady traffic; verify both backend container logs receive requests.

2. **Failover**
- Start load test; stop one backend replica.
- Expected: brief errors allowed during drain only; health/ready on LB recovers; no total outage.

3. **Session correctness**
- Login through LB, perform repeated authenticated requests.
- Expected: no random 401/CSRF failures due to instance switching.

4. **Rate-limit behavior**
- Hit `/api/auth/login` limit through LB.
- Expected: 429 after threshold. Note: with in-memory limiter, threshold is effectively per instance; document this or move to shared limiter storage (Redis) for true global limits.

5. **DB pressure**
- Run read-heavy + moderate write workload.
- Monitor Postgres connections/locks/slow queries.

### 4.7 Example k6 Smoke Script

```js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 10 },
    { duration: '3m', target: 30 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8000';

export default function () {
  const health = http.get(`${BASE}/health`);
  check(health, { 'health 200': (r) => r.status === 200 });

  const stats = http.get(`${BASE}/api/public/stats`);
  check(stats, { 'stats 200': (r) => r.status === 200 });
  sleep(1);
}
```

Run:
```bash
k6 run -e BASE_URL=http://localhost:8000 loadtest.js
```

### 4.8 Acceptance Criteria (Initial)

- Error rate < 1% on steady read load.
- p95 < 800 ms for `/health` and public stats on small staging; < 1.5 s for match/browse endpoints (tune per environment).
- No data corruption/duplicate CSV rows.
- Failover causes no sustained outage.
- CPU/memory stable; DB connections below pool/server limits.

## 5. Bug-Finding Pass (Next)

Use this checklist after the test setup:

- Auth/session: login/logout/refresh, expired token, revoked token, CSRF missing token, role mismatch redirects.
- RBAC: student vs consultant vs admin endpoint access.
- CSV import: dry-run vs import, duplicate IDs, invalid rows, missing/unknown country, URL parsing, hide/show/delete source, active-count correctness.
- Scholarships: browse filters, match eligibility, fallback behavior, unknown-country rows visibility.
- Admin users: list/detail freshness, last login, delete flows, self-protection rules.
- Public pages: stats count freshness, featured cards, scholarship links.
- Data integrity: audit logs, migrations, Postgres-only SQL assumptions.
- Performance: slow endpoints (`/admin/stats`, match, large CSV import), N+1 queries, missing indexes.

Suggested command order:
```bash
make test
cd frontend && npm run lint && npm run build
cd ../backend && python -m ruff check app scripts alembic && python -m pytest -q
```
Then run manual smoke + k6/Locust on staging for concurrency/load.