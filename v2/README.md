# HOME POKER v2

An isolated rebuild of the private Texas Hold'em app. This folder is intentionally separate from the current production root so the existing Render deployment is not changed during development.

## Current foundation

- Private invite-code rooms with up to 9 seats.
- Socket.IO real-time room updates.
- Server-owned deck shuffle, hole-card dealing, board cards and hand evaluation.
- Hand ranking from high card through straight flush, including wheel straights and kickers.
- Betting actions: fold, check, call, bet, raise and all-in.
- Side-pot distribution at showdown and disconnect folding.
- Responsive club-style web interface in `public/index.html`.
- Health endpoint at `/health`.

## Run locally

From this directory:

```sh
npm install
npm test
npm start
```

The server listens on `PORT` (default 3000). Open `http://localhost:3000`.

## Deployment note

For a separate preview service, set the Render Root Directory to `v2` and the start command to `npm start`. Do not change the existing production service until the preview has been tested.

## Important

This project uses virtual chips only. No real-money deposits, withdrawals or cash wagering are implemented. The server is authoritative for game state; clients receive only their own hole cards while a hand is in progress.
