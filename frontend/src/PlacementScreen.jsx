import React, { useState, useEffect, useRef } from 'react';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function getBasePiece(squareIndex, playerColor) {
  if (playerColor === 'white') {
    if (squareIndex === 4) return { type: 'king', color: 'white', symbol: '♔' };
    if (squareIndex >= 8 && squareIndex <= 15) return { type: 'pawn', color: 'white', symbol: '♙' };
  }

  if (playerColor === 'black') {
    if (squareIndex === 60) return { type: 'king', color: 'black', symbol: '♚' };
    if (squareIndex >= 48 && squareIndex <= 55) return { type: 'pawn', color: 'black', symbol: '♟' };
  }

  return null;
}

export default function PlacementScreen({ game, socket, roomId, playerId }) {
  const myPlayer = game.players[playerId];
  const playerColor = myPlayer?.color || 'white';
  const inventory = myPlayer?.draftedPieces || [];

  const [standardPlacements, setStandardPlacements] = useState([]); 
  const [redXPlacements, setRedXPlacements] = useState([]);         
  const [pawnAdvances, setPawnAdvances] = useState([]);             

  const [activeTab, setActiveTab] = useState('standard');
  const [modalSquareIndex, setModalSquareIndex] = useState(null);   
  const [selectedPawnAdvance, setSelectedPawnAdvance] = useState(null);

  // --- TIMER & AUTO-SUBMIT STATES ---
  const [timeLeft, setTimeLeft] = useState(0);
  const hasAutoSubmittedRef = useRef(false);

// 1. Sync Countdown with Server Expiration & Auto-Submit at 0s
  useEffect(() => {
    if (game?.phase !== 'placement' || !game?.placementExpiresAt) return;

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((game.placementExpiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);

      // Auto-submit right when timer hits zero
      if (remaining === 0 && !hasAutoSubmittedRef.current) {
        hasAutoSubmittedRef.current = true;
        handleLockIn();
      }
    }, 250);

    return () => clearInterval(interval);
  }, [game?.phase, game?.placementExpiresAt, standardPlacements, redXPlacements, pawnAdvances]);

  // --- TAB INVENTORY COUNT CALCULATIONS ---
  const standardInventory = inventory.filter(i => i.square || i.whiteIndex);
  const unplacedStandardCount = standardInventory.length - standardPlacements.length;

  const totalRedXInventory = inventory.filter(i => i.type === 'red-x');
  const availableRedXCount = totalRedXInventory.length - redXPlacements.length;

  const totalPawnTokens = inventory.filter(i => i.type === 'pawn-move');
  const availablePawnTokenCount = totalPawnTokens.length - pawnAdvances.length;

  // Board perspective orientation (Fixed multiplication syntax)
  const displaySquareIndices = [];
  if (playerColor === 'white') {
    for (let r = 7; r >= 0; r--) {
      for (let c = 0; c < 8; c++) displaySquareIndices.push(r * 8 + c);
    }
  } else {
    for (let r = 0; r <= 7; r++) {
      for (let c = 7; c >= 0; c--) displaySquareIndices.push(r * 8 + c);
    }
  }

  const getEligibleItemsForSquare = (squareIndex) => {
    return inventory.filter(item => {
      let targetSquare = item.square?.[playerColor];
      if (targetSquare === undefined) {
        const whiteIdx = item.square?.white ?? item.whiteIndex;
        if (typeof whiteIdx !== 'number') return false;
        targetSquare = playerColor === 'black' ? 56 + (whiteIdx % 8) : whiteIdx;
      }
      return targetSquare === squareIndex;
    });
  };

  const handleSquareClick = (squareIndex) => {
    if (activeTab === 'standard') {
      const eligibleItems = getEligibleItemsForSquare(squareIndex);
      if (eligibleItems.length === 0) return;
      setModalSquareIndex(squareIndex);
    } 
    else if (activeTab === 'redx') {
      const existingRedX = redXPlacements.find(p => p.squareIndex === squareIndex);
      if (existingRedX) {
        setRedXPlacements(prev => prev.filter(p => p.squareIndex !== squareIndex));
        return;
      }

      const availableRedX = totalRedXInventory.find(i => !redXPlacements.some(p => p.itemId === i.id));
      if (!availableRedX) {
        alert("No Red X tokens remaining in your inventory!");
        return;
      }

      const isMiddleRows = squareIndex >= 24 && squareIndex <= 39;
      const isEdgeExtra = [16, 23, 40, 47].includes(squareIndex);
      if (!isMiddleRows && !isEdgeExtra) {
        alert("Red X can only be placed on the middle two rows or adjacent edge squares!");
        return;
      }

      setRedXPlacements(prev => [...prev, { itemId: availableRedX.id, squareIndex }]);
    }
    else if (activeTab === 'pawns') {
      const existingAdvancesOnSquare = pawnAdvances.filter(p => p.toSquare === squareIndex);
      if (existingAdvancesOnSquare.length > 0) {
        setPawnAdvances(prev => prev.filter(p => p.toSquare !== squareIndex));
        setSelectedPawnAdvance(null);
        return;
      }

      const usedTokenIds = new Set(pawnAdvances.map(p => p.itemId));
      const availableTokens = totalPawnTokens.filter(i => !usedTokenIds.has(i.id));

      if (availableTokens.length === 0 && !selectedPawnAdvance) {
        alert("No Pawn Advance tokens remaining in your inventory!");
        return;
      }

      if (!selectedPawnAdvance) {
        const isPawnRank = playerColor === 'white' 
          ? (squareIndex >= 8 && squareIndex <= 15) 
          : (squareIndex >= 48 && squareIndex <= 55);

        if (!isPawnRank) {
          alert("Select a starting pawn on your base pawn rank!");
          return;
        }

        const alreadyMoved = pawnAdvances.some(p => p.fromSquare === squareIndex);
        if (alreadyMoved) {
          alert("This pawn already has a move token assigned!");
          return;
        }

        setSelectedPawnAdvance({ fromSquare: squareIndex });
      } else {
        const fromSquare = selectedPawnAdvance.fromSquare;
        const fromRow = Math.floor(fromSquare / 8);
        const toRow = Math.floor(squareIndex / 8);
        
        if ((squareIndex % 8) !== (fromSquare % 8)) {
          alert("Pawns can only advance straight forward.");
          setSelectedPawnAdvance(null);
          return;
        }

        const distance = playerColor === 'white' ? toRow - fromRow : fromRow - toRow;

        if (distance !== 1) {
          alert("Pawns can only advance 1 square forward.");
          setSelectedPawnAdvance(null);
          return;
        }

        if (availableTokens.length < 1) {
          alert("No Pawn Advance tokens remaining in your inventory!");
          setSelectedPawnAdvance(null);
          return;
        }

        const tokenToUse = availableTokens[0];
        const updatedAdvances = pawnAdvances.filter(p => p.fromSquare !== fromSquare);
        
        updatedAdvances.push({
          itemId: tokenToUse.id,
          fromSquare,
          toSquare: squareIndex
        });

        setPawnAdvances(updatedAdvances);
        setSelectedPawnAdvance(null);
      }
    }
  };

  const handleSelectModalPiece = (itemToPlace) => {
    setStandardPlacements(prev => {
      const eligibleIds = getEligibleItemsForSquare(modalSquareIndex).map(i => i.id);
      const cleaned = prev.filter(id => !eligibleIds.includes(id));
      return itemToPlace ? [...cleaned, itemToPlace.id] : cleaned;
    });
    setModalSquareIndex(null);
  };

