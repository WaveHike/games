const { createGame, place, undo } = require('./rules')
const TURN_MS = 30000
const TTL_MS = 24 * 3600 * 1000

function newRoom(black, key, now) {
  return { black, white: '', key, version: 1, round: 1, game: createGame('waiting'),
    deadline: 0, proposal: null, expires: now + TTL_MS }
}

function side(room, player) {
  return player === room.black ? 1 : (player === room.white ? 2 : 0)
}

function step(room, player, cmd, now) {
  const role = side(room, player)
  const g = room.game
  const result = (patch, message = '') => ({ patch, message })
  if (now >= room.expires) return result(null, '房间已过期，请重新建房')
  if (cmd.action === 'join' && !role && g.phase === 'waiting') {
    return result({ white: player, game: createGame('playing'), deadline: now + TURN_MS })
  }
  if (!role) return result(null, '房间已满或不可加入')
  if (g.phase === 'playing' && now >= room.deadline) {
    return result({ game: { ...g, phase: 'timeout', winner: 3 - g.next }, deadline: 0, proposal: null })
  }
  if (cmd.action === 'sync' || cmd.action === 'join') return result(null)
  if (cmd.version !== room.version) return result(null, '棋局已更新，请确认后再操作')
  if (cmd.action === 'leave') {
    return result({ game: { ...g, phase: 'closed', winner: 0 }, deadline: 0, proposal: null })
  }
  if (!room.white || g.phase === 'closed') return result(null, '当前无法操作')
  if (cmd.action === 'move') {
    if (g.phase !== 'playing' || g.next !== role) return result(null, '当前不能落子')
    const game = place(g, cmd.index)
    if (game === g) return result(null, '该位置不能落子')
    return result({ game, proposal: null, deadline: game.phase === 'playing' ? now + TURN_MS : 0 })
  }
  if (cmd.action === 'undo' || cmd.action === 'restart') {
    if (room.proposal) return result(null, '已有待处理的请求')
    if (cmd.action === 'undo' && !g.history.length) return result(null, '尚无落子')
    return result({ proposal: { action: cmd.action, by: role } })
  }
  if (cmd.action === 'accept' || cmd.action === 'decline') {
    if (!room.proposal || room.proposal.by === role) return result(null, '没有对方的请求')
    if (cmd.action === 'decline') return result({ proposal: null })
    const restart = room.proposal.action === 'restart'
    return result({ game: restart ? createGame('playing') : undo(g), proposal: null,
      round: room.round + (restart ? 1 : 0), deadline: now + TURN_MS })
  }
  return result(null, '未知操作')
}

function snapshot(r, player, now) {
  return { code: r._id, role: side(r, player), version: r.version, round: r.round,
    game: r.game, deadline: r.deadline, proposal: r.proposal, now }
}
module.exports = { newRoom, side, step, snapshot, TTL_MS }
