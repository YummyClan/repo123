function getPlayerByColor(game, color) {
  if (!game || !game.players) return null;
  const playerId = Object.keys(game.players).find(id => game.players[id].color === color);
  return playerId ? game.players[playerId] : null;
}

function getAttackersToSquare(board, squareIndex, playerColor) {
  const attackers = [];
  if (playerColor === 'white'){
    // Check for black pieces that can attack the square
    //possible pawn spots are index + 7 and index + 9
    if (board[squareIndex + 7] && board[squareIndex + 7].color === 'black' && board[squareIndex + 7].type === 'pawn') {
      attackers.push(squareIndex + 7);
    }
    if (board[squareIndex + 9] && board[squareIndex + 9].color === 'black' && board[squareIndex + 9].type === 'pawn') {
      attackers.push(squareIndex + 9);
    }
  } else {
    //white pawn attacks are index - 7 and index - 9
    if (board[squareIndex - 7] && board[squareIndex - 7].color === 'white' && board[squareIndex - 7].type === 'pawn') {
      attackers.push(squareIndex - 7);
    }
    if (board[squareIndex - 9] && board[squareIndex - 9].color === 'white' && board[squareIndex - 9].type === 'pawn') {
      attackers.push(squareIndex - 9);
    }
  }
  //knight attacks .
  temp = [-17,-15,-10,-6,6,10,15,17];
  for (let i = 0; i < temp.length; i++){
    let checkIndex = squareIndex + temp[i];
    if (checkIndex >= 0 && checkIndex < 64 && board[checkIndex] && board[checkIndex].color !== playerColor && board[checkIndex].type === 'knight'){
      attackers.push(checkIndex);
    }
  }

  const directions = [
    { dir: -9, colChange: -1 }, // Up-Left
    { dir: -7, colChange: 1 },  // Up-Right
    { dir: 7,  colChange: -1 }, // Down-Left
    { dir: 9,  colChange: 1 }   // Down-Right
  ];

  for (let { dir, colChange } of directions) {
    let checkIndex = squareIndex + dir;
    let currentCol = squareIndex % 8;

    while (checkIndex >= 0 && checkIndex < 64) {
      let nextCol = currentCol + colChange;

      // CRITICAL: If the column wraps around the edge of the board, stop this ray immediately!
      if (nextCol < 0 || nextCol > 7) {
        break;
      }

      if (board[checkIndex]) {
        if (board[checkIndex].color !== playerColor && 
          (board[checkIndex].type === 'bishop' || board[checkIndex].type === 'queen')) {
          attackers.push(checkIndex);
        }
        break; // Blocked by a piece or Red X
      }

      currentCol = nextCol;
      checkIndex += dir;
    }
  }


  const straightDirections = [
    { dir: -8, type: 'vert', colChange: 0 },
    { dir: 8,  type: 'vert', colChange: 0 },
    { dir: -1, type: 'horiz', colChange: -1 }, // Left
    { dir: 1,  type: 'horiz', colChange: 1 }   // Right
  ];

  for (let { dir, colChange } of straightDirections) {
    let checkIndex = squareIndex + dir;
    let currentCol = squareIndex % 8;

    while (checkIndex >= 0 && checkIndex < 64) {
      if (colChange !== 0) {
        let nextCol = currentCol + colChange;
        // CRITICAL: If a horizontal ray steps off the left or right edge, stop!
        if (nextCol < 0 || nextCol > 7) {
          break;
        }
        currentCol = nextCol;
      }

      if (board[checkIndex]) {
        if (board[checkIndex].color !== playerColor && 
           (board[checkIndex].type === 'rook' || board[checkIndex].type === 'queen')) {
          attackers.push(checkIndex);
        }
        break; // Blocked by a piece or Red X
      }

      checkIndex += dir;
    }
  }
  return attackers;

}

