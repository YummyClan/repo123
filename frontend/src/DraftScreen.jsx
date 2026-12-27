import React from 'react';
import DraftTimer from './DraftTimer';

const FILES = ['A', 'B', 'C', 'D', 'E (Power-ups)', 'F', 'G', 'H'];

// Helper to check if a piece type is a powerup
function isPowerupType(type) {
  const powerupTypes = ['greed', 'red-x', 'pawn-move', 'glutton', 'time-reduction'];
  return powerupTypes.includes(type);
}

// Helper to determine the 0-7 column index using your item.square.white field
function getCardFileIndex(item) {
  if (isPowerupType(item.type)) {
    return 4; // E-file / Power-ups column
  }

  // Your correct backend field path
  const whiteIndex = item.square?.white;
  if (typeof whiteIndex !== 'number') return 0;

  return whiteIndex % 8;
}

export default function DraftScreen({ game, socket, roomId, playerId }) {
  const isMyTurn = game.draftTurn === playerId;
  const myPlayer = game.players[playerId];
  const stagedItemId = myPlayer?.stagedItemId;

  const handleItemClick = (item) => {
    if (!isMyTurn) return;
    socket.emit('stage-pick', { roomId, playerId, itemId: item.id });
  };

  const handleConfirmPick = () => {
    if (!isMyTurn || !stagedItemId) return;
    socket.emit('confirm-pick', { roomId, playerId });
  };

  // Initialize 8 empty columns (0 to 7)
  const columns = Array.from({ length: 8 }, () => []);

  // Distribute items into columns
  game.draftPool.forEach((item) => {
    const colIndex = getCardFileIndex(item);
    columns[colIndex].push(item);
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-start p-6 selection:bg-blue-500 selection:text-white">
      
      {/* Header Section */}
      <div className="flex flex-col items-center text-center mb-8">
        <h2 className="text-4xl font-black tracking-tight mb-2 bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
          {isMyTurn ? "🎯 Your Turn to Draft" : "⏳ Opponent is Drafting..."}
        </h2>
        <p className="text-slate-400 text-sm mb-4">
          Select a piece or power-up to stage, then confirm your pick before time expires.
        </p>
        <DraftTimer draftExpiresAt={game.draftExpiresAt} />
      </div>

      {/* Centered 8-Column Horizontal Grid Container */}
      <div className="w-full max-w-7xl mx-auto px-4 mb-10">
        <div className="grid grid-cols-8 gap-3 w-full">
          {columns.map((colItems, colIndex) => (
            <div 
              key={colIndex} 
              className={`flex flex-col gap-3 p-3 rounded-2xl border backdrop-blur-sm transition-all shadow-xl ${
                colIndex === 4 
                  ? 'bg-amber-950/20 border-amber-500/40 ring-1 ring-amber-500/20' 
                  : 'bg-slate-900/80 border-slate-800/80 shadow-slate-950/50'
              }`}
            >
              {/* Column Header */}
              <div className="text-center py-2 border-b border-slate-800 mb-1">
                <span className={`text-xs font-black tracking-widest uppercase ${
                  colIndex === 4 ? 'text-amber-400' : 'text-slate-400'
                }`}>
                  {FILES[colIndex]}
                </span>
              </div>

              {/* Cards Container */}
              <div className="flex flex-col gap-2.5 min-h-[320px]">
                {colItems.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center border border-dashed border-slate-800/60 rounded-xl text-slate-600 text-xs italic p-4 text-center">
                    No items
                  </div>
                ) : (
                  colItems.map((item) => {
                    const isStaged = stagedItemId === item.id;
                    const isPowerup = isPowerupType(item.type);

                    return (
                      <div
                        key={item.id}
                        onClick={() => handleItemClick(item)}
                        className={`group p-3.5 rounded-xl cursor-pointer transition-all duration-200 flex flex-col items-center justify-between text-center relative ${
                          isStaged
                            ? 'bg-blue-600 text-white border-2 border-blue-400 ring-4 ring-blue-500/30 scale-[1.02] shadow-lg shadow-blue-600/40'
                            : isPowerup
                            ? 'bg-amber-950/40 hover:bg-amber-900/50 border border-amber-700/50 text-amber-100 hover:scale-[1.02]'
                            : 'bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 text-slate-200 hover:scale-[1.02]'
                        }`}
                      >
                        {isStaged && (
                          <span className="absolute -top-2.5 bg-emerald-400 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full text-slate-950 shadow-md">
                            Staged
                          </span>
                        )}
                        <span className="font-bold text-sm tracking-wide capitalize mb-1">
                          {item.name || item.type}
                        </span>
                        <span className="text-[10px] opacity-70 tracking-tight font-mono">
                          {isPowerup ? 'Power-up' : `File ${FILES[colIndex]}`}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Action Footer */}
      {isMyTurn && (
        <div className="sticky bottom-6 z-20">
          <button
            onClick={handleConfirmPick}
            disabled={!stagedItemId}
            className={`px-12 py-4 rounded-2xl font-black text-lg tracking-wide transition-all duration-200 shadow-2xl ${
              stagedItemId
                ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-emerald-500/30 cursor-pointer scale-105 active:scale-95'
                : 'bg-slate-900 text-slate-600 border border-slate-800 cursor-not-allowed'
            }`}
          >
            Confirm Selection
          </button>
        </div>
      )}
    </div>
  );
}

/*import React from 'react';
import DraftTimer from './DraftTimer';

const FILES = ['A', 'B', 'C', 'D', 'E (Power-ups)', 'F', 'G', 'H'];

// Helper to check if a piece type is a powerup
function isPowerupType(type) {
  const powerupTypes = ['greed', 'red-x', 'pawn-move', 'glutton', 'time-reduction'];
  return powerupTypes.includes(type);
}

// Helper function to determine which 0-7 column an item belongs to
function getCardFileIndex(item) {
  // Power-ups go to column 4 (E-file / King's column)
  if (isPowerupType(item.type)) {
    return 4;
  }

  // Extract the white square index
  const whiteIndex = item.square?.white;
  
  if (typeof whiteIndex !== 'number') return 0;

  // Modulo 8 extracts the exact file column (0 = A-file, 7 = H-file)
  return whiteIndex % 8;
}

export default function DraftScreen({ game, socket, roomId, playerId }) {
  const isMyTurn = game.draftTurn === playerId;
  const myPlayer = game.players[playerId];
  const stagedItemId = myPlayer?.stagedItemId;

  const handleItemClick = (item) => {
    if (!isMyTurn) return;
    socket.emit('stage-pick', { roomId, playerId, itemId: item.id });
  };

  const handleConfirmPick = () => {
    if (!isMyTurn || !stagedItemId) return;
    socket.emit('confirm-pick', { roomId, playerId });
  };

  // 1. Initialize 8 empty columns (0 to 7)
  const columns = Array.from({ length: 8 }, () => []);

  // 2. Distribute draft pool items into their respective file columns
  game.draftPool.forEach((item) => {
    const colIndex = getCardFileIndex(item);
    columns[colIndex].push(item);
  });

  return (
    <div className="flex flex-col items-center p-6 bg-slate-950 text-white min-h-screen">
      {}
      <div className="flex flex-col items-center mb-6">
        <h2 className="text-3xl font-extrabold tracking-tight mb-1">
          {isMyTurn ? "🎯 Your Turn to Draft" : "⏳ Opponent is Drafting..."}
        </h2>
        <DraftTimer draftExpiresAt={game.draftExpiresAt} />
      </div>

      {}
      <div className="grid grid-cols-8 gap-3 max-w-7xl w-full mb-8">
        {columns.map((colItems, colIndex) => (
          <div 
            key={colIndex} 
            className={`flex flex-col gap-3 p-2 rounded-xl border transition-all ${
              colIndex === 4 
                ? 'bg-amber-950/20 border-amber-500/30 ring-1 ring-amber-500/20' 
                : 'bg-slate-900/60 border-slate-800'
            }`}
          >
            {}
            <div className="text-center py-1 border-b border-slate-700/50 mb-1">
              <span className={`text-xs font-bold uppercase tracking-wider ${
                colIndex === 4 ? 'text-amber-400' : 'text-slate-400'
              }`}>
                {FILES[colIndex]}
              </span>
            </div>

            {}
            {colItems.length === 0 ? (
              <div className="h-24 flex items-center justify-center border border-dashed border-slate-800 rounded-lg text-slate-600 text-xs italic">
                Empty
              </div>
            ) : (
              colItems.map((item) => {
                const isStaged = stagedItemId === item.id;
                const isPowerup = isPowerupType(item.type);

                return (
                  <div
                    key={item.id}
                    onClick={() => handleItemClick(item)}
                    className={`p-3 rounded-lg cursor-pointer transition-all duration-200 flex flex-col items-center justify-between text-center relative ${
                      isStaged
                        ? 'bg-blue-600 text-white border-2 border-blue-400 ring-2 ring-blue-400/50 scale-102 shadow-lg shadow-blue-500/30'
                        : isPowerup
                        ? 'bg-amber-900/40 hover:bg-amber-800/50 border border-amber-700/50 text-amber-100'
                        : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
                    }`}
                  >
                    {isStaged && (
                      <span className="absolute -top-2 bg-emerald-500 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-slate-950 shadow">
                        Staged
                      </span>
                    )}
                    <span className="font-bold text-sm capitalize">{item.name || item.type}</span>
                    <span className="text-[11px] opacity-75 mt-1">
                      {item.description || (isPowerup ? 'Power-up' : `File ${FILES[colIndex]}`)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        ))}
      </div>

      {}
      {isMyTurn && (
        <button
          onClick={handleConfirmPick}
          disabled={!stagedItemId}
          className={`px-10 py-3.5 rounded-xl font-extrabold text-lg transition duration-200 shadow-xl ${
            stagedItemId
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/25 cursor-pointer scale-105'
              : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
          }`}
        >
          Confirm Selection
        </button>
      )}
    </div>
  );
}*/

/*import React from 'react';
import DraftTimer from './DraftTimer';

export default function DraftScreen({ game, socket, roomId, playerId }) {
  const isMyTurn = game.draftTurn === playerId;
  const myPlayer = game.players[playerId];
  const stagedItemId = myPlayer?.stagedItemId;

  const handleItemClick = (item) => {
    if (!isMyTurn) return;
    socket.emit('stage-pick', { roomId, playerId, itemId: item.id });
  };

  const handleConfirmPick = () => {
    if (!isMyTurn || !stagedItemId) return;
    socket.emit('confirm-pick', { roomId, playerId });
  };
  // Inside your DraftScreen component:
  const handleTimeout = () => {
    // Only trigger auto-pick once if it's currently your turn
    if (isMyTurn) {
      socket.emit('auto-pick', { roomId, playerId });
    }
  };

// Pass it into the timer component in your JSX:
<DraftTimer draftExpiresAt={game.draftExpiresAt} onTimeout={handleTimeout} />
  return (
    <div className="flex flex-col items-center p-6 bg-slate-900 text-white min-h-screen">
      <h2 className="text-2xl font-bold mb-1">
        {isMyTurn ? "Your Turn to Draft!" : "Waiting for opponent's pick..."}
      </h2>

      <DraftTimer draftExpiresAt={game.draftExpiresAt} />

      {}
      <div className="grid grid-cols-4 gap-4 max-w-4xl w-full mt-4 mb-8">
        {game.draftPool.map((item) => {
          const isStaged = stagedItemId === item.id;

          return (
            <div
              key={item.id}
              onClick={() => handleItemClick(item)}
              className={`relative p-4 rounded-xl cursor-pointer transition-all duration-200 flex flex-col items-center justify-center bg-slate-800 border-2 ${
                isStaged 
                  ? 'border-blue-500 ring-4 ring-blue-500/30 scale-105 bg-slate-700 shadow-lg shadow-blue-500/20' 
                  : 'border-slate-700 hover:border-slate-500 hover:scale-102'
              }`}
            >
              {isStaged && (
                <span className="absolute -top-3 bg-blue-600 text-xs font-semibold px-2 py-0.5 rounded-full shadow">
                  Staged
                </span>
              )}

              <span className="text-lg font-bold capitalize mt-2">{item.type}</span>
              
              {item.square ? (
                <span className="text-xs text-slate-400 mt-1">Square: {item.square.white}</span>
              ) : (
                <span className="text-xs text-amber-400 mt-1">Special Item</span>
              )}
            </div>
          );
        })}
      </div>

      {}
      {isMyTurn && (
        <button
          onClick={handleConfirmPick}
          disabled={!stagedItemId}
          className={`px-8 py-3 rounded-xl font-bold transition shadow-lg ${
            stagedItemId 
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30 cursor-pointer' 
              : 'bg-slate-700 text-slate-500 cursor-not-allowed'
          }`}
        >
          Confirm Pick
        </button>
      )}
    </div>
  );
}*/



/*import React from 'react';
import DraftTimer from './DraftTimer'; // Importing the timer component we made

export default function DraftScreen({ game, socket, roomId, playerId }) {
  const isMyTurn = game.draftTurn === playerId;
  const myPlayer = game.players[playerId];
  const stagedItemId = myPlayer?.stagedItemId;

  const handleItemClick = (item) => {
    if (!isMyTurn) return;
    socket.emit('stage-pick', { roomId, playerId, itemId: item.id });
  };

  return (
    <div className="flex flex-col items-center p-6 bg-slate-900 text-white min-h-screen">
      <h2 className="text-2xl font-bold mb-1">
        {isMyTurn ? "Your Turn to Draft!" : "Waiting for opponent's pick..."}
      </h2>


      
      <DraftTimer draftExpiresAt={game.draftExpiresAt} />



      <div className="grid grid-cols-4 gap-4 max-w-4xl w-full mt-4">
        {game.draftPool.map((item) => {
          const isStaged = stagedItemId === item.id;

          return (
            <div
              key={item.id}
              onClick={() => handleItemClick(item)}
              className={`relative p-4 rounded-xl cursor-pointer transition-all duration-200 flex flex-col items-center justify-center bg-slate-800 border-2 ${
                isStaged 
                  ? 'border-blue-500 ring-4 ring-blue-500/30 scale-105 bg-slate-700 shadow-lg shadow-blue-500/20' 
                  : 'border-slate-700 hover:border-slate-500 hover:scale-102'
              }`}
            >
              {isStaged && (
                <span className="absolute -top-3 bg-blue-600 text-xs font-semibold px-2 py-0.5 rounded-full shadow">
                  Staged (Auto-pick)
                </span>
              )}

              <span className="text-lg font-bold capitalize mt-2">{item.type}</span>
              
              {item.square ? (
                <span className="text-xs text-slate-400 mt-1">Square: {item.square.white}</span>
              ) : (
                <span className="text-xs text-amber-400 mt-1">Special Item</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}*/


/*import React, { useState } from 'react';




export default function DraftScreen({ game, socket, roomId, playerId }) {
  // Find current player's state
  const myPlayer = game.players[playerId];
  const isMyTurn = game.draftTurn === playerId;
  
  // Track local staged item for instant UI feedback (optimistic update)
  const stagedItemId = myPlayer?.stagedItemId;

  const handleItemClick = (item) => {
    if (!isMyTurn) return;

    // Emit the stage-pick event to the server
    socket.emit('stage-pick', { roomId, playerId, itemId: item.id });
  };

  return (
    <div className="flex flex-col items-center p-6 bg-slate-900 text-white min-h-screen">
      <h2 className="text-2xl font-bold mb-4">
        {isMyTurn ? "Your Turn to Draft!" : "Waiting for opponent's pick..."}
      </h2>

      {}
      <div className="grid grid-cols-4 gap-4 max-w-4xl w-full">
        {game.draftPool.map((item) => {
          // Check if this specific item is the one currently staged by the player
          const isStaged = stagedItemId === item.id;

          return (
            <div
              key={item.id}
              onClick={() => handleItemClick(item)}
              className={`relative p-4 rounded-xl cursor-pointer transition-all duration-200 flex flex-col items-center justify-center bg-slate-800 border-2 ${
                isStaged 
                  ? 'border-blue-500 ring-4 ring-blue-500/30 scale-105 bg-slate-700 shadow-lg shadow-blue-500/20' 
                  : 'border-slate-700 hover:border-slate-500 hover:scale-102'
              }`}
            >
              {}
              {isStaged && (
                <span className="absolute -top-3 bg-blue-600 text-xs font-semibold px-2 py-0.5 rounded-full shadow">
                  Staged (Auto-pick)
                </span>
              )}

              {}
              <span className="text-lg font-bold capitalize mt-2">{item.type}</span>
              
              {item.square ? (
                <span className="text-xs text-slate-400 mt-1">
                  Square: {item.square.white}
                </span>
              ) : (
                <span className="text-xs text-amber-400 mt-1">Special Item</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}*/