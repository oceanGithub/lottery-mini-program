const storage = require('../../utils/storage')

const presetColors = [
  '#FF4757', '#FF6B81', '#FFA502', '#2ED573',
  '#1E90FF', '#A55EEA', '#FF9FF3', '#54A0FF',
  '#FF6348', '#7BED9F', '#70A1FF', '#D980FA',
  '#ECCC68', '#FF7979', '#55E6C1', '#F8A5C2'
]

Page({
  data: {
    groups: [],
    autoReveal: false,
    expandedGroupId: null,
    showGroupCreator: false,
    groupNameInput: '',
    categoryInput: '',
    showGroupEditor: false,
    editingGroupId: null,
    editGroupNameInput: '',
    editGroupCategoryInput: '',
    showEditor: false,
    editingGroupId: null,
    editingIndex: -1,
    form: {
      number: '',
      color: '#FF4757',
      prize: ''
    },
    presetColors
  },

  async onShow() {
    wx.showLoading({ title: '加载中...', mask: true })
    await this.loadGroups()
    const autoReveal = await storage.getAutoReveal()
    this.setData({ autoReveal })
    wx.hideLoading()
  },

  async loadGroups() {
    const groups = await storage.getGroups()
    this.setData({ groups })
  },

  async onToggleAutoReveal(e) {
    const val = e.detail.value
    await storage.setAutoReveal(val)
    this.setData({ autoReveal: val })
  },

  // ========== 分组操作 ==========

  onExpandGroup(e) {
    const id = e.currentTarget.dataset.id
    this.setData({
      expandedGroupId: this.data.expandedGroupId === id ? null : id
    })
  },

  onShowGroupCreator() {
    this.setData({ showGroupCreator: true, groupNameInput: '', categoryInput: '' })
  },

  onCloseGroupCreator() {
    this.setData({ showGroupCreator: false })
  },

  onGroupNameInput(e) {
    this.setData({ groupNameInput: e.detail.value })
  },

  onCategoryInput(e) {
    this.setData({ categoryInput: e.detail.value })
  },

  async onCreateGroup() {
    const name = this.data.groupNameInput.trim()
    if (!name) {
      wx.showToast({ title: '请输入分组名称', icon: 'none' })
      return
    }
    const category = this.data.categoryInput.trim()
    wx.showLoading({ title: '创建中...', mask: true })
    const groups = await storage.getGroups()
    groups.push({
      id: Date.now(),
      name,
      category,
      balls: [],
      enabled: false
    })
    await storage.setGroups(groups)
    wx.hideLoading()
    this.setData({ groups, showGroupCreator: false })
    wx.showToast({ title: '已创建', icon: 'success' })
  },

  onEditGroupInfo(e) {
    const id = e.currentTarget.dataset.id
    const group = this.data.groups.find(g => g.id === id)
    if (!group) return
    this.setData({
      showGroupEditor: true,
      editingGroupId: id,
      editGroupNameInput: group.name,
      editGroupCategoryInput: group.category || ''
    })
  },

  onCloseGroupEditor() {
    this.setData({ showGroupEditor: false })
  },

  onEditGroupNameInput(e) {
    this.setData({ editGroupNameInput: e.detail.value })
  },

  onEditCategoryInput(e) {
    this.setData({ editGroupCategoryInput: e.detail.value })
  },

  async onSaveGroupInfo() {
    const { editingGroupId, editGroupNameInput, editGroupCategoryInput } = this.data
    const name = editGroupNameInput.trim()
    if (!name) {
      wx.showToast({ title: '请输入分组名称', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中...', mask: true })
    const groups = await storage.getGroups()
    const target = groups.find(g => g.id === editingGroupId)
    if (!target) { wx.hideLoading(); return }
    target.name = name
    target.category = editGroupCategoryInput.trim()
    await storage.setGroups(groups)
    wx.hideLoading()
    this.setData({ groups, showGroupEditor: false })
    wx.showToast({ title: '已更新', icon: 'success' })
  },

  onDeleteGroup(e) {
    const id = e.currentTarget.dataset.id
    const group = this.data.groups.find(g => g.id === id)
    if (!group || group.id === 'default') return

    wx.showModal({
      title: '删除分组',
      content: `确定删除分组"${group.name}"？`,
      confirmColor: '#FF4757',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...', mask: true })
          let groups = await storage.getGroups()
          groups = groups.filter(g => g.id !== id)
          if (group.enabled && groups.length > 0) {
            groups[0].enabled = true
          }
          await storage.setGroups(groups)
          wx.hideLoading()
          this.setData({ groups })
          wx.showToast({ title: '已删除', icon: 'success' })
        }
      }
    })
  },

  async onToggleGroup(e) {
    const id = e.currentTarget.dataset.id
    const val = e.detail.value
    await storage.setEnabled(val ? id : null)
    const updated = await storage.getGroups()
    this.setData({ groups: updated })
  },

  onReset() {
    wx.showModal({
      title: '恢复默认',
      content: '将重置默认分组中的球体为初始配置，确定继续？',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '重置中...', mask: true })
          const groups = await storage.resetDefaultGroup()
          wx.hideLoading()
          this.setData({ groups })
          wx.showToast({ title: '已恢复默认', icon: 'success' })
        }
      }
    })
  },

  // ========== 球体操作 ==========

  async onAddBall(e) {
    const groupId = e.currentTarget.dataset.groupId
    const groups = await storage.getGroups()
    const group = groups.find(g => g.id === groupId)
    if (!group) return
    if (group.balls.length >= 20) {
      wx.showToast({ title: '最多20个球体', icon: 'none' })
      return
    }
    this.setData({
      showEditor: true,
      editingGroupId: groupId,
      editingIndex: -1,
      form: {
        number: this.getNextNumber(group.balls),
        color: presetColors[group.balls.length % presetColors.length],
        prize: ''
      }
    })
  },

  onEditBall(e) {
    const groupId = e.currentTarget.dataset.groupId
    const index = e.currentTarget.dataset.index
    const group = this.data.groups.find(g => g.id === groupId)
    if (!group) return
    const ball = group.balls[index]
    this.setData({
      showEditor: true,
      editingGroupId: groupId,
      editingIndex: index,
      form: {
        number: ball.number,
        color: ball.color,
        prize: ball.prize
      }
    })
  },

  onCloseEditor() {
    this.setData({ showEditor: false })
  },

  preventTap() {},

  onInputNumber(e) {
    this.setData({ 'form.number': e.detail.value })
  },

  onInputPrize(e) {
    this.setData({ 'form.prize': e.detail.value })
  },

  onSelectColor(e) {
    this.setData({ 'form.color': e.currentTarget.dataset.color })
  },

  async onSave() {
    const { form, editingGroupId, editingIndex, groups } = this.data

    if (!form.number.trim()) {
      wx.showToast({ title: '请输入号码', icon: 'none' })
      return
    }
    if (!form.prize.trim()) {
      wx.showToast({ title: '请输入奖品', icon: 'none' })
      return
    }

    const newBall = {
      id: editingIndex >= 0
        ? groups.find(g => g.id === editingGroupId).balls[editingIndex].id
        : Date.now(),
      number: form.number.trim(),
      color: form.color,
      prize: form.prize.trim()
    }

    wx.showLoading({ title: '保存中...', mask: true })
    const allGroups = await storage.getGroups()
    const group = allGroups.find(g => g.id === editingGroupId)
    if (!group) { wx.hideLoading(); return }

    if (editingIndex >= 0) {
      group.balls[editingIndex] = newBall
    } else {
      group.balls.push(newBall)
    }

    await storage.setGroups(allGroups)
    wx.hideLoading()
    this.setData({ groups: allGroups, showEditor: false })

    wx.showToast({
      title: editingIndex >= 0 ? '已更新' : '已添加',
      icon: 'success'
    })
  },

  onDeleteBall(e) {
    const groupId = e.currentTarget.dataset.groupId
    const index = e.currentTarget.dataset.index
    const group = this.data.groups.find(g => g.id === groupId)
    if (!group) return
    const ball = group.balls[index]

    wx.showModal({
      title: '确认删除',
      content: `确定删除球体 ${ball.number}？`,
      confirmColor: '#FF4757',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...', mask: true })
          const allGroups = await storage.getGroups()
          const target = allGroups.find(g => g.id === groupId)
          if (target) {
            target.balls = target.balls.filter((_, i) => i !== index)
            await storage.setGroups(allGroups)
            wx.hideLoading()
            this.setData({ groups: allGroups })
            wx.showToast({ title: '已删除', icon: 'success' })
          } else {
            wx.hideLoading()
          }
        }
      }
    })
  },

  // ========== 工具 ==========

  getNextNumber(balls) {
    if (balls.length === 0) return '01'
    const nums = balls.map(b => parseInt(b.number) || 0)
    const maxNum = Math.max.apply(null, nums)
    return String(maxNum + 1).padStart(2, '0')
  }
})
