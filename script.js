"use strict";

// =====================================================================
//  Snakes & Ladders
//  Modes: Pass & Play (local), Solo vs Bots, Online (room codes, PeerJS)
// =====================================================================

// ---------- Board data ----------
const snakes = {
    99: 54,
    70: 55,
    52: 42,
    25: 2,
    95: 72
};

const ladders = {
    6: 27,
    11: 40,
    17: 69,
    46: 90,
    60: 85
};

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

const DIFFICULTIES = {
    easy:   { label: "Easy",   hint: "Easy: bots have bad luck. They often miss ladders." },
    normal: { label: "Normal", hint: "Normal: bots roll a fair dice, same as you." },
    hard:   { label: "Hard",   hint: "Hard: bots get lucky. They dodge snakes and find ladders more often." }
};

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
    difficulty: "normal",
    players: [],            // { name, character, piece, type: "human"|"bot", position, left, id? }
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
    const board = $("game-board");
    board.innerHTML = "";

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
        }

        board.appendChild(cell);
    }

    drawArt();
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
    const px = -uy * 2, py = ux * 2;         // half-width, perpendicular

    const g = el("g", {}, svg);
    // extend ends a little past the centres
    const ax = a.x - ux * 2.5, ay = a.y - uy * 2.5;
    const bx = b.x + ux * 2.5, by = b.y + uy * 2.5;

    const rungs = [];
    const count = Math.max(2, Math.floor(len / 3.6));
    for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;
        rungs.push(`M${cx + px} ${cy + py}L${cx - px} ${cy - py}`);
    }
    const rails = `M${ax + px} ${ay + py}L${bx + px} ${by + py}M${ax - px} ${ay - py}L${bx - px} ${by - py}`;

    // shadow
    el("path", { d: rails + rungs.join(""), stroke: "rgba(0,0,0,.25)", "stroke-width": 1.6,
                 "stroke-linecap": "round", fill: "none", transform: "translate(.6 .9)" }, g);
    // outline
    el("path", { d: rails + rungs.join(""), stroke: "#2b2140", "stroke-width": 1.6,
                 "stroke-linecap": "round", fill: "none" }, g);
    // wood
    el("path", { d: rungs.join(""), stroke: "#f2b45a", "stroke-width": .8,
                 "stroke-linecap": "round", fill: "none" }, g);
    el("path", { d: rails, stroke: "#d98b2b", "stroke-width": .8,
                 "stroke-linecap": "round", fill: "none" }, g);
}

function drawSnake(svg, head, tail, colors) {
    const a = cellCenter(head), b = cellCenter(tail);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const waves = Math.max(1, Math.round(len / 18));
    const amp = Math.min(4, len / 8);

    // body points along a sine wave
    const pts = [];
    const N = 60;
    for (let i = 0; i <= N; i++) {
        const t = i / N;
        const w = Math.sin(t * Math.PI * 2 * waves) * amp * Math.sin(Math.PI * Math.min(1, t * 1.4 + .1));
        pts.push([a.x + dx * t + nx * w, a.y + dy * t + ny * w]);
    }

    const g = el("g", {}, svg);

    // Body drawn as overlapping circles that taper toward the tail
    const layers = [
        { fill: "rgba(0,0,0,.22)", extra: .5, off: [.6, .9] },
        { fill: "#2b2140", extra: .45, off: [0, 0] },
        { fill: colors[1], extra: 0, off: [0, 0] }
    ];
    layers.forEach(layer => {
        const lg = el("g", { fill: layer.fill, transform: `translate(${layer.off[0]} ${layer.off[1]})` }, g);
        pts.forEach(([x, y], i) => {
            const r = 2.1 - (i / N) * 1.5 + layer.extra;
            el("circle", { cx: x, cy: y, r }, lg);
        });
    });
    // lighter stripes / belly pattern
    pts.forEach(([x, y], i) => {
        if (i % 5 === 0 && i > 2 && i < N - 2) {
            el("circle", { cx: x, cy: y, r: (2.1 - (i / N) * 1.5) * .6, fill: colors[0] }, g);
        }
    });

    // Head
    const [hx, hy] = pts[0];
    const [nx2, ny2] = pts[2];
    const ang = Math.atan2(hy - ny2, hx - nx2) * 180 / Math.PI;
    const hg = el("g", { transform: `translate(${hx} ${hy}) rotate(${ang})` }, g);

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
    Object.entries(ladders).forEach(([from, to]) => drawLadder(svg, +from, +to));
    Object.entries(snakes).forEach(([head, tail], i) =>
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
        t.style.left = (x + dx) + "%";
        t.style.top = (y + dy) + "%";
        t.style.zIndex = 5 + Math.round(y + dy);
        t.classList.toggle("current", i === game.current && !game.over);
        t.classList.toggle("gone", !!p.left);
    });
}

