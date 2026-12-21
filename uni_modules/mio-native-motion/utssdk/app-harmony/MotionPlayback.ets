import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { bounded, ensure, numberValue, Track, TrackData } from './MotionTrack'
import { Clock, now } from './MotionClock'
import { Pose } from './MotionPlan'
import { Output } from './MotionOutput'
import { parse, Session, stop } from './MotionSession'

interface NamedTrack extends TrackData {
  key: string
}
interface LayerData {
  base?: number[]
  gradient?: string
  morph?: string
  tracks: NamedTrack[]
}
interface PlaybackData {
  duration: number
  repeat: number
  yoyo: boolean
  position: number
  backwards: boolean
  preferHighFrameRate?: boolean
  layers: LayerData[]
}

class Layer {
  private pose: Pose
  private tracks: Track[] = []
  private keys: number[] = []
  readonly output: Output
  readonly constant: boolean
  private next: number = 0
  private changed: boolean = false

  constructor(node: UniElement, layer: LayerData, duration: number) {
    this.pose = new Pose(layer.base ?? [0, 0, 0, 1, 1])
    ensure(layer.tracks.length > 0 && layer.tracks.length <= 8)
    for (const t of layer.tracks) {
      ensure(t.duration === duration)
      this.keys.push(this.pose.register(t.key))
      this.tracks.push(new Track(t))
    }
    this.output = new Output(node, this.pose, layer.morph, layer.gradient)
    this.constant = this.tracks.every((track: Track) => track.constant)
  }

  // 每层缓存本轮下一次变化的位置，交错等待的节点不跨宿主读写。
  sample(t: number, reverse: boolean, reset: boolean): number {
    const cursor = reverse ? -t : t
    this.changed = reset || cursor >= this.next
    if (!this.changed) return this.next - cursor
    this.output.check()
    let delay = Infinity
    for (let i = 0; i < this.tracks.length; i++) {
      this.pose.set(this.keys[i], this.tracks[i].sample(t))
      if (delay > 0) delay = Math.min(delay, this.tracks[i].delay(t, reverse))
    }
    this.next = cursor + Math.max(0, delay)
    return delay
  }

  paint(): void { if (this.changed) this.output.paint() }
}

export class Playback extends Session {
  private data: PlaybackData
  private clock: Clock
  private limit: number
  private layers: Layer[] = []
  private startTime: number = 0
  private done: (reason: string) => void
  private finished: boolean = false
  private constant: boolean
  private previousRound: number = NaN

  constructor(id: string, nodes: UniElement[], raw: string, done: (reason: string) => void) {
    super(id)
    const data = parse<PlaybackData>(raw)
    this.data = data
    this.done = done
    ensure(data.duration > 0 && data.repeat >= -1 && Number.isSafeInteger(data.repeat))
    this.limit = numberValue(data.duration * (data.repeat + 1))
    numberValue(data.position)
    ensure(data.repeat === -1 || (data.position >= 0 && data.position <= this.limit))
    ensure(nodes.length > 0 && nodes.length === data.layers.length)
    for (let i = 0; i < nodes.length; i++) this.layers.push(new Layer(nodes[i], data.layers[i], data.duration))
    this.constant = this.layers.every((layer: Layer) => layer.constant)
    this.clock = new Clock(data.preferHighFrameRate, (t: number) => this.advance(t), () => { stop(this.id) })
  }

  start(): void {
    const delay = this.paint(this.data.position)
    if (Number.isFinite(delay)) this.clock.start(delay)
    this.startTime = now()
  }

  private paint(at: number): number {
    const d = this.data
    const round = Math.floor(at / d.duration)
    const offset = at - round * d.duration
    const t = d.repeat >= 0 && at >= this.limit ? (d.yoyo && d.repeat % 2 !== 0 ? 0 : d.duration) :
      (d.yoyo && round % 2 !== 0 ? d.duration - offset : offset)
    const reverse = d.backwards !== (d.yoyo && round % 2 !== 0)
    let delay = reverse ? t : d.duration - t
    for (const layer of this.layers) delay = Math.min(delay, layer.sample(t, reverse, this.previousRound !== round))
    for (const layer of this.layers) layer.paint()
    this.previousRound = round
    if (!this.constant) return delay
    return d.repeat < 0 ? Infinity : d.backwards ? at : this.limit - at
  }

  private advance(t: number): void {
    const d = this.data
    const elapsed = Math.max(0, t - this.startTime)
    const at = d.position + (d.backwards ? -elapsed : elapsed)
    const finished = d.repeat >= 0 && (d.backwards ? at <= 0 : at >= this.limit)
    try {
      const delay = this.paint(d.repeat < 0 ? at : bounded(at, 0, this.limit))
      if (!finished && delay >= 16) this.clock.start(delay)
    }
    catch (_) { stop(this.id); return }
    if (finished) {
      this.finished = true
      stop(this.id)
    }
  }

  dispose(): void {
    this.clock.stop()
    if (this.startTime > 0) this.done(this.finished ? '' : '鸿蒙播放已中断')
  }
}
