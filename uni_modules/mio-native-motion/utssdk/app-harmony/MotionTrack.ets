// 数值协议与 shared/mio/motion/scene/scene-plan 的 describeTrack 一致。时间轴为毫秒，弹簧按秒求值。
export function ensure(condition: boolean): void {
  if (!condition) throw new Error('无效的 Motion 计划')
}

export function numberValue(value: number): number {
  ensure(Number.isFinite(value))
  return value
}

export function indexOf(value: number, count: number): number {
  ensure(Number.isSafeInteger(value) && value >= 0 && value < count)
  return value
}

export function bounded(value: number, lower: number, upper: number): number {
  return Math.max(lower, Math.min(upper, value))
}

export function numbers(values: number[], limit: number): void {
  ensure(Array.isArray(values) && values.length <= limit)
  for (let i = 0; i < values.length; i++) numberValue(values[i])
}

function cubic(t: number, a: number, b: number): number {
  const u = 1 - t
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
}

function bezier(t: number, p: number[]): number {
  let lo = 0
  let hi = 1
  let x = t
  for (let i = 0; i < 18; i++) {
    const delta = cubic(x, p[1], p[3]) - t
    if (Math.abs(delta) < 1e-7) break
    if (delta < 0) lo = x
    else hi = x
    const u = 1 - x
    const slope = 3 * (u * u * p[1] + 2 * u * x * (p[3] - p[1]) + x * x * (1 - p[3]))
    const next = x - delta / slope
    x = next > lo && next < hi ? next : (lo + hi) / 2
  }
  return cubic(x, p[2], p[4])
}

export class Curve {
  private p: number[]
  private decay: number = 0
  private omega: number = 0
  private oscillating: boolean = false

  constructor(p: number[]) {
    numbers(p, 5)
    const id = indexOf(p[0], 8)
    ensure(p.length === [1, 5, 4, 1, 1, 1, 1, 2][id])
    if (id === 1) ensure(p[1] >= 0 && p[1] <= 1 && p[3] >= 0 && p[3] <= 1)
    if (id === 2) {
      ensure(p[1] > 0 && p[2] >= 0)
      this.decay = p[2] / 2
      const delta = numberValue(p[1] - this.decay * this.decay)
      this.omega = Math.sqrt(Math.abs(delta))
      this.oscillating = delta > 0
    }
    this.p = p
  }

  private spring(t: number, duration: number): number {
    if (t <= 0 || t >= 1) return t
    const s = t * duration / 1000
    const w = this.omega
    const bias = this.p[3] - this.decay
    let error: number
    if (w < 1e-5) error = (bias * s - 1) * Math.exp(-this.decay * s)
    else if (this.oscillating) error = (bias * Math.sin(w * s) / w - Math.cos(w * s)) * Math.exp(-this.decay * s)
    else {
      const slow = Math.exp((-this.decay + w) * s)
      const fast = Math.exp((-this.decay - w) * s)
      error = (bias / w * (slow - fast) - slow - fast) / 2
    }
    if (t <= 0.8) return 1 + error
    const u = (1 - t) * 5
    return 1 + error * u * u * (3 - 2 * u)
  }

  at(t: number, duration: number): number {
    switch (this.p[0]) {
      case 0: return t
      case 1: return bezier(t, this.p)
      case 2: return this.spring(t, duration)
      case 3: return (1 - Math.cos(t * Math.PI)) / 2
      case 4: return t * t * t * (10 + t * (-15 + 6 * t))
      case 5: return (1 - (1 + 8 * t) * Math.exp(-8 * t)) / (1 - 9 * Math.exp(-8))
      case 6: return t * (2 - t)
      default: return t * t * (3 - 2 * t) + this.p[1] * t * (1 - t) * (1 - t)
    }
  }
}

export interface SpanData {
  start: number
  end: number
  from: number
  to: number
  curve: number[]
}

export interface TrackData {
  position: number
  duration: number
  direction: number
  value: number
  spans: SpanData[]
}

export class Track {
  readonly data: TrackData
  readonly end: number
  private curves: Curve[] = []
  private changes: SpanData[] = []

  get constant(): boolean { return this.changes.length === 0 }

  constructor(data: TrackData) {
    const d = data.direction
    ensure(numberValue(data.position) >= 0 && data.position <= numberValue(data.duration))
    ensure(d === 1 || d === -1 || (d === 0 && data.duration === 0))
    ensure(data.spans.length <= 4096 && (d === 0) === (data.spans.length === 0))
    numberValue(data.value)
    this.data = data
    this.end = d > 0 ? data.duration : 0
    let prior = 0
    let previous = data.spans.length > 0 ? data.spans[0].from : data.value
    for (const span of data.spans) {
      ensure(numberValue(span.start) >= prior && numberValue(span.end) >= span.start && span.end <= data.duration)
      numberValue(numberValue(span.to) - numberValue(span.from))
      this.curves.push(new Curve(span.curve))
      if (span.from !== span.to || span.from !== previous) this.changes.push(span)
      previous = span.to
      prior = span.end
    }
  }

  // 按运动方向定位变化区间。起点突变或延迟 set 也需要唤醒。
  delay(time: number, reverse: boolean): number {
    let lo = 0
    let hi = this.changes.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      const span = this.changes[mid]
      const edge = reverse || span.from === span.to ? span.start : span.end
      if (edge <= time) lo = mid + 1
      else hi = mid
    }
    if (!reverse) return lo === this.changes.length ? Infinity : this.changes[lo].start - time
    if (lo === 0) return Infinity
    const span = this.changes[lo - 1]
    return time - (span.from === span.to ? span.start : span.end)
  }

  sample(time: number): number {
    const spans = this.data.spans
    if (spans.length === 0) return this.data.value
    let lo = 0
    let hi = spans.length
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1
      if (time >= spans[mid].start) lo = mid
      else hi = mid
    }
    const span = spans[lo]
    if (time < span.start) return span.from
    if (time >= span.end) return span.to
    const duration = span.end - span.start
    const t = this.curves[lo].at((time - span.start) / duration, duration)
    return numberValue(span.from + (span.to - span.from) * t)
  }
}
