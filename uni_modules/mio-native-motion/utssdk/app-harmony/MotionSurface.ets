import { UniElement, UniNativeViewElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { DrawContext, FrameNode, RenderNode } from '@kit.ArkUI'
import { drawing } from '@kit.ArkGraphics2D'
import display from '@ohos.display'
import { stage } from './MotionClock'
import { ensure } from './MotionTrack'

export interface Painter {
  paint(canvas: drawing.Canvas, width: number, height: number): void
}

// 只接管调用方提供的空 native-view。渐变和透明度遮罩共享这一个画布，
// 不修改外部 FrameNode，也不把父节点或同级内容一起混合进遮罩。
const surfaces: WeakMap<FrameNode, Surface> = new WeakMap<FrameNode, Surface>()

export class Surface extends RenderNode {
  private content?: Painter
  private mask?: Painter
  private density: number = display.getDefaultDisplaySync().densityPixels

  resize(w: number, h: number): void {
    if (w > 0 && h > 0) {
      this.frame = { x: 0, y: 0, width: w, height: h }
      this.invalidate()
    }
  }

  mount(painter: Painter, mask: boolean): void {
    ensure(!(mask ? this.mask : this.content))
    if (mask) this.mask = painter
    else this.content = painter
    this.invalidate()
  }

  remove(painter: Painter): void {
    if (this.mask === painter) this.mask = undefined
    if (this.content === painter) this.content = undefined
    this.invalidate()
  }

  public draw(context: DrawContext): void {
    if (!this.content) return
    const canvas = context.canvas
    const w = context.size.width * this.density
    const h = context.size.height * this.density
    if (!w || !h) return
    if (!this.mask) {
      this.content.paint(canvas, w, h)
      return
    }
    canvas.saveLayer({ left: 0, top: 0, right: w, bottom: h })
    try {
      this.content.paint(canvas, w, h)
      this.mask.paint(canvas, w, h)
    } finally {
      canvas.restore()
    }
  }
}

export function surface(element: UniElement): Surface {
  ensure(!!element && element.tagName === 'NATIVE-VIEW' && element.isConnected !== false)
  const host = element as UniNativeViewElement
  const existing = host.getHarmonyFrameNode()
  if (existing) {
    const current = surfaces.get(existing)
    if (!current) throw new Error('绘制宿主已绑定其他内容')
    return current
  }
  const node = new FrameNode(stage().getMainWindowSync().getUIContext())
  // 只给自建节点设满尺寸，避免宿主放大后仍按之前的小画框绘制。
  node.commonAttribute.width('100%').height('100%')
  const layer = new Surface()
  layer.resize(host.offsetWidth, host.offsetHeight)
  node.commonEvent.setOnSizeChange((_old: SizeOptions, size: SizeOptions) => {
    layer.resize(Number(size.width), Number(size.height))
  })
  node.getRenderNode()!.appendChild(layer)
  host.bindHarmonyFrameNode(node)
  surfaces.set(node, layer)
  return layer
}
