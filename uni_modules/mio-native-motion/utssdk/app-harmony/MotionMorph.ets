import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { drawing } from '@kit.ArkGraphics2D'
import { image } from '@kit.ImageKit'
import { Drawing, parse } from './MotionSession'
import { ensure } from './MotionTrack'
import { argb, Ramp } from './MotionGradient'
import { Glyph, bitmap } from './MotionGlyph'
import { MorphPlan } from './MotionField'
import { Painter, Surface, surface } from './MotionSurface'

export class Morph extends Drawing implements Painter {
  private layer?: Surface
  private glyph: Glyph
  private plan: MorphPlan
  private fill?: Ramp
  private fillStart: number = 0
  private map?: image.PixelMap
  private pixels: Uint32Array
  private value: number = -1
  private blur: number = 0
  private mask: drawing.Brush = new drawing.Brush()
  private ink: drawing.Brush = new drawing.Brush()

  constructor(id: string, node: UniElement, raw: string) {
    super(id, node)
    ensure(node.tagName === 'NATIVE-VIEW' && node.isConnected !== false)
    const p = parse<MorphPlan>(raw)
    this.plan = p
    this.glyph = new Glyph(p)
    this.pixels = new Uint32Array(p.width * p.height)
    if (p.fill) this.fill = new Ramp(p.fill)
    else this.ink.setColor(argb(p.color))
    this.ink.setBlendMode(drawing.BlendMode.SRC_IN)
  }

  start(): void {
    this.map = bitmap(this.plan)
    this.layer = surface(this.host)
    this.layer.mount(this, false)
    this.write(0, 0)
  }

  write(value: number, blur: number): void {
    ensure((value === -1 || (value >= 0 && value <= 1)) && (blur === -1 || (blur >= 0 && blur <= 32)))
    const next = value < 0 ? this.value : value
    const soft = blur < 0 ? this.blur : blur
    if (this.value === next && this.blur === soft) return
    const p = this.plan
    if (this.value !== next) {
      this.glyph.blend(next)
      const alpha = this.glyph.alpha
      for (let i = 0; i < alpha.length; i++) this.pixels[i] = alpha[i] * 0x01010101
      this.map!.writeBufferToPixelsSync(this.pixels.buffer)
      if (this.fill) {
        this.fill.set(this.fillStart + (1 - this.fillStart) * next)
        this.ink.setShaderEffect(this.fill.shader(p.width, p.height))
      }
      this.value = next
    }
    if (this.blur !== soft) {
      const sigma = p.scale * soft
      this.mask.setImageFilter(sigma <= .01 ? null :
        drawing.ImageFilter.createBlurImageFilter(sigma, sigma, drawing.TileMode.DECAL))
      this.blur = soft
    }
    this.layer!.invalidate()
  }

  paint(canvas: drawing.Canvas, width: number, height: number): void {
    if (!this.map || this.value < 0) return
    const w = this.plan.width, h = this.plan.height
    canvas.save()
    canvas.scale(width / w, height / h)
    canvas.saveLayer({ left: 0, top: 0, right: w, bottom: h })
    canvas.attachBrush(this.mask)
    canvas.drawImage(this.map, 0, 0)
    canvas.detachBrush()
    canvas.attachBrush(this.ink)
    canvas.drawRect({ left: 0, top: 0, right: w, bottom: h })
    canvas.detachBrush()
    canvas.restore()
    canvas.restore()
  }

  retarget(text: string): void {
    this.glyph.retarget(text, this.value)
    this.fillStart += (1 - this.fillStart) * this.value
    this.value = 0
  }

  dispose(): void {
    this.layer?.remove(this)
    this.map?.release()
    this.map = undefined
  }
}
