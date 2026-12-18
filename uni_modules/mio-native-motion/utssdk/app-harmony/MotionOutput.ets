import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { ensure } from './MotionTrack'
import { Key, Plan, Pose } from './MotionPlan'
import { Drawing, find } from './MotionSession'

export interface Presentation {
  transform: number[]
  opacity: number
}

function transform(p: number[]): string {
  return 'translate(' + p[0] + 'px, ' + p[1] + 'px) rotate(' + p[2] + 'deg) scale(' + p[3] + ', ' + p[4] + ')'
}

// Vapor 的普通 view / text 未必有 FrameNode。直接持有受支持的 UniElement，
// 在 ArkTS 中同步写入渲染属性，不用 DOM 节点编号猜测 ArkUI 节点。
export class Output {
  private node: UniElement
  private pose: Pose
  private drawing?: Drawing
  private opacity: number = NaN
  private last: number[] = [NaN, NaN, NaN, NaN, NaN]

  constructor(node: UniElement, pose: Pose, morph?: string, gradient?: string) {
    this.node = node
    this.pose = pose
    ensure(node.isConnected !== false && !!node.style)
    ensure(!morph || !gradient)
    const id = morph ?? gradient
    if (id) {
      const paint = find(id)
      if (!(paint instanceof Drawing) || paint.host !== node) throw new Error('绘制宿主不一致')
      this.drawing = paint
    }
    ensure(!pose.has(Key.Blur) || !!morph)
    ensure(!pose.has(Key.Value) || !!this.drawing)
  }

  check(): void {
    ensure(this.node.isConnected !== false && (!this.drawing || this.drawing.alive()))
  }

  paint(): void {
    const p = this.pose.values
    if (this.drawing) this.drawing.write(this.pose.has(Key.Value) ? p[Key.Value] : -1, this.pose.has(Key.Blur) ? p[Key.Blur] : -1)
    if (this.pose.has(Key.Opacity) && this.opacity !== p[Key.Opacity]) {
      this.node.style.setProperty('opacity', String(p[Key.Opacity]))
      this.opacity = p[Key.Opacity]
    }
    if (!this.pose.transforms()) return
    for (let i = 0; i < 5; i++) {
      if (this.last[i] === p[i]) continue
      this.node.style.setProperty('transform', transform(p))
      for (let j = 0; j < 5; j++) this.last[j] = p[j]
      break
    }
  }

  // 仅在显式读取时核对宿主样式。读取的是最近提交的渲染属性，不能据此推断上屏时间。
  presentation(): Presentation | null {
    const style = this.node.style
    const value = style.getPropertyValue('transform')
    const alpha = style.getPropertyValue('opacity')
    const opacity = alpha ? Number(alpha) : 1
    if (!Number.isFinite(opacity)) return null
    if (!value || value === 'none') return { transform: [1, 0, 0, 1, 0, 0], opacity: opacity }
    const m = value.match(/^translate\(([^,]+)px,\s*([^)]+)px\)\s*rotate\(([^)]+)deg\)\s*scale\(([^,]+),\s*([^)]+)\)$/)
    if (!m) return null
    const angle = Number(m[3]) * Math.PI / 180
    const s = Math.sin(angle)
    const c = Math.cos(angle)
    const sx = Number(m[4])
    const sy = Number(m[5])
    return { transform: [c * sx, s * sx, -s * sy, c * sy, Number(m[1]), Number(m[2])], opacity: opacity }
  }
}

export class Outputs {
  private nodes: Output[] = []
  private plan: Plan

  constructor(plan: Plan, targets: UniElement[]) {
    ensure(plan.poses.length === targets.length && new Set<UniElement>(targets).size === targets.length)
    this.plan = plan
    for (let i = 0; i < targets.length; i++) {
      this.nodes.push(new Output(targets[i], plan.poses[i], plan.data.layers[i].morph))
    }
  }

  paint(): boolean {
    for (const output of this.nodes) output.check()
    const changed = this.plan.evaluate()
    for (const output of this.nodes) output.paint()
    return changed
  }

  presentation(): (Presentation | null)[] {
    return this.nodes.map((out: Output) => out.presentation())
  }
}
