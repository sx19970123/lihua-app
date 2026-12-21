import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { Clock, now } from './MotionClock'
import { Curve, ensure, numberValue } from './MotionTrack'
import { Plan, PlanData } from './MotionPlan'
import { Outputs } from './MotionOutput'
import { Claim, Contact } from './MotionTouch'
import { notify, parse, stop } from './MotionSession'

interface Rule {
  test: number | null
  x?: number
  y?: number
  duration: number
  curve: number[]
  lock: boolean
}
interface PanData { scene: PlanData; rules: Rule[] }
interface PanFrame {
  turn: number
  phase: string
  values: number[]
  events: (boolean | number)[]
  index?: number
  error?: string
}

const restore: Rule = { test: null, x: 0, y: 0, duration: 220, curve: [1, 0, 0, 0.58, 1], lock: false }
const easeOut = new Curve(restore.curve)

export class Pan extends Contact {
  private plan: Plan
  private outputs: Outputs
  private clock: Clock
  private values: number[]
  private rules: Rule[]
  private curves: Curve[] = []
  private locked = false
  private dragging = false
  private turn = 0
  private x0 = 0
  private y0 = 0
  private px = 0
  private py = 0
  private stamp = 0
  private index = -1
  private fromX = 0
  private fromY = 0
  private toX = 0
  private toY = 0
  private started = 0

  constructor(id: string, area: UniElement, targets: UniElement[], raw: string) {
    const data = parse<PanData>(raw)
    super(id, area, data.scene.preferHighFrameRate)
    this.plan = new Plan(data.scene)
    this.outputs = new Outputs(this.plan, targets)
    this.values = data.scene.inputs
    this.rules = data.rules
    this.clock = new Clock(data.scene.preferHighFrameRate, (t: number) => this.advance(t), () => this.finish())
    ensure(!data.scene.follow && this.values.length === 5 && this.values.every(v => v === 0))
    ensure(this.rules.length > 0 && this.rules.length <= 256)
    for (let i = 0; i < this.rules.length; i++) {
      const rule = this.rules[i]
      ensure(numberValue(rule.duration) >= 0 && (rule.x !== undefined || rule.y !== undefined))
      if (rule.x !== undefined) numberValue(rule.x)
      if (rule.y !== undefined) numberValue(rule.y)
      ensure((rule.test === null) === (i === this.rules.length - 1))
      if (rule.test !== null) ensure(this.plan.condition(rule.test))
      this.curves.push(new Curve(rule.curve))
    }
  }

  start(): void {
    this.outputs.paint()
    this.bind()
  }

  report(phase: string, sample: number[] = this.values, error?: string): string {
    const frame: PanFrame = { turn: this.turn, phase: phase, values: sample, events: this.plan.events }
    if (this.index >= 0) frame.index = this.index
    if (error) frame.error = error
    return JSON.stringify(frame)
  }

  private fail(): boolean {
    const data = this.report('cancel', this.values, '鸿蒙手势表达式或绘制节点已失效')
    stop(this.id)
    notify?.(this.id, data)
    return false
  }

  private paint(x: number, y: number, vx: number, vy: number, held: boolean, silent: boolean = false): boolean {
    this.values[0] = x
    this.values[1] = y
    this.values[2] = vx
    this.values[3] = vy
    this.values[4] = held ? 1 : 0
    let changed = false
    try { changed = this.outputs.paint() } catch (_) { return this.fail() }
    const ticket = this.turn
    if (changed && !silent) notify?.(this.id, this.report('cross'))
    return this.alive() && ticket === this.turn
  }

  protected down(x: number, y: number, time: number): Claim {
    if (this.locked) return Claim.Yield
    this.dragging = this.clock.active
    this.clock.stop()
    this.turn++
    this.index = -1
    this.px = x
    this.py = y
    this.x0 = x - this.values[0]
    this.y0 = y - this.values[1]
    this.stamp = time
    if (!this.dragging) return Claim.Pending
    return this.paint(this.values[0], this.values[1], 0, 0, true) ? Claim.Accept : Claim.Yield
  }

  protected move(x: number, y: number, time: number): Claim {
    const dx = x - this.px
    const dy = y - this.py
    if (!this.dragging && Math.max(Math.abs(dx), Math.abs(dy)) < 4) return Claim.Pending
    if (x === this.px && y === this.py) return Claim.Accept
    this.dragging = true
    const rate = time > this.stamp ? 1000 / (time - this.stamp) : 0
    this.px = x
    this.py = y
    this.stamp = time
    return this.paint(x - this.x0, y - this.y0, dx * rate, dy * rate, true) ? Claim.Accept : Claim.Yield
  }

  protected end(time: number, cancelled: boolean): void {
    if (!this.dragging) return
    this.dragging = false
    this.fromX = this.values[0]
    this.fromY = this.values[1]
    if (time - this.stamp > 80 && !this.paint(this.fromX, this.fromY, 0, 0, true)) return
    // 按声明顺序只取第一个命中项。取消时不进入业务分支。
    if (!cancelled) {
      try { this.index = this.rules.findIndex(r => r.test === null || this.plan.read(r.test) !== 0) }
      catch (_) { this.fail(); return }
    }
    const rule = this.index < 0 ? restore : this.rules[this.index]
    const sample = this.values.slice()
    this.locked = rule.lock
    if (!this.paint(this.fromX, this.fromY, 0, 0, false, !cancelled)) return
    this.toX = rule.x ?? this.fromX
    this.toY = rule.y ?? this.fromY
    this.started = now()
    const ticket = this.turn
    if (rule.duration > 0 && (this.fromX !== this.toX || this.fromY !== this.toY)) {
      try { this.clock.start() } catch (_) { /* 最终位置仍需交接 */ }
    }
    if (!cancelled) notify?.(this.id, this.report('release', sample))
    if (this.alive() && this.turn === ticket && !this.clock.active) this.finish()
  }

  private finish(): void {
    this.clock.stop()
    if (this.paint(this.toX, this.toY, 0, 0, false, true)) {
      notify?.(this.id, this.report(this.index < 0 ? 'cancel' : 'settled'))
    }
  }

  private advance(time: number): void {
    const duration = (this.index < 0 ? restore : this.rules[this.index]).duration
    const t = Math.max(0, time - this.started) / duration
    if (t >= 1) { this.finish(); return }
    const curve = this.index < 0 ? easeOut : this.curves[this.index]
    const p = curve.at(t, duration)
    const rate = (curve.at(Math.min(1, t + 0.0001), duration) - p) * 1e7 / duration
    const dx = this.toX - this.fromX
    const dy = this.toY - this.fromY
    this.paint(this.fromX + dx * p, this.fromY + dy * p, dx * rate, dy * rate, false)
  }

  dispose(): void {
    this.turn++
    this.dragging = false
    this.clock.stop()
    super.dispose()
  }
}
