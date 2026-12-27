
const Redis = require('ioredis');
const { isValidMove,evaluateGameEnding, hasInsufficientMaterial } = require('./gamerules');
const redis = new Redis();
const GAME_TTL = 7200; // 2 hours

let ioInstance = null;

// Call this once in your main server file (e.g. server.js / index.js) when setting up sockets
function setSocketInstance(io) {
  ioInstance = io;
}

// Keep track of active timeouts in memory so we can clear them if a player acts early
const activeTimers = {};
// Store active clock intervals globally or in a map
const activeClockIntervals = {};
// Helper to clear a single room's ticker
function clearRoomClockTicker(roomId) {
  if (activeClockIntervals[roomId]) {
    clearInterval(activeClockIntervals[roomId]);
    delete activeClockIntervals[roomId];
  }
}
      /*
      // --- TIME EXPIRED CONDITION ---
      if (game.clocks[activePlayerId] <= 0) {
        clearInterval(activeClockIntervals[roomId]);

        const winningPlayerId = Object.keys(game.players).find(id => id !== activePlayerId);
        
        game.phase = 'game-over';
        game.winner = activeColor === 'white' ? 'black' :'white';
        game.reason = 'timeout';
        game.lossReason = 'timeout';

        // 1. Save atomic game-over state
        await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

        // 2. Broadcast immediately so clients pop open the game-over modal
        const socketIo = io || ioInstance;
        if (socketIo && typeof socketIo.to === 'function') {
          socketIo.to(roomId).emit('update-state', game);
          console.log(`[ClockTicker] Room ${roomId} ended on timeout. Winner: ${winningPlayerId}`);
        }
        return;
      }
      */
// Helper to clear ALL tickers on server shutdown
function clearAllClockTickers() {
  Object.keys(activeClockIntervals).forEach(roomId => {
    clearInterval(activeClockIntervals[roomId]);
    delete activeClockIntervals[roomId];
  });
  console.log('[GameManager] All active clock tickers cleared.');
}
function startGameClockTicker(roomId, io) {
  if (activeClockIntervals[roomId]) {
    clearInterval(activeClockIntervals[roomId]);
  }

  activeClockIntervals[roomId] = setInterval(async () => {
    try {
      let rawGame = await redis.get(`game:${roomId}`);
      if (!rawGame) {
        clearInterval(activeClockIntervals[roomId]);
        return;
      }
      let game = JSON.parse(rawGame);

      if (game.phase !== 'playing' || !game.clocks) {
        clearInterval(activeClockIntervals[roomId]);
        return;
      }

      const now = Date.now();
      const activeColor = game.turn; // 'white' or 'black'

      // Locate the active player ID safely
      const activePlayerId = Object.keys(game.players).find(
        id => game.players[id].color === activeColor
      );

      if (!activePlayerId || game.clocks[activePlayerId] === undefined) {
        return;
      }

      // Initialize timestamp if missing
      if (!game.lastMoveTimestamp) {
        game.lastMoveTimestamp = now;
      }

      // Calculate exact delta
      const elapsed = now - game.lastMoveTimestamp;
      game.lastMoveTimestamp = now;

      // Deduct time
      game.clocks[activePlayerId] = Math.max(0, game.clocks[activePlayerId] - elapsed);

      // Inside your server-side clock ticker or timeout check:
      if (game.clocks[activePlayerId] <= 0) {
        clearRoomClockTicker(roomId);

        const timingOutColor = game.players[activePlayerId].color;
        const survivingColor = timingOutColor === 'white' ? 'black' : 'white';

        const survivorInsufficient = hasInsufficientMaterial(game.board, survivingColor);
        console.log("surviving color: ",survivingColor);
        console.log("survivorInsufficient: ",survivorInsufficient);
        console.log("timing out color: ", timingOutColor);
        game.phase = 'game-over';

        if (survivorInsufficient) {
          game.winner = 'draw';
          game.reason = 'timeout vs insufficient material';
          game.lossReason = 'timeout vs insufficient material';
        } else {
          game.winner = survivingColor;
          game.reason = 'timeout';
          game.lossReason = 'timeout';
        }
        console.log("time out, winner:",game.winner, "reason:", game.reason, game.lossReason);
        await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
        io.to(roomId).emit('update-state', game);
        return;
      }
      // Save incremental clock tick
      await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

      // Broadcast tick update to clients
      const socketIo = io || ioInstance;
      if (socketIo && typeof socketIo.to === 'function') {
        socketIo.to(roomId).emit('update-state', game);
      }
    } catch (err) {
      console.error(`[ClockTicker Error] Room ${roomId}:`, err);
    }
  }, 1000);
}

// Helper to retrieve and parse the game object from Redis
async function getGameFromRedis(roomId) {
  const rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return null;
  try {
    return JSON.parse(rawGame);
  } catch (err) {
    console.error('Failed to parse game JSON from Redis:', err);
    return null;
  }
}

// Helper to stringify and save the game object to Redis with an expiration (e.g., 2 hours)
async function saveGameToRedis(roomId, game) {
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
}


