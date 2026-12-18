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

  constructor(node: UniElement, layer: LayerData, duration: number) {
    this.pose = new Pose(layer.base ?? [0, 0, 0, 1, 1])
    ensure(layer.tracks.length > 0 && layer.tracks.length <= 8)
    for (const t of layer.tracks) {
      ensure(t.duration === duration)
      this.keys.push(this.pose.register(t.key))
      this.tracks.push(new Track(t))
    }
    this.output = new Output(node, this.pose, layer.morph, layer.gradient)
  }

  sample(t: number): void {
    this.output.check()
    for (let i = 0; i < this.tracks.length; i++) this.pose.set(this.keys[i], this.tracks[i].sample(t))
  }
}

export class Playback extends Session {
  private data: PlaybackData
  private clock: Clock
  private limit: number
  private layers: Layer[] = []
  private startTime: number = 0
  private done: (reason: string) => void
  private finished: boolean = false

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
    this.clock = new Clock(data.preferHighFrameRate, (t: number) => this.advance(t))
  }

  start(): void {
    this.paint(this.data.position)
    this.clock.start()
    this.startTime = now()
  }

  private paint(at: number): void {
    const d = this.data
    const round = Math.floor(at / d.duration)
    const offset = at - round * d.duration
    const t = d.repeat >= 0 && at >= this.limit ? (d.yoyo && d.repeat % 2 !== 0 ? 0 : d.duration) :
      (d.yoyo && round % 2 !== 0 ? d.duration - offset : offset)
    for (const layer of this.layers) layer.sample(t)
    for (const layer of this.layers) layer.output.paint()
  }

  private advance(t: number): void {
    const d = this.data
    const elapsed = Math.max(0, t - this.startTime)
    const at = d.position + (d.backwards ? -elapsed : elapsed)
    try { this.paint(d.repeat < 0 ? at : bounded(at, 0, this.limit)) }
    catch (_) { stop(this.id); return }
    if (d.repeat >= 0 && (d.backwards ? at <= 0 : at >= this.limit)) {
      this.finished = true
      stop(this.id)
    }
  }

  dispose(): void {
    this.clock.stop()
    if (this.startTime > 0) this.done(this.finished ? '' : '鸿蒙播放已中断')
  }
}
