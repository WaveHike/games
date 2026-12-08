const env = require('../../cloud-env')
const { lines, present } = require('../../utils/board-view')
const { createMusic } = require('../../utils/music')

const LAST_ROOM = 'yijian-online-room-' + env
const CREATE_KEY = 'yijian-create-' + env
let initialized = false

function call(data) {
  if (!env || !wx.cloud) throw Error('请先配置微信云开发环境，步骤见项目 README.md')
  if (!initialized) {
    wx.cloud.init({ env })
    initialized = true
  }
  return wx.cloud.callFunction({ name: 'gomoku', data }).then(res => res.result)
}

Page({
  data: { lines, code: '', input: '', role: 0, version: 0, seconds: 0,
    busy: false, error: '', musicState: 'idle', musicError: '', confirmLeave: false },

  onLoad() {
    this.session = 0
    this.visible = false
    this.music = createMusic((musicState, musicError) => this.setData({ musicState, musicError }))
    const saved = wx.getStorageSync(LAST_ROOM)
    if (/^[0-9]{8}$/.test(saved)) this.setData({ code: saved })
  },
  onShow() {
    this.visible = true
    this.music.show()
    if (this.data.code) this.poll()
    clearInterval(this.clock)
    this.clock = setInterval(() => this.tick(), 250)
  },
  onHide() {
    this.visible = false
    clearTimeout(this.pollTimer)
    clearInterval(this.clock)
    this.music.hide()
  },
  onUnload() {
    this.visible = false
    this.session++
    clearTimeout(this.pollTimer)
    clearInterval(this.clock)
    this.music.destroy()
  },
  onToggleMusic() {
    if (['loading','playing'].includes(this.data.musicState)) this.music.pause()
    else this.music.play()
  },
  onInput(e) { this.setData({ input: e.detail.value.replace(/[^0-9]/g, '').slice(0, 8) }) },
  createRoom() {
    let nonce = wx.getStorageSync(CREATE_KEY)
    if (!nonce) {
      nonce = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
      wx.setStorageSync(CREATE_KEY, nonce)
    }
    this.act('create', { nonce })
  },
  joinRoom() {
    if (!/^[0-9]{8}$/.test(this.data.input)) return this.setData({ error: '请输入 8 位房间号' })
    this.act('join', { code: this.data.input })
  },
  onPoint(e) {
    if (this.data.myTurn && this.data.seconds > 0 && !this.data.confirmLeave) {
      this.act('move', { index: Number(e.currentTarget.dataset.index) })
    }
  },
  onAction(e) { this.act(e.currentTarget.dataset.action) },
  askLeave() { this.setData({ confirmLeave: true }) },
  cancelLeave() { this.setData({ confirmLeave: false }) },
  leave() { this.act('leave') },
  lobby() {
    this.session++
    this.reading = false
    clearTimeout(this.pollTimer)
    wx.removeStorageSync(LAST_ROOM)
    wx.removeStorageSync(CREATE_KEY)
    this.deadline = 0
    this.setData({ code: '', input: '', version: 0, role: 0, phase: '', busy: false, confirmLeave: false, error: '' })
  },
  tick() {
    if (!this.deadline) return
    const seconds = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000))
    if (seconds !== this.data.seconds) this.setData({ seconds })
  },
  apply(room, sent) {
    if (room.version < this.data.version) return
    const now = Date.now()
    const changed = room.version !== this.data.version || room.code !== this.data.code
    if (changed) {
      const state = present(room.game)
      const mine = room.game.next === room.role
      const proposal = room.proposal
      const proposalText = proposal ? (proposal.action === 'undo' ? '悔棋' : '重新开局') : ''
      this.setData({ ...state, code: room.code, version: room.version, role: room.role,
        round: room.round, myTurn: state.phase === 'playing' && mine,
        hint: state.phase === 'playing' ? (mine ? '轮到你落子' : '等待对方落子') : state.hint,
        showGameActions: !['waiting', 'closed'].includes(state.phase),
        proposal, proposalText, confirmLeave: state.phase !== 'closed' && this.data.confirmLeave })
      wx.setStorageSync(LAST_ROOM, room.code)
    }
    // Display an estimate. The cloud checks the exact cutoff for every move.
    this.deadline = room.deadline ? now + room.deadline - room.now - Math.min((now-sent)/2, 1500) : 0
    this.tick()
  },
  async act(action, extra = {}) {
    if (this.data.busy) return
    this.setData({ busy: true, error: '' })
    const session = this.session
    const sent = Date.now()
    try {
      const ret = await call({ action, code: this.data.code, version: this.data.version, ...extra })
      if (session !== this.session) return
      if (ret.room) {
        this.apply(ret.room, sent)
        if (action === 'create' || action === 'join') wx.removeStorageSync(CREATE_KEY)
      }
      if (ret.gone && this.data.code) this.lobby()
      if (ret.message) this.setData({ error: ret.message })
      if (action === 'leave' && ret.room && ret.room.game.phase === 'closed') this.lobby()
    } catch (err) {
      if (session === this.session) this.setData({ error: this.errorText(err) })
    } finally {
      if (session === this.session) {
        this.setData({ busy: false })
        this.schedule()
      }
    }
  },
  errorText(err) {
    return err.message || err.errMsg || '连接失败，请检查网络和云函数部署'
  },
  schedule() {
    clearTimeout(this.pollTimer)
    if (this.visible && this.data.code && this.data.phase !== 'closed') {
      const interval = this.data.phase === 'playing' ? 1500 : 2500
      this.pollTimer = setTimeout(() => this.poll(), interval)
    }
  },
  async poll() {
    if (!this.data.code || !this.visible || this.reading) return
    if (this.data.busy) return this.schedule()
    const session = this.session
    const sent = Date.now()
    this.reading = true
    try {
      const ret = await call({ action: 'sync', code: this.data.code })
      if (session !== this.session) return
      if (ret.room) this.apply(ret.room, sent)
      if (ret.gone) this.lobby()
      if (ret.message) this.setData({ error: ret.message })
      else if (this.data.error.startsWith('同步失败')) this.setData({ error: '' })
    } catch (err) {
      if (session === this.session) this.setData({ error: '同步失败，将自动重试：' + this.errorText(err) })
    } finally {
      if (session === this.session) { this.reading = false; this.schedule() }
    }
  }
})
