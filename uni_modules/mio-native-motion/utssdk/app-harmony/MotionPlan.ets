import { bounded, ensure, indexOf, numbers, numberValue } from './MotionTrack'

// 注册时把字符串映射到固定通道，触摸和显示回调仅改写已分配的数值数组。
export enum Key { X, Y, Rotate, ScaleX, ScaleY, Opacity, Value, Blur, ScrollLeft, ScrollTop, Color, BackgroundColor }
const keys: string[] = ['x', 'y', 'rotate', 'scaleX', 'scaleY', 'opacity', 'value', 'blur', 'scrollLeft', 'scrollTop', 'color', 'backgroundColor']

export class Pose {
  readonly values: number[]
  private mask: number = 0

  constructor(base: number[]) {
    numbers(base, 5)
    ensure(base.length === 5)
    this.values = base.concat([1, 0, 0, 0, 0, 0, 0])
  }

  register(name: string, scene: boolean = false): number {
    const key = keys.indexOf(name)
    ensure(key >= 0 && (scene || key < Key.ScrollLeft) && !this.has(key))
    this.mask |= 1 << key
    return key
  }

  has(key: number): boolean { return (this.mask & (1 << key)) !== 0 }
  transforms(): boolean { return (this.mask & 31) !== 0 }
  opacityOnly(): boolean { return this.mask === (1 << Key.Opacity) }

  set(key: number, x: number): void {
    this.values[key] = key === Key.ScrollLeft || key === Key.ScrollTop ? Math.max(0, x) :
      key < Key.Opacity || key >= Key.Color ? x : bounded(x, 0, key === Key.Blur ? 32 : 1)
  }
}

interface Instruction {
  op: string
  args: number[]
  input?: number[]
  output?: number[]
}

interface Binding {
  key: string
  id: number
  colors?: number[]
}

function mixColor(pair: number[], t: number): number {
  if (t <= 0) return pair[0]
  if (t >= 1) return pair[1]
  let value = 0
  for (let shift = 24; shift >= 0; shift -= 8) {
    const a = (pair[0] >>> shift) & 255
    const b = (pair[1] >>> shift) & 255
    value = value * 256 + Math.round(a + (b - a) * t)
  }
  return value
}

interface Layer {
  base: number[]
  bindings: Binding[]
  morph?: string
}

interface Source {
  index: number
  id: string
}

export interface PlanData {
  version: number
  follow?: Source
  measureFrameIntervals?: boolean
  preferHighFrameRate?: boolean
  inputs: number[]
  code: Instruction[]
  events: number[]
  layers: Layer[]
}

const unary: string[] = ['input', 'constant', 'abs', 'step', 'map']
const binary: string[] = ['add', 'sub', 'mul', 'div', 'hypot', 'lt', 'lte', 'gt', 'gte', 'eq', 'and', 'or']
const tests: string[] = ['lt', 'lte', 'gt', 'gte', 'eq', 'and', 'or']

function interpolate(value: number, xs: number[], ys: number[]): number {
  if (value <= xs[0]) return ys[0]
  let lo = 0
  let hi = xs.length - 1
  if (value >= xs[hi]) return ys[hi]
  while (hi > lo + 1) {
    const mid = (lo + hi) >>> 1
    if (value >= xs[mid]) lo = mid
    else hi = mid
  }
  return ys[lo] + (ys[hi] - ys[lo]) * ((value - xs[lo]) / (xs[hi] - xs[lo]))
}

export class Plan {
  readonly data: PlanData
  readonly poses: Pose[] = []
  readonly events: (boolean | number)[] = []
  readonly followIndex: number
  private channels: number[][] = []
  private results: Float64Array
  private stamps: Uint32Array
  private tick: number = 0

