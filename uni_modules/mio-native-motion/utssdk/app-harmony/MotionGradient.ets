import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { drawing } from '@kit.ArkGraphics2D'
import display from '@ohos.display'
import { Drawing, parse } from './MotionSession'
import { ensure, numberValue } from './MotionTrack'
import { Painter, Surface, surface } from './MotionSurface'

interface GradientPose {
  colors: number[]
  stops: number[]
  angle: number
  width: number
  position: number
}

export interface GradientData {
  clip: string
  from: GradientPose
  to: GradientPose
}

export function argb(rgba: number): number {
  return ((rgba >>> 8) | ((rgba & 255) << 24)) >>> 0
}

function mix(a: number, b: number, t: number): number {
  return (1 - t) * a + t * b
}

function validate(p: GradientPose): void {
  ensure(Array.isArray(p.colors) && Array.isArray(p.stops) && p.colors.length === p.stops.length && p.colors.length >= 2)
  ensure(numberValue(p.width) > 0 && p.width <= 1 && numberValue(p.position) >= -.5 && p.position <= 1.5)
  numberValue(p.angle)
  let last = 0
  for (let i = 0; i < p.stops.length; i++) {
    const n = p.colors[i]
    ensure(Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff)
    ensure(numberValue(p.stops[i]) >= last && p.stops[i] <= 1)
    last = p.stops[i]
  }
}

// ArkGraphics2D 使用 ARGB，Motion 的端点是无符号 RGBA。保持直通颜色插值。
export class Ramp {
  private from: GradientPose
  private to: GradientPose
  private colors: number[] = []
  private stops: number[] = []
  private angle: number = 0
  private width: number = 1
  private position: number = .5

  constructor(plan: GradientData) {
    validate(plan.from)
    validate(plan.to)
    ensure(plan.from.colors.length === plan.to.colors.length)
    this.from = plan.from
    this.to = plan.to
    this.set(0)
  }

  set(t: number): void {
    const a = this.from, b = this.to
    this.angle = mix(a.angle, b.angle, t) % 360
    this.width = mix(a.width, b.width, t)
    this.position = mix(a.position, b.position, t)
    for (let i = 0; i < a.colors.length; i++) {
      this.stops[i] = mix(a.stops[i], b.stops[i], t)
      let color = 0
      for (let shift = 24; shift >= 0; shift -= 8) {
        color = color * 256 + Math.round(mix((a.colors[i] >>> shift) & 255, (b.colors[i] >>> shift) & 255, t))
      }
      this.colors[i] = argb(color)
    }
  }

  shader(w: number, h: number): drawing.ShaderEffect {
    const rad = this.angle * Math.PI / 180
    const dx = Math.sin(rad), dy = -Math.cos(rad)
    const span = Math.abs(dx) * w + Math.abs(dy) * h
    const offset = (this.position - .5) * span
    const half = this.width * span / 2
    return drawing.ShaderEffect.createLinearGradient(
      { x: w / 2 + dx * (offset - half), y: h / 2 + dy * (offset - half) },
      { x: w / 2 + dx * (offset + half), y: h / 2 + dy * (offset + half) },
      this.colors, drawing.TileMode.CLAMP, this.stops)
  }

  css(): string {
    const items: string[] = []
    for (let i = 0; i < this.colors.length; i++) {
      const c = this.colors[i]
      const stop = this.position + (this.stops[i] - .5) * this.width
      items.push('rgba(' + ((c >>> 16) & 255) + ',' + ((c >>> 8) & 255) + ',' + (c & 255) + ',' +
        (c >>> 24) / 255 + ') ' + stop * 100 + '%')
    }
    // Vapor 的普通背景只识别方向关键字。传 deg 会静默改成从上往下。
    const direction = ['top', 'right', 'bottom', 'left'][((this.angle + 360) % 360) / 90]
    return 'linear-gradient(to ' + direction + ',' + items.join(',') + ')'
  }
}

export class Gradient extends Drawing implements Painter {
  private clip: string
  private ramp: Ramp
  private layer?: Surface
  private brush?: drawing.Brush
  private shaderWidth: number = 0
  private shaderHeight: number = 0
  private shaderValue: number = -1
  private overlay?: UniElement
  private blob?: drawing.TextBlob
  private text: string = ''
  private textWidth: number = 0
  private center: number = 0
  private previous: string = ''
  private written?: string
  private value: number = 0

