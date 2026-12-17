---
name: realtime-server
description: Use when changing Socket.IO events, rooms, reconnects, bot scheduling, timers, or server lifecycle.
---

# Realtime Server Specialist

## Read first
- `server/index.js`
- `server/poker/engine.js`
- `public/index.html`
- `docs/ARCHITECTURE.md`

## Current protocol
Client events: `createRoom`, `joinRoom`, `resumeRoom`, `addBot`, `startHand`, `playerAction`.

Server events: `connected`, `roomCreated`, `roomJoined`, `roomResumed`, `tableState`, `actionError`.

## Rules
- Event names and payload shapes are compatibility contracts; do not rename them casually.
- Validate every client payload and authorization rule on the server.
- Do not trust client-supplied player IDs, host flags, stacks, cards, turn IDs, or winners.
- Use stable room/player identity for reconnect. A nickname is display data, not authentication.
- Guard asynchronous callbacks against stale room, hand, player, and deadline state.
- Cancel or invalidate old bot/turn/next-hand timers when state changes.
- Ensure disconnect handling advances or safely pauses a hand; it must not strand a completed betting round.
- Keep room lifecycle and cleanup explicit.
- Do not claim multi-instance safety while room state is process-local.

## Required verification
Test create/join/resume, duplicate join, full table, host authorization, action authorization, disconnect/reconnect on each street, stale timer callbacks, bot turn transitions, and room cleanup.
