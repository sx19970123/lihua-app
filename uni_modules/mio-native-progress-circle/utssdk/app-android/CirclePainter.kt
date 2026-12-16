package uts.sdk.modules.mioNativeProgressCircle

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/** 与 core/draw.ts 共用逻辑 px 和角度起点。所有阶段都在同一个原生画面内绘制。 */
internal class CirclePainter {
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val oval = RectF()
    private val disk = Path().apply { fillType = Path.FillType.EVEN_ODD }
    private val ink = Tint()
    private val rail = Tint()
    private val shade = Tint()
    private var ring = true
    private var mask = 0f
    private var stroke = 0f
    private var k = 0f
    private var rest = 0f
    private var expansion = 0f
    private var innerRadius = 0f

    fun configure(side: Float, diameter: Float, stroke: Float, ring: Boolean,
                  color: String, track: String, shadow: String, mask: Float) {
        this.ring = ring
        this.mask = mask.coerceIn(0f, 1f)
        this.stroke = stroke
        ink.set(color)
        rail.set(track)
        shade.set(shadow)
        k = if (side > 0f) diameter / 32f else 0f
        rest = (diameter - stroke) / 2f
        expansion = maxOf(0f, minOf(rest * .94f, (side - diameter) / 2f - 1f))
        val gap = minOf(diameter * .1f, maxOf(1.3f, 2.05f * k))
        innerRadius = diameter / 2f - stroke - gap
    }

    fun draw(canvas: Canvas, width: Int, height: Int, density: Float, phase: String,
             value: Float, appear: Float, exit: Float, clock: Float, strength: Float, layerOpacity: Float) {
        if (width <= 0 || height <= 0 || k <= 0f || appear <= 0f || exit >= 1f) return
        if (mask > 0f && layerOpacity > 0f) {
            fill.color = Color.argb((255f * mask * layerOpacity).roundToInt(), 0, 0, 0)
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), fill)
        }
        val remaining = 1f - maxOf(0f, (appear - .1f) / .9f)
        val grow = 1f - remaining * remaining * remaining
        val fade = smooth((exit - .13f) / .87f)
        val radius = 1.25f * k * (1f - grow) + rest * grow + expansion * smooth((exit - .08f) / 1.05f)
        val weight = (2.65f * k * (1f - grow) + stroke * grow) * (1f - .58f * fade)
        val opacity = smooth(appear / .16f) * (1f - fade)
        val preparing = phase == "preparing"
        val finishing = phase == "finishing" || phase == "completed"
        val sweep = value.coerceIn(0f, 100f) * 3.6f
        val end = -90f + (clock % 785f) * (360f / 785f)
        val length = if (strength > 0f) {
            ((2.26 + .74 * sin((clock % 920f) * (2 * PI / 920))) * strength * (180 / PI)).toFloat()
        } else 0f

        val saved = canvas.save()
        try {
            canvas.translate(width * .5f, height * .5f)
            canvas.scale(density, density)
            arc(canvas, radius, -90f, 360f, weight, rail, opacity)
            if (ring) {
                if (preparing) arc(canvas, radius, end - length, length, weight, ink, opacity)
                else arc(canvas, radius, -90f, sweep, weight, ink, opacity)
                if (finishing && strength > 0f) {
                    arc(canvas, radius, end - length, length, weight, shade, opacity * .36f * strength)
                }
                return
            }

            val inner = innerRadius * grow
            if (inner <= 0f) return
            val orbit = minOf(7.2f * k * grow, inner * .72f)
            val band = minOf(maxOf(1.35f, 2.25f * k) * grow, orbit * .75f) * strength
            if (preparing) {
                arc(canvas, orbit, end - length, length, band, ink, opacity)
                return
            }

            val hollow = smooth(exit / .49f)
            val hole = (inner + .55f * k * grow) * hollow
            if (sweep <= 0f || hole >= inner) return
            fill.color = ink.faded(opacity * (1f - .72f * hollow * hollow))
            if (sweep < 360f && hole <= 0f) {
                oval.set(-inner, -inner, inner, inner)
                canvas.drawArc(oval, -90f, sweep, true, fill)
                return
            }
            disk.rewind()
            if (sweep >= 360f) {
                disk.addCircle(0f, 0f, inner, Path.Direction.CW)
                if (hole > 0f) disk.addCircle(0f, 0f, hole, Path.Direction.CCW)
                if (finishing && band > 0f && length > 0f && hole < orbit - band / 2f) {
                    cutArc(orbit, band / 2f, end, length)
                }
            } else {
                oval.set(-inner, -inner, inner, inner)
                disk.arcTo(oval, -90f, sweep, true)
                oval.set(-hole, -hole, hole, hole)
                disk.arcTo(oval, -90f + sweep, -sweep, false)
                disk.close()
            }
            canvas.drawPath(disk, fill)
        } finally {
            canvas.restoreToCount(saved)
        }
    }

    private fun arc(canvas: Canvas, radius: Float, start: Float, sweep: Float, weight: Float,
                    tint: Tint, opacity: Float) {
        if (radius <= 0f || sweep <= 0f || weight <= 0f) return
        line.color = tint.faded(opacity)
        line.strokeWidth = weight
        if (sweep >= 360f) canvas.drawCircle(0f, 0f, radius, line)
        else {
            oval.set(-radius, -radius, radius, radius)
            canvas.drawArc(oval, start, sweep, false, line)
        }
    }

    // 直接在满圆的路径上挖出圆头旋转弧，保留孔内的遮罩和底图。
    private fun cutArc(radius: Float, half: Float, end: Float, length: Float) {
        val start = end - length
        val outer = radius + half
        val inner = radius - half
        oval.set(-outer, -outer, outer, outer)
        disk.arcTo(oval, end, -length, true)
        cap(radius, half, start, start)
        oval.set(-inner, -inner, inner, inner)
        disk.arcTo(oval, start, length, false)
        cap(radius, half, end, end + 180f)
        disk.close()
    }

    private fun cap(radius: Float, half: Float, angle: Float, start: Float) {
        val rad = angle * (PI / 180)
        val x = radius * cos(rad).toFloat()
        val y = radius * sin(rad).toFloat()
        oval.set(x - half, y - half, x + half, y + half)
        disk.arcTo(oval, start, -180f, false)
    }

    private fun smooth(t: Float): Float {
        val x = t.coerceIn(0f, 1f)
        return x * x * (3f - 2f * x)
    }

    /** 组件解析过的颜色为十六进制或 rgba。连续上报进度时复用解析结果和原始透明度。 */
    private class Tint {
        private var source = ""
        private var argb = Color.TRANSPARENT

        fun set(text: String) {
            if (source == text) return
            source = text
            argb = try {
                val s = text.trim()
                if (s.startsWith("rgba(")) {
                    val parts = s.substringAfter('(').substringBefore(')').split(',')
                    Color.argb((parts[3].trim().toFloat() * 255f).roundToInt(),
                        parts[0].trim().toInt(), parts[1].trim().toInt(), parts[2].trim().toInt())
                } else Color.parseColor(s)
            } catch (_: IllegalArgumentException) {
                Color.TRANSPARENT
            } catch (_: IndexOutOfBoundsException) {
                Color.TRANSPARENT
            }
        }

        fun faded(opacity: Float): Int {
            val alpha = (Color.alpha(argb) * opacity).roundToInt()
            return (argb and 0x00ffffff) or (alpha shl 24)
        }
    }
}
