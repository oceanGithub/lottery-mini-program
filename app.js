App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
      return
    }
    wx.cloud.init({
      env: 'cloud1-d1g97i8u6c9e8d3bb',
      traceUser: true
    })

    // 旧数据迁移到云端
    this.migrateLocalData()
    // 加载用户资料
    this.loadUserProfile()
  },

  async loadUserProfile() {
    const storage = require('./utils/storage')
    const profile = await storage.getUserProfile()
    if (profile) {
      this.globalData.userInfo = profile
    }
  },

  async migrateLocalData() {
    const MIGRATE_KEY = 'cloud_migrated'
    if (wx.getStorageSync(MIGRATE_KEY)) return

    const db = wx.cloud.database()
    const oldGroups = wx.getStorageSync('groups')
    const oldHistory = wx.getStorageSync('history')
    const oldAutoReveal = wx.getStorageSync('autoReveal')

    try {
      wx.showLoading({ title: '数据迁移中...', mask: true })
      // 检查云端是否已有数据
      const { data } = await db.collection('groups').get()
      if (data.length === 0 && oldGroups && oldGroups.length > 0) {
        // 迁移分组配置
        await db.collection('groups').add({
          data: {
            groups: oldGroups,
            autoReveal: !!oldAutoReveal,
            updatedAt: db.serverDate()
          }
        })
      }

      if (oldHistory && oldHistory.length > 0) {
        // 检查云端历史是否为空
        const { data: histData } = await db.collection('history').get()
        if (histData.length === 0) {
          // 批量迁移历史记录
          for (const record of oldHistory) {
            await db.collection('history').add({
              data: { ball: record.ball, time: record.time }
            })
          }
        }
      }

      // 清除本地旧数据
      wx.removeStorageSync('groups')
      wx.removeStorageSync('balls')
      wx.removeStorageSync('history')
      wx.removeStorageSync('autoReveal')
      wx.setStorageSync(MIGRATE_KEY, true)
    } catch (e) {
      console.error('数据迁移失败:', e)
      // 迁移失败不清除本地数据，下次启动重试
    } finally {
      wx.hideLoading()
    }
  },

  globalData: {}
})