function playerTag(p, i) {
    if (p.left) return "Left";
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
        card.className = "player-card" + (p.left ? " left" : "");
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
    if (game.mode === "online") return game.current === net?.mySlot;
    return p.type === "human";
}

function updateBanner(winnerIndex) {
    const banner = $("turn-banner");
    const i = winnerIndex ?? game.current;
    const p = game.players[i];
    if (!p) return;
    const ch = getCharacter(p.character);
    let text;
    if (winnerIndex != null) {
        text = `🏆 ${esc(p.name)} wins!`;
    } else if (game.mode === "online") {
        text = isMyTurn() ? `${esc(p.name)}, it's YOUR turn!` : `Waiting for ${esc(p.name)}…`;
    } else if (p.type === "bot") {
        text = `${esc(p.name)} is rolling…`;
    } else {
        text = `${esc(p.name)}, your turn!`;
    }
    banner.style.setProperty("--c", ch.color);
    banner.classList.toggle("mine", winnerIndex == null && isMyTurn());
    banner.classList.toggle("win", winnerIndex != null);
    banner.innerHTML = `<span class="tb-face">${ch.emoji}</span><span class="tb-text">${text}</span>`;
    banner.classList.remove("bump");
    void banner.offsetWidth;
    banner.classList.add("bump");
}

function updateControls() {
    const canRoll = isMyTurn() && !game.busy && !game.waitingForHost;
    $("roll-button").disabled = !canRoll;
    // Only the host can restart an online game
    $("restart-button").hidden = game.mode === "online" && net?.role !== "host";
}

// =====================================================================
//  Game engine
// =====================================================================

function nextIndex(i) {
    const n = game.players.length;
    for (let k = 1; k <= n; k++) {
        const j = (i + k) % n;
        if (!game.players[j].left) return j;
    }
    return i;
}

// What would happen if a player at `pos` rolled `value`
function landing(pos, value) {
    const t = pos + value;
    if (t > 100) return "over";
    if (t === 100) return "win";
    if (ladders[t]) return "ladder";
    if (snakes[t]) return "snake";
    return "plain";
}

// Dice roll. Bots in solo mode get their luck adjusted by difficulty.
function rollFor(i) {
    const d6 = () => Math.floor(Math.random() * 6) + 1;
    const p = game.players[i];
    let roll = d6();
    if (game.mode !== "solo" || p.type !== "bot") return roll;

    if (game.difficulty === "easy") {
        // Bad luck: a roll that would hit a ladder or win is usually re-rolled
        const l = landing(p.position, roll);
        if ((l === "ladder" || l === "win") && Math.random() < 0.7) roll = d6();
    } else if (game.difficulty === "hard") {
        // Good luck: sometimes finds the best square, and usually dodges snakes
        if (Math.random() < 0.35) {
            for (let v = 6; v >= 1; v--) {
                const l = landing(p.position, v);
                if (l === "win" || l === "ladder") return v;
            }
        }
        const l = landing(p.position, roll);
        if ((l === "snake" || l === "over") && Math.random() < 0.8) roll = d6();
    }
    return roll;
}