function inCheck(board, playerColor) {
  // Find the king's position
  let kingIndex = -1;
  for (let i = 0; i < board.length; i++) {
    if (board[i] && board[i].type === 'king' && board[i].color === playerColor) {
      kingIndex = i;
      break;
    }
  }
  
  if (kingIndex === -1) {
    throw new Error("King not found on the board!");
  }

  // Check if the king is under attack
  const attackers = getAttackersToSquare(board, kingIndex, playerColor);
  return attackers.length > 0;
}


function isValidMove(board, move, playerId, game) {
  const { from, to } = move;
  const playerColor = game.players[playerId].color;
  const sourcePiece = board[from];
  const targetPiece = board[to];
  
  
  // Check piece ownership
  if (!sourcePiece || sourcePiece.color !== playerColor) {
    return { valid: false, error: "You don't own that piece." };
  }
  // --- CASTLING CHECK ---
  let castlingAttempt = false;
  // If a King is moving directly onto a friendly Rook's square, treat it as a castling attempt!
  if (sourcePiece.type === 'king' && targetPiece && targetPiece.type === 'rook' && targetPiece.color === playerColor) {
    castlingAttempt = true;
    if (isValidCastling(board, from, to, playerColor)) {
      return { valid: true, isCastling: true };
    } else {
      return { valid: false, error: "Invalid castling conditions met." };
    }
  }


  // Check Red X terrain collision
  if (targetPiece && targetPiece.type === 'red-x') {
    return { valid: false, error: "Cannot move onto a Red X obstacle." };
  }

  if (['rook', 'bishop', 'queen'].includes(sourcePiece.type)) {
    if (isPathBlockedByRedX(board, from, to)) {
      return { valid: false, error: 'Path is blocked by a Red X obstacle or another piece!' };
    }
  }

  const isEnPassant = sourcePiece.type === 'pawn' && targetPiece === null && game && game.enPassantSquare === to;
  if (targetPiece === null && !isEnPassant) {
    // --- STANDARD EMPTY SQUARE MOVE ---
    if (!isValidRegularMove(board, from, to,game)) return { valid: false, error: "Invalid move." };
  } 
  else if (targetPiece && targetPiece.color !== playerColor) {
    // --- ENEMY CAPTURE ---
    if (!isValidEnemyCapture(board, from, to,game)) return { valid: false, error: "Invalid capture." };
  } else if (isEnPassant) {
    if (!isValidPawnGeometry(board, from, to, playerColor, true, game)) {
      return { valid: false, error: "Invalid en passant capture." };
    }
  // En passant geometry is valid! Proceed to general validation (like check validation)
  } else if (targetPiece !== null && targetPiece.color === playerColor) {
    // Ensure we strictly validate through our Glutton power-up check
    if (!isValidSelfCapture(board, from, to, playerColor, game) || !getPlayerByColor(game, playerColor).canSelfCapture) {
      return { valid: false, error: "Invalid self-capture move. Glutton power-up required." };
    }
  // Self-capture is allowed! Proceed...
}/*else if (isEnPassant || (targetPiece !== null && targetPiece.color === playerColor)) {
    // --- EN PASSANT OR SELF CAPTURE ---
    // If it's en passant, we validate via enemy capture geometry or pawn geometry with isCapture = true
    if (!isEnPassant && !isValidSelfCapture(board, from, to, playerColor, game)) {
      return { valid: false, error: "Invalid self-capture move." };
    }
    // If it's en passant, validate that pawn geometry allows it:
    if (isEnPassant && !isValidPawnGeometry(board, from, to, playerColor, true, game)) {
      return { valid: false, error: "Invalid en passant capture." };
    }
  }*//*
  else {
    // --- SELF CAPTURE ---
    if (!isValidSelfCapture(board, from, to, playerColor)) {
      return { valid: false, error: "Invalid self-capture move." };
    }
  }*/
  // --- 5. CHECK LEGALITY & PIN VERIFICATION (SIMULATION STEP) ---
  // Create a temporary clone of the board to simulate the move
  let tempBoard = [...board];
  
  if (castlingAttempt) {
    // Simulate castling swap on temp board
    tempBoard[to] = { ...sourcePiece, hasMoved: true };
    tempBoard[from] = { ...targetPiece, hasMoved: true };
  } else {
    // Simulate regular move / capture / self-capture on temp board
    tempBoard[to] = sourcePiece;
    tempBoard[from] = null;
  }

  // If the player's king is in check *after* making this move, the move is illegal 
  // (This automatically catches pins, illegal king steps, and failing to escape check!)
  if (inCheck(tempBoard, playerColor)) {
    return { valid: false, error: "Illegal move: Your King would be in check." };
  }


  return { valid: true };
}


