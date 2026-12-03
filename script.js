
// Game Variables
let players = [
    { name: "Player 1", position: 1 },
    { name: "Player 2", position: 1 }
];

let currentPlayer = 0;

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

// Generate Board
function createBoard() {
    const board = document.getElementById("game-board");

    board.innerHTML = "";

    for (let i = 100; i >= 1; i--) {
        let cell = document.createElement("div");

        cell.classList.add("cell");
        cell.id = "cell-" + i;
        cell.textContent = i;

        board.appendChild(cell);
    }

    updateBoard();
}

// Update Player Positions
function updateBoard() {

    // Clear previous player styles
    document.querySelectorAll(".cell").forEach(cell => {
        cell.classList.remove("player1", "player2");
    });

    players.forEach((player, index) => {

        let cell = document.getElementById(
            "cell-" + player.position
        );

        if (cell) {
            cell.classList.add(
                index === 0 ? "player1" : "player2"
            );
        }

        document.getElementById(
            `player${index + 1}-position`
        ).textContent = player.position;
    });
}

// Roll Dice
function rollDice() {

    let dice = Math.floor(Math.random() * 6) + 1;

    document.getElementById("dice-result").textContent =
        "Dice: " + dice;

    let player = players[currentPlayer];

    let newPosition = player.position + dice;

    // Check if player exceeds 100
    if (newPosition > 100) {
        document.getElementById("game-message").textContent =
            player.name + " needs an exact roll to reach 100!";
    } else {

        player.position = newPosition;

        // Check Ladders
        if (ladders[player.position]) {
            player.position = ladders[player.position];

            document.getElementById("game-message").textContent =
                player.name + " climbed a ladder!";
        }

        // Check Snakes
        else if (snakes[player.position]) {
            player.position = snakes[player.position];

            document.getElementById("game-message").textContent =
                player.name + " got bitten by a snake!";
        }

        else {
            document.getElementById("game-message").textContent =
                player.name + " moved to " + player.position;
        }

        // Check Winner
        if (player.position === 100) {
            document.getElementById("game-message").textContent =
                player.name + " WINS THE GAME!";

            document.getElementById("roll-button").disabled = true;

            updateBoard();
            return;
        }
    }

    updateBoard();

    // Switch Player
    currentPlayer = (currentPlayer + 1) % 2;

    document.getElementById("game-message").textContent +=
        " Next turn: " + players[currentPlayer].name;
}

// Restart Game
function restartGame() {

    players[0].position = 1;
    players[1].position = 1;

    currentPlayer = 0;

    document.getElementById("dice-result").textContent = "Dice: 0";
    document.getElementById("game-message").textContent =
        "Player 1's turn!";

    document.getElementById("roll-button").disabled = false;

    updateBoard();
}

// Button Events
document.getElementById("roll-button").addEventListener(
    "click", rollDice
);

document.getElementById("restart-button").addEventListener(
    "click", restartGame
);

// Start Game
createBoard();
