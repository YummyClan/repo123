import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import ChessGame from './game.jsx';

const SOCKET_URL = 'http://localhost:3000';

export default function App() {
  const [roomId, setRoomId] = useState('room-123');
  const [joined, setJoined] = useState(false);
  const [socket, setSocket] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    // Initialize socket connection for the lobby/matchmaking queue
    const newSocket = io(SOCKET_URL);
    setSocket(newSocket);

    // Listen for server matchmaking success
    newSocket.on('matched-room', ({ roomId: matchedRoomId }) => {
      setIsSearching(false);
      setRoomId(matchedRoomId);
      setJoined(true);
    });

    newSocket.on('info-msg', (msg) => {
      setStatusMsg(msg);
    });

    newSocket.on('error-msg', (msg) => {
      setStatusMsg(msg);
      setIsSearching(false);
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  const handleQuickmatch = () => {
    if (!socket) return;
    
    // Retrieve or generate persistent player ID
    let storedId = localStorage.getItem('chess_player_id');
    if (!storedId) {
      storedId = crypto.randomUUID();
      localStorage.setItem('chess_player_id', storedId);
    }

    setIsSearching(true);
    setStatusMsg('Searching for a balanced opponent...');
    socket.emit('join-quickmatch', { playerId: storedId });
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center font-sans">
      {!joined ? (
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-2xl max-w-sm w-full text-center">
          <h1 className="text-2xl font-bold mb-2">Custom Chess Variant</h1>
          <p className="text-slate-400 text-sm mb-6">Play a quickmatch queue or enter a custom room.</p>
          
          {statusMsg && (
            <div className="mb-4 bg-blue-950/80 border border-blue-700 text-blue-300 px-3 py-2 rounded text-xs animate-pulse">
              {statusMsg}
            </div>
          )}

          {/* Quickmatch Button */}
          <button
            onClick={handleQuickmatch}
            disabled={isSearching}
            className={`w-full mb-4 font-semibold py-3 rounded-xl transition shadow-lg ${
              isSearching 
                ? 'bg-emerald-800 text-slate-300 cursor-wait animate-pulse' 
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
            }`}
          >
            {isSearching ? "🔍 Finding Opponent..." : "⚡ Play Quickmatch"}
          </button>

          <div className="relative flex py-2 items-center mb-4">
            <div className="flex-grow border-t border-slate-800"></div>
            <span className="flex-shrink mx-4 text-slate-500 text-xs uppercase tracking-wider">or custom room</span>
            <div className="flex-grow border-t border-slate-800"></div>
          </div>

          <input
            type="text"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder="e.g. room-123"
            disabled={isSearching}
            className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4 text-center font-mono text-sm"
          />

          <button
            onClick={() => setJoined(true)}
            disabled={isSearching || !roomId.trim()}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl transition shadow-lg shadow-blue-600/30 disabled:opacity-50"
          >
            Enter Custom Room
          </button>
        </div>
      ) : (
        /* Unmounts lobby socket and passes roomId into ChessGame */
        <ChessGame roomId={roomId} onLeaveRoom={() => setJoined(false)} />
      )}
    </main>
  );
}


/*import React, { useState } from 'react';
import ChessGame from './game.jsx';

export default function App() {
  const [roomId, setRoomId] = useState('room-123');
  const [joined, setJoined] = useState(false);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center font-sans">
      {!joined ? (
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-2xl max-w-sm w-full text-center">
          <h1 className="text-2xl font-bold mb-2">Custom Chess Variant</h1>
          <p className="text-slate-400 text-sm mb-6">Enter a room ID to start playing or testing locally.</p>
          
          <input
            type="text"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder="e.g. room-123"
            className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4 text-center font-mono"
          />

          <button
            onClick={() => setJoined(true)}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl transition shadow-lg shadow-blue-600/30"
          >
            Enter Game Room
          </button>
        </div>
      ) : (
        
        <ChessGame roomId={roomId} onLeaveRoom={() => setJoined(false)} />
      )}
    </main>
  );
}
*/