  constructor(data: PlanData) {
    this.data = data
    numbers(data.inputs, 256)
    ensure(data.version === (data.follow ? 2 : 1))
    this.followIndex = data.follow ? indexOf(data.follow.index, data.inputs.length) : -1
    ensure(data.code.length <= 4096 && data.layers.length <= 256)
    this.results = new Float64Array(data.code.length)
    this.stamps = new Uint32Array(data.code.length)
    const depth: number[] = []
    for (const node of data.code) {
      const op = node.op
      const args = node.args
      numbers(args, 3)
      ensure(args.length === (unary.includes(op) ? 1 : binary.includes(op) ? 2 :
        op === 'when' || op === 'clamp' ? 3 : -1))
      if (op === 'map') {
        const xs = node.input!
        const ys = node.output!
        numbers(xs, 1024)
        numbers(ys, 1024)
        ensure(xs.length >= 2 && xs.length === ys.length)
        for (let j = 1; j < xs.length; j++) ensure(xs[j] > xs[j - 1])
      }
      let d = 1
      if (op === 'input') indexOf(args[0], data.inputs.length)
      else if (op !== 'constant') {
        for (let j = 0; j < args.length; j++) {
          const arg = indexOf(args[j], depth.length)
          ensure(this.condition(arg) === (op === 'and' || op === 'or' || (op === 'when' && j === 0)))
          d = Math.max(d, depth[arg] + 1)
        }
        if (op === 'clamp') {
          const lo = data.code[args[1]]
          const hi = data.code[args[2]]
          ensure(lo.op === 'constant' && hi.op === 'constant' && lo.args[0] <= hi.args[0])
        }
      }
      ensure(d <= 128)
      depth.push(d)
    }
    numbers(data.events, 4096)
    for (const id of data.events) ensure(this.condition(id) || data.code[id].op === 'step')
    ensure(data.layers.length > 0 || data.events.length > 0)
    for (const layer of data.layers) {
      const pose = new Pose(layer.base)
      const slots: number[] = []
      ensure(layer.bindings.length > 0 && layer.bindings.length <= keys.length)
      for (const binding of layer.bindings) {
        ensure(!this.condition(binding.id))
        const key = pose.register(binding.key, true)
        if (key === Key.Color || key === Key.BackgroundColor) {
          const pair = binding.colors
          if (!pair || !Array.isArray(pair) || pair.length !== 2) throw new Error('颜色联动需要两个端点')
          for (const color of pair) indexOf(color, 0x100000000)
        } else ensure(binding.colors === undefined)
        slots.push(key)
      }
      ensure((pose.has(Key.Value) || pose.has(Key.Blur)) === (layer.morph !== undefined))
      this.channels.push(slots)
      this.poses.push(pose)
    }
    this.evaluate()
  }

  condition(id: number): boolean {
    return tests.includes(this.data.code[indexOf(id, this.data.code.length)].op)
  }

  // 只计算选中的分支，未命中的分支可以包含除零。每个表达式在一帧内最多计算一次。
  read(id: number): number {
    if (this.stamps[id] === this.tick) return this.results[id]
    const n = this.data.code[id]
    const a = n.args
    let v: number
    switch (n.op) {
      case 'constant': v = a[0]; break
      case 'input': v = this.data.inputs[a[0]]; break
      case 'abs': v = Math.abs(this.read(a[0])); break
      case 'step': v = Math.round(this.read(a[0])); break
      case 'map': v = interpolate(this.read(a[0]), n.input!, n.output!); break
      case 'clamp': v = bounded(this.read(a[0]), this.read(a[1]), this.read(a[2])); break
      case 'when': v = this.read(this.read(a[0]) ? a[1] : a[2]); break
      case 'and': v = this.read(a[0]) && this.read(a[1]) ? 1 : 0; break
      case 'or': v = this.read(a[0]) || this.read(a[1]) ? 1 : 0; break
      case 'add': v = this.read(a[0]) + this.read(a[1]); break
      case 'sub': v = this.read(a[0]) - this.read(a[1]); break
      case 'mul': v = this.read(a[0]) * this.read(a[1]); break
      case 'div': v = this.read(a[0]) / this.read(a[1]); break
      case 'hypot': v = Math.hypot(this.read(a[0]), this.read(a[1])); break
      case 'lt': v = this.read(a[0]) < this.read(a[1]) ? 1 : 0; break
      case 'lte': v = this.read(a[0]) <= this.read(a[1]) ? 1 : 0; break
      case 'gt': v = this.read(a[0]) > this.read(a[1]) ? 1 : 0; break
      case 'gte': v = this.read(a[0]) >= this.read(a[1]) ? 1 : 0; break
      default: v = this.read(a[0]) === this.read(a[1]) ? 1 : 0
    }
    this.results[id] = numberValue(v)
    this.stamps[id] = this.tick
    return v
  }

  evaluate(): boolean {
    if (++this.tick >= 0xffffffff) { this.stamps.fill(0); this.tick = 1 }
    // 先校验整帧，再写所有节点。任何一项失败都保留上一帧。
    for (const layer of this.data.layers) {
      for (const binding of layer.bindings) this.read(binding.id)
    }
    for (const id of this.data.events) this.read(id)
    for (let i = 0; i < this.poses.length; i++) {
      const bindings = this.data.layers[i].bindings
      for (let j = 0; j < bindings.length; j++) {
        const binding = bindings[j]
        const value = this.results[binding.id]
        this.poses[i].set(this.channels[i][j], binding.colors ? mixColor(binding.colors, value) : value)
      }
    }
    let changed = false
    for (let i = 0; i < this.data.events.length; i++) {
      const id = this.data.events[i]
      const next = this.condition(id) ? this.results[id] !== 0 : this.results[id]
      if (next !== this.events[i]) changed = true
      this.events[i] = next
    }
    return changed
  }
}
