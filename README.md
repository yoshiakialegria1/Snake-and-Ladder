# Snakes & Ladders

A cartoon Snakes & Ladders game that runs in the browser (plain HTML, CSS and JavaScript, no build step).

## Modes

- **Pass & Play**: 2–4 players on one device.
- **Solo vs Bots**: play against 1–3 computer players. Bots roll the same fair dice as you.
- **Online**: one player creates a room and shares the 5-letter code or invite link; up to 4 players join from their own devices.

Every game is played on a new, randomly generated map: different snakes, ladders, colours and event squares.

Event squares (when you land on one with a dice roll): 🚀 jump ahead, 🍌 slip back, 🎲 roll again, 💤 miss a turn, 🔄 swap places with a player you choose.

Each player picks a **character** (their face and colour) and a **piece** (what moves on the board).

## Running it

Open `index.html`, or deploy the folder to any static host such as Vercel (Framework Preset: Other, no build command).

## Online play

Online games send their messages through a free public relay (MQTT over WebSocket, using the [Eclipse Paho](https://eclipse.dev/paho/) client bundled in `vendor/`), so no server of your own is needed and it works on any network. The player who creates the room is the host: their device rolls the dice and sends the result to everyone. If a player's connection drops, they catch up automatically when it returns. If the host leaves, the game ends.

The relays are public services with no uptime guarantee. To use your own, open the game with `?relay=wss://your-host:port/path`.
