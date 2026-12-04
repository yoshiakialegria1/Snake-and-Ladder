"use strict";

// =====================================================================
//  Snakes & Ladders
//  Modes: Pass & Play (local), Solo vs Bots, Online (room codes, relayed)
// =====================================================================

// ---------- Board data ----------
// A fresh board is generated for every game (see "Board generator").
// board = { theme, ladders: {bottom: top}, snakes: {head: tail}, events: {square: {type, ...}} }
let board = { theme: 0, ladders: {}, snakes: {}, events: {} };

// Event squares: what happens when you land on one with a dice roll
const EVENTS = {
    boost: { icon: "🚀", label: e => "+" + e.n },
    trap:  { icon: "🍌", label: e => "−" + e.n },
    extra: { icon: "🎲", label: () => "" },
    skip:  { icon: "💤", label: () => "" },
    swap:  { icon: "🔄", label: () => "" }
};
const EVENT_MIX = ["boost", "boost", "boost", "boost", "trap", "trap", "trap", "trap",
                   "extra", "extra", "skip", "skip", "swap", "swap"];

const THEMES = ["candy", "jungle", "ocean", "sunset"];

const SNAKE_COLORS = [
    ["#3fb950", "#1f7a2e"],
    ["#a65eea", "#6a2fa8"],
    ["#ff8c1a", "#c25a00"],
    ["#2fa8e8", "#16699a"],
    ["#ff4d7a", "#b81f48"]
];

// ---------- Things players can choose ----------
// Character = who you are (shown on your player card, sets your colour)
const CHARACTERS = [
    { id: "fox",     emoji: "🦊", name: "Fox",     color: "#ff7a3d" },
    { id: "frog",    emoji: "🐸", name: "Frog",    color: "#3fb950" },
    { id: "panda",   emoji: "🐼", name: "Panda",   color: "#9aa3b5" },
    { id: "unicorn", emoji: "🦄", name: "Unicorn", color: "#c77dff" },
    { id: "tiger",   emoji: "🐯", name: "Tiger",   color: "#ffb020" },
    { id: "monkey",  emoji: "🐵", name: "Monkey",  color: "#b07042" },
    { id: "dog",     emoji: "🐶", name: "Dog",     color: "#e8b36b" },
    { id: "cat",     emoji: "🐱", name: "Cat",     color: "#ff9ec4" },
    { id: "penguin", emoji: "🐧", name: "Penguin", color: "#2fa8e8" },
    { id: "chick",   emoji: "🐥", name: "Chick",   color: "#ffe04a" },
    { id: "robot",   emoji: "🤖", name: "Robot",   color: "#7fd3c8" },
    { id: "alien",   emoji: "👽", name: "Alien",   color: "#8fe36b" }
];

// Piece = the token that moves on the board
const PIECES = [
    { id: "pawn",   name: "Pawn" },
    { id: "chip",   name: "Character" },
    { id: "rocket", name: "Rocket", emoji: "🚀" },
    { id: "car",    name: "Car",    emoji: "🏎️" },
    { id: "crown",  name: "Crown",  emoji: "👑" },
    { id: "gem",    name: "Gem",    emoji: "💎" },
    { id: "ball",   name: "Ball",   emoji: "⚽" },
    { id: "ghost",  name: "Ghost",  emoji: "👻" }
];

const MIN_PLAYERS = 2, MAX_PLAYERS = 4;
const SVG_NS = "http://www.w3.org/2000/svg";

// ---------- Small helpers ----------
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getCharacter = id => CHARACTERS.find(c => c.id === id) || CHARACTERS[0];
const getPiece = id => PIECES.find(p => p.id === id) || PIECES[0];
const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cleanName = (s, fallback) => (String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 14)) || fallback;

// Saved choices (optional; everything works if storage is unavailable)
const store = {
    get(key, fallback) {
        try {
            const v = JSON.parse(localStorage.getItem("snl-" + key));
            return v ?? fallback;
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem("snl-" + key, JSON.stringify(value)); } catch { /* ignore */ }
    }
};

// ---------- Game state ----------
const game = {
    mode: "local",          // "local" | "solo" | "online"
    players: [],            // { name, character, piece, type: "human"|"bot", position, left, skip, id? }
    current: 0,
    busy: false,
    over: false,
    waitingForHost: false   // online guest: roll requested, waiting for the result
};
let botTimer = null;
let net = null;             // online session (see "Online play" below)

// ---------- Board geometry (zig-zag, 1 at bottom-left) ----------
function cellRowCol(n) {
    const row = Math.floor((n - 1) / 10);          // 0 = bottom row
    const offset = (n - 1) % 10;
    const col = row % 2 === 0 ? offset : 9 - offset;
    return { row, col };
}

// Centre of a square in board units (0..100)
function cellCenter(n) {
    const { row, col } = cellRowCol(n);
    return { x: col * 10 + 5, y: (9 - row) * 10 + 5 };
}

// ---------- Generate Board ----------
function createBoard() {
    const boardEl = $("game-board");
    const marks = $("board-marks");
    boardEl.innerHTML = "";
    marks.innerHTML = "";
    document.body.dataset.theme = THEMES[board.theme] || THEMES[0];

    for (let i = 1; i <= 100; i++) {
        const { row, col } = cellRowCol(i);
        const cell = document.createElement("div");

        cell.classList.add("cell", "c" + ((row + col) % 5));
        cell.id = "cell-" + i;
        cell.style.gridRow = 10 - row;
        cell.style.gridColumn = col + 1;

        if (i === 1) {
            cell.classList.add("start");
            cell.textContent = "1 START";
        } else if (i === 100) {
            cell.classList.add("finish");
            cell.innerHTML = "<span>100 🏆</span>";
        } else {
            cell.textContent = i;
            const ev = board.events[i];
            if (ev) {
                const info = EVENTS[ev.type];
                cell.classList.add("event", "ev-" + ev.type);
                const badge = document.createElement("span");
                badge.className = "ev";
                badge.textContent = info.icon + info.label(ev);
                badge.style.left = (col * 10) + "%";
                badge.style.top = ((9 - row) * 10) + "%";
                marks.appendChild(badge);
            }
        }

        boardEl.appendChild(cell);
    }

    drawArt();
}

// Swap in a new board (new snakes, ladders, event squares and colours)
function setBoard(next) {
    if (!next || typeof next !== "object" || !next.ladders || !next.snakes) return;
    board = { theme: next.theme | 0, ladders: next.ladders, snakes: next.snakes, events: next.events || {} };
    createBoard();
}

// ---------- Board generator ----------
function generateBoard() {
    const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const rowOf = n => Math.floor((n - 1) / 10);
    const used = new Set([1, 100]);
    const ladders = {}, snakes = {};

    // Pick `count` links whose ends are on different rows and not already used
    const place = (count, target, minRows, maxRows, lowMax, highMax) => {
        let placed = 0, tries = 0;
        while (placed < count && tries++ < 500) {
            const low = rand(2, lowMax);
            const rows = rand(minRows, maxRows);
            const high = Math.min(highMax, (rowOf(low) + rows) * 10 + rand(1, 10));
            if (rowOf(high) <= rowOf(low) || used.has(low) || used.has(high)) continue;
            // keep ends from crowding the same square neighbourhood
            if ([low - 1, low + 1, high - 1, high + 1].some(x => used.has(x)) && tries < 300) continue;
            used.add(low); used.add(high);
            if (target === ladders) ladders[low] = high; else snakes[high] = low;
            placed++;
        }
    };
    place(rand(5, 6), ladders, 1, 5, 80, 98);     // ladders: bottom -> top
    place(rand(5, 6), snakes, 1, 5, 85, 99);      // snakes: head -> tail
    // every board gets one nasty snake near the finish
    if (!Object.keys(snakes).some(h => +h >= 90)) {
        for (let tries = 0; tries < 100; tries++) {
            const head = rand(91, 99), tail = rand(20, 70);
            if (used.has(head) || used.has(tail)) continue;
            used.add(head); used.add(tail);
            snakes[head] = tail;
            break;
        }
    }

    // Event squares on plain squares. Boosts and traps always land on a plain square.
    const events = {};
    const reserved = new Set(used);
    const mix = EVENT_MIX.slice().sort(() => Math.random() - 0.5);
    for (const type of mix) {
        for (let tries = 0; tries < 60; tries++) {
            const sq = rand(3, 98);
            if (reserved.has(sq)) continue;
            const ev = { type };
            if (type === "boost" || type === "trap") {
                ev.n = rand(1, 4);
                ev.to = type === "boost" ? sq + ev.n : sq - ev.n;
                if (ev.to < 2 || ev.to > 99 || reserved.has(ev.to)) continue;
                reserved.add(ev.to);
            }
            reserved.add(sq);
            events[sq] = ev;
            break;
        }
    }

    // different colours from the last board
    let theme = rand(0, THEMES.length - 1);
    if (theme === board.theme) theme = (theme + 1) % THEMES.length;
    return { theme, ladders, snakes, events };
}

// ---------- SVG drawing helpers ----------
function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
}

function drawLadder(svg, from, to) {
    const a = cellCenter(from), b = cellCenter(to);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len;      // along ladder
    const px = -uy * 1.25, py = ux * 1.25;   // half-width, perpendicular

    const g = el("g", {}, svg);
    // extend ends a little past the centres
    const ax = a.x - ux * 2.5, ay = a.y - uy * 2.5;
    const bx = b.x + ux * 2.5, by = b.y + uy * 2.5;

    const rungs = [];
    const count = Math.max(2, Math.floor(len / 3));
    for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;
        rungs.push(`M${cx + px} ${cy + py}L${cx - px} ${cy - py}`);
    }
    const rails = `M${ax + px} ${ay + py}L${bx + px} ${by + py}M${ax - px} ${ay - py}L${bx - px} ${by - py}`;

    // shadow
    el("path", { d: rails + rungs.join(""), stroke: "rgba(0,0,0,.2)", "stroke-width": 1.05,
                 "stroke-linecap": "round", fill: "none", transform: "translate(.6 .9)" }, g);
    // outline
    el("path", { d: rails + rungs.join(""), stroke: "#2b2140", "stroke-width": 1.05,
                 "stroke-linecap": "round", fill: "none" }, g);
    // wood
    el("path", { d: rungs.join(""), stroke: "#f2b45a", "stroke-width": .5,
                 "stroke-linecap": "round", fill: "none" }, g);
    el("path", { d: rails, stroke: "#d98b2b", "stroke-width": .5,
                 "stroke-linecap": "round", fill: "none" }, g);
}