function isValidCastling(board, kingIndex, rookIndex, playerColor) {
  const kingPiece = board[kingIndex];
  const rookPiece = board[rookIndex];

  // 1. Verify existence, ownership, and that neither piece has moved yet
  if (!kingPiece || kingPiece.type !== 'king' || kingPiece.color !== playerColor || kingPiece.hasMoved) {
    return false;
  }
  if (!rookPiece || rookPiece.type !== 'rook' || rookPiece.color !== playerColor || rookPiece.hasMoved) {
    return false;
  }

  const kingPos = getRowCol(kingIndex);
  const rookPos = getRowCol(rookIndex);

  // Must be on the exact same rank (row)
  if (kingPos.row !== rookPos.row) return false;

  // 2. Check that all squares strictly *between* the king and rook are empty
  const minCol = Math.min(kingPos.col, rookPos.col);
  const maxCol = Math.max(kingPos.col, rookPos.col);
  const row = kingPos.row;

  for (let col = minCol + 1; col < maxCol; col++) {
    const squareIndex = getIndex(row, col);
    if (board[squareIndex] !== null) {
      return false; // Blocked by a piece or Red X obstacle
    }
  }

  // 3. Check that *no* squares between the rook and king (inclusive) are under attack
  for (let col = minCol; col <= maxCol; col++) {
    const squareIndex = getIndex(row, col);
    const attackers = getAttackersToSquare(board, squareIndex, playerColor);
    if (attackers.length > 0) {
      return false; // Square is under attack!
    }
  }

  return true;
}

function isValidRegularMove(board, fromIndex, toIndex, game) {
  const piece = board[fromIndex];
  if (!piece) return false;

  const isSlider = ['rook', 'bishop', 'queen'].includes(piece.type);
  if (isSlider) {
    if (!isValidSliderGeometry(fromIndex, toIndex, piece.type)) return false;
    if (isPathBlockedByRedX(board, fromIndex, toIndex)) return false;
    return true;
  }

  if (piece.type === 'knight') {
    return isValidKnightGeometry(fromIndex, toIndex);
  }

  if (piece.type === 'king') {
    return isValidKingGeometry(fromIndex, toIndex);
  }

  if (piece.type === 'pawn') {
    return isValidPawnGeometry(board, fromIndex, toIndex, piece.color, false,game);
  }

  return false;
}

function isValidEnemyCapture(board, fromIndex, toIndex,game) {
  const piece = board[fromIndex];
  const target = board[toIndex];
  if (!piece || !target || piece.color === target.color) return false;

  const isSlider = ['rook', 'bishop', 'queen'].includes(piece.type);
  if (isSlider) {
    if (!isValidSliderGeometry(fromIndex, toIndex, piece.type)) return false;
    if (isPathBlockedByRedX(board, fromIndex, toIndex)) return false;
    return true;
  }

  if (piece.type === 'knight') {
    return isValidKnightGeometry(fromIndex, toIndex);
  }

  if (piece.type === 'king') {
    return isValidKingGeometry(fromIndex, toIndex);
  }

  if (piece.type === 'pawn') {
    return isValidPawnGeometry(board, fromIndex, toIndex, piece.color, true,game);
  }

  return false;
}

function getRowCol(index) {
  return {
    row: Math.floor(index / 8),
    col: index % 8
  };
}

function getIndex(row, col) {
  return (row * 8) + col;
}

