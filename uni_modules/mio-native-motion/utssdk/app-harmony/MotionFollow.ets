import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { bounded, ensure, numberValue } from './MotionTrack'
import { Cadence, Claim, Contact } from './MotionTouch'
import { notify, parse, stop } from './MotionSession'

interface FollowData {
  revision: number
  axis: string
  length: number
  position: number
  step: number
  slop: number
  inset: number
  stretch?: number
  travel?: number
  flipped?: boolean
  preferHighFrameRate?: boolean
}
interface Sample {
  revision: number
  phase: string
  position: number
  raw: number
  length: number
  speed: number
  age: number
  cadence?: Cadence
}
export interface FollowOutput {
  id: string
  captureAxis(): void
  move(value: number): void
}

function read(raw: string): FollowData {
  const p = parse<FollowData>(raw)
  const delta = p.axis === 'x-delta' || p.axis === 'y-delta'
  ensure(Number.isSafeInteger(p.revision) && (delta || p.axis === 'x' || p.axis === 'y' || p.axis === 'x-opacity'))
  ensure(delta ? p.inset === 0 : numberValue(p.inset) > 0)
  ensure(numberValue(p.length) > 0 && numberValue(p.step) > 0 && numberValue(p.slop) >= 0)
  numberValue(p.position)
  numberValue(p.length / p.step)
  numberValue(p.travel ?? 0)
  numberValue(p.stretch ?? 0)
  return p
}

// 读数场景接收逐触点的连续位移。单轴模式直接更新场景，不写触摸区。
export class Follow extends Contact {
  readonly fade: boolean
  output: FollowOutput | null = null
  position: number = 0
  private plan: FollowData
  private targets: UniElement[]
  private delta: boolean
  private horizontal: boolean
  private size: number
  private tracking = false
  private held = false
  private dragging = false
  private origin = 0
  private side = 0
  private edge = 0
  private base = 0
  private raw = 0
  private tick = 0
  private stamp = 0
  private speed = 0
  private previous = 0
  private sent = NaN
  private fillStart = NaN

  constructor(id: string, area: UniElement, views: UniElement[], raw: string) {
    super(id, area)
    this.plan = read(raw)
    this.size = this.plan.length
    this.fade = this.plan.axis === 'x-opacity'
    this.delta = this.plan.axis === 'x-delta' || this.plan.axis === 'y-delta'
    this.measure = !this.fade && !this.delta
    this.horizontal = this.plan.axis !== 'y' && this.plan.axis !== 'y-delta'
    ensure(this.delta ? views.length === 1 && views[0] === area :
      views.length === 2 && views[0] !== views[1] && !views.includes(area))
    this.targets = views
  }

  start(): void {
    this.paint(this.plan.position)
    this.bind()
  }

  sync(raw: string): boolean {
    const next = read(raw)
    if (this.delta || next.axis !== this.plan.axis) return false
    if (next.revision < this.plan.revision) return true
    if (this.tracking && next.revision === this.plan.revision) {
      if (Math.abs(next.length - this.size) > 0.5) {
        const box = this.area.getBoundingClientRect()
        const edge = this.horizontal ? box.left : box.top
        this.base += this.edge - edge
        this.edge = edge
        this.plan = next
        this.size = next.length
        this.paint(next.position)
      } else if (this.fade) {
        this.plan = next
        if (!this.dragging) this.base = this.raw = next.position
        this.paint(this.dragging ? this.position : next.position)
      }
      return true
    }
    if (this.tracking) this.reset()
    this.tracking = false
    this.plan = next
    this.size = next.length
    this.paint(next.position)
    return true
  }

  private paint(value: number): void {
    if (this.delta) {
      this.position = value
      this.output?.move(value)
      return
    }
    const p = this.plan
    const axis = this.horizontal ? 'translateX(' : 'translateY('
    this.position = bounded(value, 0, this.size)
    const ratio = this.position / this.size
    const travel = p.travel === undefined ? this.position : ratio * (this.size + p.travel - p.length)
    const offset = this.fade ? ratio : p.flipped ? this.position : this.position - this.size
    if (travel !== this.sent) this.targets[0].style.setProperty('transform', axis + travel + 'px)')
    if (offset !== this.fillStart) {
      if (this.fade) this.targets[1].style.setProperty('opacity', String(offset))
      else this.targets[1].style.setProperty('transform', axis + offset + 'px)')
    }
    this.sent = travel
    this.fillStart = offset
    const steps = p.length / p.step
    this.tick = Math.round((p.flipped ? 1 - ratio : ratio) * steps + Math.min(1e-9, 2 * Number.EPSILON * steps))
    this.output?.move(this.position)
  }