function clearRoomTimer(roomId) {
  if (activeTimers[roomId]) {
    clearTimeout(activeTimers[roomId]);
    delete activeTimers[roomId];
  }
}
/*
// Called whenever a new draft turn starts
function startDraftTimer(roomId, io) {
  clearRoomTimer(roomId);

  // 45 seconds in milliseconds
  const DRAFT_TIME_LIMIT = 45000; 

  activeTimers[roomId] = setTimeout(async () => {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return;
  let game = JSON.parse(rawGame);

  if (game.phase !== 'drafting') return;

  const currentPlayerId = game.draftTurn;
  const playerState = game.players[currentPlayerId];

  let itemToDraft = null;

  // 1. CHECK STAGED ITEM: Did they have an item selected?
  if (playerState.stagedItemId) {
    const foundIndex = game.draftPool.findIndex(item => item.id === playerState.stagedItemId);
    if (foundIndex !== -1) {
      // It's still in the pool! Grab it.
      itemToDraft = game.draftPool.splice(foundIndex, 1)[0];
    }
  }

  // 2. FALLBACK: If they didn't stage anything (or their staged item was somehow invalid), take the first item
  if (!itemToDraft && game.draftPool.length > 0) {
    itemToDraft = game.draftPool.splice(0, 1)[0];
  }

  if (itemToDraft) {
    // Process the pick using your existing logic
    await executeAutoDraftPick(roomId, currentPlayerId, itemToDraft, io);
  }
}, DRAFT_TIME_LIMIT);
}
*/
const DRAFT_TIME_LIMIT = 45000; // 45 seconds
// Called whenever a new draft turn starts
function startDraftTimer(roomId, io) {
  clearRoomTimer(roomId);



  activeTimers[roomId] = setTimeout(async () => {
    let game = await getGameFromRedis(roomId);
    if (!game || game.phase !== 'drafting') return;

    const currentPlayerId = game.draftTurn;
    const playerState = game.players[currentPlayerId];
    if (!playerState) return;

    // 1. If nothing is staged, auto-select the first item in the draft pool
    if (!playerState.stagedItemId && game.draftPool.length > 0) {
      playerState.stagedItemId = game.draftPool[0].id;

      // CRITICAL FIX: Save the staged item to Redis BEFORE calling handleConfirmPick
      await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);
    }

    // 2. Now handleConfirmPick can fetch the updated game state from Redis and process the pick
    if (playerState.stagedItemId) {
      const socketIo = io || ioInstance;
      await handleConfirmPick(roomId, currentPlayerId, socketIo);
    }
  }, DRAFT_TIME_LIMIT);
}
// Helper to get opponent ID
function getOpponentId(game, playerId) {
  const playerIds = Object.keys(game.players);
  return playerIds.find(id => id !== playerId);
}
/*
// 1. Handle player joining or reconnecting
async function handleJoinRoom(roomId, playerId, socketId) {
  let rawGame = await redis.get(`game:${roomId}`);
  let game = rawGame ? JSON.parse(rawGame) : null;
  if (game && game.phase === 'game-over') {
    await redis.del(`game:${roomId}`);
    game = null;
  }
  if (!game) {
    game = {
      phase: 'waiting',
      board: null,
      players: {},
      coinFlipWinner: null,
      draftTurn: null,
      turn: null,
      lastMove: null,
      enPassantSquare: null,
      halfmoveClock: 0,
      clocks: {},
      positionHistory: {},
      leftoverRecipient: null,
      premoves: {},
      draftPool: makeDraftPool() // Your random pool generator
    };

  }

  if (game.players[playerId]) {
    game.players[playerId].socketId = socketId;
  } else if (Object.keys(game.players).length < 2) {
    const playerIds = Object.keys(game.players);
    const assignedColor = playerIds.length === 0 ? 'temp_1' : 'temp_2'; // temporary until choice is made
    game.players[playerId] = { socketId, color: assignedColor, draftedPieces: [], placedPieces: {} };

    // If both players have now joined, execute the coin flip!
    if (Object.keys(game.players).length === 2) {
      game.phase = 'coin-flip';
      const allPlayerIds = Object.keys(game.players);
      //const winnerIndex = Math.floor(Math.random() * 2);
      //game.coinFlipWinner = allPlayerIds[winnerIndex];
      game.coinFlipWinner = allPlayerIds[Math.floor(Math.random() * allPlayerIds.length)];
    }
  } else {
    return { error: 'Room is full' };
  }
  Object.keys(game.players).forEach(id => {
    game.clocks[id] = 300; // 300 seconds = 5 minutes per player (adjust as needed)
  });
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  return { game };
} */
const DEFAULT_PLAY_CLOCK = 100000;
async function handleJoinRoom(roomId, playerId, socketId, clientSecretToken) {
  const lockKey = `lock:room:${roomId}`;
  let acquired = false;

  // Simple spin-lock loop to ensure atomic access to room joining
  while (!acquired) {
    const res = await redis.set(lockKey, 'locked', 'NX', 'PX', 1000); // 1-second lock
    if (res === 'OK') acquired = true;
    else await new Promise(resolve => setTimeout(resolve, 50)); // Wait 50ms and retry
  }

  try {
    let rawGame = await redis.get(`game:${roomId}`);
    let game = rawGame ? JSON.parse(rawGame) : null;

    if (game && game.phase === 'game-over') {
      await redis.del(`game:${roomId}`);
      await redis.del(`session:${roomId}:player1`);
      await redis.del(`session:${roomId}:player2`);
      game = null;
    }

    if (!game) {
      game = {
        phase: 'waiting',
        board: null,
        players: {},
        coinFlipWinner: null,
        draftTurn: null,
        turn: null,
        lastMove: null,
        enPassantSquare: null,
        halfmoveClock: 0,
        clocks: {},
        positionHistory: {},
        leftoverRecipient: null,
        premoves: {},
        draftPool: makeDraftPool()
      };
    }

    const sessionKey = `session:${roomId}:${playerId}`;
    let serverStoredToken = await redis.get(sessionKey);
    let newSecretToken = null;

    if (game.players[playerId]) {
      if (serverStoredToken && serverStoredToken !== clientSecretToken) {
        return { error: 'Unauthorized: Invalid session token for this player ID.' };
      }
      game.players[playerId].socketId = socketId;
    } else if (Object.keys(game.players).length < 2) {
      const playerIds = Object.keys(game.players);
      const assignedColor = playerIds.length === 0 ? 'temp_1' : 'temp_2';

      if (!serverStoredToken) {
        newSecretToken = clientSecretToken || crypto.randomUUID();
        await redis.set(sessionKey, newSecretToken, 'EX', 7200);
      } else if (serverStoredToken !== clientSecretToken) {
        return { error: 'Unauthorized: Session token mismatch.' };
      }

      game.players[playerId] = { 
        socketId, 
        color: assignedColor,
        draftedPieces: [], 
        placedPieces: {}
      };

      if (Object.keys(game.players).length === 2) {
        game.phase = 'coin-flip';
        const allPlayerIds = Object.keys(game.players);
        game.coinFlipWinner = allPlayerIds[Math.floor(Math.random() * allPlayerIds.length)];
      }
    } else {
      return { error: 'Room is full' };
    }

    Object.keys(game.players).forEach(id => {
      game.clocks[id] = DEFAULT_PLAY_CLOCK; 
    });

    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
    return { game, newSecretToken };
  } finally {
    await redis.del(lockKey); // Always release the lock
  }
}
/*
async function handleJoinRoom(roomId, playerId, socketId, clientSecretToken) {
  let rawGame = await redis.get(`game:${roomId}`);
  let game = rawGame ? JSON.parse(rawGame) : null;

  if (game && game.phase === 'game-over') {
    await redis.del(`game:${roomId}`);
    await redis.del(`session:${roomId}:player1`);
    await redis.del(`session:${roomId}:player2`);
    game = null;
  }

  if (!game) {
    game = {
      phase: 'waiting',
      board: null,
      players: {},
      coinFlipWinner: null,
      draftTurn: null,
      turn: null,
      lastMove: null,
      enPassantSquare: null,
      halfmoveClock: 0,
      clocks: {},
      positionHistory: {},
      leftoverRecipient: null,
      premoves: {},
      draftPool: makeDraftPool()
    };
  }

  const sessionKey = `session:${roomId}:${playerId}`;
  let serverStoredToken = await redis.get(sessionKey);
  let newSecretToken = null;

  if (game.players[playerId]) {
    // SECURITY CHECK: If this slot is already claimed, the client must present the correct secret token
    console.log("refresh detected");
    if (serverStoredToken && serverStoredToken !== clientSecretToken) {
      console.log("illegal token:",serverStoredToken);
      return { error: 'Unauthorized: Invalid session token for this player ID.' };
    }
    // Legitimate reconnection: update socket ID
    game.players[playerId].socketId = socketId;
  } else if (Object.keys(game.players).length < 2) {
    const playerIds = Object.keys(game.players);
    const assignedColor = playerIds.length === 0 ? 'temp_1' : 'temp_2';

    // If no token exists for this player ID, generate a new secure one
    if (!serverStoredToken) {
      newSecretToken = clientSecretToken || crypto.randomUUID();
      await redis.set(sessionKey, newSecretToken, 'EX', 7200);
    } else if (serverStoredToken !== clientSecretToken) {
      return { error: 'Unauthorized: Session token mismatch.' };
    }

    game.players[playerId] = { 
      socketId, 
      color: assignedColor,
      draftedPieces: [], 
      placedPieces: {}
    };

    if (Object.keys(game.players).length === 2) {
      game.phase = 'coin-flip';
      const allPlayerIds = Object.keys(game.players);
      game.coinFlipWinner = allPlayerIds[Math.floor(Math.random() * allPlayerIds.length)];
    }
  } else {
    return { error: 'Room is full' };
  }

  Object.keys(game.players).forEach(id => {
    game.clocks[id] = DEFAULT_PLAY_CLOCK; 
  });

  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  return { game, newSecretToken };
}
*/
// Example inside your game over persistence logic:
async function updatePlayerRatings(game, winnerColor, isDraw = false) {
  const players = Object.values(game.players || {});
  if (players.length < 2) return;

  const p1 = players[0];
  const p2 = players[1];

  // Fetch current ratings from Redis (default to 100)
  let raw1 = await redis.get(`user:${p1.id}`);
  let raw2 = await redis.get(`user:${p2.id}`);
  let u1 = raw1 ? JSON.parse(raw1) : { elo: 100 };
  let u2 = raw2 ? JSON.parse(raw2) : { elo: 100 };

  let newElo1, newElo2;

  if (isDraw) {
    const res = calculateCustomElo(u1.elo, u2.elo, true);
    newElo1 = res.newWinnerElo;
    newElo2 = res.newLoserElo;
  } else {
    const winnerId = p1.color === winnerColor ? p1.id : p2.id;
    const loserId = winnerId === p1.id ? p2.id : p1.id;
    
    const winObj = winnerId === p1.id ? u1 : u2;
    const loseObj = winnerId === p1.id ? u2 : u1;

    const res = calculateCustomElo(winObj.elo, loseObj.elo, false);
    
    if (winnerId === p1.id) {
      newElo1 = res.newWinnerElo;
      newElo2 = res.newLoserElo;
    } else {
      newElo2 = res.newWinnerElo;
      newElo1 = res.newLoserElo;
    }
  }

  // Save back to Redis
  u1.elo = newElo1;
  u2.elo = newElo2;
  await redis.set(`user:${p1.id}`, JSON.stringify(u1));
  await redis.set(`user:${p2.id}`, JSON.stringify(u2));
}
async function handleCoinFlipChoice(roomId, playerId, choice,ioInstance) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };

  let game = JSON.parse(rawGame);

  if (game.phase !== 'coin-flip') return { error: 'Not in coin-flip phase' };
  if (game.coinFlipWinner !== playerId) return { error: 'You did not win the coin flip!' };

  const playerIds = Object.keys(game.players);
  const opponentId = playerIds.find(id => id !== playerId);

  if (choice === 'draft-first') {
    // Winner drafts first, so they will play as Black (since White goes first in chess, drafting second balances it)
    game.players[playerId].color = 'black';
    game.players[opponentId].color = 'white';
    game.draftTurn = playerId; // Winner drafts first
  } else if (choice === 'play-white') {
    // Winner plays as White, meaning the opponent drafts first
    game.players[playerId].color = 'white';
    game.players[opponentId].color = 'black';
    game.draftTurn = opponentId; // Opponent drafts first
  } else {
    return { error: 'Invalid choice' };
  }

  // Transition to the drafting phase!
  game.phase = 'drafting';
  game.draftExpiresAt = Date.now() + DRAFT_TIME_LIMIT;
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  startDraftTimer(roomId,ioInstance);
  return { game };
}
/*
// 2. Handle setting a premove
async function handleSetPremove(roomId, playerId, move) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };

  let game = JSON.parse(rawGame);
  game.premoves[playerId] = move; // Store the single active premove

  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);
  return { game };
}*/
async function handleSetPremove(roomId, playerId, move) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };

  let game = JSON.parse(rawGame);

  // Ensure immutability so React detects state change on broadcast
  game.premoves = {
    ...game.premoves,
    [playerId]: move
  };

  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);
  return { game };
}