function drawSnake(svg, head, tail, colors) {
    const a = cellCenter(head), b = cellCenter(tail);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const waves = Math.max(1, Math.round(len / 18));
    const amp = Math.min(2.6, len / 10);

    // body points along a sine wave
    const pts = [];
    const N = 60;
    for (let i = 0; i <= N; i++) {
        const t = i / N;
        const w = Math.sin(t * Math.PI * 2 * waves) * amp * Math.sin(Math.PI * Math.min(1, t * 1.4 + .1));
        pts.push([a.x + dx * t + nx * w, a.y + dy * t + ny * w]);
    }

    const g = el("g", {}, svg);

    // Body: one tapered outline shape (wide at the head, thin at the tail)
    const radius = i => 1.3 - (i / N) * .9;
    const left = [], right = [];
    pts.forEach(([x, y], i) => {
        const [ax, ay] = pts[Math.max(0, i - 1)];
        const [bx, by] = pts[Math.min(N, i + 1)];
        const l = Math.hypot(bx - ax, by - ay) || 1;
        const ox = -(by - ay) / l * radius(i), oy = (bx - ax) / l * radius(i);
        left.push(`${(x + ox).toFixed(2)} ${(y + oy).toFixed(2)}`);
        right.push(`${(x - ox).toFixed(2)} ${(y - oy).toFixed(2)}`);
    });
    const body = `M${left.join("L")}L${right.reverse().join("L")}Z`;
    el("path", { d: body, fill: "rgba(0,0,0,.22)", stroke: "rgba(0,0,0,.2)", "stroke-width": .6,
                 "stroke-linejoin": "round", transform: "translate(.6 .9)" }, g);
    el("path", { d: body, fill: colors[1], stroke: "#2b2140", "stroke-width": .6,
                 "stroke-linejoin": "round" }, g);
    // lighter spots
    let spots = "";
    pts.forEach(([x, y], i) => {
        if (i % 5 === 0 && i > 2 && i < N - 2) {
            const r = (radius(i) * .6).toFixed(2);
            spots += `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
        }
    });
    el("path", { d: spots, fill: colors[0] }, g);

    // Head
    const [hx, hy] = pts[0];
    const [nx2, ny2] = pts[2];
    const ang = Math.atan2(hy - ny2, hx - nx2) * 180 / Math.PI;
    const hg = el("g", { transform: `translate(${hx} ${hy}) rotate(${ang}) scale(.68)` }, g);

    el("path", { d: "M2.6 0 l1.6 0 l.7 -.6 M4.2 0 l.7 .6", stroke: "#e0263a", "stroke-width": .4,
                 "stroke-linecap": "round", fill: "none" }, hg);           // tongue
    el("ellipse", { cx: .4, cy: 0, rx: 3.3, ry: 2.8, fill: "#2b2140" }, hg);
    el("ellipse", { cx: .4, cy: 0, rx: 2.85, ry: 2.35, fill: colors[0] }, hg);
    [-1.1, 1.1].forEach(ey => {
        el("circle", { cx: 1.2, cy: ey, r: .95, fill: "#fff", stroke: "#2b2140", "stroke-width": .3 }, hg);
        el("circle", { cx: 1.55, cy: ey, r: .45, fill: "#2b2140" }, hg);
    });
}

function drawArt() {
    const svg = $("board-art");
    svg.innerHTML = "";
    Object.entries(board.ladders).forEach(([from, to]) => drawLadder(svg, +from, +to));
    Object.entries(board.snakes).forEach(([head, tail], i) =>
        drawSnake(svg, +head, +tail, SNAKE_COLORS[i % SNAKE_COLORS.length]));
}


// =====================================================================
//  Pieces, tokens and player cards
// =====================================================================

// HTML for a board piece in a player's colour (also used for previews)
function pieceHTML(pieceId, characterId, badge) {
    const piece = getPiece(pieceId);
    const ch = getCharacter(characterId);
    let inner;
    if (piece.id === "pawn") {
        inner = `<svg class="pawn" viewBox="0 0 40 46" aria-hidden="true">
            <ellipse cx="20" cy="39" rx="14" ry="5" fill="${ch.color}" stroke="#2b2140" stroke-width="3"/>
            <path d="M9 39 Q12 24 20 20 Q28 24 31 39 Z" fill="${ch.color}" stroke="#2b2140" stroke-width="3" stroke-linejoin="round"/>
            <circle cx="20" cy="12" r="9" fill="${ch.color}" stroke="#2b2140" stroke-width="3"/>
            <circle cx="16.5" cy="8.5" r="2.6" fill="#fff" opacity=".7"/>
        </svg>`;
    } else if (piece.id === "chip") {
        inner = `<div class="chip"><span class="chip-face">${ch.emoji}</span></div>`;
    } else {
        inner = `<div class="epiece"><span class="ebase"></span><span class="eface">${piece.emoji}</span></div>`;
    }
    const num = badge ? `<span class="piece-num">${badge}</span>` : "";
    return `<div class="piece" style="--c:${ch.color}">${inner}${num}</div>`;
}

function createTokens() {
    const holder = $("tokens");
    holder.innerHTML = "";
    game.players.forEach((p, i) => {
        const t = document.createElement("div");
        t.className = "token";
        t.id = "token-" + i;
        t.innerHTML = pieceHTML(p.piece, p.character, i + 1);
        holder.appendChild(t);
    });
}

const TOKEN_SIZE = 7;    // token width as % of the board (matches .token in style.css)

// Spread pieces out when several share one square
function placeTokens() {
    game.players.forEach((p, i) => {
        const { x, y } = cellCenter(p.position);
        const here = game.players
            .map((q, j) => (q.position === p.position && !q.left ? j : -1))
            .filter(j => j >= 0);
        let dx = 0, dy = 0;
        if (here.length > 1 && !p.left) {
            const k = here.indexOf(i);
            const offsets = here.length === 2 ? [[-2.2, 0], [2.2, 0]]
                          : here.length === 3 ? [[-2.4, 1], [2.4, 1], [0, -2]]
                          : [[-2.2, -1.8], [2.2, -1.8], [-2.2, 1.8], [2.2, 1.8]];
            [dx, dy] = offsets[k];
        }
        const t = $("token-" + i);
        // Tokens are 7% of the board wide, so board units convert to % of token size
        const tx = ((x + dx) / TOKEN_SIZE * 100 - 50).toFixed(1);
        const ty = ((y + dy) / TOKEN_SIZE * 100 - 50).toFixed(1);
        const transform = `translate3d(${tx}%, ${ty}%, 0)`;
        if (t.style.transform !== transform) t.style.transform = transform;
        t.style.zIndex = 5 + Math.round(y + dy);
        t.classList.toggle("current", i === game.current && !game.over);
        t.classList.toggle("gone", !!p.left);
    });
}

function playerTag(p, i) {
    if (p.left) return "Left";
    if (p.auto) return i === net?.mySlot ? "You · 🤖 Bot" : "🤖 Bot";
    if (p.type === "bot") return "Bot";
    if (game.mode === "online") return i === net?.mySlot ? "You" : "";
    return "";
}

function buildPlayerCards() {
    const box = $("player-info");
    box.innerHTML = "";
    game.players.forEach((p, i) => {
        const ch = getCharacter(p.character);
        const tag = playerTag(p, i);
        const card = document.createElement("div");
        card.className = "player-card" + (p.left ? " left" : "") + (p.auto ? " auto" : "");
        card.id = "card-" + i;
        card.style.setProperty("--c", ch.color);
        card.innerHTML = `
            <div class="avatar">${ch.emoji}</div>
            <div class="pinfo">
                <div class="pname">${esc(p.name)}${tag ? ` <span class="tag">${tag}</span>` : ""}</div>
                <div class="ppos">Square <span id="player${i + 1}-position">${p.position}</span></div>
            </div>
            <div class="card-piece">${pieceHTML(p.piece, p.character)}</div>`;
        box.appendChild(card);
    });
}

function updateBoard() {
    placeTokens();
    game.players.forEach((player, index) => {
        $(`player${index + 1}-position`).textContent = player.position;
        $("card-" + index).classList.toggle("active", game.current === index && !game.over);
        $("card-" + index).classList.toggle("skipping", !!player.skip);
    });
}

function setMessage(text) {
    const m = $("game-message");
    m.textContent = text;
    m.classList.remove("pop");
    void m.offsetWidth;
    m.classList.add("pop");
}

// ---------- "Your turn" banner ----------
function isMyTurn() {
    const p = game.players[game.current];
    if (!p || game.over || p.left) return false;
    if (game.mode === "online") return game.current === net?.mySlot && !p.auto;
    return p.type === "human";
}

// Pop-up in the middle of the screen: whose turn it is, or who won
let popTimer = null;
function updateBanner(winnerIndex) {
    const pop = $("turn-banner");
    const i = winnerIndex ?? game.current;
    const p = game.players[i];
    if (!p) return;
    const ch = getCharacter(p.character);
    const won = winnerIndex != null;
    let small, big;
    if (won) {
        small = "🏆 Winner!";
        big = p.name === "You" ? "You win!" : `${esc(p.name)} wins!`;
    } else if (game.mode === "online") {
        small = isMyTurn() ? "It's YOUR turn!" : p.auto ? "🤖 Bot is playing for" : "Waiting for";
        big = esc(p.name);
    } else if (p.type === "bot") {
        small = "Bot's turn";
        big = esc(p.name);
    } else {
        small = p.name === "You" ? "It's" : "Your turn!";
        big = p.name === "You" ? "Your turn!" : esc(p.name);
    }
    if (!won && isMyTurn() && game.mode !== "local") sound.play("turn");
    // the winner stays up until the next game; turn pop-ups fade by themselves
    showPop({
        face: ch.emoji, color: ch.color, small, big,
        kind: won ? "win" : isMyTurn() ? "mine" : "",
        ms: won ? 0 : p.type === "bot" ? 1000 : 1500
    });
}

// Show the pop-up in the middle of the board. ms = 0 keeps it up.
function showPop({ face, color, small, big, kind, ms }) {
    const pop = $("turn-banner");
    pop.style.setProperty("--c", color);
    pop.className = "turn-pop" + (kind ? " " + kind : "");
    pop.innerHTML = `<span class="tb-face">${face}</span>
        <span class="tb-text"><small>${small}</small><b>${big}</b></span>`;
    clearTimeout(popTimer);
    void pop.offsetWidth;
    pop.classList.add("show");
    if (ms) popTimer = setTimeout(() => pop.classList.remove("show"), ms);
}

// Pop-up for what a square does to the player who stopped on it
const CONSEQUENCES = {
    ladder: { face: "🪜", color: "#f2b45a", kind: "good", big: () => "Climb up!" },
    snake:  { face: "🐍", color: "#3fb950", kind: "bad",  big: () => "Slide down!" },
    boost:  { face: "🚀", color: "#a8e6ff", kind: "good", big: n => `Jump ahead ${n}!` },
    trap:   { face: "🍌", color: "#ffe04a", kind: "bad",  big: n => `Slip back ${n}!` },
    extra:  { face: "🎲", color: "#ffffff", kind: "good", big: () => "Roll again!" },
    skip:   { face: "💤", color: "#b9c8ff", kind: "bad",  big: () => "Miss a turn!" },
    swap:   { face: "🔄", color: "#c9b8ff", kind: "",     big: other => other ? `Swap with ${esc(other)}!` : "Nobody to swap with" }
};
const POP_READ_MS = 1100;      // long enough to read a consequence pop-up

function popConsequence(type, player, detail) {
    const c = CONSEQUENCES[type];
    if (type !== "swap" || detail) funFx(type, game.players.indexOf(player));
    showPop({ face: c.face, color: c.color, kind: c.kind, small: esc(player.name), big: c.big(detail), ms: 1700 });
    if (type !== "swap" || detail) sound.play(type);
}
function hideBanner() {
    if (!$("chooser").hidden) $("chooser").hidden = true;
    clearTimeout(popTimer);
    $("turn-banner").classList.remove("show");
}

function updateControls() {
    const canRoll = isMyTurn() && !game.busy && !game.waitingForHost;
    const btn = $("roll-button");
    // Online: a player who was away has a bot rolling for them until they say they're back
    const away = game.mode === "online" && !game.over && !!game.players[net?.mySlot]?.auto;
    let label = "🎲 Roll Dice";
    if (away) {
        label = "🙋 I'm back!";
    } else if (canRoll && game.mode === "online") {
        const left = Math.ceil((AFK_MS - (Date.now() - turnStart)) / 1000);
        if (left <= AFK_WARN_S) label = `🎲 Roll Dice (${Math.max(left, 0)})`;
    }
    btn.disabled = !canRoll && !away;
    btn.classList.toggle("back", away);
    if (btn.textContent !== label) btn.textContent = label;
    // Only the host can restart an online game
    $("restart-button").hidden = game.mode === "online" && net?.role !== "host";
}

// =====================================================================
//  Game engine
// =====================================================================

// Next player still in the game (ignores "miss a turn")
function nextIndex(i) {
    const n = game.players.length;
    for (let k = 1; k <= n; k++) {
        const j = (i + k) % n;
        if (!game.players[j].left) return j;
    }
    return i;
}

// Who plays after player i, honouring "miss a turn".
// Returns { next, skipped: [players whose missed turn is used up] } without changing anything.
function turnAfter(i, moverGetsSkip) {
    const n = game.players.length;
    const flags = game.players.map(p => !!p.skip);
    if (moverGetsSkip) flags[i] = true;
    const skipped = [];
    let j = i;
    for (let k = 0; k < n * 2; k++) {
        j = (j + 1) % n;
        if (game.players[j].left) continue;
        if (flags[j]) { flags[j] = false; skipped.push(j); continue; }
        return { next: j, skipped };
    }
    return { next: i, skipped };
}

function useSkips(skipped) {
    (skipped || []).forEach(k => { if (game.players[k]) game.players[k].skip = false; });
}

// Everyone, bots included, rolls the same fair dice
function rollFor() {
    return Math.floor(Math.random() * 6) + 1;
}

// Work out a whole move up front, so every device can replay the same one
function computeMove(i, dice) {
    const from = game.players[i].position;
    const move = { i, dice, from, walk: from, end: from, kind: null, event: null, win: false, next: i, skipped: [] };
    const target = from + dice;
    if (target > 100) {
        move.kind = "over";
    } else {
        move.walk = target;
        move.end = target;
        if (board.ladders[target]) { move.end = board.ladders[target]; move.kind = "ladder"; }
        else if (board.snakes[target]) { move.end = board.snakes[target]; move.kind = "snake"; }
        else if (board.events[target]) {
            const ev = board.events[target];
            move.event = { type: ev.type };
            if (ev.type === "boost" || ev.type === "trap") {
                move.event.n = ev.n;
                move.end = ev.to;
            } else if (ev.type === "swap") {
                // trade places with another player who is somewhere else.
                // With several to pick from, the player chooses after landing.
                const others = swapCandidates(i, target);
                if (others.length === 1) {
                    move.event.other = others[0];
                    move.end = game.players[others[0]].position;
                } else if (others.length > 1) {
                    move.event.choose = others;
                }
            }
        }
        move.win = move.end === 100;
    }
    if (move.win) return move;
    if (move.event?.type === "extra") return move;          // roll again: next stays i
    const turn = turnAfter(i, move.event?.type === "skip");
    move.next = turn.next;
    move.skipped = turn.skipped;
    return move;
}

async function animateDice(value) {
    const diceEl = $("dice");
    diceEl.classList.remove("rolling");
    void diceEl.offsetWidth;
    diceEl.classList.add("rolling");
    sound.play("dice");
    for (let k = 0; k < 6; k++) {
        diceEl.dataset.value = Math.floor(Math.random() * 6) + 1;
        await sleep(70);
    }
    diceEl.dataset.value = value;
    $("dice-result").textContent = "Dice: " + value;
}

// Move one square at a time with a little hop
async function walk(index, target) {
    const player = game.players[index];
    const token = $("token-" + index);
    while (player.position < target) {
        player.position++;
        token.classList.remove("hop");
        void token.offsetWidth;
        token.classList.add("hop");
        sound.play("step");
        updateBoard();
        await sleep(240);
    }
    token.classList.remove("hop");
}

// Slide along a snake or ladder
async function slide(index, target) {
    const token = $("token-" + index);
    token.classList.add("slide");
    game.players[index].position = target;
    updateBoard();
    await sleep(750);
    token.classList.remove("slide");
}

// Play a move on screen. `session` guards against a game that was left mid-animation.
let session = 0;
async function playMove(move) {
    const mySession = session;
    const stale = () => mySession !== session;
    const player = game.players[move.i];
    game.busy = true;
    game.waitingForHost = false;
    updateControls();

    await animateDice(move.dice);
    if (stale()) return;

    let message;
    if (move.kind === "over") {
        message = `${player.name} needs an exact roll to reach 100!`;
    } else {
        await walk(move.i, move.walk);
        if (stale()) return;
        if (move.kind === "ladder") {
            setMessage(`${player.name} climbed a ladder! 🪜`);
            popConsequence("ladder", player);
            await sleep(450);
            await slide(move.i, move.end);
            message = `${player.name} climbed a ladder!`;
        } else if (move.kind === "snake") {
            setMessage(`${player.name} got bitten by a snake! 🐍`);
            popConsequence("snake", player);
            await sleep(450);
            await slide(move.i, move.end);
            message = `${player.name} got bitten by a snake!`;
        } else if (move.event) {
            message = await playEvent(move, player);
        } else {
            message = `${player.name} moved to ${player.position}.`;
        }
        if (stale()) return;
    }
    player.position = move.end;
    if (move.event?.type === "skip") player.skip = true;

    if (move.win) {
        game.over = true;
        game.busy = false;
        setMessage(player.name === "You" ? "🎉 YOU WIN THE GAME! 🎉" : `🎉 ${player.name} WINS THE GAME! 🎉`);
        updateBoard();
        updateBanner(move.i);
        updateControls();
        celebrate(getCharacter(player.character).color);
        sound.play("win");
        return;
    }

    const missed = (move.skipped || []).map(k => game.players[k]?.name).filter(Boolean);
    useSkips(move.skipped);
    if (missed.length) message += ` 💤 ${missed.join(" and ")} ${missed.length > 1 ? "miss" : "misses"} a turn.`;
    game.current = move.next;
    game.busy = false;
    setMessage(move.event?.type === "extra" ? message : `${message} Next turn: ${game.players[game.current].name}`);
    startTurn();
}

function swapCandidates(i, square) {
    return game.players
        .map((p, k) => k)
        .filter(k => k !== i && !game.players[k].left && game.players[k].position !== square);
}

const waitFor = async check => {
    for (;;) {
        const v = check();
        if (v !== undefined) return v;
        await sleep(100);
    }
};

// Buttons in the middle of the board: pick a player. Resolves with the
// player's index, or null if `cancelled()` becomes true first.
function choosePlayer(candidates, title, cancelled) {
    return new Promise(resolve => {
        const box = $("chooser");
        hideBanner();
        box.innerHTML = `<div class="chooser-title">${title}</div>`;
        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            clearInterval(watch);
            box.hidden = true;
            box.innerHTML = "";
            resolve(value);
        };
        candidates.forEach(k => {
            const p = game.players[k];
            const ch = getCharacter(p.character);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "chooser-btn";
            btn.style.setProperty("--c", ch.color);
            btn.innerHTML = `<span class="chooser-face">${ch.emoji}</span>
                <span class="chooser-name">${esc(p.name)}<small>Square ${p.position}</small></span>`;
            btn.addEventListener("click", () => finish(k));
            box.appendChild(btn);
        });
        const watch = setInterval(() => { if (cancelled()) finish(null); }, 150);
        box.hidden = false;
        box.querySelector(".chooser-btn")?.focus({ preventScroll: true });
        // make sure the choice is on screen
        box.parentElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
}
function hideChooser() { $("chooser").hidden = true; }

// Decide who a swap square swaps with. Bots take whoever is furthest ahead;
// people choose. Online, the host collects the choice and tells everyone.
const PICK_WAIT_MS = 25000;
async function resolveSwap(move, player, stale) {
    const here = player.position;
    const cands = (move.event.choose || []).filter(k => {
        const p = game.players[k];
        return p && !p.left && p.position !== here;
    });
    const best = () => cands.slice().sort((a, b) => game.players[b].position - game.players[a].position)[0] ?? null;
    const online = game.mode === "online";
    const mine = online ? move.i === net.mySlot : player.type === "human";
    const title = `🔄 ${esc(player.name)}, swap places with…`;

    if (online && net.role === "guest") {
        const n = move.n, session0 = net;
        const settled = () => stale() || net !== session0 || net.picks[n] !== undefined;
        if (mine && cands.length && !player.auto) {
            choosePlayer(cands, title, settled).then(async k => {
                // keep telling the host until it confirms
                while (k != null && !settled()) { guestSend({ t: "pick", n, other: k }); await sleep(2000); }
            });
        } else if (cands.length) {
            showPop({ face: "🔄", color: "#c9b8ff", kind: "", small: esc(player.name), big: "is choosing…", ms: 0 });
        }
        let waited = 0;
        const pick = await waitFor(() => {
            if (stale() || net !== session0) return null;
            if (net.picks[n] !== undefined) return net.picks[n];
            if ((waited += 100) % 6000 === 0) askForSync();      // in case the answer got lost
            return undefined;
        });
        hideChooser();
        return pick;
    }

    // This device decides (local game, or the online host)
    let pick = null;
    if (!cands.length) {
        pick = null;
    } else if (player.type === "bot" || player.auto) {
        await sleep(500);
        pick = best();
    } else if (mine) {
        pick = await choosePlayer(cands, title, stale);
    } else {
        // an online guest is choosing: wait for their answer, but not for ever
        const n = move.n, until = Date.now() + PICK_WAIT_MS;
        showPop({ face: "🔄", color: "#c9b8ff", kind: "", small: esc(player.name), big: "is choosing…", ms: 0 });
        pick = await waitFor(() => {
            if (stale()) return null;
            if (net.picks[n] !== undefined) return net.picks[n];
            if (Date.now() > until || player.left) return best();
            return undefined;
        });
        if (!cands.includes(pick)) pick = best();
    }
    if (stale()) return null;
    if (online) broadcast({ t: "picked", n: move.n, other: pick });
    return pick;
}

// Act out an event square. Returns the message to show afterwards.
async function playEvent(move, player) {
    const mySession = session;
    const ev = move.event;
    const name = player.name;
    switch (ev.type) {
        case "boost":
            setMessage(`🚀 ${name} hit a rocket square!`);
            popConsequence("boost", player, ev.n);
            await sleep(450);
            await slide(move.i, move.end);
            return `🚀 ${name} zoomed ahead ${ev.n}!`;
        case "trap":
            setMessage(`🍌 ${name} slipped on a banana!`);
            popConsequence("trap", player, ev.n);
            await sleep(450);
            await slide(move.i, move.end);
            return `🍌 ${name} slipped back ${ev.n}.`;
        case "extra":
            popConsequence("extra", player);
            await sleep(POP_READ_MS);
            return `🎲 Lucky square! ${name} rolls again.`;
        case "skip":
            popConsequence("skip", player);
            await sleep(POP_READ_MS);
            return `💤 ${name} dozed off and will miss a turn.`;
        case "swap": {
            if (ev.other == null && ev.choose) {
                ev.other = await resolveSwap(move, player, () => mySession !== session);
                if (mySession !== session) return "";
                if (ev.other != null) move.end = game.players[ev.other].position;
            }
            const other = game.players[ev.other];
            popConsequence("swap", player, other?.name);
            if (other) funFx("swap", ev.other);
            if (!other) { await sleep(POP_READ_MS); return `🔄 ${name} found a swap square, but there was nobody to swap with.`; }
            setMessage(`🔄 ${name} swaps places with ${other.name}!`);
            await sleep(450);
            const mine = player.position;
            $("token-" + ev.other).classList.add("slide");
            other.position = mine;
            await slide(move.i, move.end);
            $("token-" + ev.other).classList.remove("slide");
            return `🔄 ${name} swapped places with ${other.name}.`;
        }
    }
    return `${name} moved to ${player.position}.`;
}

// Roll for the current player. Runs on this device for local/solo games,
// and only on the host's device for online games.
function doRoll() {
    if (game.busy || game.over) return;
    const i = game.current;
    const move = computeMove(i, rollFor(i));
    if (game.mode === "online") broadcast({ t: "move", move });
    playMove(move);
}

function onRollClick() {
    if (game.mode === "online" && game.players[net?.mySlot]?.auto) return takeBack();
    if (!isMyTurn() || game.busy || game.waitingForHost) return;
    if (game.mode === "online" && net.role === "guest") {
        game.waitingForHost = true;
        updateControls();
        // Ask the host to roll. The request carries the last move we saw, so a
        // repeat can never trigger a second roll. Keep asking until the result
        // arrives, in case the host was briefly unreachable.
        const mySession = session, mine = net;
        const ask = () => {
            if (mySession !== session || net !== mine || !game.waitingForHost) return;
            guestSend({ t: "roll", n: mine.seq });
            setTimeout(ask, 2500);
        };
        ask();
        return;
    }
    doRoll();
}

function startTurn() {
    clearTimeout(botTimer);
    clearTimeout(afkTimer);
    turnStart = Date.now();
    updateBoard();
    updateBanner();
    updateControls();
    if (game.over) return;
    const p = game.players[game.current];
    // Online: if the player whose turn it is has left, the host passes the turn on
    if (game.mode === "online" && net?.role === "host" && p.left && nextIndex(game.current) !== game.current) {
        passTurnFrom(game.current);
        return;
    }
    if (game.mode === "solo" && p.type === "bot") {
        const mySession = session;
        botTimer = setTimeout(() => { if (mySession === session) doRoll(); }, 1100);
    }
    if (game.mode === "online" && net?.role === "host" && !p.left) {
        const mySession = session, mine = net, idx = game.current;
        const ok = () => mySession === session && net === mine && game.current === idx && !game.busy && !game.over;
        if (p.auto) {
            // a bot is playing for this player
            botTimer = setTimeout(() => { if (ok()) doRoll(); }, 1400);
        } else {
            // nobody rolled for a whole minute: a bot takes over
            afkTimer = setTimeout(() => {
                if (!ok()) return;
                setAuto(idx, true);
                doRoll();
            }, AFK_MS);
        }
    }
}

// ---------- Away players (online) ----------
// A player who doesn't roll within a minute is played by a bot until they come back.
const AFK_MS = 60000;
const AFK_WARN_S = 15;         // show a countdown on the Roll button for the last seconds
let afkTimer = null;
let turnStart = Date.now();

// Host: switch the bot on or off for a player and tell everyone
function setAuto(idx, on) {
    const p = game.players[idx];
    if (!p || !!p.auto === on) return;
    broadcast({ t: "auto", index: idx, on });
    applyAuto(idx, on);
}
// Everyone: show the change
function applyAuto(idx, on) {
    const p = game.players[idx];
    if (!p) return;
    p.auto = on;
    buildPlayerCards();
    updateBoard();
    const me = idx === net?.mySlot;
    setMessage(on
        ? (me ? "🤖 You were away, so a bot is rolling for you. Tap “I'm back!” to play again." : `🤖 ${p.name} is away, so a bot is playing for them.`)
        : (me ? "Welcome back! You're in control again." : `${p.name} is back!`));
    if (on) sound.play("skip");
    if (!on && idx === game.current && !game.busy && !game.over) startTurn();
    else updateControls();
}
// The away player wants to play again
function takeBack() {
    if (!net) return;
    if (net.role === "host") setAuto(net.mySlot, false);
    else guestSend({ t: "back" });
}

// ---------- Funny effects on the board ----------
const FX = {
    ladder: { bits: ["✨", "⭐", "🌟", "🙌"], shake: false },
    snake:  { bits: ["😱", "💀", "🐍", "😵"], shake: true },
    boost:  { bits: ["🔥", "💨", "🚀", "✨"], shake: false },
    trap:   { bits: ["🍌", "💫", "🤪", "😵‍💫"], shake: true },
    extra:  { bits: ["🎲", "🍀", "😎", "✨"], shake: false },
    skip:   { bits: ["💤", "😴", "💤", "🛌"], shake: false },
    swap:   { bits: ["🌀", "✨", "🔄", "😲"], shake: false }
};
function funFx(type, index) {
    const fx = FX[type], p = game.players[index], token = $("token-" + index);
    if (!fx || !p || !token) return;
    // the piece itself does something silly
    const cls = "fx-" + type;
    token.classList.remove(...Object.keys(FX).map(k => "fx-" + k));
    void token.offsetWidth;
    token.classList.add(cls);
    setTimeout(() => token.classList.remove(cls), 1500);

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (fx.shake) {
        const wrap = document.querySelector(".board-wrap");
        wrap.classList.remove("quake");
        void wrap.offsetWidth;
        wrap.classList.add("quake");
        setTimeout(() => wrap.classList.remove("quake"), 500);
    }
    // emojis burst out of the square
    const layer = $("fx"), { x, y } = cellCenter(p.position);
    const count = 9;
    for (let k = 0; k < count; k++) {
        const bit = document.createElement("span");
        bit.className = "fx-bit" + (type === "skip" ? " float" : "");
        bit.textContent = fx.bits[k % fx.bits.length];
        const angle = (k / count) * Math.PI * 2 + Math.random() * .6;
        const far = 60 + Math.random() * 70;
        bit.style.left = x + "%";
        bit.style.top = y + "%";
        bit.style.setProperty("--dx", (Math.cos(angle) * far).toFixed(0) + "%");
        bit.style.setProperty("--dy", (Math.sin(angle) * far - 40).toFixed(0) + "%");
        bit.style.setProperty("--r", (Math.random() * 360 - 180).toFixed(0) + "deg");
        bit.style.animationDelay = (k * 35) + "ms";
        layer.appendChild(bit);
        setTimeout(() => bit.remove(), 1500 + k * 35);
    }
}

// Host only: the current player has gone, so move on and tell everyone
function passTurnFrom(idx) {
    const turn = turnAfter(idx, false);
    useSkips(turn.skipped);
    game.current = turn.next;
    broadcast(stateMessage());
    startTurn();
}

// Start a fresh game on a new board. Guests pass the board the host sent.
function resetGame(nextBoard) {
    session++;
    clearTimeout(botTimer);
    setBoard(nextBoard || generateBoard());
    game.players.forEach(p => { p.position = 1; p.skip = false; });
    game.current = nextIndex(game.players.length - 1);
    game.busy = false;
    game.over = false;
    game.waitingForHost = false;
    $("dice").dataset.value = 1;
    $("dice-result").textContent = "Dice: 0";
    $("confetti").innerHTML = "";
    document.querySelectorAll(".token").forEach(t => t.classList.remove("hop", "slide"));
    $("fx").innerHTML = "";
    setMessage("New map! Roll the dice to begin.");
    startTurn();
}

function startGame(playerList, mode, firstBoard) {
    game.mode = mode;
    game.players = playerList.map(p => ({
        name: p.name, character: p.character, piece: p.piece,
        type: p.type || "human", id: p.id, position: 1, left: false, skip: false
    }));

    $("mode-badge").textContent =
        mode === "solo" ? "Solo vs Bots"
        : mode === "online" ? `Online · Room ${net.code}`
        : "Pass & Play";

    $("menu").hidden = true;
    $("game").hidden = false;
    createTokens();
    buildPlayerCards();
    chatReset();
    resetGame(firstBoard);
    window.scrollTo(0, 0);
}

function onRestartClick() {
    if (game.busy) return;
    if (game.mode === "online") {
        if (net.role !== "host") return;
        const next = generateBoard();
        broadcast({ t: "restart", n: net.seq, board: next });
        return resetGame(next);
    }
    resetGame();
}

function backToMenu() {
    const playing = !game.over && game.players.some(p => p.position > 1);
    if (playing && !confirm("Leave this game and go back to the menu?")) return;
    session++;
    clearTimeout(botTimer);
    leaveOnline();
    game.busy = false;
    $("game").hidden = true;
    $("confetti").innerHTML = "";
    hideBanner();
    showMenu("mode");
}

// ---------- Confetti ----------
function celebrate(mainColor) {
    const box = $("confetti");
    const colors = [mainColor, "#ffd23f", "#2fa8e8", "#ff5d5d", "#3fb950", "#a65eea"];
    for (let i = 0; i < 70; i++) {
        const c = document.createElement("i");
        c.style.left = Math.random() * 100 + "vw";
        c.style.background = colors[i % colors.length];
        c.style.animationDuration = 2 + Math.random() * 2.5 + "s";
        c.style.animationDelay = Math.random() * .8 + "s";
        box.appendChild(c);
    }
    setTimeout(() => (box.innerHTML = ""), 5500);
}

// =====================================================================
//  Menu and setup screens
// =====================================================================

const setup = {
    mode: "local",
    count: Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, +store.get("count", 2) || 2)),
    slots: []     // one per seat: { name, character, piece }
};

// Load saved seats, making sure characters are valid and not shared
(function loadSlots() {
    const saved = store.get("slots", []);
    const used = new Set();
    for (let i = 0; i < MAX_PLAYERS; i++) {
        const s = Array.isArray(saved) && saved[i] ? saved[i] : {};
        let character = CHARACTERS.some(c => c.id === s.character) && !used.has(s.character)
            ? s.character : null;
        if (!character) character = CHARACTERS.find(c => !used.has(c.id) &&
            !(Array.isArray(saved) && saved.some((o, k) => k > i && o && o.character === c.id))).id;
        used.add(character);
        setup.slots.push({
            name: typeof s.name === "string" ? s.name : "",
            character,
            piece: PIECES.some(p => p.id === s.piece) ? s.piece : "pawn"
        });
    }
})();

function saveSetup() {
    store.set("count", setup.count);
    store.set("slots", setup.slots);
}

function showMenu(step) {
    $("menu").hidden = false;
    document.querySelectorAll("#menu .step").forEach(s => (s.hidden = s.id !== "step-" + step));
    window.scrollTo(0, 0);
}

function slotType(i) { return setup.mode === "solo" && i > 0 ? "bot" : "human"; }
function defaultName(i) {
    if (setup.mode === "solo") return i === 0 ? "You" : "Bot " + i;
    return "Player " + (i + 1);
}

// One editable seat row: [character] [name] [piece]
function slotRow({ label, name, placeholder, character, piece, editable, onName, onCharacter, onPiece, tags }) {
    const ch = getCharacter(character);
    const row = document.createElement("div");
    row.className = "slot";
    row.style.setProperty("--c", ch.color);
    const tagHTML = (tags || []).map(t => `<span class="tag">${t}</span>`).join("");
    row.innerHTML = `
        <button type="button" class="avatar pick-character" ${editable ? "" : "disabled"}
                aria-label="${esc(label)}: change character (${ch.name})">${ch.emoji}</button>
        <div class="slot-mid">
            <div class="slot-label">${esc(label)} ${tagHTML}</div>
            ${onName
                ? `<input type="text" class="text-input name-input" maxlength="14" value="${esc(name)}"
                          placeholder="${esc(placeholder || "")}" aria-label="${esc(label)} name">`
                : `<div class="slot-name">${esc(name)}</div>`}
        </div>
        <button type="button" class="piece-btn pick-piece" ${editable ? "" : "disabled"}
                aria-label="${esc(label)}: change piece (${getPiece(piece).name})">
            ${pieceHTML(piece, character)}
            ${editable ? '<span class="piece-btn-label">Piece</span>' : ""}
        </button>`;
    if (editable) {
        row.querySelector(".pick-character").addEventListener("click", onCharacter);
        row.querySelector(".pick-piece").addEventListener("click", onPiece);
    }
    if (onName) row.querySelector(".name-input").addEventListener("input", e => onName(e.target.value));
    return row;
}

function renderSetup() {
    const solo = setup.mode === "solo";
    $("setup-title").textContent = solo ? "Solo vs Bots" : "Pass & Play";
    document.querySelectorAll("#count-picker button").forEach(b => {
        const on = +b.dataset.n === setup.count;
        b.classList.toggle("on", on);
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", on);
    });
    const list = $("slot-list");
    list.innerHTML = "";
    for (let i = 0; i < setup.count; i++) {
        const slot = setup.slots[i];
        const bot = slotType(i) === "bot";
        list.appendChild(slotRow({
            label: solo ? (bot ? "Bot " + i : "You") : "Player " + (i + 1),
            name: solo ? "" : slot.name,
            placeholder: defaultName(i),
            character: slot.character,
            piece: slot.piece,
            editable: true,
            tags: bot ? ["Bot"] : [],
            onName: solo ? null : v => { slot.name = v; saveSetup(); },
            onCharacter: () => openPicker({
                kind: "character",
                title: `${solo ? defaultName(i) : "Player " + (i + 1)}: pick a character`,
                selected: slot.character,
                taken: takenCharacters(i),
                onPick: id => { slot.character = id; saveSetup(); renderSetup(); }
            }),
            onPiece: () => openPicker({
                kind: "piece",
                title: `${solo ? defaultName(i) : "Player " + (i + 1)}: pick a piece`,
                selected: slot.piece,
                character: slot.character,
                onPick: id => { slot.piece = id; saveSetup(); renderSetup(); }
            })
        }));
        if (solo) list.lastChild.querySelector(".slot-mid").insertAdjacentHTML(
            "beforeend", `<div class="slot-name">${bot ? "Computer player" : "That's you"}</div>`);
    }
}

// Characters used by the other seats in play: { characterId: "P2" }
function takenCharacters(exceptIndex) {
    const taken = {};
    for (let i = 0; i < setup.count; i++) {
        if (i !== exceptIndex) taken[setup.slots[i].character] = "P" + (i + 1);
    }
    return taken;
}

// Seats beyond the old count may clash with a character picked since; fix them
function dedupeSlots() {
    const used = new Set();
    for (let i = 0; i < setup.count; i++) {
        const slot = setup.slots[i];
        if (used.has(slot.character)) slot.character = CHARACTERS.find(c => !used.has(c.id)).id;
        used.add(slot.character);
    }
}

function startFromSetup() {
    dedupeSlots();
    const list = [];
    for (let i = 0; i < setup.count; i++) {
        const slot = setup.slots[i];
        list.push({
            name: setup.mode === "solo" ? defaultName(i) : cleanName(slot.name, defaultName(i)),
            character: slot.character,
            piece: slot.piece,
            type: slotType(i)
        });
    }
    saveSetup();
    startGame(list, setup.mode);
}

// ---------- Character / piece picker ----------
let pickerState = null;

function openPicker(options) {
    pickerState = options;
    $("picker-title").textContent = options.title;
    renderPicker();
    $("picker").hidden = false;
    $("picker-grid").querySelector(".selected")?.focus();
}

function renderPicker() {
    const { kind, selected, taken = {}, character } = pickerState;
    const grid = $("picker-grid");
    grid.innerHTML = "";
    const items = kind === "character" ? CHARACTERS : PIECES;
    items.forEach(item => {
        const takenBy = kind === "character" ? taken[item.id] : null;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "piece-option" + (item.id === selected ? " selected" : "");
        btn.disabled = !!takenBy;
        if (kind === "character") {
            btn.style.setProperty("--c", item.color);
            btn.innerHTML = `<span class="opt-face">${item.emoji}</span>
                             <span class="opt-name">${takenBy || item.name}</span>`;
        } else {
            btn.innerHTML = `<span class="opt-piece">${pieceHTML(item.id, character)}</span>
                             <span class="opt-name">${item.name}</span>`;
        }
        btn.setAttribute("aria-label", item.name + (takenBy ? ", taken by " + takenBy : ""));
        btn.addEventListener("click", () => {
            pickerState.selected = item.id;
            pickerState.onPick(item.id);
            renderPicker();
        });
        grid.appendChild(btn);
    });
}

function closePicker() {
    $("picker").hidden = true;
    pickerState = null;
}

// =====================================================================
//  Online play
//  One player hosts a room; the host's device rolls the dice and tells
//  everyone the result, so every screen shows the same game.
//  Messages travel through a free public relay (MQTT over WebSocket),
//  so it works on any network: no direct device-to-device link is needed.
// =====================================================================

const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SILENT_MS = 30000;    // how long a player can be unreachable on their turn
const HOST_GONE_MS = 120000; // how long guests wait for a host who has gone quiet
const HOST_AWAY_MS = 12000;  // after this, tell guests the host seems to be away
const KNOCK_TRIES = 45;      // joining: ask the host every 2 s for up to 90 s

const profile = (() => {
    const p = store.get("profile", {});
    return {
        name: typeof p.name === "string" ? p.name : "",
        character: CHARACTERS.some(c => c.id === p.character) ? p.character : "fox",
        piece: PIECES.some(x => x.id === p.piece) ? p.piece : "pawn"
    };
})();
const saveProfile = () => store.set("profile", profile);
const myProfile = () => ({ name: cleanName(profile.name, "Player"), character: profile.character, piece: profile.piece });

function setStatus(id, text, isError) {
    const el = $(id);
    el.textContent = text || "";
    el.classList.toggle("error", !!isError);
}

function renderOnlineProfile() {
    const box = $("online-profile");
    box.innerHTML = "";
    box.appendChild(slotRow({
        label: "You",
        name: profile.name,
        placeholder: "Your name",
        character: profile.character,
        piece: profile.piece,
        editable: true,
        onName: v => { profile.name = v; saveProfile(); },
        onCharacter: () => openPicker({
            kind: "character", title: "Pick your character", selected: profile.character,
            onPick: id => { profile.character = id; saveProfile(); renderOnlineProfile(); }
        }),
        onPiece: () => openPicker({
            kind: "piece", title: "Pick your piece", selected: profile.piece, character: profile.character,
            onPick: id => { profile.piece = id; saveProfile(); renderOnlineProfile(); }
        })
    }));
}

// The relay library is only loaded when someone chooses Online
let relayLib = null;
function loadRelayLib() {
    if (window.Paho) return Promise.resolve();
    if (!relayLib) {
        relayLib = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "vendor/paho-mqtt-min.js";
            s.onload = resolve;
            s.onerror = () => { relayLib = null; reject(new Error("load failed")); };
            document.head.appendChild(s);
        });
    }
    return relayLib;
}

// Free public relay services. The first letter of a room code says which
// relay the room lives on, so everyone in a room uses the same one.
// The first relay uses the normal web port, so it works on almost any network.
let RELAYS = [
    { url: "wss://public.cloud.shiftr.io:443/", user: "public", pass: "public", letters: "ABCDEFGH" },
    { url: "wss://broker.emqx.io:8084/mqtt", letters: "JKLMNPQR" },
    { url: "wss://broker.hivemq.com:8884/mqtt", letters: "STUVWXYZ" }
];
// Optional ?relay=wss://host:port/path points the game at your own MQTT relay
(() => {
    const custom = new URLSearchParams(location.search).get("relay");
    if (/^wss?:\/\//.test(custom || "")) RELAYS = [{ url: custom, letters: "ABCDEFGHJKLMNPQRSTUVWXYZ" }];
})();

const relayForCode = code => RELAYS.find(r => r.letters.includes(code[0])) || RELAYS[0];
const roomTopic = code => "snl-game-v1/" + code;
const randomId = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

function makeCode(relay) {
    let code = relay.letters[Math.floor(Math.random() * relay.letters.length)];
    for (let i = 0; i < 4; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
    return code;
}

// Connect to a relay. Resolves with { subscribe, publish, close }.
// `will` is a message the relay sends for us if our connection drops.
// Phones suspend web pages in the background (for example while the host is in
// a chat app sharing the room code), so the link reconnects by itself and
// reconnects straight away when the page comes back to the front.
function openRelay(relay, { will, onMessage, onBack }) {
    return new Promise((resolve, reject) => {
        const topics = new Set();
        let client = null, closed = false, first = true, connecting = false;
        let retry = null, attempt = 0, hiddenAt = 0;

        const api = {
            subscribe(topic) { topics.add(topic); if (client?.isConnected()) client.subscribe(topic); },
            publish(topic, data) {
                if (closed || !client?.isConnected()) return false;
                try { client.send(topic, JSON.stringify(data), 0, false); return true; } catch { return false; }
            },
            close() {
                closed = true;
                clearTimeout(retry);
                document.removeEventListener("visibilitychange", onVisibility);
                window.removeEventListener("online", wake);
                window.removeEventListener("pageshow", wake);
                drop();
            }
        };

        const drop = () => {
            const old = client;
            client = null;
            if (!old) return;
            old.onConnectionLost = () => {};
            old.onMessageArrived = () => {};
            try { old.disconnect(); } catch { /* not connected */ }
        };

        const schedule = () => {
            if (closed) return;
            clearTimeout(retry);
            retry = setTimeout(connect, Math.min(5000, 500 + attempt++ * 1000));
        };

        function connect() {
            if (closed || connecting || client?.isConnected()) return;
            drop();
            connecting = true;
            const c = new Paho.Client(relay.url, "snl-" + randomId());
            client = c;
            c.onMessageArrived = m => {
                if (closed || client !== c) return;
                let data;
                try { data = JSON.parse(m.payloadString); } catch { return; }
                if (data && typeof data === "object") onMessage(data);
            };
            c.onConnectionLost = () => { if (client === c) schedule(); };
            const options = {
                timeout: 8,
                keepAliveInterval: 30,
                cleanSession: true,
                onSuccess: () => {
                    if (client !== c) return;
                    connecting = false;
                    attempt = 0;
                    if (closed) return drop();
                    topics.forEach(t => c.subscribe(t));
                    if (first) { first = false; resolve(api); }
                    else onBack?.();
                },
                onFailure: () => {
                    if (client !== c) return;
                    connecting = false;
                    if (first) { api.close(); reject(new Error("relay unreachable")); }
                    else schedule();
                }
            };
            if (relay.user) { options.userName = relay.user; options.password = relay.pass; }
            if (will) {
                const w = new Paho.Message(JSON.stringify(will.data));
                w.destinationName = will.topic;
                options.willMessage = w;
            }
            try { c.connect(options); }
            catch { connecting = false; if (first) { api.close(); reject(new Error("relay unreachable")); } else schedule(); }
        }

        // Back in front / back online: reconnect now instead of waiting for a timer.
        // After a long time in the background the old link may be dead without
        // the browser knowing, so replace it.
        function wake() {
            if (closed || first || document.visibilityState !== "visible") return;
            const away = hiddenAt ? Date.now() - hiddenAt : 0;
            hiddenAt = 0;
            if (client?.isConnected() && away < 5000) return;
            clearTimeout(retry);
            connecting = false;
            drop();
            connect();
        }
        function onVisibility() {
            if (document.visibilityState === "hidden") hiddenAt = Date.now();
            else wake();
        }
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("online", wake);
        window.addEventListener("pageshow", wake);

        connect();
    });
}

const OFFLINE_TEXT = "Can't reach the online service. Check your internet and try again.";

// Make a joining player's details safe and unique within the room
function sanitizeProfile(p, lobby, selfId) {
    const others = lobby.filter(x => x.id !== selfId);
    let character = CHARACTERS.some(c => c.id === p?.character) ? p.character : CHARACTERS[0].id;
    if (others.some(x => x.character === character)) {
        character = CHARACTERS.find(c => !others.some(x => x.character === c.id)).id;
    }
    let name = cleanName(p?.name, "Player");
    if (others.some(x => x.name === name)) name = (name.slice(0, 12) + " " + (others.length + 1));
    return { name, character, piece: PIECES.some(x => x.id === p?.piece) ? p.piece : "pawn" };
}

const publicPlayers = list => list.map(({ id, name, character, piece }) => ({ id, name, character, piece }));

// ---------- Hosting ----------
async function createRoom() {
    setStatus("online-status", "Creating room…");
    try { await loadRelayLib(); }
    catch { return setStatus("online-status", "Online play couldn't load. Check your internet.", true); }

    leaveOnline();
    const mine = { role: "host", code: null, base: null, relay: null, mySlot: 0, started: false, seq: 0, picks: {},
                   lobby: [{ ...myProfile(), id: "host" }], seen: {} };
    net = mine;

    for (const relay of RELAYS) {
        const code = makeCode(relay);
        const base = roomTopic(code);
        let link;
        try {
            link = await openRelay(relay, {
                will: { topic: base + "/down", data: { t: "hostlost" } },
                onMessage: msg => { if (net === mine) hostHandle(msg); },
                onBack: () => { if (net === mine) hostResync(); }
            });
        } catch { continue; }
        if (net !== mine) return link.close();       // cancelled while connecting
        Object.assign(mine, { relay: link, code, base });
        link.subscribe(base + "/up");
        break;
    }
    if (net !== mine) return;
    if (!mine.relay) {
        net = null;
        return setStatus("online-status", OFFLINE_TEXT, true);
    }

    setStatus("online-status", "");
    showMenu("lobby");
    renderLobby();

    // Keep-alive: tells guests the host is there, and passes the turn on
    // if the player whose turn it is has gone silent
    mine.heartbeat = setInterval(() => {
        if (net !== mine) return clearInterval(mine.heartbeat);
        broadcast({ t: "ping", n: mine.seq });
        if (!mine.started || game.busy || game.over) return;
        const cur = game.players[game.current];
        if (cur.id !== "host" && !cur.left && Date.now() - (mine.seen[cur.id] || 0) > SILENT_MS) hostDrop(cur.id);
    }, 4000);
}

function broadcast(msg) {
    if (!net || net.role !== "host") return;
    if (msg.t === "move") msg.n = msg.move.n = ++net.seq;
    net.relay.publish(net.base + "/down", msg);
}
function sendTo(id, msg) { net.relay.publish(net.base + "/to/" + id, msg); }

function stateMessage() {
    return {
        t: "state", n: net.seq, current: game.current, over: game.over,
        board,
        players: game.players.map(({ id, name, character, piece, position, left, skip, auto }) =>
            ({ id, name, character, piece, position, left, skip, auto: !!auto }))
    };
}

// Host came back after a connection drop: put everyone back in step
function hostResync() {
    if (net.started) broadcast(stateMessage());
    else broadcastLobby();
}

function hostHandle(msg) {
    const id = msg.id;
    if (typeof id !== "string" || !id || id === "host" || id.length > 40) return;
    net.seen[id] = Date.now();
    const known = net.lobby.some(p => p.id === id);

    if (msg.t === "bye") { if (known) hostDrop(id); return; }

    if (!known) {
        if (msg.t !== "join") return;
        if (net.started) return sendTo(id, { t: "error", msg: "That game has already started." });
        if (net.lobby.length >= MAX_PLAYERS) return sendTo(id, { t: "error", msg: "That room is full." });
        net.lobby.push({ ...sanitizeProfile(msg.profile, net.lobby, id), id });
        return broadcastLobby();
    }

    // A player we thought had gone is back
    if (net.started) {
        const idx = game.players.findIndex(p => p.id === id);
        if (idx !== -1 && game.players[idx].left) {
            game.players[idx].left = false;
            buildPlayerCards();
            updateBoard();
            setMessage(`${game.players[idx].name} is back!`);
            if (!game.busy) broadcast(stateMessage());
        }
    }

    switch (msg.t) {
        case "join":                       // asked again (e.g. their first try was lost)
            if (net.started) sendTo(id, stateMessage()); else broadcastLobby();
            break;
        case "sync":
            if (net.started) { if (!game.busy) sendTo(id, stateMessage()); }
            else broadcastLobby();
            break;
        case "profile":
            if (!net.started) {
                Object.assign(net.lobby.find(p => p.id === id), sanitizeProfile(msg.profile, net.lobby, id));
                broadcastLobby();
            }
            break;
        case "pick": {
            // a guest chose who to swap with (only counts for the move in progress, on their turn)
            if (!net.started || msg.n !== net.seq || typeof msg.other !== "number") break;
            const idx = game.players.findIndex(p => p.id === id);
            if (idx === game.current && game.busy && net.picks[msg.n] === undefined) net.picks[msg.n] = msg.other;
            break;
        }
        case "chat": {
            if (!net.started) break;
            const idx = game.players.findIndex(p => p.id === id);
            const text = cleanChat(msg.text);
            const now = Date.now();
            net.chatAt = net.chatAt || {};
            if (idx === -1 || !text || now - (net.chatAt[id] || 0) < CHAT_GAP_MS - 200) break;
            net.chatAt[id] = now;
            broadcast({ t: "chat", from: idx, text });
            chatAdd(idx, text);
            break;
        }
        case "back": {
            if (!net.started) break;
            setAuto(game.players.findIndex(p => p.id === id), false);
            break;
        }
        case "roll": {
            if (!net.started) break;
            const idx = game.players.findIndex(p => p.id === id);
            if (game.players[idx]?.auto) break;                    // they have to say they're back first
            if (idx === game.current && !game.busy && !game.over && msg.n === net.seq) doRoll();
            break;
        }
    }
}

function hostDrop(id) {
    if (!net.started) {
        net.lobby = net.lobby.filter(p => p.id !== id);
        broadcastLobby();
        return;
    }
    const idx = game.players.findIndex(p => p.id === id);
    if (idx === -1 || game.players[idx].left) return;
    markLeft(idx);
    broadcast({ t: "left", index: idx });
    // If it was their turn, pass it on
    if (!game.over && game.current === idx && !game.busy) passTurnFrom(idx);
}

function markLeft(idx) {
    const p = game.players[idx];
    if (!p || p.left) return;
    p.left = true;
    buildPlayerCards();
    updateBoard();
    setMessage(`${p.name} left the game.`);
}

function broadcastLobby() {
    broadcast({ t: "lobby", players: publicPlayers(net.lobby) });
    renderLobby();
}

function hostStart() {
    if (!net || net.role !== "host" || net.lobby.length < MIN_PLAYERS) return;
    net.started = true;
    const first = generateBoard();
    broadcast({ t: "start", players: publicPlayers(net.lobby), board: first });
    startGame(net.lobby.map(p => ({ ...p, type: "human" })), "online", first);
}

// ---------- Joining ----------
async function joinRoom() {
    const code = $("join-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) return setStatus("online-status", "Type the 5-letter room code.", true);
    setStatus("online-status", "Joining room " + code + "…");
    try { await loadRelayLib(); }
    catch { return setStatus("online-status", "Online play couldn't load. Check your internet.", true); }

    leaveOnline();
    const base = roomTopic(code);
    const mine = { role: "guest", code, base, id: "p" + randomId(), relay: null, mySlot: -1, started: false,
                   lobby: [], queue: Promise.resolve(), seq: 0, picks: {}, lastHost: Date.now(), lastSync: 0 };
    net = mine;

    const fail = text => {
        if (net !== mine) return;
        const wasPlaying = mine.started;
        leaveOnline();
        if (wasPlaying) { session++; clearTimeout(botTimer); $("game").hidden = true; $("confetti").innerHTML = ""; hideBanner(); }
        showMenu("online");
        setStatus("online-status", text, true);
    };
    mine.fail = fail;

    let link;
    try {
        link = await openRelay(relayForCode(code), {
            will: { topic: base + "/up", data: { t: "bye", id: mine.id } },
            onMessage: msg => { if (net === mine) guestHandle(msg); },
            onBack: () => { if (net === mine) guestSend({ t: mine.mySlot === -1 ? "join" : "sync", profile: myProfile() }); }
        });
    } catch { return fail(OFFLINE_TEXT); }
    if (net !== mine) return link.close();
    mine.relay = link;
    link.subscribe(base + "/down");
    link.subscribe(base + "/to/" + mine.id);

    // Knock until the host answers
    let tries = 0;
    const knock = () => {
        if (net !== mine || mine.mySlot !== -1) return;
        if (tries++ >= KNOCK_TRIES) {
            return fail("Couldn't find that room. Check the code, and make sure the host has the game open.");
        }
        if (tries === 4) {
            setStatus("online-status", `Still looking for room ${code}… Ask the host to keep the game open on their screen.`);
        }
        guestSend({ t: "join", profile: myProfile() });
        mine.knock = setTimeout(knock, 2000);
    };
    knock();

    // Watchdog: give up if the host has been unreachable for a while
    mine.heartbeat = setInterval(() => {
        if (net !== mine) return clearInterval(mine.heartbeat);
        if (mine.mySlot === -1) return;
        const quiet = Date.now() - mine.lastHost;
        if (quiet > HOST_GONE_MS) {
            fail(mine.started ? "Lost connection to the host, so the game ended." : "Lost connection to the room.");
        } else if (quiet > HOST_AWAY_MS && !mine.hostAway) {
            mine.hostAway = true;
            const text = "The host seems to be away. Waiting for them to come back…";
            if (mine.started) setMessage(text); else setStatus("lobby-status", text);
        }
    }, 5000);
}

function guestSend(msg) {
    if (!net || net.role !== "guest" || !net.relay) return false;
    return net.relay.publish(net.base + "/up", { ...msg, id: net.id });
}

function askForSync() {
    if (Date.now() - net.lastSync < 3000) return;
    net.lastSync = Date.now();
    guestSend({ t: "sync" });
}

// Replace our copy of the game with the host's
function applyState(msg) {
    if (!Array.isArray(msg.players)) return;
    net.seq = msg.n;
    net.mySlot = msg.players.findIndex(p => p.id === net.id);
    if (!net.started) {
        net.started = true;
        startGame(msg.players.map(p => ({ ...p, type: "human" })), "online", msg.board);
    }
    session++;                              // cancel any animation in progress
    if (msg.board && JSON.stringify(msg.board) !== JSON.stringify(board)) setBoard(msg.board);
    msg.players.forEach((p, i) => {
        if (!game.players[i]) return;
        game.players[i].position = p.position;
        game.players[i].left = !!p.left;
        game.players[i].skip = !!p.skip;
        game.players[i].auto = !!p.auto;
    });
    game.current = msg.current;
    game.over = !!msg.over;
    game.busy = false;
    game.waitingForHost = false;
    document.querySelectorAll(".token").forEach(t => t.classList.remove("hop", "slide"));
    buildPlayerCards();
    startTurn();
    if (game.over) {
        const winner = game.players.findIndex(p => p.position === 100);
        if (winner !== -1) updateBanner(winner);
    }
}

function guestHandle(msg) {
    net.lastHost = Date.now();
    if (net.hostAway && msg.t !== "hostlost") {
        net.hostAway = false;
        if (net.started) setMessage("The host is back!"); else renderLobby();
    }
    const queue = fn => { net.queue = net.queue.then(fn).catch(() => {}); };
    switch (msg.t) {
        case "ping":
            guestSend({ t: "pong" });
            if (net.started && msg.n > net.seq) askForSync();      // we missed a move
            break;
        case "hostlost":
            if (net.started) setMessage("The host's connection dropped. Waiting for them to come back…");
            else setStatus("lobby-status", "The host's connection dropped. Waiting…");
            break;
        case "bye":
            net.fail(net.started ? "The host left, so the game ended." : "The room was closed.");
            break;
        case "lobby": {
            if (net.started || !Array.isArray(msg.players)) break;
            const slot = msg.players.findIndex(p => p.id === net.id);
            if (slot === -1) { if (net.mySlot !== -1) net.mySlot = -1, guestSend({ t: "join", profile: myProfile() }); break; }
            clearTimeout(net.knock);
            net.lobby = msg.players;
            net.mySlot = slot;
            setStatus("online-status", "");
            showMenu("lobby");
            renderLobby();
            break;
        }
        case "start": {
            if (net.started || !Array.isArray(msg.players)) break;
            const slot = msg.players.findIndex(p => p.id === net.id);
            if (slot === -1) break;
            clearTimeout(net.knock);
            net.started = true;
            net.mySlot = slot;
            net.seq = 0;
            net.queue = Promise.resolve();
            closePicker();
            startGame(msg.players.map(p => ({ ...p, type: "human" })), "online", msg.board);
            break;
        }
        // Game events are queued so they always play in order
        case "move":
            if (!net.started || msg.n <= net.seq) break;           // old or repeated
            if (msg.n !== net.seq + 1) { askForSync(); break; }    // gap: get the full picture instead
            net.seq = msg.n;
            msg.move.n = msg.n;
            queue(() => playMove(msg.move));
            break;
        case "chat":
            if (net.started && typeof msg.from === "number" && game.players[msg.from]) chatAdd(msg.from, cleanChat(msg.text));
            break;
        case "picked":
            if (net.started && typeof msg.n === "number") net.picks[msg.n] = msg.other ?? null;
            break;
        case "turn":
            if (net.started) queue(() => { game.current = msg.current; startTurn(); });
            break;
        case "auto":
            if (net.started) queue(() => applyAuto(msg.index, !!msg.on));
            break;
        case "left":
            if (net.started) queue(() => markLeft(msg.index));
            break;
        case "state":
            queue(() => applyState(msg));
            break;
        case "restart":
            if (!net.started) break;
            net.queue = Promise.resolve();
            net.seq = msg.n ?? net.seq;
            resetGame(msg.board);
            break;
        case "error":
            net.fail(msg.msg || "Couldn't join that room.");
            break;
    }
}

function leaveOnline() {
    if (!net) return;
    const old = net;
    net = null;
    clearInterval(old.heartbeat);
    clearTimeout(old.knock);
    sayBye(old);
    // give the goodbye a moment to send before closing
    setTimeout(() => old.relay?.close(), 250);
}

function sayBye(s) {
    if (!s.relay) return;
    if (s.role === "host") s.relay.publish(s.base + "/down", { t: "bye" });
    else s.relay.publish(s.base + "/up", { t: "bye", id: s.id });
}
// Closing the tab or app: tell the others straight away
window.addEventListener("pagehide", e => { if (net && !e.persisted) sayBye(net); });

// ---------- Lobby ----------
function renderLobby() {
    if (!net) return;
    const host = net.role === "host";
    $("room-code").textContent = net.code;
    const list = $("lobby-list");
    list.innerHTML = "";
    net.lobby.forEach((p, i) => {
        const me = i === net.mySlot;
        const tags = [];
        if (i === 0) tags.push("Host");
        if (me) tags.push("You");
        const taken = {};
        net.lobby.forEach((o, k) => { if (k !== i) taken[o.character] = "P" + (k + 1); });
        const change = patch => {
            Object.assign(profile, patch);
            saveProfile();
            if (host) { Object.assign(net.lobby[0], patch); broadcastLobby(); }
            else guestSend({ t: "profile", profile: myProfile() });
        };
        list.appendChild(slotRow({
            label: "Player " + (i + 1),
            name: p.name,
            character: p.character,
            piece: p.piece,
            editable: me,
            tags,
            onCharacter: () => openPicker({
                kind: "character", title: "Pick your character", selected: p.character, taken,
                onPick: id => change({ character: id })
            }),
            onPiece: () => openPicker({
                kind: "piece", title: "Pick your piece", selected: p.piece, character: p.character,
                onPick: id => change({ piece: id })
            })
        }));
    });
    for (let i = net.lobby.length; i < MAX_PLAYERS; i++) {
        list.insertAdjacentHTML("beforeend", `<div class="slot empty">Waiting for player ${i + 1}…</div>`);
    }

    $("lobby-start").hidden = !host;
    $("lobby-start").disabled = net.lobby.length < MIN_PLAYERS;
    setStatus("lobby-status",
        host ? (net.lobby.length < MIN_PLAYERS ? "Share the code. You need at least 2 players." : "Ready when you are!")
             : "Waiting for the host to start the game…");
}

function inviteLink() {
    return location.origin + location.pathname + location.search + "#join=" + net.code;
}

async function copyInvite() {
    const btn = $("copy-link");
    const link = inviteLink();
    try {
        await navigator.clipboard.writeText(link);
        btn.textContent = "Copied!";
    } catch {
        prompt("Copy this invite link:", link);
    }
    setTimeout(() => (btn.textContent = "Copy invite link"), 1500);
}

// =====================================================================
//  Wiring and startup
// =====================================================================

// ---------- Sound effects ----------
// Everything is made with the Web Audio API, so there are no sound files to download.
const sound = (() => {
    let ctx = null;
    let on = store.get("sound", true);
    const AC = window.AudioContext || window.webkitAudioContext;

    // Browsers only allow sound after the player has touched the page
    function wake() {
        if (!AC || !on) return null;
        if (!ctx) { try { ctx = new AC(); } catch { return null; } }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        return ctx;
    }
    function tone(freq, start, dur, { type = "sine", vol = .16, to } = {}) {
        const t = ctx.currentTime + start;
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + .012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + .03);
    }
    function noise(start, dur, vol = .12) {
        const t = ctx.currentTime + start;
        const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        const src = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
        filter.type = "bandpass"; filter.frequency.value = 2400;
        gain.gain.value = vol;
        src.buffer = buf;
        src.connect(filter).connect(gain).connect(ctx.destination);
        src.start(t);
    }
    const notes = (list, step, opts) => list.forEach((f, i) => tone(f, i * step, step * 1.6, opts));

    const effects = {
        click:  () => tone(620, 0, .06, { type: "triangle", vol: .08 }),
        dice:   () => { for (let i = 0; i < 6; i++) noise(i * .07, .05, .14); },
        step:   () => tone(520, 0, .08, { type: "triangle", vol: .1, to: 760 }),
        ladder: () => notes([392, 494, 587, 698, 784], .09, { type: "triangle" }),
        snake:  () => { tone(700, 0, .7, { type: "sawtooth", vol: .09, to: 110 }); noise(0, .5, .04); },
        boost:  () => tone(300, 0, .45, { type: "square", vol: .07, to: 1500 }),
        trap:   () => { tone(520, 0, .3, { type: "sine", to: 150 }); tone(120, .3, .15, { type: "square", vol: .08 }); },
        extra:  () => notes([660, 880, 1320], .08, { type: "triangle" }),
        skip:   () => notes([440, 370, 294], .2, { type: "sine", vol: .12 }),
        swap:   () => { tone(400, 0, .25, { to: 900 }); tone(900, .12, .25, { to: 400 }); },
        turn:   () => notes([784, 1047], .11, { type: "sine", vol: .13 }),
        chat:   () => notes([988, 1319], .07, { type: "sine", vol: .1 }),
        win:    () => notes([523, 659, 784, 1047, 784, 1047, 1319], .13, { type: "triangle", vol: .18 })
    };

    function play(name) {
        if (!wake() || !effects[name]) return;
        try { effects[name](); } catch { /* sound is never worth breaking the game for */ }
    }
    function paint() {
        const btn = $("sound-toggle");
        btn.textContent = on ? "🔊" : "🔇";
        btn.setAttribute("aria-pressed", String(on));
        btn.title = on ? "Sound is on" : "Sound is off";
    }
    function toggle() {
        on = !on;
        store.set("sound", on);
        paint();
        if (on) play("click"); else ctx?.suspend?.();
    }
    document.addEventListener("pointerdown", wake, { passive: true });
    return { play, toggle, paint };
})();

// ---------- Chat (online games) ----------
const CHAT_MAX = 120;          // characters per message
const CHAT_KEEP = 60;          // messages kept on screen
const CHAT_GAP_MS = 700;       // a player can't send faster than this
const cleanChat = s => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
let chatToastTimer = null;
let chatLastSent = 0;

function chatReset() {
    $("chat-log").innerHTML = '<p class="chat-empty">Say hi to the other players 👋</p>';
    $("chat-input").value = "";
    $("chat-toast").classList.remove("show");
    $("chat").hidden = game.mode !== "online";
}

// Put a message on screen. from = player number, or -1 for a note from the game.
function chatAdd(from, text) {
    const log = $("chat-log");
    log.querySelector(".chat-empty")?.remove();
    const line = document.createElement("p");
    const p = game.players[from];
    const mine = net && from === net.mySlot;
    if (p) {
        const ch = getCharacter(p.character);
        line.className = "chat-line" + (mine ? " mine" : "");
        line.innerHTML = `<span class="chat-who" style="--c:${ch.color}">${ch.emoji} ${esc(mine ? "You" : p.name)}</span> ${esc(text)}`;
    } else {
        line.className = "chat-line note";
        line.textContent = text;
    }
    log.appendChild(line);
    while (log.children.length > CHAT_KEEP) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;

    if (!p || mine) return;
    sound.play("chat");
    // On a phone the chat is below the board, so also show the message on the board for a moment
    const box = log.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) return;
    const toast = $("chat-toast");
    toast.innerHTML = `<b>${getCharacter(p.character).emoji} ${esc(p.name)}:</b> ${esc(text)}`;
    toast.classList.add("show");
    clearTimeout(chatToastTimer);
    chatToastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
}

function chatSend(raw) {
    const text = cleanChat(raw);
    if (!text || !net || !net.started) return false;
    if (Date.now() - chatLastSent < CHAT_GAP_MS) return false;
    chatLastSent = Date.now();
    if (net.role === "host") {
        broadcast({ t: "chat", from: net.mySlot, text });
        chatAdd(net.mySlot, text);
    } else {
        if (!guestSend({ t: "chat", text })) { chatAdd(-1, "Not connected. Message not sent."); return false; }
    }
    return true;
}

$("chat-form").addEventListener("submit", e => {
    e.preventDefault();
    const input = $("chat-input");
    if (chatSend(input.value)) input.value = "";
});
$("chat-quick").addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (btn) chatSend(btn.textContent);
});
$("chat-toast").addEventListener("click", () => {
    $("chat-toast").classList.remove("show");
    $("chat").scrollIntoView({ behavior: "smooth", block: "center" });
});
$("sound-toggle").addEventListener("click", sound.toggle);
// keeps the "roll soon" countdown on the Roll button ticking
setInterval(() => { if (game.mode === "online" && net?.started && !$("game").hidden) updateControls(); }, 1000);
sound.paint();
// A soft click for every button
document.addEventListener("click", e => {
    if (e.target.closest("button") && !e.target.closest("#roll-button, #sound-toggle")) sound.play("click");
});

$("roll-button").addEventListener("click", onRollClick);
$("restart-button").addEventListener("click", onRestartClick);
$("menu-button").addEventListener("click", backToMenu);

document.querySelectorAll(".mode-btn").forEach(btn => btn.addEventListener("click", () => {
    const mode = btn.dataset.mode;
    if (mode === "online") {
        renderOnlineProfile();
        setStatus("online-status", "");
        showMenu("online");
        loadRelayLib().catch(() => {});
    } else {
        setup.mode = mode;
        renderSetup();
        showMenu("setup");
    }
}));
document.querySelectorAll("[data-back]").forEach(btn =>
    btn.addEventListener("click", () => showMenu(btn.dataset.back)));

document.querySelectorAll("#count-picker button").forEach(btn => btn.addEventListener("click", () => {
    setup.count = +btn.dataset.n;
    dedupeSlots();
    saveSetup();
    renderSetup();
}));
$("start-button").addEventListener("click", startFromSetup);

$("create-room").addEventListener("click", () => createRoom());
$("join-room").addEventListener("click", joinRoom);
$("join-code").addEventListener("input", e => { e.target.value = e.target.value.toUpperCase(); });
$("join-code").addEventListener("keydown", e => { if (e.key === "Enter") joinRoom(); });
$("lobby-start").addEventListener("click", hostStart);
$("copy-link").addEventListener("click", copyInvite);
$("leave-lobby").addEventListener("click", () => { leaveOnline(); renderOnlineProfile(); showMenu("online"); });

$("picker-close").addEventListener("click", closePicker);
$("picker").addEventListener("click", e => { if (e.target.id === "picker") closePicker(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("picker").hidden) closePicker(); });

// Build the board once, then show the menu after the loading screen
createBoard();

(async function boot() {
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    await Promise.all([sleep(1400), Promise.race([fontsReady, sleep(2500)])]);
    $("splash").classList.add("done");
    setTimeout(() => $("splash").remove(), 450);

    // Opened from an invite link? Go straight to joining.
    const invite = /^#join=([A-Za-z0-9]{5})$/.exec(location.hash);
    if (invite) {
        renderOnlineProfile();
        $("join-code").value = invite[1].toUpperCase();
        showMenu("online");
        setStatus("online-status", "Pick your character, then tap Join.");
        loadRelayLib().catch(() => {});
    } else {
        showMenu("mode");
    }
})();
