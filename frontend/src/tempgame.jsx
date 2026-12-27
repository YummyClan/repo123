import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import DraftScreen from './DraftScreen';
import CoinFlipModal from './CoinFlipModal';
import PlacementScreen from './PlacementScreen';

const SOCKET_URL = 'http://localhost:3000';

// Unicode symbol lookup for active gameplay pieces
const PIECE_SYMBOLS = {
  white: { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
  black: { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' }
};

export default function ChessGame({ roomId = 'room-123' , onLeaveRoom }) {
  const [socket, setSocket] = useState(null);
  const [gameState, setGameState] = useState(null);
  const [playerId, setPlayerId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [pendingPromotion, setPendingPromotion] = useState(null); // stores { from, to }
  const [showPromotionModal, setShowPromotionModal] = useState(false);
  const [gameOverInfo, setGameOverInfo] = useState(null); 
  const [localClocks, setLocalClocks] = useState({ white: 300, black: 300 });
  const [showResignModal, setShowResignModal] = useState(false);
  // Add state to track pending network requests
  const [isSubmitting, setIsSubmitting] = useState(false);


    // 1. Determine player IDs for each color from the game state
  const whitePlayerId = Object.keys(gameState?.players || {}).find(
    id => gameState.players[id].color === 'white'
  );
  const blackPlayerId = Object.keys(gameState?.players || {}).find(
    id => gameState.players[id].color === 'black'
  );

  // 2. Map color to the correct ID lookup
  const myPlayerId = playerId; // Your stored local player ID
  const opponentPlayerId = myPlayerId === whitePlayerId ? blackPlayerId : whitePlayerId;

  const myTime = localClocks[myPlayerId] ?? 300;
  const opponentTime = localClocks[opponentPlayerId] ?? 300;
  
  useEffect(() => {
    //console.log("Received clocks from server:", gameState?.clocks);
    if (gameState?.clocks) {
      setLocalClocks(gameState.clocks);
    }
  }, [gameState?.clocks]);

  // Convert milliseconds to readable M:SS format
const formatClockTime = (totalMilliseconds) => {
  if (totalMilliseconds <= 0) return "0:00.0";
  
  const totalSeconds = totalMilliseconds / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;

  if (totalSeconds < 10) {
    return `${mins}:${secs < 10 ? '0' : ''}${secs.toFixed(1)}`;
  }

  const wholeSecs = Math.floor(secs);
  return `${mins}:${wholeSecs < 10 ? '0' : ''}${wholeSecs}`;
};
  /*
  const formatClockTime = (totalSeconds) => {
    if (totalSeconds <= 0) return "0:00.0";
    
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;

    // When under 10 seconds, show decimals (e.g., "07.4")
    if (totalSeconds < 10) {
      return `${mins}:${secs < 10 ? '0' : ''}${secs.toFixed(1)}`;
    }

    // Standard M:SS format for normal time
    const wholeSecs = Math.floor(secs);
    return `${mins}:${wholeSecs < 10 ? '0' : ''}${wholeSecs}`;
  };

  */
  /*
  // Real-time local countdown tick (runs whenever it's not game-over)
  useEffect(() => {
    if (!gameState || gameState.phase === 'game-over' || !gameState.turn) return;

    const interval = setInterval(() => {
      const activeColor = gameState.turn; // 'white' or 'black'
      // Find the player ID whose color matches the current turn
      const activePlayerId = Object.keys(gameState?.players || {}).find(
        id => gameState.players[id].color === activeColor
      );
      setLocalClocks(prev => {
        const currentTime = prev[activePlayerId];
        if (currentTime === undefined || currentTime <= 0) return prev;
        
        return {
          ...prev,
          [activePlayerId]: Math.max(0, currentTime - 0.1)
        };
      });
    }, 100);

    return () => clearInterval(interval);
  }, [gameState?.phase, gameState?.turn]);
  */
  // Smooth local countdown interval (runs every 100ms when playing and not game over)
  
  useEffect(() => {
    if (!gameState || gameState.phase !== 'playing' || gameState.phase === 'game-over' || !gameState.turn) return;

    const interval = setInterval(() => {
      const activeColor = gameState.turn; // 'white' or 'black'
      const activePlayerId = Object.keys(gameState?.players || {}).find(
        id => gameState.players[id].color === activeColor
      );

      if (!activePlayerId) return;

      setLocalClocks(prev => {
        const currentMs = prev[activePlayerId];
        if (currentMs === undefined || currentMs <= 0) return prev;

        // Decrement by 100ms locally for smooth visual countdown
        return {
          ...prev,
          [activePlayerId]: Math.max(0, currentMs - 100)
        };
      });
    }, 100);

    return () => clearInterval(interval);
  }, [gameState?.phase, gameState?.turn]);
  useEffect(() => {
    // 1. Retrieve or generate player ID
    let storedId = localStorage.getItem('chess_player_id');
    if (!storedId) {
      storedId = crypto.randomUUID();
      localStorage.setItem('chess_player_id', storedId);
    }
    setPlayerId(storedId);

    // 2. Initialize socket connection
    const newSocket = io(SOCKET_URL);
    setSocket(newSocket);
    const storedToken = localStorage.getItem(`chess_session_${roomId}`);
    // 3. Socket event listeners
    newSocket.on('connect', () => {
      newSocket.emit('join-room', { roomId, playerId: storedId, secretToken: storedToken });
    });
    newSocket.on('session-assigned', ({ secretToken }) => {
      localStorage.setItem(`chess_session_${roomId}`, secretToken);
    });
    // Matches server.js emission: io.to(roomId).emit('update-state', game)
// Matches server.js emission: io.to(roomId).emit('update-state', game)
newSocket.on('update-state', (state) => {
      setGameState(state);
      setErrorMsg('');
      setIsSubmitting(false); // Clear lock on state refresh
      // Catch game over directly from state updates (including background ticker)
      if (state.phase === 'game-over') {
        setGameOverInfo({
          winner: state.winner, // 'white', 'black', or 'draw'/'null'
          reason: state.reason || state.lossReason ||state.endReason || 'timeout'
        });
      }
    });

    newSocket.on('game-over', ({ winner, reason }) => {
      setGameOverInfo({ winner, reason });
    });
    // Matches server.js emission: socket.emit('error-msg', msg)
    newSocket.on('error-msg', (msg) => {
      setErrorMsg(msg);
    });
    newSocket.on('game-over', ({ winner, reason }) => {
      setGameOverInfo({ winner, reason });
    });
    // 4. Cleanup on unmount or roomId change
    return () => {
      newSocket.off('connect');
      newSocket.off('update-state');
      newSocket.off('error-msg');
      newSocket.off('game-over');
      newSocket.disconnect();
    };
  }, [roomId]);

  if (!gameState) {
    return (
      <div className="flex justify-center items-center h-screen bg-gray-900 text-white">
        <p className="text-xl animate-pulse">Connecting to game room...</p>
      </div>
    );
  }

// --- PHASE 1: COIN FLIP ---
  if (gameState.phase === 'coin-flip') {
    return (
      <div className="relative flex flex-col items-center justify-center min-h-screen bg-gray-900 text-white p-6">
        <h1 className="text-3xl font-extrabold tracking-tight mb-2">Custom Chess Variant</h1>
        <p className="text-xs text-slate-400 mb-6">Determining draft order...</p>

        {/* Inline control panel that doesn't block board inspection */}
        <CoinFlipModal game={gameState} socket={socket} roomId={roomId} playerId={playerId} />

        {/* Underlying board/draft layout fully visible below */}
        <div className="opacity-80 mt-4 pointer-events-none">
          <DraftScreen game={gameState} socket={socket} roomId={roomId} playerId={playerId} />
        </div>
      </div>
    );
  }

  // --- PHASE 2: DRAFTING ---
  if (gameState.phase === 'drafting') {
    return <DraftScreen game={gameState} socket={socket} roomId={roomId} playerId={playerId} />;
  }

  // --- PHASE 3: PLACEMENT ---
  if (gameState.phase === 'placement') {
    const myPlayer = gameState.players[playerId];

    // If this player locked in but the phase hasn't flipped to 'playing' yet, show waiting banner
    if (myPlayer?.isPlacementReady) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-slate-950 text-slate-100 p-6 text-center">
          <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-2xl max-w-md w-full">
            <h2 className="text-2xl font-black mb-2 text-emerald-400">🔒 Deployment Locked In!</h2>
            <p className="text-sm text-slate-400 mb-6">
              Your placements are saved. Waiting for your opponent to lock in their deployment...
            </p>
            <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
          </div>
        </div>
      );
    }

    return <PlacementScreen game={gameState} socket={socket} roomId={roomId} playerId={playerId} />;
  }

// --- PHASE 4: PLAYING (Active Chess Game) ---
  const myColor = gameState.players[playerId]?.color || 'white';
  const isGameOver = gameState.phase === 'game-over' || gameState.winner;
  const isMyTurn = !isGameOver && (gameState.turn === playerId || gameState.turn === myColor);

  // Perspective-aware board square indices generator
  const displaySquareIndices = [];
  if (myColor === 'white') {
    for (let r = 7; r >= 0; r--) {
      for (let c = 0; c < 8; c++) displaySquareIndices.push(r * 8 + c);
    }
  } else {
    for (let r = 0; r <= 7; r++) {
      for (let c = 7; c >= 0; c--) displaySquareIndices.push(r * 8 + c);
    }
  }
  // Check if you have an active premove registered on the game state
  const myPremove = gameState?.premoves?.[playerId];
  const handleSquareClick = (squareIndex) => {
    if (!gameState || !socket || isSubmitting) return;

// --- PREMOVE HANDLING (When it's NOT your turn) ---
    if (!isMyTurn) {
      if (gameState.phase !== 'playing') return;
      console.log("Current playerId:", playerId);
      console.log("Current premoves object from server:", gameState?.premoves);
      console.log("Resolved myPremove:", gameState?.premoves?.[playerId]);
      // If you already have a premove set, clicking can act as an undo/cancel
      if (myPremove) {
        socket.emit('set-premove', { roomId, move: null });
        setSelectedSquare(null);
        setErrorMsg('');
        return;
      }

      if (selectedSquare === null) {
        const piece = gameState.board?.[squareIndex];
        if (!piece || piece.color !== myColor) {
          setErrorMsg("You can only select your own pieces for a premove!");
          return;
        }
        setSelectedSquare(squareIndex);
        setErrorMsg('');
      } else {
        // Submit the premove to the server
        const move = { from: selectedSquare, to: squareIndex };
        socket.emit('set-premove', { roomId, move });
        setSelectedSquare(null);
        setErrorMsg('');
      }
      return;
    }

    if (selectedSquare === null) {
      // Only select if there is a piece belonging to you
      const piece = gameState.board?.[squareIndex];
      if (!piece || piece.color !== myColor) {
        setErrorMsg("You can only select your own pieces!");
        return;
      }
      setSelectedSquare(squareIndex);
      setErrorMsg('');
    } else {
      const sourcePiece = gameState.board?.[selectedSquare];
      const targetRow = Math.floor(squareIndex / 8);
      const promotionRow = myColor === 'white' ? 7 : 0;

      // Check if this is a pawn promotion move
      const isPromotion = sourcePiece?.type === 'pawn' && targetRow === promotionRow;

      if (isPromotion) {
        // Pause and stage the move, then open the modal
        setPendingPromotion({ from: selectedSquare, to: squareIndex });
        setShowPromotionModal(true);
        setSelectedSquare(null);
        return; // Do NOT emit to socket yet!
      }
      socket.emit('make-move', {
        roomId,
        playerId,
        from: selectedSquare, 
        to: squareIndex,
        sourcePiece: gameState.board[selectedSquare],
      });
      setSelectedSquare(null);
    }
  };
  const handlePromotionChoice = (promotionPiece) => {
    if (!pendingPromotion) return;
    console.log(`Promoting pawn from ${pendingPromotion.from} to ${pendingPromotion.to} as ${promotionPiece}`);
    socket.emit('make-move', {
      roomId,
      playerId,
      from: pendingPromotion.from,
      to: pendingPromotion.to,
      sourcePiece: gameState.board?.[pendingPromotion.from],
      promotionType: promotionPiece, // e.g. 'queen', 'rook', 'bishop', 'knight'
    });

    // Clean up modal state
    setPendingPromotion(null);
    setShowPromotionModal(false);
  };

// Evaluate game outcome conditions against player color ('white' or 'black')
  const isDraw = gameOverInfo?.winner === 'draw' || gameOverInfo?.winner === null;
  const isUserWinner = !isDraw && gameOverInfo?.winner === myColor;


const handleResign = () => {
  setShowResignModal(true); // Open custom modal instead of window.confirm
};

const confirmResign = () => {
  setShowResignModal(false);
  socket?.emit('resign', { roomId, playerId });
};

const handleOfferDraw = () => {
  socket?.emit('offer-draw', { roomId, playerId });
};

const handleRespondDraw = (accept) => {
  socket?.emit('respond-draw', { roomId, playerId, accept });
};

// Reset handler to close banner & clear room state
const handleReturnHome = () => {
  if (socket) {
    socket.disconnect();
  }
  //setGameOverInfo(null);
  //setGameState(null);
  //setSelectedSquare(null);
  if(onLeaveRoom){
    onLeaveRoom(); // Parent callback to return to Room ID input screen
  }
};

const pendingDrawOffer = gameState?.pendingDrawOffer;
const hasOfferedDraw = pendingDrawOffer === myColor;
const hasIncomingDrawOffer = pendingDrawOffer && pendingDrawOffer !== myColor;
const opponentColor = myColor === 'white' ? 'black' : 'white';
return (
    <div className="relative flex flex-col items-center justify-center min-h-screen bg-gray-900 text-white p-6">
      <div className="mb-4 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight">Custom Chess Variant</h1>
        <div className={`mt-2 px-4 py-1.5 rounded-full inline-block text-sm font-semibold ${
          isMyTurn ? 'bg-emerald-600 text-white shadow-lg' : 'bg-gray-800 text-gray-400 border border-gray-700'
        }`}>
          {isMyTurn ? "🟢 Your Turn" : "⏳ Opponent's Turn"}
        </div>
        {errorMsg && (
          <div className="mt-2 bg-red-950/80 border border-red-700 text-red-300 px-4 py-2 rounded text-sm">
            {errorMsg}
          </div>
        )}
      </div>

      {/* 1. Opponent Clock (Top of Board) */}
      <div className="w-full max-w-[480px] mb-2 px-1">
        <div className={`px-4 py-2 rounded-xl border flex items-center justify-between transition-all ${
          gameState?.turn === opponentPlayerId ? 'border-blue-500 bg-blue-950/40 shadow-lg shadow-blue-500/20' : 'border-slate-800 bg-slate-900'
        }`}>
          <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Opponent ({opponentPlayerId})</span>
          <span className={`text-xl font-mono font-bold ${
            (localClocks[opponentPlayerId] || 0) < 10 ? 'text-red-400 animate-pulse' : 'text-slate-100'
          }`}>
            {formatClockTime(localClocks[opponentPlayerId] || 300)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-8 grid-rows-8 w-[480px] h-[480px] border-4 border-slate-800 rounded-2xl overflow-hidden shadow-2xl bg-slate-950">
        {displaySquareIndices.map((index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const isEven = (row + col) % 2 !== 0;
          const isSelected = selectedSquare === index;
          
          // Check if this square is part of an active premove
          const isPremoveSquare = myPremove && (myPremove.from === index || myPremove.to === index);
          
          // Check if this square was part of the opponent's / last move
          const isLastMoveSquare = gameState?.lastMove && (gameState.lastMove.from === index || gameState.lastMove.to === index);

          const piece = gameState.board?.[index];

          return (
            <button
              key={index}
              onClick={() => handleSquareClick(index)}
              className={`relative w-full h-full flex flex-col items-center justify-center text-xs font-bold transition-all cursor-pointer ${
                isSelected 
                  ? 'bg-amber-500 text-slate-950 ring-2 ring-blue-400 z-10' 
                  : isPremoveSquare
                    ? 'bg-blue-600 text-white ring-2 ring-blue-300 z-10'
                    : isLastMoveSquare
                      ? 'bg-amber-500/40 text-slate-900' // Subtle orange/amber highlight for the last move
                      : isEven 
                        ? 'bg-amber-100 text-slate-900' 
                        : 'bg-emerald-900 text-amber-50'
              } hover:ring-2 hover:ring-blue-400`}
            >
              <span className="absolute top-0.5 left-1 text-[8px] opacity-40 font-mono pointer-events-none">
                {['a','b','c','d','e','f','g','h'][col]}{row + 1}
              </span>

              {piece ? (
                <div className="flex flex-col items-center justify-center">
                  {piece.type === 'red-x' ? (
                    <span className="text-xl">❌</span>
                  ) : (
                    <span className={`text-3xl ${piece.color === 'white' ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]' : 'text-amber-300 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]'}`}>
                      {PIECE_SYMBOLS[piece.color]?.[piece.type] || piece.type[0].toUpperCase()}
                    </span>
                  )}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
      {/* 2. Player Clock (Bottom of Board) */}
      <div className="w-full max-w-[480px] mt-2 px-1">
        <div className={`px-4 py-2 rounded-xl border flex items-center justify-between transition-all ${
          gameState?.turn === myPlayerId ? 'border-blue-500 bg-blue-950/40 shadow-lg shadow-blue-500/20' : 'border-slate-800 bg-slate-900'
        }`}>
          <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">You ({myPlayerId})</span>
          <span className={`text-xl font-mono font-bold ${
            (localClocks[myPlayerId] || 0) < 10 ? 'text-red-400 animate-pulse' : 'text-slate-100'
          }`}>
            {formatClockTime(localClocks[myPlayerId] || 300)}
          </span>
        </div>
      </div>
          
              {/* --- ACTION BUTTONS (Resign / Offer Draw) --- */}
      {!isGameOver && gameState?.phase === 'playing' && (
        <div className="flex items-center gap-3 mt-3">
          <button
            onClick={handleOfferDraw}
            disabled={Boolean(hasOfferedDraw)}
            className={`flex-1 py-2 px-4 rounded-xl font-semibold text-xs transition border ${
              hasOfferedDraw 
                ? 'bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200 active:scale-95'
            }`}
          >
            {hasOfferedDraw ? "Draw Offered..." : "🤝 Offer Draw"}
          </button>

          <button
            onClick={handleResign}
            className="flex-1 py-2 px-4 rounded-xl font-semibold text-xs bg-red-950/50 hover:bg-red-900/80 border border-red-800/80 text-red-300 transition active:scale-95"
          >
            🏳️ Resign
          </button>
        </div>
      )}


    {/* Compact Bottom Draw Offer Banner */}
{hasIncomingDrawOffer && !isGameOver && (
  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-slate-700 px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-4 z-40 backdrop-blur-md animate-fade-in">
    <span className="text-2xl">🤝</span>
    <div className="text-left">
      <p className="text-xs font-bold text-white">Draw Offered</p>
      <p className="text-[10px] text-slate-400">Your opponent offered a draw.</p>
    </div>
    <div className="flex gap-2 ml-2">
      <button
        onClick={() => handleRespondDraw(true)}
        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg transition"
      >
        Accept
      </button>
      <button
        onClick={() => handleRespondDraw(false)}
        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-lg border border-slate-700 transition"
      >
        Decline
      </button>
    </div>
  </div>
)}

      {/* Compact Promotion Choice Overlay */}
{showPromotionModal && (
  <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center z-50">
    <div className="bg-slate-900 border border-slate-700 p-4 rounded-xl shadow-2xl text-center max-w-xs w-full mx-4">
      <h3 className="text-sm font-bold text-white mb-1">Promote Pawn</h3>
      <p className="text-[10px] text-slate-400 mb-3">Choose replacement piece:</p>
      <div className="grid grid-cols-4 gap-2">
        {['queen', 'rook', 'bishop', 'knight'].map((pieceType) => (
          <button
            key={pieceType}
            onClick={() => handlePromotionChoice(pieceType)}
            className="p-2 bg-slate-800 hover:bg-emerald-600 text-white rounded-lg border border-slate-700 hover:border-emerald-500 transition-all font-semibold capitalize text-xs shadow flex flex-col items-center"
          >
            <span className="text-xl mb-1">{PIECE_SYMBOLS[myColor]?.[pieceType === 'queen' ? 'queen' : pieceType === 'rook' ? 'rook' : pieceType === 'bishop' ? 'bishop' : 'knight'] || pieceType[0].toUpperCase()}</span>
            <span className="text-[9px]">{pieceType}</span>
          </button>
        ))}
      </div>
    </div>
  </div>
)}
        {/* Custom Resign Confirmation Modal */}
  {showResignModal && (
    <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-700 p-6 rounded-2xl text-center max-w-sm w-full mx-4 shadow-2xl">
        <span className="text-4xl">🏳️</span>
        <h3 className="text-lg font-bold text-white mt-2">Resign Game?</h3>
        <p className="text-xs text-slate-400 mt-1 mb-6">Are you sure you want to resign and forfeit the match?</p>
        <div className="flex gap-3">
          <button
            onClick={confirmResign}
            className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl transition shadow"
          >
            Yes, Resign
          </button>
          <button
            onClick={() => setShowResignModal(false)}
            className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl border border-slate-700 transition"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )}
      {/* Game Over Modal Banner */}
      {gameOverInfo && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 animate-fade-in backdrop-blur-sm">
          <div className="bg-gray-800 border border-gray-700 p-8 rounded-xl text-center max-w-md w-full shadow-2xl">
            {isDraw ? (
              <div className="mb-4">
                <span className="text-6xl">🤝</span>
                <h2 className="text-3xl font-extrabold text-yellow-400 mt-3">Draw</h2>
                <p className="text-gray-300 mt-2">
                  Game ended in a <span className="font-semibold text-white">{gameOverInfo.reason}</span>.
                </p>
              </div>
            ) : isUserWinner ? (
              <div className="mb-4">
                <span className="text-6xl">🏆</span>
                <h2 className="text-3xl font-extrabold text-green-400 mt-3">Victory!</h2>
                <p className="text-gray-300 mt-2">
                  You won by <span className="font-semibold text-white">{gameOverInfo.reason}</span>.
                </p>
              </div>
            ) : (
              <div className="mb-4">
                <span className="text-6xl">💀</span>
                <h2 className="text-3xl font-extrabold text-red-400 mt-3">Defeat</h2>
                <p className="text-gray-300 mt-2">
                  You lost by <span className="font-semibold text-white">{gameOverInfo.reason}</span>.
                </p>
              </div>
            )}

            <button
              onClick={handleReturnHome}
              className="mt-6 w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-lg transition-colors shadow-lg active:scale-95"
            >
              Return to Room Lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
}