// 3. Handle making a move (with clock and premove cascade)
async function processMove(roomId, playerId, move, isPremove = false) {


  console.log(`Processing move for room ${roomId}, player ${playerId}, isPremove: ${isPremove}`, move);
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };

  let game = JSON.parse(rawGame);
  const playerColor = game.players[playerId].color;
  if (!isPremove && game.turn !== playerColor) {
    return { error: "It's not your turn!" };
  }

  // --- VARIANT RULES ENGINE VALIDATION ---
  // move can be structured as { from: squareIndex, to: squareIndex }
  console.log(`[4] About to validate move legality...`);
  const validationResult = isValidMove(game.board, move, playerId, game);
  console.log(`[5] validationResult:`, validationResult);

  if (!validationResult.valid) {
    if (isPremove) {
      // Clear the invalid premove so it doesn't block future turns
      game.premoves[playerId] = null;
      await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);
      
      // Broadcast the state so the client clears the blue highlight
      if (ioInstance) {
        ioInstance.to(roomId).emit('update-state', game);
      }
      return { error: validationResult.error || 'Invalid premove' };
    }
    return { error: validationResult.error || 'Invalid move' };
  }
  // Check if the moving piece was a pawn making a 2-square jump
  let enPassantTarget = null;
  const sourcePiece = game.board[move.from];
  if (sourcePiece.type === 'pawn') {
    const rowDiff = Math.abs(Math.floor(move.to / 8) - Math.floor(move.from / 8));
    console.log(`[5.1] Pawn move detected. Row difference: ${rowDiff}`);
    if (rowDiff === 2) {
      // The skipped square is directly behind the destination square (or midpoint)
      const midRow = (Math.floor(move.from / 8) + Math.floor(move.to / 8)) / 2;
      enPassantTarget = (midRow * 8) + (move.from % 8);
    }
  }
  console.log(`[6] enPassantTarget:`, enPassantTarget);
  // Update game state history
  game.lastMove = { from: move.from, to: move.to, piece: sourcePiece };
  
  const now = Date.now();
  console.log(`[6.1] Current time: ${now}, Last timestamp: ${game.lastMoveTimestamp}`);
  if (!isPremove) {
    if (!game.clocks) {
      console.log(`[WARNING] game.clocks is missing! Initializing fallback clocks.`);
      game.clocks = { [playerId]: 300, [getOpponentId(game, playerId)]: 300 }; // 5 min default
    }
    // Deduct time for regular move (fixed syntax here)
    if (!game.lastMoveTimestamp) {
      console.log(`[WARNING] game.lastMoveTimestamp is missing! Setting to current time.`);
      game.lastMoveTimestamp = now; // Fallback if missing
    }
    const elapsedSeconds = (now - game.lastMoveTimestamp) / 1000;
    console.log(`[6.2] Elapsed seconds: ${elapsedSeconds}`);
    console.log(`[6.25] Current player clock before deduction: ${game.clocks[playerId]}`);
    game.clocks[playerId] = Math.max(0, game.clocks[playerId] - elapsedSeconds);

    console.log(`[6.3] Updated player clock: ${game.clocks[playerId]}`);
    if (game.clocks[playerId] <= 0) {
      console.log(`[6.4] Time out! Declaring winner.`);
      return { gameOver: true, winner: getOpponentId(game, playerId), reason:'timeout',game };
    }
  }

  console.log(`[7] isCaptureOrPawn:`, sourcePiece.type === 'pawn' || game.board[move.to] !== null);
  const isCaptureOrPawn = sourcePiece.type === 'pawn' || game.board[move.to] !== null; 
  game.halfmoveClock = isCaptureOrPawn ? 0 : (game.halfmoveClock || 0) + 1;
  // --- APPLY MOVE & VARIANT MUTATIONS ---
  // If your move object contains the new board state directly or instructions (from/to):
  // If it's instructions, you update game.board here. If it's a full board array, handle accordingly.

  game.board = executeMoveOnBoard(game.board, move,game);
  game.pendingDrawOffer = null; 
  game.premoves[playerId] = null;

  // Track halfmove clock for 50-move rule (reset on pawn move or capture)
  //const sourcePiece = game.board[move.to]; // already moved


  // Switch turn
  game.enPassantSquare = enPassantTarget;
  console.log(`[8] Switching turn...`);
  const nextPlayerId = getOpponentId(game, playerId);
  const nextPlayerColor = game.players[nextPlayerId].color;
  game.turn = nextPlayerColor;
  game.lastMoveTimestamp = Date.now();

  // --- EVALUATE GAME OVER CONDITIONS FOR NEXT PLAYER ---
  console.log(`[9] Evaluating game ending conditions for next player...`);
  const gameStatus = evaluateGameEnding(game.board, nextPlayerColor, game);
  console.log(`[9.1] Game status:`, gameStatus);
  if (gameStatus.gameOver) {
    game.phase = 'game-over';
    game.winner = gameStatus.winner;
    game.endReason = gameStatus.reason;
    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);
    return { gameOver: true, winner: gameStatus.winner, reason: gameStatus.reason, game };
  }

  // Save state to Redis
  console.log(`[10] Saving game state to Redis...`);
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', GAME_TTL);

  // Premove Cascade Check
  if (game.premoves[nextPlayerId]) {
    const queuedMove = game.premoves[nextPlayerId];
    // Recursively execute the next player's premove instantly with 0 clock deduction
    return processMove(roomId, nextPlayerId, queuedMove, true);
  }
  console.log(`[11] Move processed successfully for room ${roomId}, player ${playerId}.`);
  return { game };

}



