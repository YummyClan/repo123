const { isValidMove } = require('./gamerules');

function createEmptyBoard() {
  return new Array(64).fill(null);
}

function createMockGame(customPlayers = {}) {
  return {
    phase: 'playing',
    turn: 'white',
    halfmoveClock: 0,
    enPassantSquare: null, // This is set when a pawn double-steps
    players: {
      'p1': { color: 'white', canSelfCapture: false, ...customPlayers.white },
      'p2': { color: 'black', canSelfCapture: false, ...customPlayers.black }
    },
    positionHistory: {}
  };
}

describe('En Passant Rule Verification', () => {

  test('1. Valid White En Passant Capture', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Required kings for board validation
    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    // White pawn positioned on index 36 (e5)
    board[36] = { type: 'pawn', color: 'white', hasMoved: true };
    
    // Black pawn that just double-stepped lands on index 37 (f5), 
    // making index 45 (f6) the active enPassantSquare target
    board[37] = { type: 'pawn', color: 'black', hasMoved: true };
    game.enPassantSquare = 45; // f6

    // White pawn captures diagonally into the en passant target square
    const move = { from: 36, to: 45 }; // e5 -> f6
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(true);
  });

  test('2. Valid Black En Passant Capture', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    // Black pawn positioned on index 28 (e4)
    board[28] = { type: 'pawn', color: 'black', hasMoved: true };
    
    // White pawn that double-stepped to index 27 (d4), 
    // making index 19 (d3) the active enPassantSquare target
    board[27] = { type: 'pawn', color: 'white', hasMoved: true };
    game.enPassantSquare = 19; // d3

    // Black pawn captures diagonally into the en passant target square
    const move = { from: 28, to: 19 }; // e4 -> d3
    const res = isValidMove(board, move, 'p2', game);

    expect(res.valid).toBe(true);
  });

  test('3. Illegal En Passant: No active enPassantSquare target set in game state', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    // White pawn on e5 (36), but game.enPassantSquare is null
    board[36] = { type: 'pawn', color: 'white', hasMoved: true };
    board[37] = { type: 'pawn', color: 'black', hasMoved: true };
    game.enPassantSquare = null;

    const move = { from: 36, to: 45 }; // Trying to capture en passant when none is available
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
  });

  test('4. Illegal En Passant: Trying to capture into an unrelated square even if enPassantSquare is set', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    board[36] = { type: 'pawn', color: 'white', hasMoved: true };
    game.enPassantSquare = 45; // f6 is the valid EP target, but we move somewhere else

    const move = { from: 36, to: 44 }; // e5 -> e6 (normal forward move)
    // Note: If e6 is empty, a normal forward move is valid, but if we target a non-EP diagonal square:
    const diagonalMove = { from: 36, to: 35 }; // d5 (empty diagonal)

    const res = isValidMove(board, diagonalMove, 'p1', game);
    expect(res.valid).toBe(false);
  });

});