function isPathBlockedByRedX(board, fromIndex, toIndex) {
  const from = getRowCol(fromIndex);
  const to = getRowCol(toIndex);

  const rowDiff = to.row - from.row;
  const colDiff = to.col - from.col;

  // Determine step directions (-1, 0, or 1)
  const rowStep = rowDiff === 0 ? 0 : rowDiff / Math.abs(rowDiff);
  const colStep = colDiff === 0 ? 0 : colDiff / Math.abs(colDiff);

  // Validate that it's a legitimate straight/diagonal line for a sliding piece
  const isHorizontalOrVertical = rowStep === 0 || colStep === 0;
  const isDiagonal = Math.abs(rowDiff) === Math.abs(colDiff);

  if (!isHorizontalOrVertical && !isDiagonal) {
    // Not a straight or diagonal line (e.g., a Knight move, which leaps and doesn't raycast)
    return false; 
  }

  // Step along the path, stopping *before* the destination square
  let currentRow = from.row + rowStep;
  let currentCol = from.col + colStep;

  while (currentRow !== to.row || currentCol !== to.col) {
    const currentIndex = getIndex(currentRow, currentCol);
    const occupant = board[currentIndex];

    // Check if any intermediate square contains a Red X (or any obstacle/piece)
    if (occupant !== null) {
      // If it's a Red X, or if sliding pieces are blocked by regular pieces too:
      if (occupant.type === 'red-x' || occupant) { 
        return true; // Path is BLOCKED!
      }
    }

    currentRow += rowStep;
    currentCol += colStep;
  }

  return false; // Path is clear
}

function isValidSelfCapture(board, fromIndex, toIndex, playerColor,game) {
  const sourcePiece = board[fromIndex];
  const targetPiece = board[toIndex];
  const playerObj = getPlayerByColor(game, playerColor);
  if (!playerObj) return false; // Safety check
  if (playerObj.canSelfCapture === false) return false; // Player is not allowed to self-capture
  // 1. Basic sanity checks
  if (!sourcePiece || sourcePiece.color !== playerColor) return false;
  if (!targetPiece || targetPiece.color !== playerColor) return false; // Must be self-capture
  if (fromIndex === toIndex) return false;

  // 2. Prevent self-capturing your own King (usually a mandatory rule in variants)
  if (targetPiece.type === 'king') {
    return false; 
  }

  // 3. Geometry & Path Validation based on piece type
  const isKnight = sourcePiece.type === 'knight';
  const isSlider = ['rook', 'bishop', 'queen'].includes(sourcePiece.type);
  const isPawn = sourcePiece.type === 'pawn';
  const isKing = sourcePiece.type === 'king'; // (Moving to a friendly non-king piece)

  if (isSlider) {
    // Check standard sliding geometry and ensure no Red X or other pieces block the path
    if (!isValidSliderGeometry(fromIndex, toIndex, sourcePiece.type)) return false;
    if (isPathBlockedByRedX(board, fromIndex, toIndex)) return false; // Reusing your raycast helper!
  } 
  else if (isKnight) {
    if (!isValidKnightGeometry(fromIndex, toIndex)) return false;
  } 
  else if (isKing) {
    if (!isValidKingGeometry(fromIndex, toIndex)) return false;
  }
  else if (isPawn) {
    // Note: Standard pawn captures are diagonal. Does your variant allow 
    // self-capturing diagonally or only forward? Adjust based on your design:
    if (!isValidPawnGeometry(board, fromIndex, toIndex, playerColor, false, game)) return false;
  }

  return true;
}

function isValidKnightGeometry(fromIndex, toIndex) {
  const from = getRowCol(fromIndex);
  const to = getRowCol(toIndex);
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);
  
  return (rowDiff === 2 && colDiff === 1) || (rowDiff === 1 && colDiff === 2);
}

function isValidSliderGeometry(fromIndex, toIndex, pieceType) {
  const from = getRowCol(fromIndex);
  const to = getRowCol(toIndex);
  const rowDiff = to.row - from.row;
  const colDiff = to.col - from.col;

  const isHorizontalOrVertical = rowDiff === 0 || colDiff === 0;
  const isDiagonal = Math.abs(rowDiff) === Math.abs(colDiff);

  if (pieceType === 'rook') return isHorizontalOrVertical;
  if (pieceType === 'bishop') return isDiagonal;
  if (pieceType === 'queen') return isHorizontalOrVertical || isDiagonal;
  
  return false;
}

