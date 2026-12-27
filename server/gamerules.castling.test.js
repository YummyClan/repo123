const { isValidMove } = require('./gamerules');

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

describe('Castling Rule Verification', () => {

  test('1. Valid Kingside Castling (Clean path, unmoved pieces, safe squares)', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // White King at e1 (4), White Rook at h1 (7)
    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[7] = { type: 'rook', color: 'white', hasMoved: false };

    // Black King somewhere safe so inCheck lookup works for black if needed
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Target friendly rook with king to attempt castling
    const move = { from: 4, to: 7 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(true);
    expect(res.isCastling).toBe(true);
  });

  test('2. Valid Queenside Castling (Clean path, unmoved pieces, safe squares)', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // White King at e1 (4), White Rook at a1 (0)
    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[0] = { type: 'rook', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    const move = { from: 4, to: 0 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(true);
    expect(res.isCastling).toBe(true);
  });

  test('3. Illegal Castling: Path is blocked by an intermediate piece or Red X', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[7] = { type: 'rook', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Place a Knight or Red X on f1 (5) between King (4) and Rook (7)
    board[5] = { type: 'knight', color: 'white', hasMoved: false };

    const move = { from: 4, to: 7 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
    expect(res.error).toBe('Invalid castling conditions met.');
  });

  test('4. Illegal Castling: King or Rook has already moved', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // King has moved flag set to true
    board[4] = { type: 'king', color: 'white', hasMoved: true };
    board[7] = { type: 'rook', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    const move = { from: 4, to: 7 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
    expect(res.error).toBe('Invalid castling conditions met.');
  });

  test('5. Illegal Castling: Passing through or out of an attacked square', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[7] = { type: 'rook', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    // Place an enemy Black Rook on f8 (61) firing down file F, attacking f1 (5)
    board[61] = { type: 'rook', color: 'black', hasMoved: true };

    const move = { from: 4, to: 7 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
    expect(res.error).toBe('Invalid castling conditions met.');
  });

  test('6. Illegal Castling: King and Rook on different ranks', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // King on e1 (4), but Rook moved to e2 (12)
    board[4] = { type: 'king', color: 'white', hasMoved: false };
    board[12] = { type: 'rook', color: 'white', hasMoved: false };
    board[60] = { type: 'king', color: 'black', hasMoved: false };

    const move = { from: 4, to: 12 };
    const res = isValidMove(board, move, 'p1', game);

    expect(res.valid).toBe(false);
    expect(res.error).toBe('Invalid castling conditions met.');
  });

});