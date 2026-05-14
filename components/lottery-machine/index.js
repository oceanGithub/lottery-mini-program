/**
 * lottery-machine 组件
 * Canvas 2D 物理引擎 + 液态玻璃摇奖机
 *
 * 流程: 点击开始(慢→快加速) → 点击结束(减速) → 球速归零 → 球掉落 → 开奖
 */

// ========== 物理常量 ==========
const GRAVITY = 900
const GRAVITY_ROLLING = 180
const FRICTION = 0.993
const STIR_SPEED = 6.0
const STIR_TANGENTIAL = 3500
const BOUNCE_WALL = 0.65
const BOUNCE_BALL = 0.9
const PIPE_WIDTH = 32
const DROP_DURATION = 1.0
const ACCEL_DURATION = 3.0     // 加速到满速的时长 (s)
const SPEED_THRESHOLD = 50     // 平均速度低于此值视为停止 (px/s)

// ========== 阶段 ==========
const PHASE = {
  IDLE: 'idle',
  ROLLING: 'rolling',    // 搅拌中（慢→快，等待用户点击结束）
  SLOWING: 'slowing',    // 减速中（等待球速归零）
  DROPPING: 'dropping',  // 选中球掉落中
  DONE: 'done'           // 完成
}

// ========== 工具 ==========
function rand(min, max) { return Math.random() * (max - min) + min }
function dist(x1, y1, x2, y2) { return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2) }
function lighten(hex, pct) {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = Math.min(255, (n >> 16) + Math.round(255 * pct / 100))
  const g = Math.min(255, ((n >> 8) & 0xff) + Math.round(255 * pct / 100))
  const b = Math.min(255, (n & 0xff) + Math.round(255 * pct / 100))
  return `rgb(${r},${g},${b})`
}
function lerp(a, b, t) { return a + (b - a) * t }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3) }
function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 }

// ========== 球体物理 ==========
class Ball {
  constructor(x, y, r, data) {
    this.x = x
    this.y = y
    this.vx = 0
    this.vy = 0
    this.r = r
    this.data = data
    this.angle = 0
    this.angularVel = 0
    this.selected = false
  }

  applyForce(fx, fy) {
    this.vx += fx
    this.vy += fy
  }

  update(dt, cx, cy, domeR, gateAngle, phase) {
    const g = (phase === PHASE.ROLLING) ? GRAVITY_ROLLING : GRAVITY
    this.vy += g * dt
    this.vx *= Math.pow(FRICTION, dt * 60)
    this.vy *= Math.pow(FRICTION, dt * 60)
    this.x += this.vx * dt
    this.y += this.vy * dt
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy)
    this.angularVel = speed / this.r * 0.3
    this.angle += this.angularVel * dt
    this.wallBounce(cx, cy, domeR, gateAngle, phase)
  }

  wallBounce(cx, cy, domeR, gateAngle, phase) {
    const dx = this.x - cx
    const dy = this.y - cy
    const d = Math.sqrt(dx * dx + dy * dy)
    const maxD = domeR - this.r
    if (d > maxD && d > 0) {
      const ballAngle = Math.atan2(dy, dx)
      let angleDiff = Math.abs(ballAngle - gateAngle)
      if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff
      const inGate = angleDiff < 0.25 && (phase === PHASE.SLOWING || phase === PHASE.DROPPING || phase === PHASE.DONE)
      if (inGate && this.selected) return
      const nx = dx / d
      const ny = dy / d
      const dot = this.vx * nx + this.vy * ny
      if (dot > 0) {
        this.vx -= (1 + BOUNCE_WALL) * dot * nx
        this.vy -= (1 + BOUNCE_WALL) * dot * ny
        this.vx += rand(-60, 60)
        this.vy += rand(-60, 60)
      }
      this.x = cx + nx * maxD
      this.y = cy + ny * maxD
    }
  }

  collideWith(other) {
    const dx = other.x - this.x
    const dy = other.y - this.y
    const d = Math.sqrt(dx * dx + dy * dy)
    const minD = this.r + other.r
    if (d < minD && d > 0.001) {
      const nx = dx / d
      const ny = dy / d
      const dvn = (this.vx - other.vx) * nx + (this.vy - other.vy) * ny
      if (dvn > 0) {
        const imp = dvn * BOUNCE_BALL
        this.vx -= imp * nx; this.vy -= imp * ny
        other.vx += imp * nx; other.vy += imp * ny
        this.vx += rand(-30, 30); this.vy += rand(-30, 30)
        other.vx += rand(-30, 30); other.vy += rand(-30, 30)
      }
      const overlap = (minD - d) * 0.5
      this.x -= nx * overlap; this.y -= ny * overlap
      other.x += nx * overlap; other.y += ny * overlap
    }
  }
}