// Work out a whole move up front, so every device can replay the same one
function computeMove(i, dice) {
    const from = game.players[i].position;
    const move = { i, dice, from, walk: from, end: from, kind: null, win: false, next: i };
    const target = from + dice;
    if (target > 100) {
        move.kind = "over";
    } else {
        move.walk = target;
        move.end = target;
        if (ladders[target]) { move.end = ladders[target]; move.kind = "ladder"; }
        else if (snakes[target]) { move.end = snakes[target]; move.kind = "snake"; }
        move.win = move.end === 100;
    }
    if (!move.win) move.next = nextIndex(i);
    return move;
}

async function animateDice(value) {
    const diceEl = $("dice");
    diceEl.classList.remove("rolling");
    void diceEl.offsetWidth;
    diceEl.classList.add("rolling");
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
            await slide(move.i, move.end);
            message = `${player.name} climbed a ladder!`;
        } else if (move.kind === "snake") {
            setMessage(`${player.name} got bitten by a snake! 🐍`);
            await slide(move.i, move.end);
            message = `${player.name} got bitten by a snake!`;
        } else {
            message = `${player.name} moved to ${player.position}.`;
        }
        if (stale()) return;
    }
    player.position = move.end;

    if (move.win) {
        game.over = true;
        game.busy = false;
        setMessage(`🎉 ${player.name} WINS THE GAME! 🎉`);
        updateBoard();
        updateBanner(move.i);
        updateControls();
        celebrate(getCharacter(player.character).color);
        return;
    }

    game.current = move.next;
    game.busy = false;
    setMessage(`${message} Next turn: ${game.players[game.current].name}`);
    startTurn();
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
    if (!isMyTurn() || game.busy || game.waitingForHost) return;
    if (game.mode === "online" && net.role === "guest") {
        game.waitingForHost = true;
        updateControls();
        net.conn.send({ t: "roll" });
        return;
    }
    doRoll();
}

function startTurn() {
    clearTimeout(botTimer);
    updateBoard();
    updateBanner();
    updateControls();
    if (game.over) return;
    const p = game.players[game.current];
    // Online: if the player whose turn it is has left, the host passes the turn on
    if (game.mode === "online" && net?.role === "host" && p.left && nextIndex(game.current) !== game.current) {
        game.current = nextIndex(game.current);
        broadcast({ t: "turn", current: game.current });
        return startTurn();
    }
    if (game.mode === "solo" && p.type === "bot") {
        const mySession = session;
        botTimer = setTimeout(() => { if (mySession === session) doRoll(); }, 1100);
    }
}

function resetGame() {
    session++;
    clearTimeout(botTimer);
    game.players.forEach(p => (p.position = 1));
    game.current = nextIndex(game.players.length - 1);
    game.busy = false;
    game.over = false;
    game.waitingForHost = false;
    $("dice").dataset.value = 1;
    $("dice-result").textContent = "Dice: 0";
    $("confetti").innerHTML = "";
    document.querySelectorAll(".token").forEach(t => t.classList.remove("hop", "slide"));
    setMessage("New game! Roll the dice to begin.");
    startTurn();
}

function startGame(playerList, mode, difficulty) {
    game.mode = mode;
    game.difficulty = difficulty || "normal";
    game.players = playerList.map(p => ({
        name: p.name, character: p.character, piece: p.piece,
        type: p.type || "human", id: p.id, position: 1, left: false
    }));

    $("mode-badge").textContent =
        mode === "solo" ? `Solo vs Bots · ${DIFFICULTIES[game.difficulty].label}`
        : mode === "online" ? `Online · Room ${net.code}`
        : "Pass & Play";

    $("menu").hidden = true;
    $("game").hidden = false;
    createTokens();
    buildPlayerCards();
    resetGame();
    window.scrollTo(0, 0);
}