function isValidKingGeometry(fromIndex, toIndex) {
  const from = getRowCol(fromIndex);
  const to = getRowCol(toIndex);
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);

  return rowDiff <= 1 && colDiff <= 1 && (rowDiff > 0 || colDiff > 0);
}

function isValidPawnGeometry(board, fromIndex, toIndex, playerColor, isCapture, game) {
  const from = getRowCol(fromIndex);
  const to = getRowCol(toIndex);
  const rowDiff = to.row - from.row;
  const colDiff = to.col - from.col;
  const playerObj = getPlayerByColor(game, playerColor);
  const direction = playerColor === 'white' ? 1 : -1;
  const startRow = playerColor === 'white' ? 1 : 6;

  if (!isCapture) {
    // Forward move (1 square, or 2 squares from starting rank if clear)
    if (colDiff !== 0) return false;
    if (rowDiff === direction && board[toIndex] === null) return true;
    if (from.row === startRow && rowDiff === 2 * direction) {
      const intermediateIndex = fromIndex + (8 * direction);
      if (board[intermediateIndex] === null && board[toIndex] === null) return true;
    }
  } else {
    // Diagonal capture (or diagonal self-capture if variant rules allow)
    if (rowDiff === direction && Math.abs(colDiff) === 1) {
      // Check normal capture target
      if (board[toIndex] !== null && board[toIndex].color !== playerColor) {
        return true;
      } else if (playerObj && playerObj.canSelfCapture && board[toIndex] !== null && board[toIndex].color === playerColor) {
        return true; // Allow self-capture if the player has the ability
      } 
      //en passant check
      if (game && game.enPassantSquare === toIndex) {
        return true; // Valid en passant capture!
      }
    }
      //TODO: consider if player is allowed to self capture based on game
  } 

  return false;
}

// Checks if the player has any legal moves available anywhere on the board
function hasAnyLegalMoves(board, playerColor, game) {
  for (let from = 0; from < board.length; from++) {
    const piece = board[from];
    if (piece && piece.color === playerColor) {
      // Test every possible target square on the 64-square board
      for (let to = 0; to < board.length; to++) {
        if (from === to) continue;
        
        // Construct a mock move object
        const mockMove = { from, to };
        
        // Quick preliminary checks to avoid heavy validation loops
        const target = board[to];
        if (target && target.type === 'red-x') continue;
        if (target && target.color === playerColor && target.type === 'king') continue; // Can't self-capture king

        // Validate using your existing comprehensive isValidMove logic
        // (We wrap player lookup safely)
        const playerId = Object.keys(game.players).find(id => game.players[id].color === playerColor);
        if (!playerId) continue;

        const validation = isValidMove(board, mockMove, playerId, game);
        if (validation.valid) {
          console.log(`Legal move found: ${piece.type} from ${from} to ${to}`);
          return true; // Found at least one legal move!
        }
      }
    }
  }
  return false;
}
/*
// Check for Insufficient Material (modified for variant custom pieces)
function isInsufficientMaterial(board) {
  const pieces = board.filter(square => square !== null && square.type !== 'red-x');
  
  // If either side has a Queen, Rook, or Pawn, material is always sufficient
  const hasMajorPieces = pieces.some(p => ['queen', 'rook', 'pawn'].some(type => type === p.type));
  if (hasMajorPieces) return false;

  const whitePieces = pieces.filter(p => p.color === 'white');
  const blackPieces = pieces.filter(p => p.color === 'black');

  // King vs King
  if (whitePieces.length === 1 && blackPieces.length === 1) return true;

  // King + Minor Piece (Bishop/Knight) vs King
  if ((whitePieces.length === 2 && blackPieces.length === 1) || (whitePieces.length === 1 && blackPieces.length === 2)) {
    const minorPiece = whitePieces.length === 2 ? whitePieces.find(p => p.type !== 'king') : blackPieces.find(p => p.type !== 'king');
    if (minorPiece && (minorPiece.type === 'bishop' || minorPiece.type === 'knight')) {
      return true;
    }
  }

  return false;
}
*/
function isInsufficientMaterial(board){
  const whiteInsufficient = hasInsufficientMaterial(board, 'white');
  const blackInsufficient = hasInsufficientMaterial(board, 'black');

  // If both players have insufficient material, it's an automatic draw
  return whiteInsufficient && blackInsufficient;
}

