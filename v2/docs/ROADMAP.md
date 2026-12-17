# HOME POKER v2 — Engineering Roadmap

The roadmap prioritizes correctness and reliability before visual expansion. Every item must be a small, reviewable change with acceptance criteria.

## Stage 0 — Baseline and guardrails
- [x] Identify the Render production branch and root directory.
- [x] Map the current runtime, source files, and Socket.IO contract.
- [x] Add project-wide AI engineering rules and domain skill notes.
- [ ] Run the existing test suite in the project runtime and record the result.
- [ ] Capture a baseline desktop and mobile screenshot of the current production UI.
- [ ] Add a smoke-test checklist for create/join/resume/host/bot/action/showdown flows.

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
- [ ] Test every Socket.IO event and its payload contract.
- [ ] Test reconnect while waiting, during a hand, and after a hand.
- [ ] Replace nickname-only reconnect matching with a stable, scoped resume token.
- [ ] Make timer and bot jobs hand/turn scoped and cancel-safe.
- [ ] Define room expiry and cleanup behavior.
- [ ] Add integration smoke tests for two or more independent clients.

**Exit:** no duplicate seats, stale bot/timer actions, or silent stuck hands in supported reconnect scenarios.

## Stage 3 — Product and UI quality
- [ ] Document screen states and user journeys before UI refactoring.
- [ ] Break the monolithic browser script/styles into maintainable modules only after baseline capture.
- [ ] Add responsive layout checks for 320px, 375px, 430px, tablet, and desktop.
- [ ] Verify cards, suits, card backs, seat/avatar layout, chip visuals, action controls, timer, and sound behavior.
- [ ] Preserve the accepted visual baseline; do not combine unrelated design changes.

**Exit:** stable UI across devices with no regressions in game interactions.

## Stage 4 — Operations and scale
- [ ] Decide whether active tables must survive Render restarts.
- [ ] If persistence is required, design storage and recovery before selecting a database.
- [ ] Add structured logs and basic metrics for rooms, hands, errors, timers, and bot actions.
- [ ] Add health/readiness semantics and production smoke checks.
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
