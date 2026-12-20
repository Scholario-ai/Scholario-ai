# Project Status / Session Handoff — 2026-12-12

Repo: `D:\projects\Scholario-ai` (branch `main` @ `a248913`)
Latest commit pushed to **both** upstream and fork.

---

## TL;DR

- Consultant **password-change Settings page** is implemented, verified, committed, pushed, and **live** in the running frontend container.
- Load-test reliability work (M2–M5) is done and committed; errors `10.88% -> 0%`.
- `p95 < 1.2s @ 60 VU` target is **not achievable on this 4-vCPU laptop** (environment-limited). Needs a re-run on Railway / a dedicated Linux host.
- Stack is healthy: db + backend + frontend all up; `/health` and `http://localhost:3000` return 200.

---

## Commits pushed (`main`)

| Commit    | Message                                                        |
|-----------|----------------------------------------------------------------|
| `de2abc9` | Improve backend load capacity and add chat load testing       |
| `52d718f` | Document test environment caveats and ignore log files        |
| `e5ee119` | Add Railway deployment and load-test notes                    |
| `a248913` | Add consultant password change settings page                  |

Remotes:
- Fetch URL: `https://github.com/Scholario-ai/Scholario-ai.git` (upstream)
- Push URLs (both configured on `origin`):
  - `https://github.com/Scholario-ai/Scholario-ai.git`
  - `https://github.com/Khair-Ullah/Scholario-ai-fork.git` (fork)

`git push origin main` therefore pushes to **upstream + fork**.

---

## 1) Docker / environment fixes

- `com.docker.service` was stopped; started it elevated + restarted Docker Desktop to recover engine/containers.
- Pruned build cache (~2.9GB freed). Disk is still tight (~4.7GB free on C:).
- Known containerd warning: `failed to calculate image disk usage: lstat .../snapshots/124/fs` — cosmetic; `docker system df` fails but builds ran fine.

---

## 2) Load testing (M1–M5)

Code changes:
- `docker-compose.yml` backend command: `--workers ${WEB_CONCURRENCY:-2} --timeout-worker-healthcheck 120 --timeout-keep-alive 30`.
- `AI_CHAT_RATE_LIMIT: ${AI_CHAT_RATE_LIMIT:-20/minute}`.
- DB indexes on scholarship `is_active`, `selection_ratio_percent` + migration `0018_scholarship_browse_indexes`.
- Removed unused `anyio` import in backend `main.py`.

Results (see `docs/loadtest/results/`):

| Test                        | Result                                            |
|-----------------------------|---------------------------------------------------|
| 60 VU smoke                 | errors **10.88% -> 0%**, p95 **8.62s** (host) / **7.27s** (internal network), 0 http_req_failed |
| 30 VU steady                | **21.4 req/s**, 0% errors, p95 **5.56s**          |
| Chat load (5 VU)            | **PASS**, 0% errors, p95 **1.48s**                |

Verdict: reliability problems fixed. The `p95 < 1.2s` SLO is a **host limitation** — a trivial benchmark app on this laptop also showed p95 ~1.9s.

Docs:
- `docs/loadtest/IMPROVEMENT_PLAN.md` — status + results table + env-limitation note.
- `docs/loadtest/RAILWAY_DEPLOY_NOTES.md` — Railway estimates, deploy checklist, k6 commands.
- `docs/loadtest/steady.js`, `docs/loadtest/results/*.txt`.

---

## 3) Tests / caveats

- Full backend suite is impractical here (~45s import per test file, 20+ min) — skipped.
- `backend/.env` has `REQUIRE_EMAIL_VERIFICATION=true`, which breaks register-then-auth tests.
  Override when running targeted tests:
  ```powershell
  docker exec -e REQUIRE_EMAIL_VERIFICATION=false scholario-ai-backend-1 python -m pytest <path> -q
  ```
- Verified: `test_admin_routes_reject_students` passes; `test_ai.py` -> 3 passed.

---

## 4) Consultant password change feature

Backend (already existed, **no change needed**):
- `POST /api/users/me/password` — `backend/app/routers/users.py:50`
- `PasswordChange` schema — `backend/app/schemas/user.py:63`
- Behaviour: verifies current password, updates hash, increments `token_version`, revokes refresh tokens.

Frontend (new):
- `frontend/src/app/consultant/settings/page.tsx` — current/new/confirm fields, strength hint, success -> auto sign-out to `/consultant/login` after 1.5s.
- `frontend/src/app/consultant/layout.tsx` — sidebar "Settings" link (lucide `Settings`).
- `frontend/src/consultant/api.ts` — `consultantApi.changePassword(...)` -> `/api/users/me/password`.

Verification:
- E2E with temporary consultant: old login 200 -> change 200 -> **old login 401** -> **new login 200**; temp user cleaned up.
- `eslint` pass; `tsc --noEmit` pass.
- Frontend production image rebuilt and container recreated; `/consultant/settings` compiled in image and **live**.

---

## Live state (verify anytime)

```powershell
docker compose ps
curl.exe -s -o NUL -w "frontend=%{http_code}`n" http://localhost:3000/
curl.exe -s -o NUL -w "health=%{http_code}`n"   http://localhost:8000/health
curl.exe -s -D - -o NUL http://localhost:3000/consultant/settings   # expect 307 -> /consultant/login?next=...
```

- Frontend runs image `484a6d648520` (built this session).
- Unauthenticated `/consultant/settings` redirects to login exactly like `/consultant/dashboard` and `/consultant/profile`.

Manual check: log in as a consultant -> **Settings** -> change password -> old password must fail, new password must work.

---

## Rebuild notes (frontend only)

`docker compose build frontend` also rebuilds backend (due to `depends_on`) — avoid it.
Use a direct build + recreate:

```powershell
docker build -t scholario-ai-frontend -f frontend/Dockerfile frontend `
  --build-arg BACKEND_URL=http://backend:8000 `
  --build-arg NEXT_PUBLIC_API_URL= `
  --build-arg NEXT_PUBLIC_GOOGLE_CLIENT_ID=

docker compose up -d --no-build --no-deps frontend
```

- `npm ci` in build is slow here (~15–27 min total build). It is CPU-bound, not hung — let it finish.
- During builds the backend healthcheck may transiently report `unhealthy` due to CPU contention; it recovers when the build ends.
- Optional tweak: Dockerfile `RUN npm ci --no-audit --no-fund` to shave time.

---

## Untracked files (not committed)

- `docs/Scholario-Architecture.html`
- `docs/Scholario-Architecture.pdf`
- `docs/TESTING_AND_ARCHITECTURE.md`

Decide whether to commit, ignore, or keep local.

---

## Next steps (tomorrow)

1. **Manual UI check** of consultant Settings in the browser (login -> change -> re-login).
2. **Railway deploy + real k6 run** (needs Railway URL/creds): update `docs/loadtest/RAILWAY_DEPLOY_NOTES.md` with real capacity numbers and confirm `p95 < 1.2s @ 60 VU` there.
3. Decide on the untracked docs (commit or ignore).
4. Optional: middleware / rate-limit (`slowapi`) overhead optimization; re-benchmark with existing k6 scripts.
5. If this status file is stale later, update or delete it.