  private send(phase: string, time: number): void {
    const sample: Sample = {
      revision: this.plan.revision, phase: phase, position: this.position, raw: this.raw, length: this.size,
      speed: this.speed, age: Math.max(0, time - this.stamp)
    }
    if (phase === 'release' && this.dragging && this.measure) sample.cadence = this.cadence()
    notify?.(this.id, JSON.stringify(sample))
  }

  protected down(x: number, y: number, time: number): Claim {
    const p = this.plan
    this.displayClock.preference = p.preferHighFrameRate
    this.origin = this.horizontal ? x : y
    this.side = this.horizontal ? y : x
    this.speed = this.previous = 0
    this.stamp = time
    if (this.delta) {
      // 翻页只需首指起点，页长已经编入场景，按下时不再同步量测。
      this.base = this.position
      this.raw = 0
      this.held = true
    } else {
      const box = this.area.getBoundingClientRect()
      const length = (this.horizontal ? box.width : box.height) - p.inset
      if (!(length > 0)) { this.send('unavailable', time); return Claim.Yield }
      this.edge = this.horizontal ? box.left : box.top
      const distance = this.origin - this.edge - p.inset / 2
      const cross = this.side - (this.horizontal ? box.top + box.height / 2 : box.left + box.width / 2)
      // 滑块按最后一次绘制的位置接手，开关按计划中的滑钮行程换算。
      if (this.fade || length !== this.size) {
        const position = this.fade ? p.position * length / p.length : this.position * length / this.size
        this.size = length
        this.paint(position)
      }
      this.base = this.position + (p.stretch ?? 0)
      this.held = this.fade || (Math.abs(distance - this.base) <= p.inset / 2 && Math.abs(cross) <= p.inset / 2)
      this.raw = this.held ? this.base : distance
    }
    this.tracking = true
    this.dragging = false
    if (this.held) this.send('hold', time)
    return Claim.Pending
  }

  protected move(x: number, y: number, time: number, up: boolean): Claim {
    if (!this.tracking) return Claim.Yield
    const main = (this.horizontal ? x : y) - this.origin
    const side = (this.horizontal ? y : x) - this.side
    const dt = time - this.stamp
    const delta = main - this.previous
    const correction = this.delta && up && this.dragging && delta * this.speed < 0 &&
      Math.abs(delta) <= bounded(Math.abs(this.speed) * 8, this.plan.slop, 2 * this.plan.slop)
    const moved = (this.delta ? delta !== 0 : Math.abs(delta) >= 1) && !correction
    if (moved && dt >= (this.delta ? 4 : 5)) {
      const v = delta / dt
      const keep = dt > 90 || this.speed * v <= 0 ? 0 : Math.pow(0.7, dt / 16)
      this.speed = this.speed * keep + v * (1 - keep)
      this.stamp = time
      this.previous = main
    } else if (moved && delta * this.speed < 0) this.speed = 0
    const first = !this.dragging
    if (first) {
      if (Math.max(Math.abs(main), Math.abs(side)) <= this.plan.slop) return Claim.Pending
      if (!this.held || Math.abs(side) >= Math.abs(main)) {
        this.tracking = false
        if (this.held) this.send('yield', time)
        return Claim.Yield
      }
      this.dragging = true
    }
    if (this.delta) {
      this.raw = main
      if (first) {
        this.output?.captureAxis()
        this.send('start', time)
      }
      if (this.tracking) this.paint(this.base + main)
      return Claim.Accept
    }
    const prior = this.tick
    const outside = this.raw !== this.position
    const edge = this.position === 0 || this.position === this.size
    this.raw = this.base + main
    try { this.paint(this.raw) }
    catch (_) { this.tracking = false; this.send('unavailable', time); return Claim.Yield }
    if (first || prior !== this.tick || outside || this.raw !== this.position ||
      edge !== (this.position === 0 || this.position === this.size)) this.send('move', time)
    return Claim.Accept
  }

  protected end(time: number, cancelled: boolean): void {
    if (!this.tracking) return
    this.tracking = false
    if (this.held) this.send(cancelled ? 'cancel' : 'release', time)
    else if (!cancelled) this.send('tap', time)
  }

  dispose(): void {
    this.tracking = false
    super.dispose()
    if (this.output) stop(this.output.id)
  }
}
