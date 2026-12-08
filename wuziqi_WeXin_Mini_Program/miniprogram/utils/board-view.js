const { SIZE } = require('./gomoku')
const LETTERS = 'ABCDEFGHIJKLMNO'
const STAR_POINTS = [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]]
const lines = Array.from({ length: SIZE }, (_, i) => ({
  id: i, position: (100 * i / (SIZE - 1)) + '%',
  letter: LETTERS[i], number: SIZE - i
}))

function present(game) {
  const count = game.history.length
  const last = count ? game.history[count - 1] : -1
  const winning = new Set(game.winningCells)
  const rows = Array.from({ length: SIZE }, (_, r) => ({
    id: r,
    cells: lines.map(({ id: c }) => {
      const id = r * SIZE + c
      return {
        id, color: game.board[id], last: id === last, win: winning.has(id),
        star: STAR_POINTS.some(([sr, sc]) => sr === r && sc === c)
      }
    })
  }))
  const who = game.winner || game.next
  const name = who === 1 ? '黑方' : '白方'
  const isDraw = game.phase === 'draw'
  const hint = {
    waiting: '等待好友加入', closed: '房间已关闭', ready: '黑方先行', playing: name + '落子', won: name + '获胜', draw: '满盘和棋',
    timeout: (game.next === 1 ? '黑方' : '白方') + '超时，' + name + '获胜'
  }[game.phase]
  return {
    rows, count, phase: game.phase, hint,
    focus: isDraw ? 0 : who,
    lastLabel: last < 0 ? '—' : LETTERS[last % SIZE] + (SIZE - Math.floor(last / SIZE)),
    canUndo: count > 0, emptyRound: game.phase === 'playing' && count === 0
  }
}

module.exports = { lines, present }
