// Game Variables
let players = [
    { name: "Player 1", position: 1, color: "#ff5d5d" },
    { name: "Player 2", position: 1, color: "#3fb950" }
];

let currentPlayer = 0;
let busy = false;

// Snakes and Ladders
let snakes = {
    99: 54,
    70: 55,
    52: 42,
    25: 2,
    95: 72
};

let ladders = {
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

const SVG_NS = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
    createTokens();
    updateBoard();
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

// ---------- Tokens ----------
function createTokens() {
    const holder = $("tokens");
    holder.innerHTML = "";
    players.forEach((p, i) => {
        const t = document.createElement("div");
        t.className = "token";
        t.id = "token-" + i;
        t.innerHTML = `
            <svg viewBox="0 0 40 50">
                <ellipse cx="20" cy="44" rx="15" ry="5" fill="${p.color}" stroke="#2b2140" stroke-width="3"/>
                <path d="M9 44 Q12 26 20 22 Q28 26 31 44 Z" fill="${p.color}" stroke="#2b2140" stroke-width="3" stroke-linejoin="round"/>
                <circle cx="20" cy="14" r="10" fill="${p.color}" stroke="#2b2140" stroke-width="3"/>
                <circle cx="16" cy="10" r="3" fill="#fff" opacity=".7"/>
                <text x="20" y="40" text-anchor="middle" font-size="11" font-weight="700"
                      fill="#fff" font-family="Fredoka, sans-serif">${i + 1}</text>
            </svg>`;
        holder.appendChild(t);
    });
}

function placeTokens() {
    players.forEach((p, i) => {
        const { x, y } = cellCenter(p.position);
        const shared = players.some((q, j) => j !== i && q.position === p.position);
        const shift = shared ? (i === 0 ? -2.2 : 2.2) : 0;
        const t = $("token-" + i);
        t.style.left = (x + shift) + "%";
        t.style.top = (y + 2) + "%";
        t.style.zIndex = 5 + Math.round(y);
    });
}

// ---------- Update Player Positions ----------
function updateBoard() {
    placeTokens();
    players.forEach((player, index) => {
        $(`player${index + 1}-position`).textContent = player.position;
    });
    $("card-0").classList.toggle("active", currentPlayer === 0);
    $("card-1").classList.toggle("active", currentPlayer === 1);
}

function setMessage(text) {
    const m = $("game-message");
    m.textContent = text;
    m.classList.remove("pop");
    void m.offsetWidth;
    m.classList.add("pop");
}

// Move one square at a time with a little hop
async function walk(index, target) {
    const player = players[index];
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
    players[index].position = target;
    updateBoard();
    await sleep(750);
    token.classList.remove("slide");
}

// ---------- Roll Dice ----------
async function rollDice() {
    if (busy) return;
    busy = true;
    $("roll-button").disabled = true;

    // Dice animation
    const diceEl = $("dice");
    diceEl.classList.remove("rolling");
    void diceEl.offsetWidth;
    diceEl.classList.add("rolling");
    for (let i = 0; i < 6; i++) {
        diceEl.dataset.value = Math.floor(Math.random() * 6) + 1;
        await sleep(70);
    }

    let dice = Math.floor(Math.random() * 6) + 1;
    diceEl.dataset.value = dice;
    $("dice-result").textContent = "Dice: " + dice;

    let player = players[currentPlayer];
    let newPosition = player.position + dice;
    let message;

    // Check if player exceeds 100
    if (newPosition > 100) {
        message = player.name + " needs an exact roll to reach 100!";
    } else {
        await walk(currentPlayer, newPosition);

        if (ladders[player.position]) {
            setMessage(player.name + " climbed a ladder! 🪜");
            await slide(currentPlayer, ladders[player.position]);
            message = player.name + " climbed a ladder!";
        } else if (snakes[player.position]) {
            setMessage(player.name + " got bitten by a snake! 🐍");
            await slide(currentPlayer, snakes[player.position]);
            message = player.name + " got bitten by a snake!";
        } else {
            message = player.name + " moved to " + player.position + ".";
        }

        // Check Winner
        if (player.position === 100) {
            setMessage("🎉 " + player.name + " WINS THE GAME! 🎉");
            updateBoard();
            celebrate();
            busy = false;
            return;
        }
    }

    // Switch Player
    currentPlayer = (currentPlayer + 1) % 2;
    updateBoard();
    setMessage(message + " Next turn: " + players[currentPlayer].name);

    busy = false;
    $("roll-button").disabled = false;
}

// ---------- Confetti ----------
function celebrate() {
    const box = $("confetti");
    const colors = ["#ff5d5d", "#3fb950", "#ffd23f", "#2fa8e8", "#a65eea", "#ff8c1a"];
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

// ---------- Restart Game ----------
function restartGame() {
    if (busy) return;

    players[0].position = 1;
    players[1].position = 1;
    currentPlayer = 0;

    $("dice").dataset.value = 1;
    $("dice-result").textContent = "Dice: 0";
    setMessage("Player 1's turn!");
    $("roll-button").disabled = false;
    $("confetti").innerHTML = "";

    updateBoard();
}

// Button Events
$("roll-button").addEventListener("click", rollDice);
$("restart-button").addEventListener("click", restartGame);

// Start Game
createBoard();
