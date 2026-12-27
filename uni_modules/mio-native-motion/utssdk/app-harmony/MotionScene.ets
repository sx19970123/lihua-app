import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { Clock, now } from './MotionClock'
import { Plan, PlanData } from './MotionPlan'
import { bounded, ensure, Track, TrackData } from './MotionTrack'
import { Outputs, Presentation } from './MotionOutput'
import { find, notify, parse, Session, stop } from './MotionSession'
import { Follow, FollowOutput } from './MotionFollow'

interface Command { revision: number; tracks: TrackData[] }
interface Stats { intervals: number; elapsedMs: number; longestMs: number }
interface Frame {
  revision: number
  positions: number[]
  events: (boolean | number)[]
  followPosition?: number
  presentation?: (Presentation | null)[]
  frameStats?: Stats
  error?: string
}

export class Scene extends Session implements FollowOutput {
  private plan: Plan
  private outputs: Outputs
  private follow?: Follow
  private clock: Clock
  private tracks: Track[] = []
  private revision = 0
  private positions: number[]
  private next: number[]
  private started = 0
  private holdUntil = 0
  private first = 0
  private previous = 0
  private longest = 0
  private intervals = 0

  constructor(id: string, nodes: UniElement[], raw: string) {
    super(id)
    const data = parse<PlanData>(raw)
    this.plan = new Plan(data)
    this.outputs = new Outputs(this.plan, nodes)
    this.positions = new Array<number>(data.inputs.length).fill(0)
    this.next = this.positions.slice()
    if (data.follow) {
      const source = find(data.follow.id)
      if (!(source instanceof Follow) || source.output || source.fade) throw new Error('跟手来源不可用')
      this.follow = source
    }
    this.clock = new Clock(data.preferHighFrameRate, (time: number) => this.advance(time), () => this.fail())
  }

  start(): void {
    if (this.follow) {
      this.plan.data.inputs[this.plan.followIndex] = this.follow.position
      this.follow.output = this
    }
    this.outputs.paint()
  }

  dispose(): void {
    this.clock.stop()
    if (this.follow && this.follow.output === this) this.follow.output = null
  }

  private commit(): void {
    const last = this.positions
    this.positions = this.next
    this.next = last
  }

  update(raw: string): boolean {
    const cmd = parse<Command>(raw)
    ensure(Number.isSafeInteger(cmd.revision) && cmd.revision > this.revision &&
      cmd.tracks.length === this.positions.length)
    const tracks = cmd.tracks.map((t: TrackData) => new Track(t))
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i]
      this.next[i] = t.data.position
      if (i === this.plan.followIndex) ensure(t.data.direction === 0)
      else this.plan.data.inputs[i] = t.sample(t.data.position)
    }
    this.outputs.paint()
    this.commit()
    this.tracks = tracks
    this.revision = cmd.revision
    this.started = now()
    this.previous = this.intervals = this.longest = 0
    this.schedule(0)
    return true
  }

  // 最早的输入开始变化或到站时才需要下一次采样。显式帧间隔统计保留显示回调。
  private schedule(elapsed: number): void {
    let delay = Infinity
    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i]
      const t = this.positions[i]
      if (track.data.direction === 0 || track.end === t) continue
      delay = this.plan.data.measureFrameIntervals ? 0 :
        Math.min(delay, Math.abs(track.end - t), track.delay(t, track.data.direction < 0))
      if (delay <= 0) break
    }
    this.holdUntil = Number.isFinite(delay) && delay >= 16 ? elapsed + delay : 0
    if (Number.isFinite(delay)) this.clock.start(delay)
    else this.clock.stop()
  }

  // 停留时没有显示帧，命令交接仍按已经走过的时间读回。
  private currentPositions(): number[] {
    if (this.holdUntil === 0) return this.positions
    const elapsed = bounded(now() - this.started, 0, this.holdUntil)
    return this.tracks.map((track: Track) =>
      bounded(track.data.position + track.data.direction * elapsed, 0, track.data.duration))
  }

  report(presentation: boolean, finished: boolean = false, error?: string): string {
    const data: Frame = { revision: this.revision, positions: this.currentPositions(), events: this.plan.events }
    if (this.follow) data.followPosition = this.plan.data.inputs[this.plan.followIndex]
    if (presentation) data.presentation = this.outputs.presentation()
    if (error) data.error = error
    if (finished && this.intervals > 0) {
      data.frameStats = { intervals: this.intervals, elapsedMs: this.previous - this.first, longestMs: this.longest }
    }
    return JSON.stringify(data)
  }

  private fail(): void {
    const reason = this.report(false, false, '鸿蒙联动表达式或绘制节点已失效')
    stop(this.id)
    notify?.(this.id, reason)
  }

  // 只有主轴确认后才冻结时间线，让本次接管从最后显示的位置继续。
  captureAxis(): void {
    this.clock.stop()
    this.holdUntil = 0
  }

  move(value: number): void {
    const i = this.plan.followIndex
    if (this.plan.data.inputs[i] === value) return
    this.plan.data.inputs[i] = value
    let changed = false
    try { changed = this.outputs.paint() }
    catch (_) { this.fail(); return }
    if (changed) notify?.(this.id, this.report(false))
  }

  private advance(time: number): void {
    if (this.plan.data.measureFrameIntervals) {
      const t = now()
      if (this.previous > 0) {
        this.intervals++
        this.longest = Math.max(this.longest, t - this.previous)
      } else this.first = t
      this.previous = t
    }
    const elapsed = Math.max(0, time - this.started)
    let running = false
    let reached = false
    let changed = false
    try {
      for (let i = 0; i < this.tracks.length; i++) {
        if (i === this.plan.followIndex) continue
        const track = this.tracks[i]
        const t = bounded(track.data.position + track.data.direction * elapsed, 0, track.data.duration)
        this.next[i] = t
        if (t !== this.positions[i]) this.plan.data.inputs[i] = track.sample(t)
        if (t !== track.end) running = true
        else if (this.positions[i] !== t) reached = true
      }
      changed = this.outputs.paint()
    } catch (_) { this.fail(); return }
    this.commit()
    this.schedule(elapsed)
    if (changed || reached) notify?.(this.id, this.report(false, !running))
  }
}
