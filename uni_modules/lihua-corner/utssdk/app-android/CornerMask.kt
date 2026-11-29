package uts.sdk.modules.lihuaCorner

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.os.Build
import android.util.Log
import android.view.RoundedCorner
import android.view.View

/**
 * 连续曲率圆角的形状与半径解析（纯数值）
 */
object CornerShape {

    // 直边在离角点 EXPANSION × r 处起弯
    private const val EXPANSION = 1.528665

    // 一个角的三段三次贝塞尔，按行进顺序每行一组（控制点1、控制点2、终点）的 u、v。
    // 角点为原点，u 沿水平边、v 沿竖直边，取离角点的距离 ÷ 半径；起点在 (0, EXPANSION)。
    // 控制点按半径归一化，曲线随半径纯缩放
    private val SEGMENTS = doubleArrayOf(
        0.0, 1.088490, 0.0, 0.868407, 0.074911, 0.631494,
        0.169060, 0.372824, 0.372824, 0.169060, 0.631494, 0.074911,
        0.868407, 0.0, 1.088490, 0.0, 1.528665, 0.0
    )

    // 路径的写入端
    interface Sink {
        fun moveTo(x: Double, y: Double)
        fun lineTo(x: Double, y: Double)
        fun cubicTo(x1: Double, y1: Double, x2: Double, y2: Double, x3: Double, y3: Double)
        fun close()
    }

    /**
     * 解析顶部、底部两角的半径，返回 [顶, 底]：直接指定的参数 > 贴屏的屏幕圆角（只给底角，= 屏幕圆角 − edgeGap） > 面板圆角。
     * systemRadius 为读到的屏幕圆角，读不到传 0
     */
    fun resolve(
        panelTop: Double, panelBottom: Double,
        curveTop: Double?, curveBottom: Double?, hasCurve: Boolean,
        fit: Boolean, screenRadius: Double?, edgeGap: Double?, systemRadius: Double
    ): DoubleArray {
        if (hasCurve) {
            // 底角没单独给时同顶角
            val top = curveTop ?: panelTop
            return doubleArrayOf(top, curveBottom ?: top)
        }
        if (fit) {
            // 读不到系统圆角时用调用方给的屏幕圆角
            val screen = if (systemRadius > 0) systemRadius else (screenRadius ?: 0.0)
            val bottom = screen - (edgeGap ?: 0.0)
            if (bottom > 0) {
                return doubleArrayOf(panelTop, bottom)
            }
        }
        return doubleArrayOf(panelTop, panelBottom)
    }

    /**
     * 连续曲率矩形路径（单位 px），行进顺序：从右边中点起，逆时针一圈。
     * 四个角按行进方向交替走正向、反向：右下正向、左下反向、左上正向、右上反向
     */
    fun outline(sink: Sink, w: Double, h: Double, top: Double, bottom: Double) {
        // 过渡段不得超过相邻直边的一半，否则相邻角的过渡段会重叠
        val limitW = w / 2 / EXPANSION
        val limitH = h / 2 / EXPANSION
        val tl = minOf(top, limitW, limitH)
        val bl = minOf(bottom, limitW, limitH)
        val a = tl * EXPANSION
        val b = bl * EXPANSION
        sink.moveTo(w, h / 2)
        // 右边：向下走到右下角的起弯点
        sink.lineTo(w, h - b)
        // 右下角（正向）：竖直边 V 向上，水平边 U 向左
        corner(sink, -1.0, 0.0, 0.0, -1.0, w, h, bl)
        // 底边：向左走到左下角的起弯点
        sink.lineTo(b, h)
        // 左下角（反向）：水平边 U 向右，竖直边 V 向上
        cornerRev(sink, 1.0, 0.0, 0.0, -1.0, 0.0, h, bl)
        // 左边：向上走到左上角的起弯点
        sink.lineTo(0.0, a)
        // 左上角（正向）：竖直边 V 向下，水平边 U 向右
        corner(sink, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, tl)
        // 顶边：向右走到右上角的起弯点
        sink.lineTo(w - a, 0.0)
        // 右上角（反向）：水平边 U 向左，竖直边 V 向下
        cornerRev(sink, -1.0, 0.0, 0.0, 1.0, w, 0.0, tl)
        sink.close()
    }

