const storage = require('../../utils/storage')

Page({
  data: {
    balls: [],
    groupName: '幸运大抽奖',
    groupCategory: '',
    phase: 'idle',       // idle | rolling | slowing | done
    btnText: '开始抽取',
    btnStyle: '',        // '' | 'btn-stop' | 'btn-success' | 'btn-disabled'
    droppedBall: null,
    showResult: false,
    autoReveal: false
  },

  onLoad() { this.loadBalls() },
  onShow() {
    this.loadBalls()
    this.loadAutoReveal()
  },

  async loadBalls() {
    wx.showLoading({ title: '加载中...', mask: true })
    const group = await storage.getEnabledGroup()
    this.setData({
      groupName: group ? group.name : '',
      groupCategory: group ? (group.category || '') : '',
      balls: group ? group.balls : []
    })
    wx.hideLoading()
  },

  async loadAutoReveal() {
    const autoReveal = await storage.getAutoReveal()
    this.setData({ autoReveal })
  },

  /** 点击主按钮 */
  onBtnTap() {
    const { phase } = this.data
    if (phase === 'idle') {
      this.onStart()
    } else if (phase === 'done') {
      this.onReveal()
    }
  },

  onStart() {
    if (this.data.balls.length === 0) {
      wx.showToast({ title: '未设置奖品，请先设置', icon: 'none' })
      return
    }
    this.setData({
      phase: 'rolling',
      btnText: '抽取中...',
      btnStyle: 'btn-disabled'
    })
    const machine = this.selectComponent('#lotteryMachine')
    if (machine) machine.autoSpin()
  },

  onBallDrop(e) {
    const ball = e.detail.ball
    const autoReveal = this.data.autoReveal
    this.setData({
      droppedBall: ball,
      phase: 'done',
      btnText: autoReveal ? '抽取中...' : '打开',
      btnStyle: autoReveal ? 'btn-disabled' : 'btn-success'
    }, () => {
      if (autoReveal) {
        this.onReveal()
      }
    })
  },

  async onReveal() {
    if (this.data.phase !== 'done') return
    const ball = this.data.droppedBall
    if (!ball) return
    await storage.addHistory({
      ball: { number: ball.number, color: ball.color, prize: ball.prize },
      time: Date.now()
    })
    this.setData({ showResult: true })
  },

  onCloseResult() {
    this.setData({ showResult: false })
    this.resetMachine()
  },

  resetMachine() {
    this.setData({
      phase: 'idle',
      btnText: '开始抽取',
      btnStyle: '',
      droppedBall: null
    })
    const machine = this.selectComponent('#lotteryMachine')
    if (machine) machine.reset()
  }
})