let idCounter = 1;

function createItem(type, data = {}) {
  return {
    id: `item_${idCounter++}`,
    type,
    ...data
  };
}

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getCombinations(arr, k) {
  const results = [];
  function backtrack(start, current) {
    if (current.length === k) {
      results.push([...current]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      current.push(arr[i]);
      backtrack(i + 1, current);
      current.pop();
    }
  }
  backtrack(0, []);
  return results;
}

function getRandomPieceType() {
  const prKnight = 0.4;
  const prBishop = 0.4;
  const prRook = 0.2;
  const roll = Math.random();
  if (roll < prKnight) return 'knight';
  if (roll < prKnight + prBishop) return 'bishop';
  return 'rook';
}

function getRandomSpecialType() {
  const prRedX = 0.3;
  const prPawnMove = 0.5;
  const prTimeReduction = 0.1;
  const prGlutton = 0.1;
  const roll = Math.random();
  if (roll < prRedX) return 'red-x';
  if (roll < prRedX + prPawnMove) return 'pawn-move';
  if (roll < prRedX + prPawnMove + prGlutton) return 'glutton';
  return 'time-reduction';
}

// THE EXPORTED FUNCTION
function makeDraftPool() {
  idCounter = 1; // Reset counter for the new room
  const pool = [];

  const availableWhiteSquares = [0, 1, 2, 3, 5, 6, 7];
  const allQueenPairs = getCombinations(availableWhiteSquares, 2);
  const selectedQueenPair = getRandomItem(allQueenPairs);

  selectedQueenPair.forEach(whiteSq => {
    pool.push(createItem('queen', {
      square: { white: whiteSq, black: 56 + whiteSq }
    }));
  });

  if (Math.random() < 0.5) {
    pool.push(createItem('greed'));
  }

  const slotsToFill = 20 - pool.length;

  for (let i = 0; i < slotsToFill; i++) {
    if (Math.random() < 0.15) {
      pool.push(createItem(getRandomSpecialType()));
    } else {
      const randomWhiteSq = getRandomItem(availableWhiteSquares);
      pool.push(createItem(getRandomPieceType(), {
        square: { white: randomWhiteSq, black: 56 + randomWhiteSq }
      }));
    }
  }

  return pool.sort(() => 0.5 - Math.random());
}

async function handleStagePick(roomId, playerId, itemId) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };
  let game = JSON.parse(rawGame);

  if (game.phase !== 'drafting' /*|| game.draftTurn !== playerId*/) {
    return { error: "not drafting" };
  }

  // Verify the item is actually in the pool
  const exists = game.draftPool.some(item => item.id === itemId);
  if (!exists) return { error: "Item not available." };

  // Save the staged choice
  game.players[playerId].stagedItemId = itemId;

  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  return { game };
}


