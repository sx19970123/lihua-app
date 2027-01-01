import { UTSHarmony, UniElement, UniNativeViewElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { DrawContext, FrameNode, RenderNode } from '@kit.ArkUI'
import { systemDateTime } from '@kit.BasicServicesKit'
import displaySync from '@ohos.graphics.displaySync'
import display from '@ohos.display'
import harmonyWindow from '@ohos.window'
import { IllustrationDrawing } from './IllustrationDrawing'

/** 使用 DisplaySync 时间戳对应的单调时钟，单位秒。 */
function now(): number {
  return systemDateTime.getUptime(systemDateTime.TimeType.ACTIVE, true) / 1e9
}

class IllustrationLayer extends RenderNode {
  private art: IllustrationDrawing | null
  private density: number = display.getDefaultDisplaySync().densityPixels
  private source: displaySync.DisplaySync = displaySync.create()
  private origin: number = 0
  private started: number = 0
  private rate: number = 0
  private seconds: number = 0
  private repeat: boolean = false

  constructor(data: string) {
    super()
    this.art = new IllustrationDrawing(data)
    this.source.on('frame', (event: displaySync.IntervalInfo) => {
      if (!this.art || !this.rate) return
      const time = this.origin + Math.max(0, event.timestamp / 1e9 - this.started) * this.rate
      this.seconds = this.repeat ? time % this.art.duration : Math.min(this.art.duration, time)
      if (!this.repeat && time >= this.art.duration) this.stopClock()
      this.invalidate()
    })
  }

  /** 页面量测使用逻辑尺寸，绘制回调再换算像素。 */
  resize(w: number, h: number): void {
    if (!this.art || w <= 0 || h <= 0) return
    this.frame = { x: 0, y: 0, width: w, height: h }
    this.invalidate()
  }

  /** 倍速变化和定位共用起点，停止时不保留刷新任务。 */
  command(seconds: number, rate: number, repeat: boolean): void {
    if (!this.art) return
    this.seconds = Math.max(0, Math.min(seconds, this.art.duration))
    this.origin = this.seconds
    this.started = now()
    this.repeat = repeat
    if (rate > 0) {
      if (!this.rate) this.source.start()
      this.rate = rate
    } else this.stopClock()
    this.invalidate()
  }

  private stopClock(): void {
    if (!this.rate) return
    this.rate = 0
    this.source.stop()
  }

  /** 先撤销显示订阅，再释放所有路径。 */
  releaseArt(): void {
    this.art = null
    try { this.stopClock() } finally { this.source.off('frame') }
  }

  public draw(context: DrawContext): void {
    this.art?.paint(context.canvas, context.size.width * this.density, context.size.height * this.density, this.seconds)
  }
}

const instances: Map<string, IllustrationLayer> = new Map<string, IllustrationLayer>()

/** 只绑定尚未被占用的 native-view，无法挂载时保留组件的 Canvas 回退。 */
export function attach(id: string, target: UniElement, data: string): boolean {
  if (!target || target.tagName !== 'NATIVE-VIEW' || instances.has(id)) return false
  let layer: IllustrationLayer | null = null
  try {
    const host = target as UniNativeViewElement
    if (host.getHarmonyFrameNode()) return false
    const stage = UTSHarmony.getWindowStage() as harmonyWindow.WindowStage
    const node = new FrameNode(stage.getMainWindowSync().getUIContext())
    // 默认量测会保留缩小后的尺寸，显式撑满宿主才能在画框放大时收到尺寸回调。
    node.commonAttribute.width('100%').height('100%')
    layer = new IllustrationLayer(data)
    layer.resize(host.offsetWidth, host.offsetHeight)
    node.commonEvent.setOnSizeChange((_old: SizeOptions, size: SizeOptions) => {
      layer?.resize(Number(size.width), Number(size.height))
    })
    node.getRenderNode()!.appendChild(layer)
    host.bindHarmonyFrameNode(node)
    instances.set(id, layer)
    return true
  } catch (_) {
    layer?.releaseArt()
    return false
  }
}

/** 原生资源不可用时显式报告失败。 */
export function update(id: string, seconds: number, rate: number, loop: boolean): boolean {
  const layer = instances.get(id)
  if (!layer) return false
  try {
    layer.command(seconds, rate, loop)
    return true
  } catch (_) { return false }
}

/** 卸载或更换文件时立即停播。 */
export function detach(id: string): void {
  const layer = instances.get(id)
  instances.delete(id)
  layer?.releaseArt()
}