    // 一个角的正向曲线：从竖直边上的起弯点出发，三段贝塞尔，终点落在水平边上的起弯点。
    // U=从角点沿水平边指向相邻角的方向，V=从角点沿竖直边指向相邻角的方向；角点 (cx, cy) 为原点
    private fun corner(sink: Sink, ux: Double, uy: Double, vx: Double, vy: Double, cx: Double, cy: Double, r: Double) {
        if (r <= 0) {
            return
        }
        val x = { u: Double, v: Double -> cx + ux * u * r + vx * v * r }
        val y = { u: Double, v: Double -> cy + uy * u * r + vy * v * r }
        for (s in 0 until 3) {
            val i = s * 6
            sink.cubicTo(
                x(SEGMENTS[i], SEGMENTS[i + 1]), y(SEGMENTS[i], SEGMENTS[i + 1]),
                x(SEGMENTS[i + 2], SEGMENTS[i + 3]), y(SEGMENTS[i + 2], SEGMENTS[i + 3]),
                x(SEGMENTS[i + 4], SEGMENTS[i + 5]), y(SEGMENTS[i + 4], SEGMENTS[i + 5])
            )
        }
    }

    // 反向：从水平边上的起弯点出发，三段贝塞尔倒序走（每段控制点互换），终点落在竖直边上的起弯点
    private fun cornerRev(sink: Sink, ux: Double, uy: Double, vx: Double, vy: Double, cx: Double, cy: Double, r: Double) {
        if (r <= 0) {
            return
        }
        val x = { u: Double, v: Double -> cx + ux * u * r + vx * v * r }
        val y = { u: Double, v: Double -> cy + uy * u * r + vy * v * r }
        for (s in 2 downTo 0) {
            val i = s * 6
            // 每段的终点是前一段的终点，首段的终点是竖直边上的起弯点 (0, EXPANSION)
            val endU = if (s == 0) 0.0 else SEGMENTS[i - 2]
            val endV = if (s == 0) EXPANSION else SEGMENTS[i - 1]
            sink.cubicTo(
                x(SEGMENTS[i + 2], SEGMENTS[i + 3]), y(SEGMENTS[i + 2], SEGMENTS[i + 3]),
                x(SEGMENTS[i], SEGMENTS[i + 1]), y(SEGMENTS[i], SEGMENTS[i + 1]),
                x(endU, endV), y(endU, endV)
            )
        }
    }
}

// 路径写入端的安卓实现：转调 Path，坐标取 float
private class PathSink(private val path: Path) : CornerShape.Sink {
    override fun moveTo(x: Double, y: Double) = path.moveTo(x.toFloat(), y.toFloat())
    override fun lineTo(x: Double, y: Double) = path.lineTo(x.toFloat(), y.toFloat())
    override fun cubicTo(x1: Double, y1: Double, x2: Double, y2: Double, x3: Double, y3: Double) =
        path.cubicTo(x1.toFloat(), y1.toFloat(), x2.toFloat(), y2.toFloat(), x3.toFloat(), y3.toFloat())
    override fun close() = path.close()
}

/**
 * 前景遮罩：以 DST_IN 画连续曲率矩形，矩形之外的内容被擦成透明；半径为逻辑 px
 */
private class MaskDrawable(topRadius: Double, bottomRadius: Double, private val density: Float) : Drawable() {
    private val path = Path()
    private val paint = Paint().apply {
        isAntiAlias = true
        xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
    }
    private var topRadius = topRadius
    private var bottomRadius = bottomRadius
    // 边界为空时没有路径，不画
    private var hasPath = false

    init {
        rebuild()
    }

    // 改两角的半径
    fun set(topRadius: Double, bottomRadius: Double) {
        this.topRadius = topRadius
        this.bottomRadius = bottomRadius
        rebuild()
        invalidateSelf()
    }

    override fun onBoundsChange(bounds: Rect) {
        rebuild()
    }

    // 按当前半径与边界重算路径
    private fun rebuild() {
        path.reset()
        val b = bounds
        hasPath = !b.isEmpty
        if (hasPath) {
            CornerShape.outline(
                PathSink(path), b.width().toDouble(), b.height().toDouble(),
                topRadius * density, bottomRadius * density
            )
        }
    }

