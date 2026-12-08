const { createMusic } = require('../../utils/music')
const { createGame, place, undo } = require('../../utils/gomoku')
const TURN_SECONDS = 30
const { lines, present } = require('../../utils/board-view')

Page({
  data: Object.assign({ lines, round: 1, confirming: false, musicState: 'idle', musicError: '', seconds: TURN_SECONDS }, present(createGame())),

  onLoad() {
    this.music = createMusic((musicState, musicError) => this.setData({ musicState, musicError }))
    this.game = createGame()
    this.deadline = 0
    this.timer = null
    this.visible = true
  },

  onShow() {
    this.visible = true
    this.tick()
    this.watchClock()
    this.music.show()
  },

  onHide() {
    this.music.hide()
    this.visible = false
    this.stopClock()
  },

  onUnload() {
    this.music.destroy()
    this.visible = false
    this.stopClock()
  },

  openOnline() {
    wx.navigateTo({ url: '/pages/online/online' })
  },

  onToggleMusic() {
    if (this.data.musicState === 'loading' || this.data.musicState === 'playing') this.music.pause()
    else this.music.play()
  },

  stopClock() {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  },

  watchClock() {
    if (this.visible && this.deadline && this.timer === null) {
      this.timer = setInterval(() => this.tick(), 200)
    }
  },

  // Check the same absolute deadline for both UI ticks and incoming actions.
  expireIfDue(now = Date.now()) {
    if (!this.deadline || now < this.deadline) return false
    const game = Object.assign({}, this.game, {
      phase: 'timeout', winner: 3 - this.game.next
    })
    this.render(game, { confirming: false })
    return true
  },

  tick() {
    const now = Date.now()
    if (!this.deadline || this.expireIfDue(now)) return
    const seconds = Math.ceil((this.deadline - now) / 1000)
    if (seconds !== this.data.seconds) this.setData({ seconds })
  },

  render(game, extra = {}) {
    this.game = game
    const playing = game.phase === 'playing'
    this.deadline = playing ? Date.now() + TURN_SECONDS * 1000 : 0
    if (!playing) this.stopClock()
    this.setData(Object.assign(present(game), { seconds: playing ? TURN_SECONDS : 0 }, extra))
    this.watchClock()
  },

  onPoint(event) {
    if (this.expireIfDue() || this.data.confirming) return
    const cell = Number(event.currentTarget.dataset.index)
    const next = place(this.game, cell)
    if (next !== this.game) this.render(next)
  },

  onUndo() {
    if (this.expireIfDue() || this.data.confirming) return
    const next = undo(this.game)
    if (next !== this.game) this.render(next)
  },

  onPrimary() {
    if (this.expireIfDue() || this.data.confirming) return
    if (this.game.phase === 'playing' && this.game.history.length) {
      this.setData({ confirming: true })
      return
    }
    if (this.game.phase === 'playing') return
    this.startRound()
  },

  onCancel() {
    if (this.expireIfDue()) return
    this.setData({ confirming: false })
  },

  onConfirm() {
    if (!this.expireIfDue() && this.data.confirming) this.startRound()
  },

  startRound() {
    const round = this.game.phase === 'ready' ? 1 : this.data.round + 1
    this.render(createGame('playing'), { round, confirming: false })
  }
})
