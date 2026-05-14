/**
 * 云存储工具 - 管理分组配置和抽奖历史
 * 所有操作均基于微信云开发数据库
 */

let _db = null
function getDb() {
  if (!_db) _db = wx.cloud.database()
  return _db
}

// 默认球体配置
const defaultBalls = [
  { id: 1, number: '01', color: '#FF4757', prize: '运动十分钟' },
  { id: 2, number: '02', color: '#FF6B81', prize: '洗碗筷' },
  { id: 3, number: '03', color: '#FFA502', prize: '做饭' }
]

// 内存缓存
let _groupsCache = null
let _configDocId = null

// ========== 分组管理 ==========

async function getGroups() {
  if (_groupsCache) return _groupsCache

  const { data } = await getDb().collection('groups').get()

  if (data.length === 0) {
    // 首次使用：创建默认配置
    const defaultGroups = [{
      id: 'default',
      name: '默认分组',
      category: '综合',
      balls: defaultBalls,
      enabled: true
    }]
    const res = await getDb().collection('groups').add({
      data: { groups: defaultGroups, autoReveal: false, updatedAt: getDb().serverDate() }
    })
    _configDocId = res._id
    _groupsCache = defaultGroups
    return defaultGroups
  }

  _configDocId = data[0]._id
  _groupsCache = data[0].groups || []
  return _groupsCache
}

async function _getConfigDocId() {
  if (_configDocId) return _configDocId
  await getGroups()
  return _configDocId
}

async function setGroups(groups) {
  _groupsCache = groups
  const docId = await _getConfigDocId()
  await getDb().collection('groups').doc(docId).update({
    data: { groups, updatedAt: getDb().serverDate() }
  })
}

async function getEnabledGroup() {
  const groups = await getGroups()
  return groups.find(g => g.enabled) || null
}

async function getEnabledBalls() {
  const group = await getEnabledGroup()
  return group ? group.balls : []
}

async function setEnabled(groupId) {
  const groups = await getGroups()
  if (groupId === null) {
    groups.forEach(g => { g.enabled = false })
  } else {
    groups.forEach(g => { g.enabled = (g.id === groupId) })
  }
  await setGroups(groups)
}

async function resetDefaultGroup() {
  const groups = await getGroups()
  const defaultGroup = groups.find(g => g.id === 'default')
  if (defaultGroup) {
    defaultGroup.balls = defaultBalls
    defaultGroup.category = '综合'
    groups.forEach(g => { g.enabled = (g.id === 'default') })
    await setGroups(groups)
  }
  return groups
}

// ========== 抽奖历史 ==========

async function getHistory() {
  const { data } = await getDb().collection('history')
    .orderBy('time', 'desc')
    .limit(100)
    .get()
  return data
}

async function addHistory(record) {
  _groupsCache = null // 清除缓存，确保下次读取最新
  await getDb().collection('history').add({
    data: { ball: record.ball, time: record.time }
  })
}

async function clearHistory() {
  // 云数据库不支持直接删除所有记录，需要逐条删除
  // 先查询所有记录 ID，再批量删除
  const { data } = await getDb().collection('history').get()
  if (data.length === 0) return

  const ids = data.map(item => item._id)
  // 每次最多删除 20 条（云数据库限制）
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20)
    const tasks = batch.map(id => getDb().collection('history').doc(id).remove())
    await Promise.all(tasks)
  }
}

// ========== 用户资料 ==========

let _userCache = null

async function getUserProfile() {
  if (_userCache) return _userCache
  try {
    const { data } = await getDb().collection('users').get()
    if (data.length > 0) {
      _userCache = data[0]
      return _userCache
    }
  } catch (e) {
    console.error('getUserProfile 失败（users 集合可能不存在）:', e)
  }
  return null
}

async function saveUserProfile(profile) {
  const { nickName, avatarUrl } = profile
  const existing = await getUserProfile()
  if (existing) {
    await getDb().collection('users').doc(existing._id).update({
      data: { nickName, avatarUrl }
    })
    _userCache = { ...existing, nickName, avatarUrl }
  } else {
    const res = await getDb().collection('users').add({
      data: { nickName, avatarUrl, createdAt: getDb().serverDate() }
    })
    _userCache = { _id: res._id, nickName, avatarUrl }
  }
  return _userCache
}

async function uploadAvatar(filePath) {
  const ext = filePath.split('.').pop() || 'png'
  const cloudPath = `avatars/${Date.now()}.${ext}`
  const res = await wx.cloud.uploadFile({ cloudPath, filePath })
  return res.fileID
}

// ========== 自动开奖 ==========

async function getAutoReveal() {
  const { data } = await getDb().collection('groups').get()
  if (data.length > 0 && data[0].autoReveal !== undefined) {
    return !!data[0].autoReveal
  }
  return false
}

async function setAutoReveal(val) {
  const docId = await _getConfigDocId()
  await getDb().collection('groups').doc(docId).update({
    data: { autoReveal: val }
  })
}

module.exports = {
  defaultBalls,
  getGroups,
  setGroups,
  getEnabledGroup,
  getEnabledBalls,
  setEnabled,
  resetDefaultGroup,
  getHistory,
  addHistory,
  clearHistory,
  getUserProfile,
  saveUserProfile,
  uploadAvatar,
  getAutoReveal,
  setAutoReveal
}