    override fun draw(canvas: Canvas) {
        if (hasPath) {
            canvas.drawPath(path, paint)
        }
    }

    override fun setAlpha(alpha: Int) {
        paint.alpha = alpha
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        paint.colorFilter = colorFilter
    }

    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSPARENT
}

/**
 * 连续曲率裁切：元素原生视图的前景遮罩，底色、细线与内容一起被裁
 */
object CornerMask {

    private const val TAG = "lihua-corner"

    // 屏幕圆角的四个位置
    private val CORNER_POSITIONS = intArrayOf(
        RoundedCorner.POSITION_TOP_LEFT, RoundedCorner.POSITION_TOP_RIGHT,
        RoundedCorner.POSITION_BOTTOM_LEFT, RoundedCorner.POSITION_BOTTOM_RIGHT
    )

    /**
     * 给元素的原生视图设连续曲率裁切，在主线程执行；视图尺寸变化后遮罩跟着重算。
     * radiusTop、radiusBottom：面板圆角；curveTop、curveBottom：直接指定的顶角、底角半径，hasCurve 为 false 时忽略；
     * fit：底角贴合屏幕圆角；screenRadius：读不到系统圆角时的退路；edgeGap：面板离屏幕边缘的边距。长度都是逻辑 px
     */
    fun applyKotlin(
        view: View, radiusTop: Number, radiusBottom: Number,
        curveTop: Number?, curveBottom: Number?, hasCurve: Boolean,
        fit: Boolean, screenRadius: Number?, edgeGap: Number?
    ): Boolean {
        val panelTop = radiusTop.toDouble()
        val panelBottom = radiusBottom.toDouble()
        val cTop = curveTop?.toDouble()
        val cBottom = curveBottom?.toDouble()
        val fallback = screenRadius?.toDouble()
        val gap = edgeGap?.toDouble()
        view.post {
            val density = view.resources.displayMetrics.density
            val physical = readScreenRadius(view)
            val system = if (physical > 0) physical / density.toDouble() else 0.0
            val radii = CornerShape.resolve(
                panelTop, panelBottom, cTop, cBottom, hasCurve, fit, fallback, gap, system
            )
            logRadii(radii, fit, physical, fallback, gap, density)
            val current = view.foreground
            if (current is MaskDrawable) {
                current.set(radii[0], radii[1])
            } else {
                view.setForeground(MaskDrawable(radii[0], radii[1], density))
            }
            // 视图连同子元素画进硬件层，遮罩擦掉的地方才是透明
            view.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        }
        return true
    }

    /**
     * 解除视图的连续曲率裁切（只摘本插件设的），在主线程执行
     */
    fun clearKotlin(view: View) {
        view.post {
            if (view.foreground is MaskDrawable) {
                view.setForeground(null)
                view.setLayerType(View.LAYER_TYPE_NONE, null)
            }
        }
    }

    // 读屏幕物理圆角半径（px）：根视图的窗口 insets 里四个角取最大；系统不支持（Android 12 以下）或读不到返回 0
    private fun readScreenRadius(view: View): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return 0
        }
        val insets = view.rootView.rootWindowInsets ?: return 0
        var max = 0
        for (position in CORNER_POSITIONS) {
            val radius = insets.getRoundedCorner(position)?.radius ?: continue
            if (radius > max) {
                max = radius
            }
        }
        return max
    }

    // 设遮罩时打一行日志，真机上对照用
    private fun logRadii(radii: DoubleArray, fit: Boolean, physical: Int, fallback: Double?, gap: Double?, density: Float) {
        if (!fit) {
            Log.i(TAG, "radius top=${radii[0]} bottom=${radii[1]}")
            return
        }
        val gapText = gap ?: 0.0
        if (physical > 0) {
            Log.i(TAG, "fit radius = ${radii[1]} (screen ${physical}px / density $density - edgeGap $gapText)")
        } else if (fallback != null) {
            Log.i(TAG, "fit radius = ${radii[1]} (system radius unavailable on API ${Build.VERSION.SDK_INT}, screenRadius $fallback - edgeGap $gapText)")
        } else {
            Log.i(TAG, "fit radius = ${radii[1]} (system radius unavailable on API ${Build.VERSION.SDK_INT}, fallback panel radius)")
        }
    }
}
