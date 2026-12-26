# Tasks 001. Due Thu 24 Dec 2026, end of evening

Paths are from the repo root. `[P]` = can run in parallel.

## Phase 1: Setup
- [x] T001 Run existing tests in `server/test/` (24/24 pass, 23 Dec)
- [x] T002 Run `server/eval/run.js` (300/300, AI off, 23 Dec)
- [ ] T003 Commit v6 baseline and create a working branch (repo root)
- [ ] T004 Deploy current backend with `render.yaml`; check `/health`, mock polling, STOP after redeploy
- [x] T005 [P] Scaffold Next.js in `frontend/package.json`

## Phase 2: Foundation
- [x] T006 Write failing tests for duplicates, timeout, retry, repeat, restart, two tabs, STOP in `server/test/actions.test.js`
- [x] T007 Add idempotency, conflict, timeout, lost response, 429, 500 to `server/src/mock-tms.js`
- [x] T008 Add `gotchu_actions` table and file-mode equivalent in `server/src/store.js`

## Phase 3: US1 safe actions (P1)
Test: 10 presses, a timeout with retry, or two tabs give one effect.
- [x] T009 [US1] Key per action ID in `server/src/tms.js`
- [x] T010 [US1] Keep the proposal and its action ID until resolved in `server/src/agent.js`
- [x] T011 [US1] Message IDs, status and retry endpoints, admin message IDs in `server/src/app.js`
- [x] T012 [US1] Restart recovery; never resend after opt-out, in `server/src/app.js`
- [x] T013 [US1] STOP ahead of the queue and checked before each send, in `server/src/app.js`
- [x] T014 [US1] Inbound rate limit that never blocks STOP, in `server/src/app.js`
- [x] T015 [US1] API client and rewrite in `frontend/src/services/api.js`, `frontend/next.config.js`
- [x] T016 [US1] Chat with draft, states, recovery in `frontend/src/app/chat/page.js`
- [x] T017 [US1] Dashboard parity (metrics, list, search, chart, timeline, takeover, agent message) in `frontend/src/app/dashboard/page.js`

Checkpoint: all tests and 300/300 pass again.

## Phase 4: US2 independent sections (P2)
- [x] T018 [US2] Separate load, error, Retry per section in `frontend/src/components/dashboard/`

## Phase 5: US3 skeletons (P3)
- [x] T019 [US3] First-load skeletons in `frontend/src/components/ui/Skeleton.jsx`
- [x] T020 [US3] Mobile layout in `frontend/src/app/globals.css`

## Phase 6: Ship
- [x] T021 Playwright: duplicate send, reload recovery, STOP in `frontend/tests/chat.spec.js`
- [ ] T022 Redeploy Render, deploy Vercel, verify live flow using `README.md`

## Phase 7: Submission
- [ ] T023 [P] URLs, env variable names, limitations in `README.md`
- [x] T024 [P] Diagram in `docs/architecture.md`
- [x] T025 Slides in `docs/gotchu.pptx`
- [x] T026 Walkthrough script in `docs/walkthrough.md`

## Cut order if late
T020 polish, T019 polish, T021 extra cases. Never T006 to T013.