// ========== 组件 ==========
Component({
  properties: {
    balls: { type: Array, value: [], observer: 'onBallsChange' },
    canvasHidden: { type: Boolean, value: false }
  },

  data: { canvasW: 320, canvasH: 420 },

  lifetimes: {
    attached() {
      this.phase = PHASE.IDLE
      this.ballObjs = []
      this.selectedBall = null
      this.frameId = null
      this.stirIntensity = 0
      this.gateOpen = 0
      this.rollTime = 0
      this.slowTime = 0
      this.dropTime = 0
      this.lightAngle = 0
      this.stirAngle = 0
      this.lastTs = 0
      this.gateAngle = Math.PI / 2
      this.initCanvas()
    },
    detached() { this.stopLoop() }
  },

  pageLifetimes: {
    async show() {
      const storage = require('../../utils/storage')
      const balls = await storage.getEnabledBalls()
      if (!this.ctx) return
      this.setData({ balls: balls || [] }, () => {
        if (balls && balls.length > 0) {
          this.spawnBalls()
          this.drawOnce()
        } else {
          this.ballObjs = []
          this.drawOnce()
        }
      })
    }
  },

  methods: {
    onBallsChange(balls) {
      if (!this.ctx) return
      if (balls && balls.length > 0) {
        this.spawnBalls()
        this.drawOnce()
      } else {
        this.ballObjs = []
        this.drawOnce()
      }
    },

    initCanvas() {
      const q = this.createSelectorQuery()
      q.select('#machineCanvas').fields({ node: true, size: true }).exec(res => {
        if (!res[0]) return
        const cvs = res[0].node
        const dpr = wx.getWindowInfo().pixelRatio || 2
        const W = 320, H = 420
        cvs.width = W * dpr
        cvs.height = H * dpr
        const ctx = cvs.getContext('2d')
        ctx.scale(dpr, dpr)
        this.cvs = cvs; this.ctx = ctx; this.W = W; this.H = H
        this.domeCx = W / 2; this.domeCy = 160; this.domeR = 115
        this.pipeTop = this.domeCy + this.domeR - 8
        this.pipeBottom = H - 60
        this.pipeCx = W / 2
        this.dropX = W / 2; this.dropY = H - 42
        this.setData({ canvasW: W, canvasH: H })
        this.spawnBalls()
        this.drawOnce()
      })
    },

    spawnBalls() {
      const balls = this.data.balls
      if (!balls || !balls.length) return
      const cx = this.domeCx, cy = this.domeCy, R = this.domeR
      const br = Math.max(13, Math.min(20, (R * 0.65) / Math.sqrt(balls.length)))

      // 底部堆叠排列：从下往上逐层排布
      const bottomY = cy + R - br - 3 // 球罩最底部内侧
      const positions = []
      let row = 0
      let idx = 0
      while (idx < balls.length) {
        const rowY = bottomY - row * (br * 1.75) // 每层向上偏移
        // 该层可放的球数：底层最多，逐层递减
        const maxInRow = Math.max(1, Math.floor((R * 1.5) / (br * 2.1)))
        const count = Math.min(maxInRow, balls.length - idx)
        const rowWidth = (count - 1) * br * 2.1
        for (let j = 0; j < count && idx < balls.length; j++) {
          const rowX = cx - rowWidth / 2 + j * br * 2.1
          // 确保在圆内
          const dx = rowX - cx, dy = rowY - cy
          if (Math.sqrt(dx * dx + dy * dy) + br < R - 2) {
            positions.push({ x: rowX, y: rowY })
          } else {
            positions.push({ x: cx + rand(-20, 20), y: cy + rand(20, R * 0.4) })
          }
          idx++
        }
        row++
      }

      this.ballObjs = balls.map((b, i) => {
        const pos = positions[i] || { x: cx, y: cy + R * 0.5 }
        return new Ball(pos.x, pos.y, br, b)
      })
    },

    // ===== 公开 API =====

    /** 开始摇奖：球体由慢到快加速旋转 */
    startSpin() {
      if (this.phase !== PHASE.IDLE) return
      this.phase = PHASE.ROLLING
      this.rollTime = 0
      this.stirAngle = 0
      this.stirIntensity = 0
      this.gateOpen = 0
      this.selectedBall = null
      this.slowTime = 0
      this.dropTime = 0
      this.spawnBalls()
      // 给球一个较慢的初始速度
      this.ballObjs.forEach(b => {
        const a = rand(0, Math.PI * 2)
        const s = rand(80, 160)
        b.vx = Math.cos(a) * s
        b.vy = Math.sin(a) * s
      })
      this.lastTs = Date.now()
      this.runLoop()
    },

    /** 自动摇奖：开始旋转后随机 3~5 秒自动停止 */
    autoSpin() {
      if (this.phase !== PHASE.IDLE) return
      this.startSpin()
      const duration = 3000 + Math.random() * 2000
      this._autoTimer = setTimeout(() => {
        this.stopSpin()
      }, duration)
    },

    /** 停止摇奖：球体开始减速 */
    stopSpin() {
      if (this.phase !== PHASE.ROLLING) return
      this.phase = PHASE.SLOWING
      this.slowTime = 0
    },

    reset() {
      clearTimeout(this._autoTimer)
      clearTimeout(this._dropTimer)
      this.stopLoop()
      this.phase = PHASE.IDLE
      this.selectedBall = null
      this.stirIntensity = 0
      this.gateOpen = 0
      this.rollTime = 0
      this.slowTime = 0
      this.spawnBalls()
      this.drawOnce()
    },

    // ===== 内部 =====

    pickNearestBall() {
      const cx = this.domeCx, cy = this.domeCy
      const gateX = cx + Math.cos(this.gateAngle) * this.domeR
      const gateY = cy + Math.sin(this.gateAngle) * this.domeR
      let best = null, bestD = Infinity
      this.ballObjs.forEach(b => {
        const d = dist(b.x, b.y, gateX, gateY)
        if (d < bestD) { bestD = d; best = b }
      })
      if (best) { best.selected = true; this.selectedBall = best }
    },

    animateGateOpen() {
      const dur = 600, start = Date.now()
      const tick = () => {
        const t = Math.min(1, (Date.now() - start) / dur)
        this.gateOpen = easeOutCubic(t)
        if (t < 1) setTimeout(tick, 16)
      }
      tick()
      // 选中球引导滚向闸门，然后掉落
      this._dropTimer = setTimeout(() => {
        if (this.phase !== PHASE.DROPPING) return
        const sb = this.selectedBall
        if (!sb) return
        const angle = this.gateAngle
        sb.x = this.domeCx + Math.cos(angle) * (this.domeR - sb.r - 5)
        sb.y = this.domeCy + Math.sin(angle) * (this.domeR - sb.r - 5)
        sb.vx = Math.cos(angle) * 80
        sb.vy = Math.sin(angle) * 80 + 60
        setTimeout(() => {
          this.phase = PHASE.DONE
          this.gateOpen = 0
          this.triggerEvent('balldrop', { ball: this.selectedBall.data })
        }, DROP_DURATION * 1000 + 200)
      }, 800)
    },

    // ===== 动画循环 =====

    runLoop() {
      this.stopLoop()
      const loop = () => {
        const now = Date.now()
        const dt = Math.min((now - this.lastTs) / 1000, 0.033)
        this.lastTs = now
        this.tick(dt)
        this.draw()
        this.frameId = this.cvs.requestAnimationFrame(loop)
      }
      this.lastTs = Date.now()
      this.frameId = this.cvs.requestAnimationFrame(loop)
    },

    stopLoop() {
      if (this.frameId) { this.cvs.cancelAnimationFrame(this.frameId); this.frameId = null }
    },

    // ===== 核心物理 tick =====

    tick(dt) {
      const cx = this.domeCx, cy = this.domeCy, R = this.domeR

      // ---- 阶段状态更新 ----
      if (this.phase === PHASE.ROLLING) {
        this.rollTime += dt
        // 由慢到快：0~ACCEL_DURATION 秒内从 0.15 线性增到 1.0
        this.stirIntensity = Math.min(1, 0.15 + (this.rollTime / ACCEL_DURATION) * 0.85)
        this.stirAngle += STIR_SPEED * this.stirIntensity * dt
      } else if (this.phase === PHASE.SLOWING) {
        this.slowTime += dt
        this.stirIntensity = 0
        this.stirAngle += STIR_SPEED * 0.15 * dt

        // 主动制动力：约3秒减速到停止
        this.ballObjs.forEach(b => {
          b.vx *= 0.975
          b.vy *= 0.975
        })

        // 检测球是否基本停止
        let totalSpeed = 0
        this.ballObjs.forEach(b => { totalSpeed += Math.sqrt(b.vx * b.vx + b.vy * b.vy) })
        const avgSpeed = totalSpeed / this.ballObjs.length

        // 1秒后且速度够低就掉球
        if (this.slowTime > 1.0 && avgSpeed < SPEED_THRESHOLD) {
          this.phase = PHASE.DROPPING
          this.dropTime = 0
          this.pickNearestBall()
          this.animateGateOpen()
        }
      } else if (this.phase === PHASE.DROPPING) {
        this.dropTime += dt
      }

      // ---- 搅拌桨效果 ----
      if (this.stirIntensity > 0.01) {
        const paddleAngles = [
          this.stirAngle,
          this.stirAngle + Math.PI * 2 / 3,
          this.stirAngle + Math.PI * 4 / 3
        ]
        const paddleReach = R * 0.65

        this.ballObjs.forEach((b, bi) => {
          if (b.selected && (this.phase === PHASE.DROPPING || this.phase === PHASE.DONE)) return
          const dx = b.x - cx, dy = b.y - cy
          const d = Math.sqrt(dx * dx + dy * dy) || 1
          const ballAngle = Math.atan2(dy, dx)

          // 桨叶击打
          for (const pa of paddleAngles) {
            let angleDiff = Math.abs(ballAngle - pa)
            if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff
            if (angleDiff < 0.5 && d < paddleReach + b.r + 10 && d > 15) {
              const hitStrength = (800 + Math.random() * 600) * this.stirIntensity
              const hitAngle = ballAngle + Math.PI / 2 + (Math.random() - 0.5) * 1.2
              b.applyForce(Math.cos(hitAngle) * hitStrength * dt, Math.sin(hitAngle) * hitStrength * dt)
            }
          }

          // 湍流
          const now = Date.now()
          const turbX = (Math.sin(now * 0.003 + bi * 7.3) * 400 + Math.sin(now * 0.007 + bi * 13.1) * 250) * this.stirIntensity
          const turbY = (Math.cos(now * 0.004 + bi * 11.7) * 400 + Math.cos(now * 0.009 + bi * 5.3) * 250) * this.stirIntensity
          b.applyForce(turbX * dt, turbY * dt)

          // 轻微位置修正（防止全贴壁或全聚中心）
          const dr = d / R
          if (dr > 0.8) b.applyForce(-dx / d * 180 * this.stirIntensity * dt, -dy / d * 180 * this.stirIntensity * dt)
          else if (dr < 0.25) b.applyForce(dx / d * 120 * this.stirIntensity * dt, dy / d * 120 * this.stirIntensity * dt)

          // 速度上限
          const spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
          if (spd > 900) { b.vx = b.vx / spd * 900; b.vy = b.vy / spd * 900 }
        })
      }

      // ---- 选中球引导 ----
      if (this.phase === PHASE.DROPPING && this.selectedBall) {
        const sb = this.selectedBall
        const t = Math.min(1, this.dropTime / DROP_DURATION)
        const startX = cx + Math.cos(this.gateAngle) * (R - sb.r)
        const startY = cy + Math.sin(this.gateAngle) * (R - sb.r)
        const midX = this.pipeCx, midY = this.pipeTop + 20
        const endX = this.dropX, endY = this.dropY
        if (t < 0.4) {
          sb.x = lerp(startX, midX, easeOutCubic(t / 0.4))
          sb.y = lerp(startY, midY, easeOutCubic(t / 0.4))
        } else {
          sb.x = midX
          sb.y = lerp(midY, endY, easeOutCubic((t - 0.4) / 0.6))
        }
        sb.vx = 0; sb.vy = 0
      }

      // ---- 物理更新 ----
      this.ballObjs.forEach(b => {
        if (this.phase === PHASE.DROPPING && b.selected) return
        if (this.phase === PHASE.DONE && b.selected) return
        b.update(dt, cx, cy, R, this.gateAngle, this.phase)
      })

      // ---- 球间碰撞 ----
      const active = this.ballObjs.filter(b => !(b.selected && (this.phase === PHASE.DROPPING || this.phase === PHASE.DONE)))
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          active[i].collideWith(active[j])
        }
      }

      // ---- DONE 安定 ----
      if (this.phase === PHASE.DONE) {
        this.ballObjs.forEach(b => {
          if (b.selected) return
          b.vx *= 0.93; b.vy *= 0.93
        })
      }

      this.lightAngle += dt * 0.4
    },

    // ===== 绘制 =====

    drawOnce() { if (this.ctx) this.draw() },

    draw() {
      const ctx = this.ctx, W = this.W, H = this.H
      ctx.clearRect(0, 0, W, H)
      this.drawBg(ctx, W, H)
      this.drawDome(ctx)
      ctx.save()
      ctx.beginPath()
      ctx.arc(this.domeCx, this.domeCy, this.domeR - 1.5, 0, Math.PI * 2)
      ctx.clip()
      this.drawBalls(ctx)
      ctx.restore()
      this.drawPipe(ctx)
      this.drawGate(ctx)
      this.drawTop(ctx)
      if ((this.phase === PHASE.DROPPING || this.phase === PHASE.DONE) && this.selectedBall) {
        this.drawDropBall(ctx)
      }
    },

    drawBg(ctx, W, H) {
      const g = ctx.createRadialGradient(W / 2, this.domeCy, 10, W / 2, this.domeCy, 200)
      g.addColorStop(0, 'rgba(255,80,30,0.06)'); g.addColorStop(0.5, 'rgba(255,200,0,0.02)'); g.addColorStop(1, 'transparent')
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
      ctx.save(); ctx.translate(W / 2, this.domeCy); ctx.rotate(this.lightAngle)
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3)
        const rg = ctx.createLinearGradient(0, 0, 0, -this.domeR - 20)
        rg.addColorStop(0, 'rgba(255,200,150,0.015)'); rg.addColorStop(1, 'transparent')
        ctx.fillStyle = rg; ctx.fillRect(-0.8, 0, 1.6, -this.domeR - 20)
      }
      ctx.restore()
    },

    drawDome(ctx) {
      const cx = this.domeCx, cy = this.domeCy, R = this.domeR
      const og = ctx.createRadialGradient(cx, cy, R - 5, cx, cy, R + 18)
      og.addColorStop(0, 'rgba(255,80,30,0.08)'); og.addColorStop(0.5, 'rgba(255,150,0,0.03)'); og.addColorStop(1, 'transparent')
      ctx.beginPath(); ctx.arc(cx, cy, R + 18, 0, Math.PI * 2); ctx.fillStyle = og; ctx.fill()
      const bg = ctx.createRadialGradient(cx, cy - 20, 0, cx, cy, R)
      bg.addColorStop(0, 'rgba(35,8,8,0.85)'); bg.addColorStop(0.7, 'rgba(40,10,10,0.9)'); bg.addColorStop(1, 'rgba(50,12,12,0.93)')
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill()
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,200,150,0.22)'; ctx.lineWidth = 2; ctx.stroke()
      ctx.beginPath(); ctx.arc(cx - R * 0.22, cy - R * 0.22, R * 0.72, -0.95, -0.25)
      ctx.strokeStyle = 'rgba(255,220,180,0.1)'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke()
      ctx.beginPath(); ctx.arc(cx + R * 0.28, cy + R * 0.28, R * 0.55, 2.3, 2.85)
      ctx.strokeStyle = 'rgba(255,200,150,0.04)'; ctx.lineWidth = 3; ctx.stroke()
      const is = ctx.createRadialGradient(cx, cy + R * 0.45, 0, cx, cy + R * 0.45, R * 0.5)
      is.addColorStop(0, 'rgba(0,0,0,0.12)'); is.addColorStop(1, 'transparent')
      ctx.fillStyle = is; ctx.fillRect(cx - R, cy, R * 2, R)
    },

    drawBalls(ctx) {
      this.ballObjs.forEach(b => {
        if (b.selected && (this.phase === PHASE.DROPPING || this.phase === PHASE.DONE)) return
        const { x, y, r, data, angle } = b
        ctx.beginPath(); ctx.arc(x + 1.5, y + 1.5, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill()
        const bg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.08, x, y, r)
        bg.addColorStop(0, lighten(data.color, 30)); bg.addColorStop(0.6, data.color); bg.addColorStop(1, lighten(data.color, -12))
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill()
        const hg = ctx.createRadialGradient(x - r * 0.22, y - r * 0.22, 0, x - r * 0.22, y - r * 0.22, r * 0.38)
        hg.addColorStop(0, 'rgba(255,255,255,0.55)'); hg.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = hg; ctx.fill()
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip()
        ctx.strokeStyle = 'rgba(255,220,180,0.06)'; ctx.lineWidth = 1
        const lx = x + Math.sin(angle) * r * 0.6
        ctx.beginPath(); ctx.moveTo(lx, y - r); ctx.lineTo(lx, y + r); ctx.stroke()
        ctx.restore()
        if (b.selected && this.phase === PHASE.DROPPING) {
          const fa = (Math.sin(Date.now() / 150) + 1) * 0.3 + 0.1
          ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,215,0,${fa})`; ctx.lineWidth = 2.5; ctx.stroke()
          const gg = ctx.createRadialGradient(x, y, r, x, y, r + 10)
          gg.addColorStop(0, `rgba(255,215,0,${fa * 0.6})`); gg.addColorStop(1, 'transparent')
          ctx.beginPath(); ctx.arc(x, y, r + 10, 0, Math.PI * 2); ctx.fillStyle = gg; ctx.fill()
        }
        ctx.fillStyle = '#fff'
        ctx.font = `bold ${Math.floor(r * 0.82)}px -apple-system,sans-serif`
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 1.5
        ctx.fillText(data.number, x, y + 0.5); ctx.shadowBlur = 0
      })
    },

    drawPipe(ctx) {
      const cx = this.pipeCx, top = this.pipeTop, bot = this.pipeBottom, pw = PIPE_WIDTH
      const pg = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0)
      pg.addColorStop(0, 'rgba(255,200,150,0.04)'); pg.addColorStop(0.5, 'rgba(255,200,150,0.08)'); pg.addColorStop(1, 'rgba(255,200,150,0.04)')
      ctx.fillStyle = pg; ctx.fillRect(cx - pw / 2, top, pw, bot - top)
      ctx.strokeStyle = 'rgba(255,200,150,0.15)'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(cx - pw / 2, top); ctx.lineTo(cx - pw / 2, bot); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(cx + pw / 2, top); ctx.lineTo(cx + pw / 2, bot); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,200,150,0.04)'; ctx.lineWidth = 6
      ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, bot); ctx.stroke()
    },

    drawGate(ctx) {
      const cx = this.pipeCx, y = this.pipeBottom, hw = PIPE_WIDTH / 2 + 4
      const open = this.gateOpen * 22
      ctx.fillStyle = `rgba(255,180,120,${0.35 - this.gateOpen * 0.15})`
      ctx.strokeStyle = 'rgba(255,200,150,0.25)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.rect(cx - hw - open, y - 3.5, hw, 7); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.rect(cx + open, y - 3.5, hw, 7); ctx.fill(); ctx.stroke()
      if (this.gateOpen > 0.1) {
        ctx.strokeStyle = `rgba(255,150,50,${this.gateOpen * 0.4})`; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(cx - hw - open, y); ctx.lineTo(cx - open, y); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(cx + open, y); ctx.lineTo(cx + hw + open, y); ctx.stroke()
      }
    },

    drawDropBall(ctx) {
      const b = this.selectedBall; if (!b) return
      const { x, y, r, data } = b
      ctx.beginPath(); ctx.ellipse(x, y + r + 3, r * 0.7, 3, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fill()
      const bg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.08, x, y, r)
      bg.addColorStop(0, lighten(data.color, 30)); bg.addColorStop(0.6, data.color); bg.addColorStop(1, lighten(data.color, -12))
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill()
      const hg = ctx.createRadialGradient(x - r * 0.22, y - r * 0.22, 0, x - r * 0.22, y - r * 0.22, r * 0.38)
      hg.addColorStop(0, 'rgba(255,255,255,0.55)'); hg.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = hg; ctx.fill()
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.floor(r * 0.82)}px -apple-system,sans-serif`
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(data.number, x, y + 0.5)
      if (this.phase === PHASE.DONE) {
        const pulse = (Math.sin(Date.now() / 400) + 1) * 0.15 + 0.05
        ctx.beginPath(); ctx.arc(x, y, r + 6, 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,215,0,${pulse})`; ctx.lineWidth = 2; ctx.stroke()
      }
    },

    drawTop(ctx) {
      const cx = this.domeCx, cy = this.domeCy, R = this.domeR
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.lightAngle * 1.5)
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI * 2 / 3)
        ctx.beginPath(); ctx.ellipse(0, -R - 6, 5, 12, 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,200,150,0.1)'; ctx.fill()
        ctx.strokeStyle = 'rgba(255,200,150,0.15)'; ctx.lineWidth = 0.8; ctx.stroke()
      }
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,200,150,0.08)'; ctx.fill()
      ctx.strokeStyle = 'rgba(255,200,150,0.22)'; ctx.lineWidth = 1.2; ctx.stroke()
      ctx.restore()
      const by = cy + R + 12
      const sg = ctx.createLinearGradient(cx - 70, by, cx + 70, by)
      sg.addColorStop(0, 'transparent'); sg.addColorStop(0.3, 'rgba(255,200,150,0.05)')
      sg.addColorStop(0.5, 'rgba(255,200,150,0.1)'); sg.addColorStop(0.7, 'rgba(255,200,150,0.05)'); sg.addColorStop(1, 'transparent')
      ctx.fillStyle = sg; ctx.fillRect(cx - 70, by - 1.5, 140, 3)
    }
  }
})
