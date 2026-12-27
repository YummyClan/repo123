const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const crypto = require('crypto');

const { 
  handleJoinRoom, 
  handleCoinFlipChoice, 
  handleStagePick, 
  handleDraftPick, 
  handlePlacementAction, 
  handleLockInPlacement, 
  handleSetPremove, 
  processMove, 
  handleConfirmPick,
  handleAutoPick,
  setSocketInstance,
  redis,
  clearAllClockTickers
} = require('./gameManager');
const {isInsufficentMaterial} = require('./gamerules')
const app = express();
app.use(cors());
// In-memory matchmaking queue storing waiting player states
let matchmakingQueue = [];
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});
setSocketInstance(io);
// Custom Elo calculation function scaled for a 0–400 range (baseline 100)
function calculateCustomElo(winnerElo, loserElo, isDraw = false) {
  const K = 32;
  const expectedWinner = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const expectedLoser = 1 / (1 + Math.pow(10, (winnerElo - loserElo) / 400));

  if (isDraw) {
    const newWinnerElo = Math.max(0, Math.min(400, Math.round(winnerElo + K * (0.5 - expectedWinner))));
    const newLoserElo = Math.max(0, Math.min(400, Math.round(loserElo + K * (0.5 - expectedLoser))));
    return { newWinnerElo, newLoserElo };
  }

  let newWinnerElo = Math.round(winnerElo + K * (1 - expectedWinner));
  let newLoserElo = Math.round(loserElo + K * (0 - expectedLoser));

  return {
    newWinnerElo: Math.max(0, Math.min(400, newWinnerElo)),
    newLoserElo: Math.max(0, Math.min(400, newLoserElo))
  };
}