async function handleConfirmPick(roomId, playerId, io) {
  let game = await getGameFromRedis(roomId);
  if (!game) return { error: 'Game not found.' };

  if (game.draftTurn !== playerId) {
    return { error: 'Not your turn to draft.' };
  }

  const player = game.players[playerId];
  if (!player || !player.stagedItemId) {
    return { error: 'No item staged.' };
  }

  // Clear any active draft timer since the player manually acted
  if (typeof clearRoomTimer === 'function') {
    clearRoomTimer(roomId);
  }

  // Find and remove the staged item from the draft pool
  const itemIndex = game.draftPool.findIndex(item => item.id === player.stagedItemId);
  if (itemIndex === -1) return { error: 'Staged item no longer in pool.' };

  const [draftedItem] = game.draftPool.splice(itemIndex, 1);
  player.stagedItemId = null; // Clear staging selection

  const opponentId = getOpponentId(game, playerId);

  // --- SPECIAL ITEM LOGIC ---
  if (draftedItem.type === 'greed') {
    game.leftoverRecipient = playerId; // Mark player to receive pool leftovers at the end
    player.draftedPieces.push(draftedItem);
  } 
  else if (draftedItem.type === 'time-reduction') {
    // Reduce opponent's clock by 20%
    if (game.clocks && game.clocks[opponentId]) {
      game.clocks[opponentId] *= 0.8;
    }
    player.draftedPieces.push(draftedItem);
  }
  else if (draftedItem.type === 'glutton') {
    // Flag to allow player to capture own pieces during the game
    game.players[playerId].canSelfCapture = true;
    player.draftedPieces.push(draftedItem);
  } 
  else if (draftedItem.type === 'queen') {
    // 1. Both players get a queen added to their pool
    player.draftedPieces.push(draftedItem);
    if (game.players[opponentId]) {
      game.players[opponentId].draftedPieces.push({ ...draftedItem, id: `${draftedItem.id}_copy` });
    }
    // 2. Remove any other queen from the draft pool if it exists
    const otherQueenIndex = game.draftPool.findIndex(item => item.type === 'queen');
    if (otherQueenIndex !== -1) {
      game.draftPool.splice(otherQueenIndex, 1);
    }
  }
  else {
    // Standard pieces or other items
    player.draftedPieces.push(draftedItem);
  }

  // --- DRAFT END CONDITION ---
  if (game.draftPool.length <= 4) {
    if (game.leftoverRecipient && game.players[game.leftoverRecipient]) {
      // Dump all remaining items straight into the 'Greed' recipient's inventory
      const leftovers = game.draftPool.splice(0, game.draftPool.length);
      game.players[game.leftoverRecipient].draftedPieces.push(...leftovers);
      const leftoverQueens = leftovers.filter(piece => piece && piece.type === 'queen');
      if (leftoverQueens.length > 0) {
        const opponentId2 = getOpponentId(game, game.leftoverRecipient);
        if (opponentId2 && game.players[opponentId2]) {
          const clonedQueens = leftoverQueens.map(queen => ({
            ...queen,
            id: `${queen.id}_copy`
          }));
          game.players[opponentId2].draftedPieces.push(...clonedQueens);
        }
      }
    
    }

    game.phase = 'placement';
    // Initialize board with base Kings and Pawns so players can see and advance them!
    game.board = new Array(64).fill(null);
    game.board[4] = { type: 'king', color: 'white', hasMoved: false };
    for (let i = 8; i <= 15; i++) {
      game.board[i] = { type: 'pawn', color: 'white', hasMoved: false };
    }
    game.board[60] = { type: 'king', color: 'black', hasMoved: false };
    for (let i = 48; i <= 55; i++) {
      game.board[i] = { type: 'pawn', color: 'black', hasMoved: false };
    }
    game.draftTurn = null;
    game.placementExpiresAt = Date.now() + 60000; // 60 seconds limit

    // Clear staged items across all players & reset readiness
    Object.keys(game.players).forEach(id => {
      if (game.players[id]) {
        game.players[id].stagedItemId = null;
        game.players[id].isPlacementReady = false;
      }
    });

    if (typeof startPlacementTimer === 'function') {
      startPlacementTimer(roomId, io);
    }
  } else {
    // Switch turn and restart draft timer for opponent
    game.draftTurn = opponentId;
    game.draftExpiresAt = Date.now() + DRAFT_TIME_LIMIT;
    if (typeof startDraftTimer === 'function') {
      startDraftTimer(roomId, io);
    }
  }

  // Save state to Redis and broadcast update
  await saveGameToRedis(roomId, game);
  if (io) {
    io.to(roomId).emit('update-state', game);
  }

  return { game };
}


async function handleAutoPick(roomId, playerId) {
  let game = await getGameFromRedis(roomId);
  if (!game) return { error: 'Game not found.' };

  // Verify it's actually this player's turn to draft
  if (game.draftTurn !== playerId) {
    return { error: 'Not your turn to draft.' };
  }

  const player = game.players[playerId];
  if (!player) return { error: 'Player not found.' };

  // If the player staged an item, keep it. If not, auto-select the first item in the draft pool.
  if (!player.stagedItemId && game.draftPool.length > 0) {
    player.stagedItemId = game.draftPool[0].id;
  }

  // If still no item can be staged (e.g. pool is empty), return an error
  if (!player.stagedItemId) {
    return { error: 'No items available to auto-pick.' };
  }

  // Reuse your existing confirm-pick logic to process the item and advance the turn/phase
  return await handleConfirmPick(roomId, playerId);
}