function hasInsufficientMaterial(board, playerColor) {
  // Extract all active pieces remaining for this player
  const pieces = [];
  
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === playerColor && p.type !== 'king' && p.type !== 'red-x') {
      pieces.push({ type: p.type, index: i });
    }
  }
  console.log("diagostics: pieces: ",pieces);
  // 1. If they have any pawns, rooks, or queens, material is ALWAYS sufficient
  const hasHeavyOrPawn = pieces.some(p => p.type === 'pawn' || p.type === 'rook' || p.type === 'queen');
  if (hasHeavyOrPawn) return false;

  // 2. Zero minor pieces (just the king) is always insufficient material
  if (pieces.length === 0) return true;

  // 3. Exactly one minor piece (Knight or single Bishop) is insufficient material
  if (pieces.length === 1) {
    return pieces[0].type === 'knight' || pieces[0].type === 'bishop';
  }

  // 4. Custom Bishop Rule: "If one player has any number of bishops that are all on the same color squares, those count as one bishop"
  const bishops = pieces.filter(p => p.type === 'bishop');
  const knights = pieces.filter(p => p.type === 'knight');

  // If there are any knights mixed with multiple pieces, it's generally sufficient (unless standard rules say otherwise)
  if (knights.length > 0) return false;

  if (bishops.length > 0) {
    // Check if every bishop is on the same color square
    // Square color can be determined by (row + col) % 2
    const firstSquareColor = (Math.floor(bishops[0].index / 8) + (bishops[0].index % 8)) % 2;
    const allSameColor = bishops.every(b => {
      const row = Math.floor(b.index / 8);
      const col = b.index % 8;
      return (row + col) % 2 === firstSquareColor;
    });

    // If all bishops are on the same color squares, they act as a single bishop -> Insufficient
    if (allSameColor) {
      return true;
    }
  }

  return false;
}



// Master evaluation function called after every move
function evaluateGameEnding(board, currentPlayerColor, game) {
  const isKingInCheck = inCheck(board, currentPlayerColor);
  const hasMoves = hasAnyLegalMoves(board, currentPlayerColor, game);

  // 1. CHECKMATE / STALEMATE
  if (!hasMoves) {
    if (isKingInCheck) {
      // Current player has no legal moves and is in check -> CHECKMATE
      const winner = currentPlayerColor === 'white' ? 'black' : 'white';
      return { gameOver: true, reason: 'checkmate', winner };
    } else {
      // Current player has no legal moves and is NOT in check -> STALEMATE (Draw)
      return { gameOver: true, reason: 'stalemate', winner: null };
    }
  }

  // 2. INSUFFICIENT MATERIAL
  if (isInsufficientMaterial(board)) {
    return { gameOver: true, reason: 'insufficient-material', winner: null };
  }

  // 3. 50-MOVE RULE (tracked via halfmove clock in game state)
  if (game.halfmoveClock >= 100) { // 100 halfmoves = 50 full moves without capture/pawn move
    return { gameOver: true, reason: '50-move-rule', winner: null };
  }

  // 4. THREEFOLD REPETITION
  if (game.positionHistory) {
    const fenLikeKey = JSON.stringify(board) + '_' + currentPlayerColor;
    game.positionHistory[fenLikeKey] = (game.positionHistory[fenLikeKey] || 0) + 1;
    if (game.positionHistory[fenLikeKey] >= 3) {
      return { gameOver: true, reason: 'threefold-repetition', winner: null };
    }
  }

  return { gameOver: false };
}



// Export functions so server.js (and frontend) can use them
module.exports = {
  isValidMove,
  evaluateGameEnding,
  hasInsufficientMaterial
};