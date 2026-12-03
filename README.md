# Snakes & Ladders

A cartoon Snakes & Ladders game that runs in the browser (plain HTML, CSS and JavaScript, no build step).

## Modes

- **Pass & Play**: 2–4 players on one device.
- **Solo vs Bots**: play against 1–3 computer players. Easy bots have bad luck, Normal bots roll a fair dice, Hard bots get lucky.
- **Online**: one player creates a room and shares the 5-letter code or invite link; up to 4 players join from their own devices.

Each player picks a **character** (their face and colour) and a **piece** (what moves on the board).

## Running it

Open `index.html`, or deploy the folder to any static host such as Vercel (Framework Preset: Other, no build command).

## Online play

Online games connect browsers directly to each other using [PeerJS](https://peerjs.com) (bundled in `vendor/`, MIT licence) and its free public connection service, so no server of your own is needed. The player who creates the room is the host: their device rolls the dice and sends the result to everyone. If the host leaves, the game ends.
