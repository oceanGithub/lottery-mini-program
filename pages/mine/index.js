const storage = require('../../utils/storage')
const app = getApp()

Page({
  data: {
    userInfo: null,
    isLoggedIn: false,
    nickName: '',
    tempAvatarUrl: ''
  },

  onShow() {
    this.loadProfile()
  },

  async loadProfile() {
    const profile = await storage.getUserProfile()
    if (profile) {
      this.setData({
        userInfo: profile,
        isLoggedIn: true
      })
      app.globalData.userInfo = profile
    }
  },

  onChooseAvatar(e) {
    this.setData({ tempAvatarUrl: e.detail.avatarUrl })
  },

  onNickInput(e) {
    this.setData({ nickName: e.detail.value })
  },

  async onLogin() {
    const { nickName, tempAvatarUrl } = this.data
    if (!nickName.trim()) {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }
    wx.showLoading({ title: '授权中...', mask: true })
    try {
      let avatarUrl = ''
      if (tempAvatarUrl) {
        try {
          avatarUrl = await storage.uploadAvatar(tempAvatarUrl)
        } catch (uploadErr) {
          console.error('头像上传失败:', uploadErr)
        }
      }
      const profile = await storage.saveUserProfile({
        nickName: nickName.trim(),
        avatarUrl
      })
      this.setData({
        userInfo: profile,
        isLoggedIn: true
      })
      app.globalData.userInfo = profile
      wx.hideLoading()
      wx.showToast({ title: '授权成功', icon: 'success' })
    } catch (e) {
      wx.hideLoading()
      console.error('授权失败:', e)
      wx.showModal({
        title: '授权失败',
        content: e.message || '请确认云数据库已创建 users 集合',
        showCancel: false
      })
    }
  },

  goToHistory() {
    wx.navigateTo({ url: '/pages/mine/history/index' })
  }
})
