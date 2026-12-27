const { isValidMove, evaluateGameEnding } = require('./gamerules');

function createEmptyBoard() {
  return new Array(64).fill(null);
}

function createMockGame() {
  return {
    phase: 'playing',
    turn: 'white',
    halfmoveClock: 0,
    enPassantSquare: null,
    players: {
      'p1': { color: 'white', canSelfCapture: false },
      'p2': { color: 'black', canSelfCapture: false }
    },
    positionHistory: {}
  };
}

describe('In-Depth Checkmate and Check-Evaluation Tests', () => {

  test('Checkmate 1: Back-Rank Mate (Rook attacking trapped King on the back row)', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    // Kings required for board validation
    board[4] = { type: 'king', color: 'white', hasMoved: true };
    
    // Black King trapped on h8 (index 63), blocked by own pawns on f7, g7, h7 (indices 53, 54, 55)
    board[63] = { type: 'king', color: 'black', hasMoved: true };
    board[53] = { type: 'pawn', color: 'black', hasMoved: true };
    board[54] = { type: 'pawn', color: 'black', hasMoved: true };
    board[55] = { type: 'pawn', color: 'black', hasMoved: true };

    // White Rook on a8 (index 56) attacking horizontally across rank 8 to h8
    board[56] = { type: 'rook', color: 'white', hasMoved: true };

    const status = evaluateGameEnding(board, 'black', game);
    expect(status.gameOver).toBe(true);
    expect(status.reason).toBe('checkmate');
    expect(status.winner).toBe('white');
  });


  test('False Positive Check: Should NOT trigger checkmate if the King can capture the attacker', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: true };

    // Black King on e8 (index 60)
    board[60] = { type: 'king', color: 'black', hasMoved: true };

    // White Rook checks the king by landing directly next to it on e7 (index 52) unsupported!
    // Since the rook is unprotected, the Black King can legally capture it.
    board[52] = { type: 'rook', color: 'white', hasMoved: true };

    const status = evaluateGameEnding(board, 'black', game);
    
    // The game must NOT be over because the king has a legal capture move!
    expect(status.gameOver).toBe(false);
  });

  test('False Positive Check: Should NOT trigger checkmate if an intervening piece can block the check', () => {
    const board = createEmptyBoard();
    const game = createMockGame();

    board[4] = { type: 'king', color: 'white', hasMoved: true };

    // Black King on e8 (index 60)
    board[60] = { type: 'king', color: 'black', hasMoved: true };
    // Black Rook available on a8 (index 56) that can step in to block, or a Black Bishop on c8 (index 58)
    board[58] = { type: 'bishop', color: 'black', hasMoved: false };

    // White Rook delivering check from e1 (index 4) up the file to e8? No, white king is at 4. 
    // Let's place White Rook on e1 (index 4? No, king is there). Let's place White Rook on e2 (index 12) checking Black King on e8 (index 60).
    board[12] = { type: 'rook', color: 'white', hasMoved: true };

    const status = evaluateGameEnding(board, 'black', game);

    // Should NOT be checkmate because the black bishop (or king stepping aside) can handle it.
    expect(status.gameOver).toBe(false);
  });

});