/**
 * result-modal 组件 - 开奖结果弹窗
 */

function lightenColor(hex, percent) {
  if (!hex) return '#ffffff'
  const num = parseInt(hex.replace('#', ''), 16)
  const r = Math.min(255, (num >> 16) + Math.round(255 * percent / 100))
  const g = Math.min(255, ((num >> 8) & 0xff) + Math.round(255 * percent / 100))
  const b = Math.min(255, (num & 0xff) + Math.round(255 * percent / 100))
  return `rgb(${r},${g},${b})`
}

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    },
    ball: {
      type: Object,
      value: null,
      observer(ball) {
        if (ball && ball.color) {
          this.setData({
            ballLightColor: lightenColor(ball.color, 30)
          })
        }
      }
    }
  },

  data: {
    ballLightColor: '#ffffff'
  },

  methods: {
    onMaskTap() {
      this.triggerEvent('close')
    },

    preventTap() {
      // 阻止冒泡
    },

    onClose() {
      this.triggerEvent('close')
    }
  }
})