const handleLockIn = () => {
    hasAutoSubmittedRef.current = true;
    socket.emit('lock-in-placement', {
      roomId,
      playerId,
      proposedPlacementData: {
        redXPlacements,
        pawnAdvances,
        standardPieces: standardPlacements.map(id => ({ itemId: id }))
      }
    });
  };

  return (
    <div className="flex flex-col items-center p-6 bg-slate-950 text-slate-100 min-h-screen">
      <div className="flex justify-between items-center w-full max-w-5xl mb-4">
        <div>
          <h2 className="text-3xl font-black tracking-tight">♟️ Deployment Phase</h2>
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
            Playing as <strong className={playerColor === 'white' ? 'text-blue-400' : 'text-amber-400'}>{playerColor}</strong>
          </span>
        </div>

        {/* Timer UI Badge */}
        <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 px-4 py-2 rounded-xl shadow">
          <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">Deployment Time:</span>
          <span className={`font-mono text-lg font-bold ${timeLeft <= 10 ? 'text-red-400 animate-pulse' : 'text-amber-400'}`}>
            {timeLeft}s
          </span>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex gap-2 mb-6 bg-slate-900 p-1.5 rounded-xl border border-slate-800">
        <button
          onClick={() => setActiveTab('standard')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'standard' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Standard Pieces ({unplacedStandardCount} Available)
        </button>
        <button
          onClick={() => setActiveTab('redx')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'redx' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Red X Obstacles ({availableRedXCount} Available)
        </button>
        <button
          onClick={() => setActiveTab('pawns')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'pawns' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Pawn Advances ({availablePawnTokenCount} Available)
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-8 items-start justify-center w-full max-w-5xl">
        {/* Board View */}
        <div className="grid grid-cols-8 grid-rows-8 w-[480px] h-[480px] border-4 border-slate-800 rounded-2xl overflow-hidden shadow-2xl bg-slate-950">
          {displaySquareIndices.map((squareIndex) => {
            const row = Math.floor(squareIndex / 8);
            const col = squareIndex % 8;
            const isLight = (row + col) % 2 !== 0;

            const basePiece = getBasePiece(squareIndex, playerColor);
            const eligibleItems = getEligibleItemsForSquare(squareIndex);
            const placedItem = eligibleItems.find(i => standardPlacements.includes(i.id));
            const redXPlacement = redXPlacements.find(p => p.squareIndex === squareIndex);
            const pawnAdvancePlacement = pawnAdvances.find(p => p.toSquare === squareIndex);

            const eligibleCount = eligibleItems.length;
            const hasUnplacedOptions = eligibleCount > 0 && !placedItem;

            return (
              <div
                key={squareIndex}
                onClick={() => handleSquareClick(squareIndex)}
                className={`relative w-full h-full flex items-center justify-center cursor-pointer select-none transition-all ${
                  isLight ? 'bg-amber-100 text-slate-900' : 'bg-emerald-900 text-amber-50'
                } hover:ring-2 hover:ring-blue-400 hover:z-10`}
              >
                <span className="absolute top-0.5 left-1 text-[8px] opacity-40 font-mono pointer-events-none">
                  {FILES[col]}{row + 1}
                </span>

                {basePiece && !pawnAdvancePlacement && (
                  <span className="text-2xl opacity-80">{basePiece.symbol}</span>
                )}

                {placedItem && (
                  <span className="bg-blue-600 text-white text-[11px] font-black px-1.5 py-0.5 rounded shadow capitalize z-10">
                    {placedItem.name || placedItem.type}
                  </span>
                )}

                {redXPlacement && (
                  <span className="text-red-500 text-xl font-black z-10">❌</span>
                )}

                {pawnAdvancePlacement && (
                  <span className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded shadow z-10">
                    ♟️ Adv
                  </span>
                )}

                {hasUnplacedOptions && (
                  <span className="absolute bottom-1 right-1 w-5 h-5 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-md ring-1 ring-white/30 pointer-events-none animate-pulse z-10">
                    {eligibleCount}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Status Side Panel */}
        <div className="flex flex-col w-full lg:w-80 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
          <h3 className="text-lg font-bold mb-2">Inventory Status</h3>
          <p className="text-xs text-slate-400 mb-6">
            Click placed Red Xs or Advanced Pawns on the board to undo their placement and restore your tokens.
          </p>

          <button
            onClick={handleLockIn}
            className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl shadow-lg transition duration-200 cursor-pointer"
          >
            Lock In Placement
          </button>
        </div>
      </div>

      {/* Multi-Piece Selection Modal */}
      {modalSquareIndex !== null && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl flex flex-col gap-4">
            <h3 className="text-xl font-black text-center">
              Select Piece for {FILES[modalSquareIndex % 8]}{(Math.floor(modalSquareIndex / 8)) + 1}
            </h3>

            <div className="flex flex-col gap-2">
              {getEligibleItemsForSquare(modalSquareIndex).map(item => {
                const isSelected = standardPlacements.includes(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectModalPiece(item)}
                    className={`p-3 rounded-xl font-bold flex justify-between items-center border transition ${
                      isSelected ? 'bg-blue-600 border-blue-400 text-white' : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    <span className="capitalize">{item.name || item.type}</span>
                    {isSelected && <span className="text-xs bg-emerald-400 text-slate-950 px-2 py-0.5 rounded font-black">Active</span>}
                  </button>
                );
              })}

              <button
                onClick={() => handleSelectModalPiece(null)}
                className="p-3 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 mt-2"
              >
                Clear / Leave Empty
              </button>
            </div>

            <button
              onClick={() => setModalSquareIndex(null)}
              className="text-xs text-slate-500 hover:text-slate-300 text-center mt-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}



/*import React, { useState } from 'react';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function getBasePiece(squareIndex, playerColor) {
  if (playerColor === 'white') {
    if (squareIndex === 4) return { type: 'king', color: 'white', symbol: '♔' };
    if (squareIndex >= 8 && squareIndex <= 15) return { type: 'pawn', color: 'white', symbol: '♙' };
  }

  if (playerColor === 'black') {
    if (squareIndex === 60) return { type: 'king', color: 'black', symbol: '♚' };
    if (squareIndex >= 48 && squareIndex <= 55) return { type: 'pawn', color: 'black', symbol: '♟' };
  }

  return null;
}

export default function PlacementScreen({ game, socket, roomId, playerId }) {
  const myPlayer = game.players[playerId];
  const playerColor = myPlayer?.color || 'white';
  const inventory = myPlayer?.draftedPieces || [];

  const [standardPlacements, setStandardPlacements] = useState([]); 
  const [redXPlacements, setRedXPlacements] = useState([]);         
  const [pawnAdvances, setPawnAdvances] = useState([]);             

  const [activeTab, setActiveTab] = useState('standard');
  const [modalSquareIndex, setModalSquareIndex] = useState(null);   
  const [selectedPawnAdvance, setSelectedPawnAdvance] = useState(null);
  
  // --- TAB INVENTORY COUNT CALCULATIONS ---
  const standardInventory = inventory.filter(i => i.square || i.whiteIndex);
  const unplacedStandardCount = standardInventory.length - standardPlacements.length;

  const totalRedXInventory = inventory.filter(i => i.type === 'red-x');
  const availableRedXCount = totalRedXInventory.length - redXPlacements.length;

  const totalPawnTokens = inventory.filter(i => i.type === 'pawn-move');
  const availablePawnTokenCount = totalPawnTokens.length - pawnAdvances.length;

  // Board perspective orientation
  const displaySquareIndices = [];
  if (playerColor === 'white') {
    for (let r = 7; r >= 0; r--) {
      for (let c = 0; c < 8; c++) displaySquareIndices.push(r * 8 + c);
    }
  } else {
    for (let r = 0; r <= 7; r++) {
      for (let c = 7; c >= 0; c--) displaySquareIndices.push(r * 8 + c);
    }
  }

  const getEligibleItemsForSquare = (squareIndex) => {
    return inventory.filter(item => {
      let targetSquare = item.square?.[playerColor];
      if (targetSquare === undefined) {
        const whiteIdx = item.square?.white ?? item.whiteIndex;
        if (typeof whiteIdx !== 'number') return false;
        targetSquare = playerColor === 'black' ? 56 + (whiteIdx % 8) : whiteIdx;
      }
      return targetSquare === squareIndex;
    });
  };

  const handleSquareClick = (squareIndex) => {
    // --- 1. STANDARD PIECES TAB ---
    if (activeTab === 'standard') {
      const eligibleItems = getEligibleItemsForSquare(squareIndex);
      if (eligibleItems.length === 0) return;
      setModalSquareIndex(squareIndex);
    } 
    
    // --- 2. RED X TAB ---
    else if (activeTab === 'redx') {
      // UNDO CHECK: If square already has a Red X, click to remove & restore to inventory
      const existingRedX = redXPlacements.find(p => p.squareIndex === squareIndex);
      if (existingRedX) {
        setRedXPlacements(prev => prev.filter(p => p.squareIndex !== squareIndex));
        return;
      }

      // Add Red X placement
      const availableRedX = totalRedXInventory.find(i => !redXPlacements.some(p => p.itemId === i.id));
      if (!availableRedX) {
        alert("No Red X tokens remaining in your inventory!");
        return;
      }

      const isMiddleRows = squareIndex >= 24 && squareIndex <= 39;
      const isEdgeExtra = [16, 23, 40, 47].includes(squareIndex);
      if (!isMiddleRows && !isEdgeExtra) {
        alert("Red X can only be placed on the middle two rows or adjacent edge squares!");
        return;
      }

      setRedXPlacements(prev => [...prev, { itemId: availableRedX.id, squareIndex }]);
    }
    // --- 3. PAWN ADVANCES TAB ---
    else if (activeTab === 'pawns') {
      // UNDO CHECK: If square contains an advanced pawn destination, click to remove & refund tokens
      const existingAdvancesOnSquare = pawnAdvances.filter(p => p.toSquare === squareIndex);
      if (existingAdvancesOnSquare.length > 0) {
        setPawnAdvances(prev => prev.filter(p => p.toSquare !== squareIndex));
        setSelectedPawnAdvance(null);
        return;
      }

      // Check available tokens
      const usedTokenIds = new Set(pawnAdvances.map(p => p.itemId));
      const availableTokens = totalPawnTokens.filter(i => !usedTokenIds.has(i.id));

      if (availableTokens.length === 0 && !selectedPawnAdvance) {
        alert("No Pawn Advance tokens remaining in your inventory!");
        return;
      }

      if (!selectedPawnAdvance) {
        const isPawnRank = playerColor === 'white' 
          ? (squareIndex >= 8 && squareIndex <= 15) 
          : (squareIndex >= 48 && squareIndex <= 55);

        if (!isPawnRank) {
          alert("Select a starting pawn on your base pawn rank!");
          return;
        }

        // GUARD: Ensure this pawn hasn't already been given a token
        const alreadyMoved = pawnAdvances.some(p => p.fromSquare === squareIndex);
        if (alreadyMoved) {
          alert("This pawn already has a move token assigned!");
          return;
        }

        setSelectedPawnAdvance({ fromSquare: squareIndex });
      } else {
        const fromSquare = selectedPawnAdvance.fromSquare;
        const fromRow = Math.floor(fromSquare / 8);
        const toRow = Math.floor(squareIndex / 8);
        
        if ((squareIndex % 8) !== (fromSquare % 8)) {
          alert("Pawns can only advance straight forward.");
          setSelectedPawnAdvance(null);
          return;
        }

        const distance = playerColor === 'white' ? toRow - fromRow : fromRow - toRow;

        // STRICT 1-SQUARE LIMIT
        if (distance !== 1) {
          alert("Pawns can only advance 1 square forward.");
          setSelectedPawnAdvance(null);
          return;
        }

        if (availableTokens.length < 1) {
          alert("No Pawn Advance tokens remaining in your inventory!");
          setSelectedPawnAdvance(null);
          return;
        }

        const tokenToUse = availableTokens[0];
        const updatedAdvances = pawnAdvances.filter(p => p.fromSquare !== fromSquare);
        
        updatedAdvances.push({
          itemId: tokenToUse.id,
          fromSquare,
          toSquare: squareIndex
        });

        setPawnAdvances(updatedAdvances);
        setSelectedPawnAdvance(null);
      }
    }

    };

  const handleSelectModalPiece = (itemToPlace) => {
    setStandardPlacements(prev => {
      const eligibleIds = getEligibleItemsForSquare(modalSquareIndex).map(i => i.id);
      const cleaned = prev.filter(id => !eligibleIds.includes(id));
      return itemToPlace ? [...cleaned, itemToPlace.id] : cleaned;
    });
    setModalSquareIndex(null);
  };

  const handleLockIn = () => {
    socket.emit('lock-in-placement', {
      roomId,
      playerId,
      proposedPlacementData: {
        redXPlacements,
        pawnAdvances,
        standardPieces: standardPlacements.map(id => ({ itemId: id }))
      }
    });
  };

  return (
    <div className="flex flex-col items-center p-6 bg-slate-950 text-slate-100 min-h-screen">
      <h2 className="text-3xl font-black mb-1 tracking-tight">♟️ Deployment Phase</h2>
      <span className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-6">
        Playing as <strong className={playerColor === 'white' ? 'text-blue-400' : 'text-amber-400'}>{playerColor}</strong>
      </span>
      
      {}
      <div className="flex gap-2 mb-6 bg-slate-900 p-1.5 rounded-xl border border-slate-800">
        <button
          onClick={() => setActiveTab('standard')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'standard' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Standard Pieces ({unplacedStandardCount} Available)
        </button>
        <button
          onClick={() => setActiveTab('redx')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'redx' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Red X Obstacles ({availableRedXCount} Available)
        </button>
        <button
          onClick={() => setActiveTab('pawns')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition ${activeTab === 'pawns' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
        >
          Pawn Advances ({availablePawnTokenCount} Available)
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-8 items-start justify-center w-full max-w-5xl">
        
        {}
        <div className="grid grid-cols-8 grid-rows-8 w-[480px] h-[480px] border-4 border-slate-800 rounded-2xl overflow-hidden shadow-2xl bg-slate-950">
          {displaySquareIndices.map((squareIndex) => {
            const row = Math.floor(squareIndex / 8);
            const col = squareIndex % 8;
            const isLight = (row + col) % 2 !== 0;

            const basePiece = getBasePiece(squareIndex, playerColor);
            const eligibleItems = getEligibleItemsForSquare(squareIndex);
            const placedItem = eligibleItems.find(i => standardPlacements.includes(i.id));
            const redXPlacement = redXPlacements.find(p => p.squareIndex === squareIndex);
            const pawnAdvancePlacement = pawnAdvances.find(p => p.toSquare === squareIndex);

            const eligibleCount = eligibleItems.length;
            const hasUnplacedOptions = eligibleCount > 0 && !placedItem;

            return (
              <div
                key={squareIndex}
                onClick={() => handleSquareClick(squareIndex)}
                className={`relative w-full h-full flex items-center justify-center cursor-pointer select-none transition-all ${
                  isLight ? 'bg-amber-100 text-slate-900' : 'bg-emerald-900 text-amber-50'
                } hover:ring-2 hover:ring-blue-400 hover:z-10`}
              >
                <span className="absolute top-0.5 left-1 text-[8px] opacity-40 font-mono pointer-events-none">
                  {FILES[col]}{row + 1}
                </span>

                {basePiece && !pawnAdvancePlacement && (
                  <span className="text-2xl opacity-80">{basePiece.symbol}</span>
                )}

                {placedItem && (
                  <span className="bg-blue-600 text-white text-[11px] font-black px-1.5 py-0.5 rounded shadow capitalize z-10">
                    {placedItem.name || placedItem.type}
                  </span>
                )}

                {redXPlacement && (
                  <span className="text-red-500 text-xl font-black z-10 hover:scale-110 transition">❌</span>
                )}

                {pawnAdvancePlacement && (
                  <span className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded shadow z-10 hover:bg-red-600 transition">
                    ♟️ Adv
                  </span>
                )}

                {hasUnplacedOptions && (
                  <span className="absolute bottom-1 right-1 w-5 h-5 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-md ring-1 ring-white/30 pointer-events-none animate-pulse z-10">
                    {eligibleCount}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {}
        <div className="flex flex-col w-full lg:w-80 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
          <h3 className="text-lg font-bold mb-2">Inventory Status</h3>
          <p className="text-xs text-slate-400 mb-4">
            Click placed Red Xs or Advanced Pawns on the board to undo their placement and restore your tokens.
          </p>

          <button
            onClick={handleLockIn}
            className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl shadow-lg transition duration-200 cursor-pointer"
          >
            Lock In Placement
          </button>
        </div>
      </div>

      {}
      {modalSquareIndex !== null && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl flex flex-col gap-4">
            <h3 className="text-xl font-black text-center">
              Select Piece for {FILES[modalSquareIndex % 8]}{(Math.floor(modalSquareIndex / 8)) + 1}
            </h3>

            <div className="flex flex-col gap-2">
              {getEligibleItemsForSquare(modalSquareIndex).map(item => {
                const isSelected = standardPlacements.includes(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectModalPiece(item)}
                    className={`p-3 rounded-xl font-bold flex justify-between items-center border transition ${
                      isSelected ? 'bg-blue-600 border-blue-400 text-white' : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    <span className="capitalize">{item.name || item.type}</span>
                    {isSelected && <span className="text-xs bg-emerald-400 text-slate-950 px-2 py-0.5 rounded font-black">Active</span>}
                  </button>
                );
              })}

              <button
                onClick={() => handleSelectModalPiece(null)}
                className="p-3 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 mt-2"
              >
                Clear / Leave Empty
              </button>
            </div>

            <button
              onClick={() => setModalSquareIndex(null)}
              className="text-xs text-slate-500 hover:text-slate-300 text-center mt-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
*/