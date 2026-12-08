const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const { newRoom, side, step, snapshot, TTL_MS } = require('./room')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const rooms = db.collection('gomoku_rooms')
const read = async code => (await rooms.where({ _id: code }).limit(1).get()).data[0]
const error = (message, gone = false) => ({ message, gone })

// The same create request always maps to the same candidate codes, even after a lost reply.
async function create(player, nonce) {
  if (!/^[a-z0-9-]{8,80}$/i.test(nonce || '')) return error('建房请求无效')
  const key = crypto.createHash('sha256').update(player + ':' + nonce).digest('hex')
  for (let attempt = 0; attempt < 5; attempt++) {
    const hash = crypto.createHash('sha256').update(key + ':' + attempt).digest()
    const code = String(10000000 + (hash.readUInt32BE(0) % 90000000))
    const now = Date.now()
    const room = { _id: code, ...newRoom(player, key, now) }
    try {
      await rooms.add({ data: room })
      return { room: snapshot(room, player, now) }
    } catch (err) {
      const existing = await read(code)
      if (!existing) throw err
      if (existing.key === key) return { room: snapshot(existing, player, now) }
    }
  }
  return error('建房繁忙，请重试')
}

exports.main = async (event = {}) => {
  const player = cloud.getWXContext().OPENID
  if (!player) return error('请从微信小程序进入')
  if (event.action === 'create') return create(player, event.nonce)
  if (!/^[0-9]{8}$/.test(event.code || '')) return error('请输入 8 位房间号')
  for (let attempt = 0; attempt < 5; attempt++) {
    const room = await read(event.code)
    const now = Date.now()
    if (!room || now >= room.expires) return error('房间不存在或已过期', true)
    const role = side(room, player)
    const { patch, message } = step(room, player, event, now)
    if (!patch) {
      if (!role) return error(message || '无法进入该房间', true)
      return { room: snapshot(room, player, now), message }
    }
    const next = { ...patch, version: room.version + 1, expires: now + TTL_MS }
    // Compare-and-set makes seat claims, clock expiry and moves atomic across devices.
    const fields = { ...next }
    if (next.game) fields.game = db.command.set(next.game)
    if (next.proposal) fields.proposal = db.command.set(next.proposal)
    const write = await rooms.where({ _id: room._id, version: room.version }).update({ data: fields })
    if (write.stats.updated === 1) {
      return { room: snapshot({ ...room, ...next }, player, Date.now()), message }
    }
  }
  return error('房间正在同步，请重试')
}