async function handleDraftPick(roomId, playerId, itemId, io) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };
  let game = JSON.parse(rawGame);

  if (game.phase !== 'drafting' || game.draftTurn !== playerId) {
    return { error: "Not your turn to draft!" };
  }

  // Clear any active draft timer since the player manually acted
  clearRoomTimer(roomId);

  // 1. FIND THE ITEM INDEX USING itemId
  const itemIndex = game.draftPool.findIndex(item => item.id === itemId);
  if (itemIndex === -1) {
    return { error: "Item not available in draft." };
  }

  const draftedItem = game.draftPool.splice(itemIndex, 1)[0];

  // Clear this item from the player's staged state if it was what they had staged
  if (game.players[playerId].stagedItemId === itemId) {
    game.players[playerId].stagedItemId = null;
  }

  // 2. Check if they drafted the "Greed" special item
  if (draftedItem.type === 'greed') {
    game.leftoverRecipient = playerId; // Mark this player to receive the pool end-game
  } 
  else if (draftedItem.type === 'time-reduction') {
    //reduce opponents clock by 20%
    const opponentId = getOpponentId(game, playerId);
    game.clocks[opponentId] *= 0.8;
  }
  else if (draftedItem.type === 'glutton') {
    //flag to allow player to capture own pieces during the game
    game.players[playerId].canSelfCapture = true;
  } else if (draftedItem.type === 'queen') {
    //both players get a queen added to their pool.
    const opponentId = getOpponentId(game, playerId);
    game.players[playerId].draftedPieces.push(draftedItem);
    game.players[opponentId].draftedPieces.push({ ...draftedItem });
    //remove other queen from the pool if it exists
    const otherQueenIndex = game.draftPool.findIndex(item => item.type === 'queen');
    if (otherQueenIndex !== -1) {
      game.draftPool.splice(otherQueenIndex, 1);
    }
  }
  else {
    game.players[playerId].draftedPieces.push(draftedItem);
  }

  // 3. Check if the draft is about to end (e.g., pool is empty)
  if (game.draftPool.length <= 4) { 
    if (game.leftoverRecipient) {
      // Dump all remaining items straight into that player's inventory!
      const leftovers = game.draftPool.splice(0, game.draftPool.length);
      game.players[game.leftoverRecipient].draftedPieces.push(...leftovers);
    }
    game.phase = 'placement';
    // Initialize board with base Kings and Pawns so players can see and advance them!
    game.board = new Array(64).fill(null);
    game.board[4] = { type: 'king', color: 'white', hasMoved: false };
    for (let i = 8; i <= 15; i++) {
      game.board[i] = { type: 'pawn', color: 'white', hasMoved: false };
    }
    game.board[60] = { type: 'king', color: 'black', hasMoved: false };
    for (let i = 48; i <= 55; i++) {
      game.board[i] = { type: 'pawn', color: 'black', hasMoved: false };
    }
    game.placementExpiresAt = Date.now() + 62000; // 62 seconds limit
    
    // Reset readiness flags for placement phase
    Object.keys(game.players).forEach(id => {
      game.players[id].isPlacementReady = false;
    });
    clearRoomTimer(roomId);
    startPlacementTimer(roomId, io);
  } else {
    // Switch turn and restart the 45s timer for the opponent
    game.draftTurn = getOpponentId(game, playerId);
    startDraftTimer(roomId, io);
  }

  // Save state to Redis and broadcast update
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  io.to(roomId).emit('update-state', game);
  
  return { game };
  
  /*let game = await getGameFromRedis(roomId);
  // ... validation checks ...

  const draftedItem = game.draftPool.splice(itemIndex, 1)[0];

  // 1. Check if they drafted the "Greed" special item
  if (draftedItem.type === 'greed') {
    game.leftoverRecipient = playerId; // Mark this player to receive the pool end-game
  } else if (draftedItem.type === 'time-reduction') {
        //reduce opponents clock by 20%
    const opponentId = getOpponentId(game, playerId);
    game.clocks[opponentId] *= 0.8;
  }else if (draftedItem.type === 'glutton') {
    //flag to allow player to capture own pieces during the game
    game.players[playerId].canSelfCapture = true;
  }
  else {
    game.players[playerId].draftedPieces.push(draftedItem);
  }


  // 2. Check if the draft is about to end (e.g., exactly 4 items left, or pool is empty)
  if (game.draftPool.length === 4) { // Or whatever your threshold is
    if (game.leftoverRecipient) {
      // Dump all remaining items straight into that player's inventory!
      const leftovers = game.draftPool.splice(0, game.draftPool.length);
      game.players[game.leftoverRecipient].draftedPieces.push(...leftovers);
    }
    game.phase = 'placement';
    game.placementExpiresAt = Date.now() + 60000; // 60 seconds limit
    game.players[player1Id].isPlacementReady = false;
    game.players[player2Id].isPlacementReady = false;
  } else {
    game.draftTurn = getOpponentId(game, playerId);
  }

  await saveGameToRedis(roomId, game);
  io.to(roomId).emit('update-state', game);*/
}

async function handlePlacementAction(roomId, playerId, actionData, io) {
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };
  let game = JSON.parse(rawGame);

  if (game.phase !== 'placement') {
    return { error: 'Not in placement phase' };
  }

  const player = game.players[playerId];
  const color = player.color; // 'white' or 'black'

  if (actionData.type === 'place-red-x') {
    const { itemId, squareIndex } = actionData;

    // 1. INVENTORY CHECK: Verify the player actually drafted this Red X and hasn't placed it yet
    const itemIndex = player.draftedPieces.findIndex(item => item.id === itemId && item.type === 'red-x');
    if (itemIndex === -1) {
      return { error: 'Red X card not found in player inventory.' };
    }

    // 2. OCCUPANCY CHECK: Is the square empty?
    if (game.board[squareIndex] !== null) {
      return { error: 'Square is already occupied!' };
    }

    // 3. TERRITORY CHECK: Restrict Red X to the player's own half of the board
    // Assuming a 0-63 board where White is rows 0-3 (squares 0-31) and Black is rows 4-7 (squares 32-63)
    /*const isWhiteSide = squareIndex >= 0 && squareIndex <= 31;
    const isBlackSide = squareIndex >= 32 && squareIndex <= 63;

    if (color === 'white' && !isWhiteSide) {
      return { error: 'You can only place Red X obstacles on your own half of the board!' };
    }
    if (color === 'black' && !isBlackSide) {
      return { error: 'You can only place Red X obstacles on your own half of the board!' };
    }
    */
    const isInRange = (squareIndex >= 16 && squareIndex <= 23) || (squareIndex >= 40 && squareIndex <= 47);

    // If you want to explicitly check if it's NOT in the allowed zone:
    if (!isInRange) {
        return { error: 'Red X must be placed on the designated area.' };
    }

    // --- ALL CHECKS PASSED: EXECUTE PLACEMENT ---

    // Remove the Red X card from their inventory so it can't be placed twice
    player.draftedPieces.splice(itemIndex, 1);

    // Place the indestructible obstacle onto the board
    game.board[squareIndex] = { type: 'red-x', color: 'neutral' };
  }

  // Save updated state back to Redis
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);
  return { game };
}

