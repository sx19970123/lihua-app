import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { Clock, now } from './MotionClock'
import { bounded, ensure, numberValue } from './MotionTrack'
import { Key, Pose } from './MotionPlan'
import { Output } from './MotionOutput'
import { Claim, Contact } from './MotionTouch'
import { dragInput, parse } from './MotionSession'

interface Mapping { key: string; from: number; to: number }
interface LayerData { base: number[]; mappings: Mapping[] }
interface DragData {
  axis: string
  min: number
  max: number
  step: number
  initial: number
  overshoot: number
  changes: boolean
  inertia: boolean
  preferHighFrameRate?: boolean
  layers: LayerData[]
}

class Layer {
  private pose: Pose
  private output: Output
  private slots: number[] = []
  private mappings: Mapping[]

  constructor(node: UniElement, layer: LayerData) {
    this.pose = new Pose(layer.base)
    this.mappings = layer.mappings
    ensure(this.mappings.length > 0 && this.mappings.length <= 6)
    for (const m of this.mappings) {
      const key = this.pose.register(m.key)
      ensure(key <= Key.Opacity)
      numberValue(numberValue(m.to) - numberValue(m.from))
      this.slots.push(key)
    }
    this.output = new Output(node, this.pose)
  }

  paint(ratio: number): void {
    for (let i = 0; i < this.mappings.length; i++) {
      const m = this.mappings[i]
      this.pose.set(this.slots[i], m.from + ratio * (m.to - m.from))
    }
    this.output.paint()
  }
}

export class Drag extends Contact {
  private data: DragData
  private layers: Layer[] = []
  private clock: Clock
  private horizontal: boolean
  private position: number
  private last: number
  private initial = 0
  private base = 0
  private origin = 0
  private cross = 0
  private previous = 0
  private stamp = 0
  private speed = 0
  private dragging = false
  private revision = 0
  private from = 0
  private to = 0
  private spring = false
  private duration = 0
  private started = 0

  constructor(id: string, area: UniElement, nodes: UniElement[], raw: string) {
    const data = parse<DragData>(raw)
    super(id, area, data.preferHighFrameRate)
    this.data = data
    ensure(data.axis === 'x' || data.axis === 'y')
    ensure(numberValue(data.min) < numberValue(data.max) && numberValue(data.step) >= 0 && numberValue(data.overshoot) >= 0)
    ensure(data.initial >= data.min && data.initial <= data.max)
    ensure(nodes.length > 0 && nodes.length === data.layers.length)
    this.horizontal = data.axis === 'x'
    this.position = this.last = data.initial
    this.clock = new Clock(data.preferHighFrameRate, (time: number) => this.advance(time),
      () => this.advance(this.started + this.duration))
    for (let i = 0; i < nodes.length; i++) this.layers.push(new Layer(nodes[i], data.layers[i]))
  }

  start(): void {
    this.paint(this.position, false)
    this.bind()
  }

  set(value: number): void {
    this.reset()
    this.interrupt()
    this.paint(this.snap(numberValue(value)), false)
  }

  positionAtStop(): number { return this.position }

  private send(phase: string, velocity: number = 0): void {
    dragInput?.(this.id, phase, this.last, velocity)
  }

  private snap(x: number): number {
    const d = this.data
    const v = bounded(x, d.min, d.max)
    if (!d.step) return v
    const nearest = d.min + Math.round((v - d.min) / d.step) * d.step
    return d.max - v < Math.abs(nearest - v) ? d.max : Math.min(d.max, nearest)
  }

  private paint(px: number, emit: boolean = true): void {
    this.position = px
    const ratio = (px - this.data.min) / (this.data.max - this.data.min)
    for (const layer of this.layers) layer.paint(ratio)
    const next = this.snap(px)
    if (next === this.last) return
    this.last = next
    if (emit && this.data.changes) this.send('change')
  }

  private interrupt(): void {
    this.clock.stop()
    this.dragging = false
    this.revision++
  }

  protected down(x: number, y: number, time: number): Claim {
    const moving = this.clock.active
    this.interrupt()
    this.initial = this.position
    this.origin = this.horizontal ? x : y
    this.cross = this.horizontal ? y : x
    this.stamp = time
    this.previous = this.speed = 0
    // 重抓回弹时先反解阻尼，避免手指刚移动就跳回边界。
    const edge = bounded(this.position, this.data.min, this.data.max)
    const extra = this.position - edge
    const limit = this.data.overshoot
    this.base = extra !== 0 && limit > Math.abs(extra) ? edge + extra * limit / (0.4 * (limit - Math.abs(extra))) : this.position
    if (!moving) return Claim.Pending
    this.dragging = true
    this.send('start')
    return Claim.Accept
  }

  protected move(x: number, y: number, time: number): Claim {
    const main = (this.horizontal ? x : y) - this.origin
    const side = (this.horizontal ? y : x) - this.cross
    if (!this.dragging) {
      if (Math.max(Math.abs(main), Math.abs(side)) < 4) return Claim.Pending
      if (Math.abs(side) > Math.abs(main)) return Claim.Yield
      this.dragging = true
      this.send('start')
      if (!this.dragging) return Claim.Yield
    }
    if (main === this.previous) return Claim.Accept
    if (time > this.stamp) this.speed = (main - this.previous) * 1000 / (time - this.stamp)
    this.stamp = time
    this.previous = main
    const raw = this.base + main
    const edge = bounded(raw, this.data.min, this.data.max)
    const over = (raw - edge) * 0.4
    const limit = this.data.overshoot
    this.paint(limit > 0 ? edge + limit * over / (limit + Math.abs(over)) : edge)
    return Claim.Accept
  }

  protected end(time: number, cancelled: boolean): void {
    if (!this.dragging) return
    this.interrupt()
    if (cancelled) {
      this.paint(this.snap(this.initial), false)
      this.send('cancel')
      return
    }
    const v = time - this.stamp > 80 ? 0 : this.speed
    const ticket = this.revision
    this.send('release', v)
    if (!this.alive() || ticket !== this.revision) return
    this.from = this.position
    this.spring = this.from < this.data.min || this.from > this.data.max
    const coast = this.data.inertia && Math.abs(v) >= 120 && !this.spring
    this.to = this.snap(coast ? this.from + v * Math.abs(v) / 12000 : this.from)
    if (this.to === this.from) { this.send('complete'); return }
    this.duration = this.spring ? 380 : coast ? bounded(Math.abs(v) / 6, 80, 320) : 160
    this.started = now()
    try { this.clock.start() } catch (_) { this.advance(this.started + this.duration) }
  }

  private advance(time: number): void {
    const t = bounded((time - this.started) / this.duration, 0, 1)
    const p = this.spring ? 1 - Math.exp(-7 * t) * (Math.cos(10 * t) + 0.7 * Math.sin(10 * t)) : t * (2 - t)
    const ticket = this.revision
    this.paint(t === 1 ? this.to : this.from + (this.to - this.from) * p)
    if (t === 1 && ticket === this.revision && this.alive()) {
      this.interrupt()
      this.send('complete')
    }
  }

  dispose(): void {
    this.interrupt()
    super.dispose()
  }
}
