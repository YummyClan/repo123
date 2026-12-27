const { isValidMove, evaluateGameEnding } = require('./gamerules');

function createEmptyBoard() {
  return new Array(64).fill(null);
}

function createMockGame(customPlayers = {}) {
  return {
    phase: 'playing',
    turn: 'white',
    halfmoveClock: 0,
    enPassantSquare: null,
    players: {
      'p1': { color: 'white', canSelfCapture: false, ...customPlayers.white },
      'p2': { color: 'black', canSelfCapture: false, ...customPlayers.black }
    },
    positionHistory: {}
  };
}

describe('Chess Variant Rules & Move Validation', () => {

  test('1. Should allow basic legal pawn move and block illegal non-pawn-like movement', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Must include Kings so inCheck() simulation doesn't fail
    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Place White Pawn on index 12 (e2)
    board[12] = { type: 'pawn', color: 'white', hasMoved: false };

    // Valid: 1 square forward to index 20 (e3)
    const move1 = { from: 12, to: 20 };
    const res1 = isValidMove(board, move1, 'p1', game);
    expect(res1.valid).toBe(true);

    // Invalid: moving sideways like a rook
    const move2 = { from: 12, to: 13 };
    const res2 = isValidMove(board, move2, 'p1', game);
    expect(res2.valid).toBe(false);
  });

  test('2. Should prevent sliding pieces (Rook/Bishop) from moving through Red X obstacles or other pieces', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Place White Rook at index 0 (a1)
    board[0] = { type: 'rook', color: 'white', hasMoved: false };
    
    // Place a Red X obstacle at index 3 (d1) blocking the rook's path
    board[3] = { type: 'red-x', color: null };

    // Try to slide past the Red X to index 7 (h1)
    const move = { from: 0, to: 7 };
    const res = isValidMove(board, move, 'p1', game);
    
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Path is blocked');
  });

  test('3. Should block moves that leave or put the player’s King in check (Pin verification)', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Place White King at index 4 (e1)
    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Place White Rook at index 12 (e2) in front of the king
    board[12] = { type: 'rook', color: 'white', hasMoved: false };
    // Place Black Rook at index 60? No, let's put Black Rook at index 60 (e8) — wait, king is at 60, let's put Black Rook at index 60 on e8? Let's use index 28 (e4) or index 60 if king is elsewhere. Let's put Black Rook at index 60? Wait, king is at 60. Let's put Black Rook on index 52 (e6) or 60? Let's put Black Rook on index 60 (oh wait, king is on 60, let's put Black Rook on index 60? No, two pieces can't share a square).
    // Let's place Black Rook at index 60? No, let's put Black King at index 56 (a7) and Black Rook at index 60 (e8).
    board[60] = { type: 'rook', color: 'black', hasMoved: true }; // Black Rook on e8
    board[56] = { type: 'king', color: 'black', hasMoved: true }; // Black King moved out of the way

    // Try to move the pinned white rook off the file (from 12 to 13), exposing the king to check
    const move = { from: 12, to: 13 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
    expect(res.error).toContain('King would be in check');
  });

  test('4. Should detect Checkmate correctly and end the game', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Back-rank checkmate setup:
    // Black King trapped on index 63 (h8), blocked by own pawns on f7, g7, h7 (indices 53, 54, 55)
    board[63] = { type: 'king', color: 'black', hasMoved: true };
    board[53] = { type: 'pawn', color: 'black', hasMoved: true };
    board[54] = { type: 'pawn', color: 'black', hasMoved: true };
    board[55] = { type: 'pawn', color: 'black', hasMoved: true };

    // White Rook delivering checkmate on index 59 (d8) or index 56 (a8) — wait, a8 rook attacks down rank 8 to h8!
    board[56] = { type: 'rook', color: 'white', hasMoved: true }; 
    board[4] = { type: 'king', color: 'white', hasMoved: true }; // White king safely away

    const gameStatus = evaluateGameEnding(board, 'black', game);

    expect(gameStatus.gameOver).toBe(true);
    expect(gameStatus.reason).toBe('checkmate');
    expect(gameStatus.winner).toBe('white');
  });

  test('5. Should detect Stalemate (Draw) when a player has no legal moves and is NOT in check', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Lone Black King trapped in a corner (index 63 - h8) with no moves, but NOT in check
    board[63] = { type: 'king', color: 'black', hasMoved: true };
    // White Queen at index 46 (g7) and White King at index 45 (f7) boxing it out without attacking it directly
    board[46] = { type: 'queen', color: 'white', hasMoved: true };
    board[45] = { type: 'king', color: 'white', hasMoved: true };
    board[4] = { type: 'king', color: 'white', hasMoved: true };

    const gameStatus = evaluateGameEnding(board, 'black', game);

    expect(gameStatus.gameOver).toBe(true);
    expect(gameStatus.reason).toBe('stalemate');
    expect(gameStatus.winner).toBeNull();
  });

  test('6. Should recognize Insufficient Material draws', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // King vs King configuration
    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    const gameStatus = evaluateGameEnding(board, 'white', game);

    expect(gameStatus.gameOver).toBe(true);
    expect(gameStatus.reason).toBe('insufficient-material');
  });

});