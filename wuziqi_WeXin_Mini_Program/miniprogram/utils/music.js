// Keep only one player alive. On release, remember where the loop was paused.
const track = require('../assets/stone-garden')
const TRACK_BYTES = 384584

function createMusic(update) {
  let player = null
  let watchdog = null
  let position = 0
  let cachedFile = ''
  let wanted = false

  function clearWatchdog() {
    if (watchdog !== null) clearTimeout(watchdog)
    watchdog = null
  }

  function release() {
    clearWatchdog()
    if (!player) return
    const old = player
    player = null
    if (old.currentTime > 0) position = old.currentTime
    old.destroy()
  }

  function fail(error) {
    release()
    wanted = false
    cachedFile = ''
    position = 0
    const detail = String(error.errMsg || error.message || error)
    const code = error.errCode != null ? String(error.errCode) : ''
    console.warn('[弈间音乐]', code, detail)
    update('failed', code ? '播放错误 ' + code : detail.slice(0, 80))
  }

  function sourceFile() {
    if (cachedFile) return cachedFile
    const fs = wx.getFileSystemManager()
    const file = wx.env.USER_DATA_PATH + '/stone-garden-v2.mp3'
    // Write once per opened page so a stale or partial file is always replaced.
    fs.writeFileSync(file, track, 'base64')
    if (fs.statSync(file).size !== TRACK_BYTES) throw Error('音频文件写入不完整')
    cachedFile = file
    return file
  }

  function play() {
    if (player) return
    wanted = true
    update('loading', '')
    try {
      const path = sourceFile()
      const audio = wx.createInnerAudioContext()
      player = audio
      audio.loop = true
      audio.volume = 0.76
      audio.startTime = position
      let advancing = false
      let previousTime = null
      audio.onTimeUpdate(() => {
        if (player !== audio || advancing) return
        const t = audio.currentTime
        if (typeof t !== 'number' || !Number.isFinite(t)) return
        if (previousTime !== null && t !== previousTime) {
          advancing = true
          clearWatchdog()
          update('playing', '')
        }
        previousTime = t
      })
      audio.onError(error => { if (player === audio) fail(error) })
      audio.onPause(() => {
        if (player !== audio) return
        release()
        update('idle', '')
      })
      watchdog = setTimeout(() => {
        if (player === audio) fail(Error('播放器未开始播放，请重试'))
      }, 8000)
      audio.src = path
      const start = () => {
        if (player !== audio) return
        try { audio.play() } catch (error) { fail(error) }
      }
      if (typeof wx.setInnerAudioOption === 'function') {
        wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true, complete: start })
      } else {
        start()
      }
    } catch (error) {
      fail(error)
    }
  }

  return {
    play,
    pause() { wanted = false; release(); update('idle', '') },
    hide() { release(); if (wanted) update('idle', '') },
    show() { if (wanted) play() },
    destroy() { wanted = false; release() }
  }
}

module.exports = { createMusic }