async function handleLockInPlacement(roomId, playerId, proposedPlacementData, io) {
  console.log('Lock-in request received:', roomId, playerId);
  console.log("Received proposed placement data for player:", playerId, proposedPlacementData);
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return { error: 'Game not found' };
  let game = JSON.parse(rawGame);

  if (game.phase !== 'placement') {
    return { error: 'Not in placement phase' };
  }

  const player = game.players[playerId];
  const { redXPlacements, pawnAdvances, standardPieces } = proposedPlacementData;

  // Initialize scratchboard with base pieces or existing game board
  let scratchBoard = new Array(64).fill(null);
  if (player.color === 'white') {
    scratchBoard[4] = { type: 'king', color: 'white', hasMoved: false };
    for (let i = 8; i <= 15; i++) {
      scratchBoard[i] = { type: 'pawn', color: 'white', hasMoved: false };
    }
  } else if (player.color === 'black') {
    scratchBoard[60] = { type: 'king', color: 'black', hasMoved: false };
    for (let i = 48; i <= 55; i++) {
      scratchBoard[i] = { type: 'pawn', color: 'black', hasMoved: false };
    }
  }
  let remainingInventory = [...(player.draftedPieces || [])];
  const populatedSquares = new Set();
  
 // --- TIER 1: PROCESS RED X OBSTACLES ---
  if (Array.isArray(redXPlacements)) {
    for (const placement of redXPlacements) {
      const { itemId, squareIndex } = placement;
      const itemIdx = remainingInventory.findIndex(i => i.id === itemId && i.type === 'red-x');
      if (itemIdx === -1) {
        console.error("VALIDATION FAILED: Missing Red X item", itemId);
        return { error: 'Invalid or missing Red X item.' };
      }

      const isMiddleRows = squareIndex >= 24 && squareIndex <= 39;
      const isEdgeExtra = [16, 23, 40, 47].includes(squareIndex);
      if (!isMiddleRows && !isEdgeExtra) {
        console.error("VALIDATION FAILED: Red X out of legal rows", squareIndex);
        return { error: 'Red X placed outside legal rows.' };
      }

      if (scratchBoard[squareIndex] !== null) {
        console.error("VALIDATION FAILED: Red X square occupied", squareIndex);
        return { error: `Square ${squareIndex} is occupied.` };
      }

      scratchBoard[squareIndex] = { type: 'red-x', color: 'neutral' };
      populatedSquares.add(squareIndex);
      remainingInventory.splice(itemIdx, 1);
    }
  }

  // --- TIER 2: PROCESS PAWN ADVANCES (1 Token = 1 Square) ---
  const movedFromSquares = new Set();
  
  if (Array.isArray(pawnAdvances)) {
    for (const advance of pawnAdvances) {
      const { itemId, fromSquare, toSquare } = advance;
      const itemIdx = remainingInventory.findIndex(i => i.id === itemId && i.type === 'pawn-move');
      if (itemIdx === -1) return { error: 'Invalid or missing Pawn Move token.' };

      // Prevent assigning more than one token to the same pawn
      if (movedFromSquares.has(fromSquare)) {
        return { error: 'Each pawn can only use one move token.' };
      }

      const piece = scratchBoard[fromSquare];
      if (!piece || piece.type !== 'pawn' || piece.color !== player.color) {
        return { error: 'Invalid pawn selected for advance.' };
      }

      const fromRow = Math.floor(fromSquare / 8);
      const toRow = Math.floor(toSquare / 8);
      const distance = Math.abs(toRow - fromRow);

      // Enforce strict 1-square movement limit
      if (distance !== 1) {
        return { error: 'Pawns can only advance 1 square.' };
      }

      if (scratchBoard[toSquare] !== null) {
        return { error: 'Target square is occupied.' };
      }

      // Apply the 1-square advance
      scratchBoard[toSquare] = { ...piece, advanceCount: (piece.advanceCount || 0) + 1 };
      scratchBoard[fromSquare] = null;
      
      movedFromSquares.add(fromSquare);
      populatedSquares.add(toSquare);
      remainingInventory.splice(itemIdx, 1);
    }
  }
  // --- TIER 3: PROCESS STANDARD PIECES ---
  if (Array.isArray(standardPieces)) {
    for (const placement of standardPieces) {
      const { itemId } = placement;
      const itemIdx = remainingInventory.findIndex(i => i.id === itemId);
      if (itemIdx === -1) {
        console.error("VALIDATION FAILED: Standard piece not in inventory", itemId);
        return { error: 'Drafted piece not found in inventory.' };
      }

      const item = remainingInventory[itemIdx];
      if (!item.square || typeof item.square[player.color] !== 'number') {
        console.error("VALIDATION FAILED: Missing square definition for piece", item);
        return { error: 'Item does not have a valid designated square.' };
      }

      const squareIndex = item.square[player.color];
      if (populatedSquares.has(squareIndex) || scratchBoard[squareIndex] !== null) {
        console.error("VALIDATION FAILED: Standard piece target square occupied", squareIndex);
        return { error: `Square ${squareIndex} is already occupied.` };
      }

      scratchBoard[squareIndex] = { type: item.type, color: player.color, hasMoved: false };
      populatedSquares.add(squareIndex);
      remainingInventory.splice(itemIdx, 1);
    }
  }
  // --- COMMIT PLAYER STATE ---
  player.boardSnapshot = scratchBoard;
  player.draftedPieces = remainingInventory;
  player.isPlacementReady = true;

  // Save changes
  console.log("Successfully saved boardSnapshot for player:", playerId, scratchBoard);
  game.lastMoveTimestamp = Date.now();
  await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

  // Broadcast immediate readiness update
  const socketIo = io || ioInstance;
  if (socketIo && typeof socketIo.to === 'function') {
    socketIo.to(roomId).emit('update-state', game);
  }

  // Safely evaluate if both are ready now
  await checkAndStartGame(roomId, socketIo);

  console.log('Post-check game state for room:', roomId);
  return { success: true };
  // --- COMMIT PLAYER STATE ---

}


