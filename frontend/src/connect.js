import { io } from "socket.io-client";

// 1. Get or create a persistent player ID for this browser
let playerId = localStorage.getItem("chess_player_id");
if (!playerId) {
  playerId = crypto.randomUUID(); // Built-in modern JS method
  localStorage.setItem("chess_player_id", playerId);
}

const socket = io("http://localhost:3000");

// 2. Send the persistent playerId when joining
const roomId = "room-123";
socket.emit("join-room", { roomId, playerId });

// Listen for state updates from the server
socket.on("update-state", (gameState) => {
  console.log("New board state received:", gameState.board);
  console.log("Current turn (Socket ID):", gameState.turn);
  
  // Check if it's currently your turn
  const isMyTurn = gameState.turn === socket.id;
  // Redraw your UI / chessboard here based on gameState.board
});

// Send a move when a player interacts with the board
function submitMove(newBoardState) {
  socket.emit("make-move", {
    roomId: roomId,
    move: newBoardState
  });
}