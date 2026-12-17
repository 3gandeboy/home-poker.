---
name: qa-regression
description: Use when planning tests, validating fixes, reviewing changes, or preparing a release.
---

# QA and Regression Specialist

## Test layers
1. Pure unit tests for cards, evaluator, and poker engine.
2. Server integration tests for HTTP, Socket.IO events, rooms, bots, timers, and reconnect.
3. Browser smoke tests for user journeys and responsive layout.
4. Release checks for deployment configuration, health endpoint, logs, and live smoke tests.

## Required user journeys
- Create a private table and copy/share its code.
- Join from a second browser/device.
- Add a bot as host and verify non-host authorization.
- Start a hand and verify blinds, dealer, action order, and private cards.
- Exercise fold, check, call, bet, raise, and all-in.
- Reach showdown and verify winners, side pots, ties, and chip totals.
- Disconnect and reconnect without losing the seat or corrupting the hand.
- Verify turn timeout and bot actions cannot affect a later turn.
- Verify UI at phone and desktop sizes.

## Rules
- A test must assert observable behavior, not merely that a function did not throw.
- Prefer deterministic fixtures and controlled timers over sleeps/random outcomes.
- Every bug fix should include a regression test that fails before the fix.
- Run `npm test` from `v2/` after engine/server changes.
- Report the exact commands run and their actual results. Separate automated checks from manual checks.
- Do not merge/deploy while required checks are failing or unverified.