/*
function startPlacementTimer(roomId, io) {
  const socketIo = io || ioInstance;
  const PLACEMENT_TIME_LIMIT = 62000;

  setTimeout(async () => {
    let rawGame = await redis.get(`game:${roomId}`);
    if (!rawGame) return;
    let game = JSON.parse(rawGame);

    if (game.phase !== 'placement') return;



    
    // Force all players to ready
    Object.keys(game.players).forEach(id => {
      game.players[id].isPlacementReady = true;
    });
  
 
    game.phase = 'playing';
    game.turn = 'white';
    //game.chessClock = { white: 300000, black: 300000, lastMoveTimestamp: Date.now() };

    // Build final board state
    game.board = buildFinalBoard(game);
    game.lastMoveTimestamp = Date.now();
    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

    if (socketIo && typeof socketIo.to === 'function') {
      socketIo.to(roomId).emit('update-state', game);
    }
  }, PLACEMENT_TIME_LIMIT);
}
*/
function startPlacementTimer(roomId, io) {
  const socketIo = io || ioInstance;
  const PLACEMENT_TIME_LIMIT = 62000;

  setTimeout(async () => {
    let rawGame = await redis.get(`game:${roomId}`);
    if (!rawGame) return;
    let game = JSON.parse(rawGame);

    if (game.phase !== 'placement') return;

    // Check if both players are already ready (locked in manually or via auto-submit)
    const allReady = Object.values(game.players).every(p => p.isPlacementReady);

    if (!allReady) {
      // Only force-ready and auto-deploy pieces for players who timed out completely
      Object.keys(game.players).forEach(id => {
        if (!game.players[id].isPlacementReady) {
          game.players[id].isPlacementReady = true;
          // Apply any missing default placement logic here for AFK players only
        }
      });

      game.phase = 'playing';
      game.turn = 'white';
      
      // Only build fallback board if pieces haven't been finalized yet
      if (!game.boardFinalized) {
        game.board = buildFinalBoard(game);
      }
      
      game.lastMoveTimestamp = Date.now();
      await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

      if (socketIo && typeof socketIo.to === 'function') {
        socketIo.to(roomId).emit('update-state', game);
      }
    }
  }, PLACEMENT_TIME_LIMIT);
}


function buildFinalBoard(game) {
  // 1. Start with the standard base layout for both players
  let finalBoard = new Array(64).fill(null);
  
  // White base pieces
  finalBoard[4] = { type: 'king', color: 'white', hasMoved: false };
  for (let i = 8; i <= 15; i++) {
    finalBoard[i] = { type: 'pawn', color: 'white', hasMoved: false };
  }
  
  // Black base pieces
  finalBoard[60] = { type: 'king', color: 'black', hasMoved: false };
  for (let i = 48; i <= 55; i++) {
    finalBoard[i] = { type: 'pawn', color: 'black', hasMoved: false };
  }

  // 2. Safely merge each player's custom snapshot
  Object.values(game.players).forEach(player => {
    if (Array.isArray(player.boardSnapshot)) {
      const basePawnRange = player.color === 'white' ? [8, 15] : [48, 55];
      
      player.boardSnapshot.forEach((squarePiece, idx) => {
        if (squarePiece !== null) {
          // Place active pieces, drafted items, or Red Xs
          finalBoard[idx] = squarePiece;
        } else {
          // If the snapshot has a `null`, only clear the square if it's 
          // one of *that player's* original base pawn slots (meaning their pawn moved away).
          // This prevents players from wiping out each other's halves of the board!
          if (idx >= basePawnRange[0] && idx <= basePawnRange[1]) {
            finalBoard[idx] = null;
          }
        }
      });
    }
  });

  return finalBoard;
}



async function checkAndStartGame(roomId, io) {
  // Fetch the absolute freshest state from Redis to prevent race conditions
  let rawGame = await redis.get(`game:${roomId}`);
  if (!rawGame) return;
  let game = JSON.parse(rawGame);

  if (game.phase !== 'placement') return;

  const playerIds = Object.keys(game.players);
  if (playerIds.length < 2) return; // Ensure we have both players

  const allReady = playerIds.every(id => game.players[id].isPlacementReady === true);

  if (allReady) {
    game.phase = 'playing';
    game.turn = 'white'; // White always moves first
    /*
    game.chessClock = { 
      white: 300000, 
      black: 300000, 
      lastMoveTimestamp: Date.now() 
    };
    */
    // Build the master board incorporating both players' placements
    game.board = buildFinalBoard(game);

    // Save atomic state to Redis
    await redis.set(`game:${roomId}`, JSON.stringify(game), 'EX', 7200);

    // Broadcast update to the entire room
    const socketIo = io || ioInstance;
    if (socketIo && typeof socketIo.to === 'function') {
      socketIo.to(roomId).emit('update-state', game);
      console.log(`[GameManager] Room ${roomId} successfully transitioned to 'playing' phase.`);
      startGameClockTicker(roomId,socketIo);
    }
  }
}


function executeMoveOnBoard(board, move, game) {
  const { from, to, promotionType } = move;
  const newBoard = [...board]; 
  const sourcePiece = newBoard[from];
  const targetPiece = newBoard[to];
  const playerColor = sourcePiece.color;
  // --- CHECK FOR CASTLING SWAP ---
  if (sourcePiece.type === 'king' && targetPiece && targetPiece.type === 'rook' && sourcePiece.color === targetPiece.color) {
    // Swap the King and Rook positions and mark both as having moved
    newBoard[to] = { ...sourcePiece, hasMoved: true };
    newBoard[from] = { ...targetPiece, hasMoved: true };
    return newBoard;
  }
  // Check if this move is an en passant capture
  const isEnPassant = sourcePiece.type === 'pawn' && to === game.enPassantSquare;
  console.log("Pre-check EP:", {
  pieceType: sourcePiece?.type,
  toSquare: to,
  targetEP: game?.enPassantSquare,
  match: to === game?.enPassantSquare
});
  if (isEnPassant) {
    console.log("En Passant Triggered!","from:",from,"to:",to,"game.enPassantSquare:",game.enPassantSquare);
    // For white capturing upwards, the captured black pawn is directly below the target square (to - 8)
    // For black capturing downwards, the captured white pawn is directly above the target square (to + 8)
    const capturedPawnIndex = playerColor === 'white' ? to - 8 : to + 8;
    console.log("Clearing enemy pawn at index:", capturedPawnIndex);
    newBoard[capturedPawnIndex] = null;
  }
 // 2. Check for Pawn Promotion
  const targetRow = Math.floor(to / 8);
  const promotionRow = sourcePiece.color === 'white' ? 7 : 0;
  const isPromotion = sourcePiece.type === 'pawn' && targetRow === promotionRow;
  console.log("is it a promotion?", isPromotion);
  if (isPromotion) {
    console.log("chosen promotion type:", promotionType);
    const chosenType = promotionType || 'queen';
    newBoard[to] = { 
      type: chosenType, 
      color: sourcePiece.color, 
      hasMoved: true 
    };
    newBoard[from] = null;
    return newBoard;
  }
  // --- STANDARD MOVE OR CAPTURE ---
  // Move the piece and flag it as having moved (disabling future castling for it)
  newBoard[to] = { ...sourcePiece, hasMoved: true };
  newBoard[from] = null;

  return newBoard;
}





module.exports = {
  handleJoinRoom,
  checkAndStartGame,
  handleSetPremove,
  processMove,
  handleDraftPick,
  makeDraftPool,
  handleCoinFlipChoice,
  handleStagePick,
  handlePlacementAction,
  handleLockInPlacement,
  startPlacementTimer,
  handleConfirmPick,
  handleAutoPick,
  setSocketInstance,
  redis,
  clearAllClockTickers,
};
