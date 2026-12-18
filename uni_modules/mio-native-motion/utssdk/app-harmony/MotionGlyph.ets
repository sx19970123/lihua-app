import { drawing } from '@kit.ArkGraphics2D'
import { image } from '@kit.ImageKit'
import { ensure, numberValue } from './MotionTrack'
import { GlyphField, MorphPlan, signedDistance, shapeField, blendFields } from './MotionField'

export function bitmap(p: MorphPlan): image.PixelMap {
  return image.createPixelMapSync({ size: { width: p.width, height: p.height }, editable: true,
    pixelFormat: image.PixelMapFormat.RGBA_8888, alphaType: image.AlphaType.PREMUL })
}

function validate(p: MorphPlan): void {
  ensure(typeof p.from === 'string' && /^[0-9]{1,12}$/.test(p.from))
  ensure(Number.isInteger(p.width) && Number.isInteger(p.height) && p.width > 0 && p.width <= 1024 &&
    p.height > 0 && p.height <= 512 && p.width * p.height <= 160000)
  ensure(numberValue(p.scale) > 0 && p.scale <= 4 && numberValue(p.font) >= 6 && p.font <= 512)
  ensure(numberValue(p.pitch) >= 1 && p.pitch <= 1024 && [400, 500, 600, 700].includes(p.weight))
  ensure(Number.isSafeInteger(p.color) && p.color >= 0 && p.color <= 0xffffffff)
  ensure(Array.isArray(p.via) && p.via.length <= 6 && (!p.fade || !p.via.length))
  let last = 0
  for (const step of p.via) {
    ensure(numberValue(step.at) > last && step.at < 1 && numberValue(step.smooth) >= 0)
    last = step.at
    ensure(Array.isArray(step.blobs) && step.blobs.length > 0 && step.blobs.length <= 16)
    for (const b of step.blobs) {
      numberValue(b.x)
      numberValue(b.y)
      ensure(numberValue(b.rx) > 0 && numberValue(b.ry) > 0 && numberValue(b.reach) >= 0)
    }
  }
}

// 缓存不可变端点，不保留 PixelMap、当前帧或宿主。每个像素为 1 字节透明度和可选的 4 字节距离。
const cache: Map<string, GlyphField> = new Map<string, GlyphField>()
let bytes: number = 0

function size(field: GlyphField): number {
  return field.alpha.byteLength + (field.distance?.byteLength ?? 0)
}

function digits(p: MorphPlan, text: string): GlyphField {
  ensure(typeof text === 'string' && /^[0-9]{1,12}$/.test(text) && text.length === p.from.length)
  const key = p.width + '/' + p.height + '/' + p.font + '/' + p.pitch + '/' + p.weight + '/' + text + '/' + p.fade
  const found = cache.get(key)
  if (found) {
    cache.delete(key)
    cache.set(key, found)
    return found
  }
  const font = new drawing.Font()
  font.setSize(p.font)
  font.enableEmbolden(p.weight >= 600)
  const metrics = font.getMetrics()
  const baseline = p.height / 2 + (metrics.capHeight || -(metrics.ascent + metrics.descent)) / 2
  const map = bitmap(p)
  const pixels = new Uint8Array(p.width * p.height * 4)
  try {
    const canvas = new drawing.Canvas(map)
    const brush = new drawing.Brush()
    brush.setAntiAlias(true)
    brush.setColor(0xffffffff)
    canvas.attachBrush(brush)
    const enc = drawing.TextEncoding.TEXT_ENCODING_UTF8
    for (let i = 0; i < text.length; i++) {
      const x = p.width / 2 + (i - (text.length - 1) / 2) * p.pitch
      const blob = drawing.TextBlob.makeFromString(text[i], font, enc)
      canvas.drawTextBlob(blob, x - font.measureText(text[i], enc) / 2, baseline)
    }
    canvas.detachBrush()
    map.readPixelsToBufferSync(pixels.buffer)
  } finally {
    map.release()
  }
  const alpha = new Uint8ClampedArray(p.width * p.height)
  let ink = false
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = pixels[4 * i + 3]
    if (alpha[i]) ink = true
  }
  ensure(ink)
  const result: GlyphField = { alpha: alpha }
  if (!p.fade) result.distance = signedDistance(alpha, p.width, p.height)
  cache.set(key, result)
  bytes += size(result)
  while (bytes > 4 * 1024 * 1024) {
    const first: string = cache.keys().next().value
    bytes -= size(cache.get(first)!)
    cache.delete(first)
  }
  return result
}

export class Glyph {
  private plan: MorphPlan
  private fields: GlyphField[] = []
  readonly alpha: Uint8ClampedArray

  constructor(plan: MorphPlan) {
    validate(plan)
    this.plan = plan
    this.fields.push(digits(plan, plan.from))
    for (const contour of plan.via) this.fields.push(shapeField(plan, contour))
    this.fields.push(digits(plan, plan.to))
    this.alpha = new Uint8ClampedArray(plan.width * plan.height)
  }

  blend(value: number): void {
    blendFields(this.plan, this.fields, value, this.alpha)
  }

  retarget(text: string, value: number): void {
    const next = digits(this.plan, text)
    const capture = this.plan.fade ? undefined : new Float32Array(this.alpha.length)
    blendFields(this.plan, this.fields, value, this.alpha, capture)
    this.fields[0] = { alpha: this.alpha.slice(), distance: capture }
    this.fields[this.fields.length - 1] = next
  }
}