  constructor(id: string, node: UniElement, raw: string, overlay?: UniElement) {
    super(id, node)
    const plan = parse<GradientData>(raw)
    this.ramp = new Ramp(plan)
    this.clip = plan.clip
    ensure(node.isConnected !== false && ['background', 'mask', 'text'].includes(this.clip))
    if (this.clip === 'text') {
      ensure(!!overlay && node.tagName === 'TEXT')
      this.overlay = overlay
      this.measureText()
      ensure(!!this.blob)
    } else if (node.tagName !== 'NATIVE-VIEW') {
      ensure(this.clip === 'background' && plan.from.angle === plan.to.angle && plan.from.angle % 90 === 0)
    }
  }

  private measureText(): void {
    const value = this.host.getAttribute('value')
    if (value === this.text) return
    if (!value) {
      this.blob = undefined
      this.text = ''
      return
    }
    ensure(typeof value === 'string' && !/[\r\n]/.test(value))
    const style = this.host.style
    const size = parseFloat(style.getPropertyValue('font-size'))
    ensure(Number.isFinite(size) && size > 0)
    const weight = style.getPropertyValue('font-weight')
    const font = new drawing.Font()
    font.setSize(size * display.getDefaultDisplaySync().densityPixels)
    font.enableEmbolden(weight === 'bold' || Number(weight) >= 600)
    const metrics = font.getMetrics()
    this.center = (metrics.ascent + metrics.descent) / 2
    this.textWidth = font.measureText(String(value), drawing.TextEncoding.TEXT_ENCODING_UTF8)
    this.blob = drawing.TextBlob.makeFromString(String(value), font, drawing.TextEncoding.TEXT_ENCODING_UTF8)
    ensure(!!this.blob && this.textWidth > 0)
    this.text = String(value)
  }

  start(): void {
    const target = this.overlay ?? this.host
    const style = this.host.style
    if (target.tagName === 'NATIVE-VIEW') {
      this.layer = surface(target)
      this.layer.mount(this, this.clip === 'mask')
      if (this.overlay) {
        this.previous = style.getPropertyValue('color')
        style.setProperty('color', 'transparent')
        this.written = 'transparent'
      }
    } else {
      ensure(this.clip === 'background')
      this.previous = style.getPropertyValue('background-image')
      this.setBackground()
    }
  }

  private setBackground(): void {
    this.written = this.ramp.css()
    this.host.style.setProperty('background-image', this.written)
  }

  write(value: number, blur: number): void {
    ensure(value >= 0 && value <= 1 && blur === -1 && this.overlay?.isConnected !== false)
    if (this.overlay) {
      const old = this.text
      this.measureText()
      if (this.value === value && this.text === old) return
    } else if (this.value === value) return
    this.value = value
    this.ramp.set(value)
    if (this.layer) this.layer.invalidate()
    else this.setBackground()
  }

  paint(canvas: drawing.Canvas, width: number, height: number): void {
    if (this.overlay && !this.blob) return
    if (!this.brush) {
      this.brush = new drawing.Brush()
      this.brush.setAntiAlias(true)
      if (this.clip === 'mask') this.brush.setBlendMode(drawing.BlendMode.DST_IN)
    }
    // 遮罩移动也会重绘底色。每层独立复用画刷，只有进度或画框变化才更换渐变。
    if (this.value !== this.shaderValue || width !== this.shaderWidth || height !== this.shaderHeight) {
      this.brush.setShaderEffect(this.ramp.shader(width, height))
      this.shaderValue = this.value
      this.shaderWidth = width
      this.shaderHeight = height
    }
    canvas.attachBrush(this.brush)
    try {
      if (this.blob) canvas.drawTextBlob(this.blob, (width - this.textWidth) / 2, height / 2 - this.center)
      else canvas.drawRect({ left: 0, top: 0, right: width, bottom: height })
    } finally { canvas.detachBrush() }
  }

  dispose(): void {
    this.layer?.remove(this)
    if (this.written === undefined || this.host.isConnected === false) return
    const key = this.overlay ? 'color' : 'background-image'
    const style = this.host.style
    const current = style.getPropertyValue(key)
    // setProperty 后同一轮的 getter 仍可能返回旧颜色，下一轮透明色会被规范化为 rgba。
    const transparent = this.overlay && current.replace(/\s/g, '') === 'rgba(0,0,0,0)'
    if (current && current !== this.written && current !== this.previous && !transparent) return
    if (this.previous) style.setProperty(key, this.previous)
    else if (this.overlay) style.removeProperty(key)
    else style.setProperty(key, 'none')
  }
}
