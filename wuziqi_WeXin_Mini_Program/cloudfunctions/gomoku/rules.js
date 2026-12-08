const SIZE = 15
const AXES = [[0, 1], [1, 0], [1, 1], [1, -1]]

function createGame(phase = 'ready') {
  return {
    phase,
    board: Array(SIZE * SIZE).fill(0),
    history: [],
    next: 1,
    winner: 0,
    winningCells: []
  }
}

function inside(row, col) {
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE
}

function winningCells(board, index, color) {
  const row = Math.floor(index / SIZE)
  const col = index % SIZE
  const hits = new Set()
  for (const [dr, dc] of AXES) {
    const run = [index]
    for (const sign of [-1, 1]) {
      let r = row + dr * sign
      let c = col + dc * sign
      while (inside(r, c) && board[r * SIZE + c] === color) {
        run.push(r * SIZE + c)
        r += dr * sign
        c += dc * sign
      }
    }
    if (run.length >= 5) run.forEach(cell => hits.add(cell))
  }
  return Array.from(hits)
}

function place(game, index) {
  if (game.phase !== 'playing' || !Number.isInteger(index) ||
      index < 0 || index >= game.board.length || game.board[index] !== 0) return game
  const board = game.board.slice()
  board[index] = game.next
  const history = game.history.concat(index)
  const hits = winningCells(board, index, game.next)
  const winner = hits.length ? game.next : 0
  let phase = 'playing'
  if (winner) phase = 'won'
  else if (history.length === board.length) phase = 'draw'
  return { phase, board, history, next: 3 - game.next, winner, winningCells: hits }
}

function undo(game) {
  if (!game.history.length) return game
  const history = game.history.slice()
  const index = history.pop()
  const board = game.board.slice()
  const next = board[index]
  board[index] = 0
  return { phase: 'playing', board, history, next, winner: 0, winningCells: [] }
}

module.exports = { SIZE, createGame, place, undo }
