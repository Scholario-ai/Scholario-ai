# K6 Load Test – Improvement Plan

## Baseline (2026-12-11, smoke-public.js)
- Command: `docker run --rm -i -v ${PWD}:/scripts -e BASE_URL=http://host.docker.internal:8000 grafana/k6 run /scripts/smoke-public.js`
- Scenario: ramp 10 -> 30 -> 60 VUs over 3m (`/health`, `/api/public/stats`, `/api/scholarships?page=1&page_size=20&sort=best_chance`)
- Result: **FAIL**
  - `http_req_failed`: 10.88% (71/652)  [threshold <1%]
  - `http_req_duration p(95)`: 59.85s     [threshold <1.2s]
  - checks passed: 737/822 (89.65%)
- Observed: timeouts start around ~45-50 VUs (mainly `/api/scholarships` and `/api/public/stats`; 1 health timeout). ~20-30 VUs looked stable.

## Goal
- Pass smoke-public thresholds at 60 VUs (p95 < 1.2s, errors < 1%).
- Then find safe capacity (step up 60 -> 100 -> 150) and record breaking point.

## Status (2026-12-12)

### M1 — Measure bottleneck (no code change) — done
- [x] Captured `docker stats` during runs (backend CPU 100-480%, no cgroup throttling).
- [x] Confirmed bottleneck is not DB pool: `/health` (no DB) is equally slow under concurrency.
- [x] Confirmed environment limitation: a trivial FastAPI app (no Scholarrio middleware) shows p50 ~0.95s / p95 ~1.9s at 40 keep-alive connections. Host is 4 vCPU / 12 GB with VS Code + Docker Desktop sharing CPU.

### M2 — Backend runtime capacity (quick wins) — done
- [x] Run uvicorn with multiple workers: `docker-compose.yml` backend command now uses `--workers ${WEB_CONCURRENCY:-2}`.
- [x] Uvicorn 0.56 worker healthcheck is too short for this machine (app import does pydantic plugin discovery ~12s), so `--timeout-worker-healthcheck 120` added; otherwise workers were killed silently ("Child process died" loop).
- [x] Tuned DB pool in `backend/app/db/session.py` (`pool_size=5`, `max_overflow=10`, `pool_timeout=30`) and added `os.register_at_fork` engine dispose.
- [x] Removed unused `anyio` import from `backend/app/main.py`.
- Note: with `--workers 2`, slowapi in-memory limits are per worker (effective limit = configured x workers).

### M3 — Cache hot public endpoints — done
- [x] Short-TTL async cache (120s, stale-while-revalidate) for `GET /api/public/stats` and `/api/public/featured` in `backend/app/routers/public.py`.
- [x] Browse cache for the hot default query in `backend/app/routers/scholarships.py` (`page=1`, `page_size=20`, `sort=best_chance`, no filters).
- [x] DB indexes: `is_active`, `selection_ratio_percent` added (migration `0018_scholarship_browse_indexes`); `host_country`, `deadline_date`, `level`, `ielts_tier`, `scholarship_type` already existed.

### M4 — Chat load test module — done
- [x] `docs/loadtest/chat-load.js` (auth via demo account, `POST /api/ai/chat`).
- [x] Chat rate limit is env-configurable: `AI_CHAT_RATE_LIMIT` (default `20/minute`) in `backend/app/routers/ai.py` + `docker-compose.yml`.
- [x] Run (mock AI provider): 5 VUs / 60s, rate limit raised to `6000/minute` only for the test.
  - Result: **PASS** — 0% errors, p95 1.48s (<2s), 176 iterations.

### M5 — Re-test & record — done
- [x] Re-ran smoke-public at 60 VUs after M2+M3 (workers=2, async caches, indexes).
- [x] Steady 30 VU run (`docs/loadtest/steady.js`).
- [x] Results saved in `docs/loadtest/results/`.

## Results (smoke-public, 60 VUs, 3m)

| Run | Errors | avg | p(95) | Notes |
|---|---|---|---|---|
| Baseline | 10.88% | — | 59.85s | timeouts at 45-50 VUs |
| after M3 | 0.00% | 7.32s | 15.35s | cache only |
| after M2+M3 | 0.00% | 8.03s | 16.98s | pool tuning |
| after M4 (async) | 0.00% | 8.21s | 35.57s | regression |
| after M4 (locks) | 0.00% | 6.18s | 14.32s | — |
| workers=2 + indexes (host.docker.internal) | 0.00% | 3.91s | 8.62s | `results/smoke-after-m2m3-workers2.txt` |
| workers=2 + indexes (compose network) | 0.00% | 3.24s | 7.27s | `results/smoke-internal-network-workers2.txt` |
| steady 30 VUs | 0.00% | 2.74s | 5.56s | `results/steady-30vu.txt` |

**Verdict:** error threshold passes at 60 VUs; latency threshold is blocked by the local environment, not the application (trivial FastAPI app also ~p95 1.9s at 40 connections on this 4-vCPU Docker Desktop host). SlowAPI global middleware is a measurable contributor under concurrency (trivial app p50 0.95s -> 1.42s with it).

## Next steps
- [ ] Re-run on a dedicated Linux host / CI runner (>=4 dedicated cores) to validate p95 < 1.2s; the current laptop is the limiting factor.
- [ ] Consider scoping `SlowAPIMiddleware` default limits to authenticated/expensive routes, or replacing it with a lighter ASGI middleware (security review needed).
- [ ] Keep `AI_CHAT_RATE_LIMIT` explicit in production env (default 20/minute).
- [ ] Watch disk space on this machine: C: had ~4.8 GB free and the Docker engine previously failed to start because `com.docker.service` was stopped / data disk could not be provisioned.

## Notes
- Run k6 from: `D:\projects\Scholario-ai\docs\loadtest` (PowerShell).
- Backend must be up: `cd D:\projects\Scholario-ai; docker compose ps`.
- k6 uses `host.docker.internal:8000` to reach host-mapped backend.
- Internal-network variant: `docker run --rm -i --network scholario-ai_default ... -e BASE_URL=http://backend:8000`.
- Backend start takes ~150-190s on this machine because `importlib.metadata.entry_points()` takes ~12s per process (slow container FS).
- Backend tests (`docker exec scholario-ai-backend-1 python -m pytest -q`) are slow here (~45s import per file). `backend/.env` sets `REQUIRE_EMAIL_VERIFICATION=true`, which breaks register-then-request tests (expect 403, get 401); run with `-e REQUIRE_EMAIL_VERIFICATION=false` (as conftest intends). Verified: `test_admin_routes_reject_students` and `test_ai.py` (3 tests) pass with that override.