// Background matchmaking ticker (runs every second with expanding search bands)
setInterval(() => {
  if (matchmakingQueue.length < 2) return;

  matchmakingQueue.sort((a, b) => a.joinTime - b.joinTime);

  let matched = false;
  for (let i = 0; i < matchmakingQueue.length; i++) {
    for (let j = i + 1; j < matchmakingQueue.length; j++) {
      const p1 = matchmakingQueue[i];
      const p2 = matchmakingQueue[j];

      // Expand allowed Elo gap by 25 points every second they wait
      const waitTime = (Date.now() - Math.min(p1.joinTime, p2.joinTime)) / 1000;
      const allowedGap = 30 + (waitTime * 25); 

      const eloDiff = Math.abs(p1.elo - p2.elo);

      if (eloDiff <= allowedGap) {
        matchmakingQueue.splice(j, 1);
        matchmakingQueue.splice(i, 1);

        const roomId = `room-${crypto.randomUUID()}`;

        // Notify both clients to join the newly generated room
        io.to(p1.socketId).emit('matched-room', { roomId });
        io.to(p2.socketId).emit('matched-room', { roomId });

        matched = true;
        break;
      }
    }
    if (matched) break;
  }
}, 1000);
async function getAuthenticatedPlayerId(roomId, socket) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game session not found.' };
  
  let game = JSON.parse(rawGame);
  const playerId = Object.keys(game.players || {}).find(
    id => game.players[id].socketId === socket.id
  );

  if (!playerId) {
    return { error: 'Unauthorized: You are not a player in this room.' };
  }

  return { game, playerId };
}
io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);
  /*
    // --- RESIGN HANDLER ---
  socket.on('resign', async ({ roomId, playerId }) => {
    let rawGame = await redis.get(`game:${roomId}`);
    if (!rawGame) return;
    let game = JSON.parse(rawGame);

    if (game.phase !== 'playing') return;

    const resigningColor = game.players[playerId]?.color;
    if (!resigningColor) return;

    const winningColor = resigningColor === 'white' ? 'black' : 'white';

    // Stop background tickers if any exist
    if (typeof clearRoomClockTicker === 'function') {
      clearRoomClockTicker(roomId);
    }

    game.phase = 'game-over';
    game.winner = winningColor; // Set winning color
    game.reason = 'resignation';
    game.pendingDrawOffer = null; // Clear any pending draw

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });

  // --- OFFER DRAW HANDLER ---
  socket.on('offer-draw', async ({ roomId, playerId }) => {
    let rawGame = await redis.get(`game:${roomId}`);
    if (!rawGame) return;
    let game = JSON.parse(rawGame);

    if (game.phase !== 'playing') return;

    const offeringColor = game.players[playerId]?.color;
    if (!offeringColor) return;

    // Store which player offered the draw
    game.pendingDrawOffer = offeringColor;

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });

  // --- RESPOND TO DRAW HANDLER ---
  socket.on('respond-draw', async ({ roomId, playerId, accept }) => {
    let rawGame = await redis.get(`game:${roomId}`);
    if (!rawGame) return;
    let game = JSON.parse(rawGame);

    if (game.phase !== 'playing' || !game.pendingDrawOffer) return;

    const respondingColor = game.players[playerId]?.color;
    // Make sure the responding player isn't the one who made the offer
    if (!respondingColor || respondingColor === game.pendingDrawOffer) return;

    if (accept) {
      if (typeof clearRoomClockTicker === 'function') {
        clearRoomClockTicker(roomId);
      }

      game.phase = 'game-over';
      game.winner = 'draw';
      game.reason = 'agreed draw';
      game.pendingDrawOffer = null;
    } else {
      // Decline draw
      game.pendingDrawOffer = null;
    }

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });
  */
  // --- QUICKMATCH QUEUE HANDLER ---
  socket.on('join-quickmatch', async ({ playerId }) => {
    if (!playerId) return socket.emit('error-msg', 'Player ID required.');

    // Prevent duplicate entries for the same socket
    if (matchmakingQueue.some(p => p.socketId === socket.id)) return;

    // Fetch authoritative Elo from Redis (defaults to 100 for new users)
    let rawUser = await redis.get(`user:${playerId}`);
    let user = rawUser ? JSON.parse(rawUser) : { elo: 100 };

    matchmakingQueue.push({
      socketId: socket.id,
      playerId,
      elo: user.elo,
      joinTime: Date.now()
    });

    socket.emit('info-msg', 'Searching for a balanced opponent...');
  });

  // --- UPDATE DISCONNECT HANDLER ---
  socket.on('disconnect', () => {
    // Remove player from quickmatch queue if they disconnect while searching
    matchmakingQueue = matchmakingQueue.filter(p => p.socketId !== socket.id);
    console.log(`Socket disconnected: ${socket.id}`);
  });
  // --- RESIGN HANDLER ---
  socket.on('resign', async ({ roomId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);
    let { game, playerId } = auth;

    if (game.phase !== 'playing') return;

    const resigningColor = game.players[playerId]?.color;
    if (!resigningColor) return;

    const winningColor = resigningColor === 'white' ? 'black' : 'white';

    if (typeof clearRoomClockTicker === 'function') {
      clearRoomClockTicker(roomId);
    }

    game.phase = 'game-over';
    game.winner = winningColor;
    game.reason = 'resignation';
    game.pendingDrawOffer = null;

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });

  // --- OFFER DRAW HANDLER ---
  socket.on('offer-draw', async ({ roomId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);
    let { game, playerId } = auth;

    if (game.phase !== 'playing') return;

    const offeringColor = game.players[playerId]?.color;
    if (!offeringColor) return;

    game.pendingDrawOffer = offeringColor;

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });

  // --- RESPOND TO DRAW HANDLER ---
  socket.on('respond-draw', async ({ roomId, accept }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);
    let { game, playerId } = auth;

    if (game.phase !== 'playing' || !game.pendingDrawOffer) return;

    const respondingColor = game.players[playerId]?.color;
    // Make sure the responding player isn't the one who made the offer
    if (!respondingColor || respondingColor === game.pendingDrawOffer) return;

    if (accept) {
      if (typeof clearRoomClockTicker === 'function') {
        clearRoomClockTicker(roomId);
      }

      game.phase = 'game-over';
      game.winner = 'draw';
      game.reason = 'agreed draw';
      game.pendingDrawOffer = null;
    } else {
      game.pendingDrawOffer = null;
    }

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    io.to(roomId).emit('update-state', game);
  });
  // 1. Join Room (Exception: This is where initial mapping happens, but ensure handleJoinRoom binds socket.id)
  socket.on('join-room', async ({ roomId, playerId, secretToken }) => {
    socket.join(roomId);

    const result = await handleJoinRoom(roomId, playerId, socket.id,secretToken);
    if (result.error) return socket.emit('error-msg', result.error);
    // Send the secret token back to the client securely so they can save it (e.g., localStorage)
    if (result.newSecretToken) {
      socket.emit('session-assigned', { secretToken: result.newSecretToken });
    }
    io.to(roomId).emit('update-state', result.game);
  });

  // 2. Coin Flip Choice Event
  socket.on('coin-flip-choice', async ({ roomId, choice }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleCoinFlipChoice(roomId, auth.playerId, choice,io);
    if (result.error) return socket.emit('error-msg', result.error);
    io.to(roomId).emit('update-state', result.game);
  });

  // 3. Draft Staging Event
  socket.on('stage-pick', async ({ roomId, itemId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleStagePick(roomId, auth.playerId, itemId);
    if (result.error) return socket.emit('error-msg', result.error);
    io.to(roomId).emit('update-state', result.game);
  });

  socket.on('confirm-pick', async ({ roomId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleConfirmPick(roomId, auth.playerId);
    if (result.error) {
      socket.emit('error-message', result.error);
    } else {
      io.to(roomId).emit('update-state', result.game);
    }
  });

  // 4. Manual Draft Pick Confirmation Event
  socket.on('confirm-draft-pick', async ({ roomId, itemId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleDraftPick(roomId, auth.playerId, itemId, io);
    if (result && result.error) return socket.emit('error-msg', result.error);
  });

  socket.on('auto-pick', async ({ roomId }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleAutoPick(roomId, auth.playerId);
    if (result.error) {
      socket.emit('error-message', result.error);
    } else {
      io.to(roomId).emit('update-state', result.game);
    }
  });

  // 5. Placement Action Event
  socket.on('placement-action', async ({ roomId, actionData }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handlePlacementAction(roomId, auth.playerId, actionData, io);
    if (result.error) return socket.emit('error-msg', result.error);
    io.to(roomId).emit('update-state', result.game);
  });

  // 6. Lock-In Placement Event
  socket.on('lock-in-placement', async ({ roomId, proposedPlacementData }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleLockInPlacement(roomId, auth.playerId, proposedPlacementData, io);
    if (result && result.error) return socket.emit('error-msg', result.error);
  });

  // 7. Set Premove Event
  socket.on('set-premove', async ({ roomId, move }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const result = await handleSetPremove(roomId, auth.playerId, move);
    if (result.error) socket.emit('error-msg', result.error);
    // CRITICAL FIX: Broadcast the updated game state to all players in the room 
    // so their UI receives the new premoves object and renders the blue highlight!
    //io.to(roomId).emit('update-state', result.game);
    socket.emit('update-state', result.game);
  });

  // 8. Make Move Event (Already Secured)
  socket.on('make-move', async ({ roomId, from, to, promotionType }) => {
    const auth = await getAuthenticatedPlayerId(roomId, socket);
    if (auth.error) return socket.emit('error-msg', auth.error);

    const move = { from, to, promotionType };
    const result = await processMove(roomId, auth.playerId, move);
    
    if (result.error) {
      console.log(`Error processing move for room ${roomId}, player ${auth.playerId}:`, result.error);
      return socket.emit('error-msg', result.error);
    }

    if (result.gameOver) {
      io.to(roomId).emit('game-over', { winner: result.winner, reason: result.reason });
    }

    io.to(roomId).emit('update-state', result.game);
  });

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});



const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
const handleShutdown = async () => {
  console.log('\n[Server] Shutting down gracefully...');

  // 1. Clear all running clock intervals in memory
  clearAllClockTickers();

  // 2. Disconnect all connected Sockets
  if (io) {
    io.sockets.sockets.forEach((socket) => {
      socket.disconnect(true);
    });
  }

  // 3. Close the HTTP server
  server.close(() => {
    console.log('[Server] Closed all network connections.');
    process.exit(0);
  });

  // 4. Force exit after 1 second if open handles remain hanging
  setTimeout(() => {
    console.warn('[Server] Forcing shutdown...');
    process.exit(0);
  }, 1000);
};

process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);
