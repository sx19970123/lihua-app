import { drawing } from '@kit.ArkGraphics2D'

interface ShapeData {
  path: number[]
  frames: number[][]
  dash: number[]
  gapCovers: boolean
  cap: string
  join: string
  miter: number
  evenOdd: boolean
}

interface MovieData {
  box: number[]
  duration: number
  figures: ShapeData[]
}

/** 一个图形只持有一份路径、画笔和插值缓冲区。 */
class Figure {
  private path: drawing.Path = new drawing.Path()
  private matrix: drawing.Matrix | null = null
  private matrixValues: number[] = []
  private pen: drawing.Pen | null = null
  private brush: drawing.Brush | null = null
  private frames: number[][]
  private dash: number[]
  private gapCovers: boolean
  private phase: number = NaN
  private row: number[] = []

  constructor(data: ShapeData) {
    this.frames = data.frames
    this.dash = data.dash
    this.gapCovers = data.gapCovers
    if (!this.frames.length || this.dash.length % 2 !== 0) throw new Error('插画帧或虚线数据无效')
    // 扫描全部关键帧，首帧透明或位于原点的图形也可能在后面出现或移动。
    for (const row of this.frames) {
      if (row.length !== 17) throw new Error('插画帧数据不完整')
      if (!this.brush && row[10] > 0) this.brush = new drawing.Brush()
      if (!this.pen && row[14] > 0) this.pen = new drawing.Pen()
      if (!this.matrix && (row[1] !== 1 || row[2] !== 0 || row[3] !== 0 ||
        row[4] !== 1 || row[5] !== 0 || row[6] !== 0)) {
        this.matrix = new drawing.Matrix()
        this.matrixValues = [1, 0, 0, 0, 1, 0, 0, 0, 1]
      }
    }
    const points = data.path
    for (let i = 0; i < points.length;) {
      switch (points[i++]) {
        case 0: this.path.moveTo(points[i++], points[i++]); break
        case 1: this.path.lineTo(points[i++], points[i++]); break
        case 2: this.path.cubicTo(points[i++], points[i++], points[i++], points[i++], points[i++], points[i++]); break
        case 3: this.path.close(); break
        default: throw new Error('无效的 SVG 路径')
      }
    }
    if (data.evenOdd) this.path.setFillType(drawing.PathFillType.EVEN_ODD)
    this.brush?.setAntiAlias(true)
    if (!this.pen) return
    this.pen.setAntiAlias(true)
    this.pen.setMiterLimit(data.miter)
    this.pen.setCapStyle(data.cap === 'round' ? drawing.CapStyle.ROUND_CAP :
      data.cap === 'square' ? drawing.CapStyle.SQUARE_CAP : drawing.CapStyle.FLAT_CAP)
    this.pen.setJoinStyle(data.join === 'round' ? drawing.JoinStyle.ROUND_JOIN :
      data.join === 'bevel' ? drawing.JoinStyle.BEVEL_JOIN : drawing.JoinStyle.MITER_JOIN)
  }

  /** 同秒的两帧选后者，暂停后可以直接定位。 */
  private sample(seconds: number): number[] {
    let lo = 0, hi = this.frames.length
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (this.frames[mid][0] <= seconds) lo = mid
      else hi = mid
    }
    const a = this.frames[lo]
    if (hi === this.frames.length || seconds <= a[0]) return a
    const b = this.frames[hi]
    const t = (seconds - a[0]) / (b[0] - a[0])
    for (let i = 1; i < 17; i++) this.row[i] = a[i] + (b[i] - a[i]) * t
    return this.row
  }

  /** ArkGraphics2D 使用行优先矩阵和 ARGB 色道。 */
  paint(canvas: drawing.Canvas, seconds: number): void {
    const f = this.sample(seconds)
    const stroke = f[14] > 0 && f[15] > 0 && !(this.gapCovers && f[16] === this.dash[0])
    if ((!stroke && f[10] <= 0) || f[1] * f[4] === f[2] * f[3]) return
    if (this.matrix) {
      const m = this.matrixValues
      m[0] = f[1]
      m[1] = f[3]
      m[2] = f[5]
      m[3] = f[2]
      m[4] = f[4]
      m[5] = f[6]
      this.matrix.setMatrix(m)
      canvas.save()
      canvas.concatMatrix(this.matrix)
    }
    if (this.brush && f[10] > 0) {
      this.brush.setColor(Math.round(f[10]*255), Math.round(f[7]), Math.round(f[8]), Math.round(f[9]))
      canvas.attachBrush(this.brush)
      canvas.drawPath(this.path)
      canvas.detachBrush()
    }
    if (this.pen && stroke) {
      if (this.dash.length && this.phase !== f[16]) {
        this.phase = f[16]
        this.pen.setPathEffect(drawing.PathEffect.createDashPathEffect(this.dash, this.phase))
      }
      this.pen.setColor(Math.round(f[14]*255), Math.round(f[11]), Math.round(f[12]), Math.round(f[13]))
      this.pen.setStrokeWidth(f[15])
      canvas.attachPen(this.pen)
      canvas.drawPath(this.path)
      canvas.detachPen()
    }
    if (this.matrix) canvas.restore()
  }
}

/** 按物理像素等比居中，保留 viewBox 的非零原点。 */
export class IllustrationDrawing {
  duration: number
  private figures: Figure[] = []
  private box: number[]

  constructor(data: string) {
    const movie = JSON.parse(data) as MovieData
    this.box = movie.box
    this.duration = movie.duration
    if (!(this.box[2] > 0 && this.box[3] > 0 && this.duration > 0 && movie.figures.length)) {
      throw new Error('插画视口或时长无效')
    }
    for (const item of movie.figures) this.figures.push(new Figure(item))
  }

  paint(canvas: drawing.Canvas, width: number, height: number, seconds: number): void {
    const scale = Math.min(width / this.box[2], height / this.box[3])
    if (scale <= 0) return
    canvas.save()
    canvas.translate((width - this.box[2] * scale) / 2 - this.box[0] * scale,
      (height - this.box[3] * scale) / 2 - this.box[1] * scale)
    canvas.scale(scale, scale)
    for (const figure of this.figures) figure.paint(canvas, seconds)
    canvas.restore()
  }
}
