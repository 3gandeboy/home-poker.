# HOME POKER v2 — Engineering Roadmap

The roadmap prioritizes correctness and reliability before visual expansion. Every item must be a small, reviewable change with acceptance criteria.

## Stage 0 — Baseline and guardrails
- [x] Identify the Render production branch and root directory.
- [x] Map the current runtime, source files, and Socket.IO contract.
- [x] Add project-wide AI engineering rules and domain skill notes.
- [x] Run the Node 20 test suite in GitHub Actions (engine and Socket.IO integration).
- [ ] Capture a baseline desktop and mobile screenshot of the current production UI.
- [x] Add automated smoke coverage for create/join/resume/host authorization and per-player private cards.

**Exit:** known-good baseline and repeatable verification procedure.

## Stage 1 — Poker correctness
- [ ] Add table-driven evaluator tests for all nine hand categories and kicker ordering.
- [ ] Add multi-way side-pot tests, including folded contributors and multiple all-in levels.
- [ ] Add split-pot and odd-chip distribution tests.
- [ ] Add chip-conservation assertions across every betting action and settlement.
- [ ] Test short all-in calls, short all-in raises, raise reopening, and minimum raise rules.
- [ ] Test heads-up and 3–9 player blind/dealer/action order.
- [ ] Test runout behavior when all but one player are all-in.
- [ ] Test disconnects during each street and during a non-current player's turn.

**Exit:** deterministic engine behavior with regression coverage for core Texas Hold'em rules.

## Stage 2 — Realtime reliability
- [x] Add integration coverage for room creation, joining, host authorization, and viewer-specific card payloads.
- [ ] Test reconnect while waiting, during every street, and after a hand.
- [x] Replace nickname-only reconnect matching with a cryptographically random, rotating per-seat resume token.
- [x] Scope bot and turn timer callbacks to the exact hand and cancel stale bot jobs.
- [x] Define room expiry: remove abandoned rooms 30 minutes after the last connected human disconnects.
- [x] Add integration smoke tests using independent Socket.IO clients.

**Exit:** no duplicate seats, stale bot/timer actions, or silent stuck hands in supported reconnect scenarios.

## Stage 3 — Product and UI quality
- [ ] Document screen states and user journeys before UI refactoring.
- [ ] Break the monolithic browser script/styles into maintainable modules only after baseline capture.
- [ ] Add responsive layout checks for 320px, 375px, 430px, tablet, and desktop.
- [ ] Verify cards, suits, card backs, seat/avatar layout, chip visuals, action controls, timer, and sound behavior.
- [x] Preserve the accepted visual baseline; only the reconnect session storage logic was changed in the browser UI.

**Exit:** stable UI across devices with no regressions in game interactions.

## Stage 4 — Operations and scale
- [ ] Decide whether active tables must survive Render restarts (currently they do not).
- [ ] If persistence is required, design storage and recovery before selecting a database.
- [ ] Add structured logs and basic metrics for rooms, hands, errors, timers, and bot actions.
- [x] Normalize the `/health` endpoint and add basic HTTP response security/cache headers.
- [ ] Define rate limits and abuse protection for room creation and socket actions.
- [ ] Validate multi-instance behavior before enabling more than one server instance.

**Exit:** operational behavior and scaling constraints are explicit and tested.

## Release gate
A change is eligible for production only when:
1. Acceptance criteria are met.
2. Relevant tests pass.
3. No unrelated diff is present.
4. Socket.IO compatibility and private-card visibility are reviewed.
5. Desktop/mobile UI is checked when UI is touched.
6. The feature branch is reviewed before merge to the auto-deploy production branch.
