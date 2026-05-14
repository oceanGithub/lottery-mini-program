const storage = require('../../../utils/storage')

function formatTime(timestamp) {
  const d = new Date(timestamp)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

Page({
  data: {
    records: []
  },

  onShow() {
    this.loadRecords()
  },

  async loadRecords() {
    wx.showLoading({ title: '加载中...', mask: true })
    const history = await storage.getHistory()
    const records = history.map(item => Object.assign({}, item, { timeStr: formatTime(item.time) }))
    this.setData({ records })
    wx.hideLoading()
  },

  onClear() {
    wx.showModal({
      title: '清空记录',
      content: '确定清空所有抽奖记录？此操作不可恢复。',
      confirmColor: '#FF4757',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '清空中...', mask: true })
          await storage.clearHistory()
          wx.hideLoading()
          this.setData({ records: [] })
          wx.showToast({ title: '已清空', icon: 'success' })
        }
      }
    })
  }
})
