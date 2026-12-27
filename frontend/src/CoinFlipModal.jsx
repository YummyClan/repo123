import React from 'react';

export default function CoinFlipModal({ game, socket, roomId, playerId }) {
  const myPlayer = game?.players?.[playerId];
  const myColor = myPlayer?.color; // 'white' or 'black'

  // Check if turn matches either your Player UUID OR your Color string
  const isMyTurn = 
    game?.turn === playerId || 
    game?.turn === myColor || 
    game?.coinFlipWinner === playerId ||
    game?.coinFlipWinner === myColor;

  const handleChoice = (choice) => {
    socket.emit('coin-flip-choice', { roomId, playerId,choice });
  };

  return (
    <div className="bg-slate-900 border border-slate-700 p-6 rounded-2xl shadow-2xl text-center max-w-sm w-full mx-auto my-4 z-40">
      <span className="text-4xl">🪙</span>
      <h3 className="text-lg font-bold text-white mt-2">Coin Flip</h3>
      
      {isMyTurn ? (
        <>
          <p className="text-xs text-slate-300 mt-1 mb-4">
            You won the flip! Choose who drafts first:
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => handleChoice('draft-first')}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition shadow active:scale-95"
            >
              Draft First
            </button>
            <button
              onClick={() => handleChoice('play-white')}
              className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl border border-slate-700 transition active:scale-95"
            >
              Play as White
            </button>
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400 mt-1 animate-pulse">
          Waiting for your opponent to make their coin flip choice...
        </p>
      )}
    </div>
  );
}

/*import React from 'react';

export default function CoinFlipModal({ game, socket, roomId, playerId }) {
  const isWinner = game.coinFlipWinner === playerId;

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-800 border border-slate-700 p-8 rounded-2xl shadow-2xl max-w-md w-full text-center">
        <h2 className="text-2xl font-bold text-white mb-2">Coin Flip Result!</h2>
        <p className="text-slate-300 mb-6">
          {isWinner 
            ? "🎉 You won the coin flip! Choose your advantage:" 
            : "⏳ Your opponent won the coin flip and is making their choice..."}
        </p>

        {isWinner && (
          <div className="flex gap-4 justify-center">
            <button
              onClick={() => socket.emit('coin-flip-choice', { roomId, playerId, choice: 'draft-first' })}
              className="bg-blue-600 hover:bg-blue-500 text-white font-semibold px-5 py-3 rounded-xl transition shadow-lg shadow-blue-600/30"
            >
              Draft First (Play Black)
            </button>
            <button
              onClick={() => socket.emit('coin-flip-choice', { roomId, playerId, choice: 'play-white' })}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-5 py-3 rounded-xl transition shadow-lg shadow-emerald-600/30"
            >
              Play White (Opponent Drafts First)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
*/