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
  move(value: number): void
}

function read(raw: string): FollowData {
  const p = parse<FollowData>(raw)
  ensure(Number.isSafeInteger(p.revision) && (p.axis === 'x' || p.axis === 'y' || p.axis === 'x-opacity'))
  ensure(numberValue(p.inset) > 0 && numberValue(p.length) > 0 && numberValue(p.step) > 0 && numberValue(p.slop) >= 0)
  numberValue(p.position)
  numberValue(p.length / p.step)
  numberValue(p.travel ?? 0)
  numberValue(p.stretch ?? 0)
  return p
}

// 读数场景接收逐触点的连续位移。只在跨档、越界、让位和交接时通知调用方。
export class Follow extends Contact {
  readonly fade: boolean
  output: FollowOutput | null = null
  position: number = 0
  private plan: FollowData
  private thumb: UniElement
  private fill: UniElement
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
    this.measure = !this.fade
    this.horizontal = this.plan.axis !== 'y'
    ensure(views.length === 2 && views[0] !== views[1] && !views.includes(area))
    this.thumb = views[0]
    this.fill = views[1]
  }

  start(): void {
    this.paint(this.plan.position)
    this.bind()
  }

  sync(raw: string): boolean {
    const next = read(raw)
    if (next.axis !== this.plan.axis) return false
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
    const p = this.plan
    const axis = this.horizontal ? 'translateX(' : 'translateY('
    this.position = bounded(value, 0, this.size)
    const ratio = this.position / this.size
    const travel = p.travel === undefined ? this.position : ratio * (this.size + p.travel - p.length)
    const offset = this.fade ? ratio : p.flipped ? this.position : this.position - this.size
    if (travel !== this.sent) this.thumb.style.setProperty('transform', axis + travel + 'px)')
    if (offset !== this.fillStart) {
      if (this.fade) this.fill.style.setProperty('opacity', String(offset))
      else this.fill.style.setProperty('transform', axis + offset + 'px)')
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
    if (phase === 'release' && this.dragging && !this.fade) sample.cadence = this.cadence()
    notify?.(this.id, JSON.stringify(sample))
  }

  protected down(x: number, y: number, time: number): Claim {
    const p = this.plan
    this.displayClock.preference = p.preferHighFrameRate
    const box = this.area.getBoundingClientRect()
    const length = (this.horizontal ? box.width : box.height) - p.inset
    if (!(length > 0)) { this.send('unavailable', time); return Claim.Yield }
    this.edge = this.horizontal ? box.left : box.top
    this.origin = this.horizontal ? x : y
    this.side = this.horizontal ? y : x
    const distance = this.origin - this.edge - p.inset / 2
    const cross = this.side - (this.horizontal ? box.top + box.height / 2 : box.left + box.width / 2)
    this.speed = this.previous = 0
    this.stamp = time
    // 松手后的新计划可能还没到。滑块从最后一次绘制的位置接手，
    // 行程变了才按同一比例重排。开关仍按计划中的滑钮行程换算。
    if (this.fade || length !== this.size) {
      const position = this.fade ? p.position * length / p.length : this.position * length / this.size
      this.size = length
      this.paint(position)
    }
    this.base = this.position + (p.stretch ?? 0)
    this.held = this.fade || (Math.abs(distance - this.base) <= p.inset / 2 && Math.abs(cross) <= p.inset / 2)
    this.raw = this.held ? this.base : distance
    this.tracking = true
    this.dragging = false
    if (this.held) this.send('hold', time)
    return Claim.Pending
  }

  protected move(x: number, y: number, time: number): Claim {
    if (!this.tracking) return Claim.Yield
    const main = (this.horizontal ? x : y) - this.origin
    const side = (this.horizontal ? y : x) - this.side
    const dt = time - this.stamp
    const delta = main - this.previous
    if (Math.abs(delta) >= 1 && dt >= 5) {
      const v = delta / dt
      const keep = dt > 90 || this.speed * v <= 0 ? 0 : Math.pow(0.7, dt / 16)
      this.speed = this.speed * keep + v * (1 - keep)
      this.stamp = time
      this.previous = main
    } else if (Math.abs(delta) >= 1 && delta * this.speed < 0) this.speed = 0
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