function onRestartClick() {
    if (game.busy) return;
    if (game.mode === "online") {
        if (net.role !== "host") return;
        broadcast({ t: "restart" });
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
    showMenu("mode");
}

// ---------- Confetti ----------
function celebrate(mainColor) {
    const box = $("confetti");
    const colors = [mainColor, "#ffd23f", "#2fa8e8", "#ff5d5d", "#3fb950", "#a65eea"];
    for (let i = 0; i < 120; i++) {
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
    difficulty: DIFFICULTIES[store.get("difficulty")] ? store.get("difficulty") : "normal",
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
    store.set("difficulty", setup.difficulty);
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
    $("difficulty-row").hidden = !solo;
    $("difficulty-hint").hidden = !solo;
    $("difficulty-hint").textContent = DIFFICULTIES[setup.difficulty].hint;

    document.querySelectorAll("#count-picker button").forEach(b => {
        const on = +b.dataset.n === setup.count;
        b.classList.toggle("on", on);
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", on);
    });
    document.querySelectorAll("#difficulty-picker button").forEach(b => {
        const on = b.dataset.d === setup.difficulty;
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
    startGame(list, setup.mode, setup.difficulty);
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
//  Browsers connect directly to each other with PeerJS (WebRTC).
// =====================================================================

const ROOM_PREFIX = "snl-room-";
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SILENT_MS = 20000;    // how long a player can be unreachable on their turn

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

// The PeerJS library is only loaded when someone chooses Online
let peerLib = null;
function loadPeerLib() {
    if (window.Peer) return Promise.resolve();
    if (!peerLib) {
        peerLib = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "vendor/peerjs.min.js";
            s.onload = resolve;
            s.onerror = () => { peerLib = null; reject(new Error("load failed")); };
            document.head.appendChild(s);
        });
    }
    return peerLib;
}

// Optional ?peerhost=…&peerport=… lets you point at your own PeerJS server
function peerOptions() {
    const q = new URLSearchParams(location.search);
    const host = q.get("peerhost");
    if (!host) return {};
    return { host, port: +q.get("peerport") || 9000, path: q.get("peerpath") || "/", secure: q.get("peersecure") === "1" };
}

function makeCode() {
    let code = "";
    for (let i = 0; i < 5; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
    return code;
}

function peerErrorText(err) {
    switch (err && err.type) {
        case "peer-unavailable": return "Room not found. Check the code and try again.";
        case "network":
        case "server-error":
        case "socket-error":
        case "socket-closed": return "Can't reach the online service. Check your internet and try again.";
        case "browser-incompatible": return "This browser doesn't support online play.";
        default: return "Online connection problem. Please try again.";
    }
}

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

// ---------- Hosting ----------
async function createRoom(attempt = 0) {
    setStatus("online-status", "Creating room…");
    try { await loadPeerLib(); }
    catch { return setStatus("online-status", "Online play couldn't load. Check your internet.", true); }

    leaveOnline();
    const code = makeCode();
    const peer = new Peer(ROOM_PREFIX + code, peerOptions());
    const mine = { role: "host", peer, code, conns: [], mySlot: 0, started: false,
                   lobby: [{ ...myProfile(), id: "host" }] };
    net = mine;

    peer.on("open", () => {
        if (net !== mine) return;
        setStatus("online-status", "");
        showMenu("lobby");
        renderLobby();
    });
    // Keep-alive: if the player whose turn it is goes silent, pass the turn on
    mine.heartbeat = setInterval(() => {
        if (net !== mine) return clearInterval(mine.heartbeat);
        broadcast({ t: "ping" });
        if (!mine.started || game.busy || game.over) return;
        const cur = game.players[game.current];
        const conn = mine.conns.find(c => c.peer === cur.id);
        if (conn && Date.now() - conn.lastSeen > SILENT_MS) {
            hostDrop(conn);
            try { conn.close(); } catch { /* already closed */ }
        }
    }, 4000);
    peer.on("connection", conn => {
        conn.on("data", msg => { if (net === mine) hostHandle(conn, msg); });
        conn.on("close", () => { if (net === mine) hostDrop(conn); });
        conn.on("error", () => { if (net === mine) hostDrop(conn); });
    });
    peer.on("disconnected", () => { if (net === mine && !peer.destroyed) peer.reconnect(); });
    peer.on("error", err => {
        if (net !== mine) return;
        if (err.type === "unavailable-id" && attempt < 3) return createRoom(attempt + 1);
        if (mine.started) return;                    // game continues over existing links
        leaveOnline();
        showMenu("online");
        setStatus("online-status", peerErrorText(err), true);
    });
}

function hostHandle(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    conn.lastSeen = Date.now();
    if (msg.t === "bye") return hostDrop(conn);
    if (msg.t === "pong") return;
    const known = net.lobby.some(p => p.id === conn.peer);

    if (msg.t === "join" && !known) {
        if (net.started) { conn.send({ t: "error", msg: "That game has already started." }); return; }
        if (net.lobby.length >= MAX_PLAYERS) { conn.send({ t: "error", msg: "That room is full." }); return; }
        net.lobby.push({ ...sanitizeProfile(msg.profile, net.lobby, conn.peer), id: conn.peer });
        net.conns.push(conn);
        conn.lastSeen = Date.now();
        broadcastLobby();
    } else if (msg.t === "profile" && known && !net.started) {
        const entry = net.lobby.find(p => p.id === conn.peer);
        Object.assign(entry, sanitizeProfile(msg.profile, net.lobby, conn.peer));
        broadcastLobby();
    } else if (msg.t === "roll" && known && net.started) {
        const idx = game.players.findIndex(p => p.id === conn.peer);
        if (idx === game.current && !game.busy && !game.over) doRoll();
    }
}

function hostDrop(conn) {
    const had = net.conns.includes(conn);
    net.conns = net.conns.filter(c => c !== conn);
    if (!had) return;
    if (!net.started) {
        net.lobby = net.lobby.filter(p => p.id !== conn.peer);
        broadcastLobby();
        return;
    }
    const idx = game.players.findIndex(p => p.id === conn.peer);
    if (idx === -1 || game.players[idx].left) return;
    markLeft(idx);
    broadcast({ t: "left", index: idx });
    // If it was their turn, pass it on
    if (!game.over && game.current === idx && !game.busy) {
        game.current = nextIndex(idx);
        broadcast({ t: "turn", current: game.current });
        startTurn();
    }
}

function markLeft(idx) {
    const p = game.players[idx];
    p.left = true;
    buildPlayerCards();
    updateBoard();
    setMessage(`${p.name} left the game.`);
}

function broadcast(msg) {
    if (!net || net.role !== "host") return;
    net.conns.forEach(c => { if (c.open) c.send(msg); });
}

function broadcastLobby() {
    const players = net.lobby.map(({ name, character, piece }) => ({ name, character, piece }));
    net.conns.forEach(c => {
        if (c.open) c.send({ t: "lobby", players, you: net.lobby.findIndex(p => p.id === c.peer) });
    });
    renderLobby();
}

function hostStart() {
    if (!net || net.role !== "host" || net.lobby.length < MIN_PLAYERS) return;
    net.started = true;
    const players = net.lobby.map(({ name, character, piece }) => ({ name, character, piece }));
    net.conns.forEach(c => {
        if (c.open) c.send({ t: "start", players, you: net.lobby.findIndex(p => p.id === c.peer) });
    });
    startGame(net.lobby.map(p => ({ ...p, type: "human" })), "online");
}

// ---------- Joining ----------
async function joinRoom() {
    const code = $("join-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) return setStatus("online-status", "Type the 5-letter room code.", true);
    setStatus("online-status", "Joining room " + code + "…");
    try { await loadPeerLib(); }
    catch { return setStatus("online-status", "Online play couldn't load. Check your internet.", true); }

    leaveOnline();
    const peer = new Peer(peerOptions());
    const mine = { role: "guest", peer, code, conn: null, mySlot: -1, started: false, lobby: [],
                   queue: Promise.resolve() };
    net = mine;

    const fail = text => {
        if (net !== mine) return;
        const wasPlaying = mine.started;
        leaveOnline();
        if (wasPlaying) { session++; $("game").hidden = true; }
        showMenu("online");
        setStatus("online-status", text, true);
    };
    const timeout = setTimeout(() => { if (mine.mySlot === -1) fail("Couldn't join that room. Check the code and try again."); }, 15000);

    peer.on("open", () => {
        if (net !== mine) return;
        const conn = peer.connect(ROOM_PREFIX + code, { reliable: true });
        mine.conn = conn;
        conn.on("open", () => conn.send({ t: "join", profile: myProfile() }));
        conn.on("data", msg => { if (net === mine) guestHandle(msg, fail, timeout); });
        conn.on("close", () => fail(mine.started ? "The host left, so the game ended." : "The room was closed."));
    });
    peer.on("error", err => { clearTimeout(timeout); fail(peerErrorText(err)); });
}

function guestHandle(msg, fail, timeout) {
    if (!msg || typeof msg !== "object") return;
    switch (msg.t) {
        case "ping":
            net.conn.send({ t: "pong" });
            break;
        case "bye":
            fail(net.started ? "The host left, so the game ended." : "The room was closed.");
            break;
        case "lobby":
            clearTimeout(timeout);
            net.lobby = msg.players;
            net.mySlot = msg.you;
            if (!net.started) { setStatus("online-status", ""); showMenu("lobby"); renderLobby(); }
            break;
        case "start":
            net.started = true;
            net.mySlot = msg.you;
            net.queue = Promise.resolve();
            startGame(msg.players.map(p => ({ ...p, type: "human" })), "online");
            break;
        // Game events are queued so they always play in order
        case "move":
            net.queue = net.queue.then(() => playMove(msg.move));
            break;
        case "turn":
            net.queue = net.queue.then(() => { game.current = msg.current; startTurn(); });
            break;
        case "left":
            net.queue = net.queue.then(() => markLeft(msg.index));
            break;
        case "restart":
            net.queue = Promise.resolve();
            resetGame();
            break;
        case "error":
            clearTimeout(timeout);
            fail(msg.msg || "Couldn't join that room.");
            break;
    }
}

function leaveOnline() {
    if (!net) return;
    const old = net;
    net = null;
    clearInterval(old.heartbeat);
    sayBye(old);
    // give the goodbye a moment to send before closing
    setTimeout(() => { try { old.peer.destroy(); } catch { /* already closed */ } }, 200);
}

function sayBye(session) {
    try {
        if (session.role === "host") session.conns.forEach(c => { if (c.open) c.send({ t: "bye" }); });
        else if (session.conn?.open) session.conn.send({ t: "bye" });
    } catch { /* connection already gone */ }
}
// Closing the tab or app: tell the others straight away
window.addEventListener("pagehide", () => { if (net) sayBye(net); });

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
            else net.conn.send({ t: "profile", profile: myProfile() });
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

$("roll-button").addEventListener("click", onRollClick);
$("restart-button").addEventListener("click", onRestartClick);
$("menu-button").addEventListener("click", backToMenu);

document.querySelectorAll(".mode-btn").forEach(btn => btn.addEventListener("click", () => {
    const mode = btn.dataset.mode;
    if (mode === "online") {
        renderOnlineProfile();
        setStatus("online-status", "");
        showMenu("online");
        loadPeerLib().catch(() => {});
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
document.querySelectorAll("#difficulty-picker button").forEach(btn => btn.addEventListener("click", () => {
    setup.difficulty = btn.dataset.d;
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
        loadPeerLib().catch(() => {});
    } else {
        showMenu("mode");
    }
})();
