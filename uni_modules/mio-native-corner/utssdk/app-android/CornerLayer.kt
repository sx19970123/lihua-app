package uts.sdk.modules.mioNativeCorner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.Drawable
import android.view.View
import io.dcloud.uts.UTSAndroid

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
     * 解析顶部、底部两角的半径，返回 [顶, 底]：直接指定的参数 > 面板圆角。
     * 贴屏的底角半径由调用方算好后放进直接指定的参数
     */
    fun resolve(
        panelTop: Double, panelBottom: Double,
        curveTop: Double?, curveBottom: Double?, hasCurve: Boolean
    ): DoubleArray {
        if (!hasCurve) {
            return doubleArrayOf(panelTop, panelBottom)
        }
        // 底角没单独给时同顶角
        val top = curveTop ?: panelTop
        return doubleArrayOf(top, curveBottom ?: top)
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
 * 连续曲率底色层：在自身边界内画连续曲率矩形，角外透明；半径为逻辑 px
 */
class CornerLayerView(context: Context) : View(context) {
    private val path = Path()
    private val paint = Paint().apply {
        isAntiAlias = true
        color = Color.WHITE
    }
    private var topRadius = 0.0
    private var bottomRadius = 0.0
    // 边界为空时没有路径，不画
    private var hasPath = false

    // 形状只由 onDraw 决定：外部设的背景不画，否则会盖成直角矩形
    @Deprecated("Deprecated in Java")
    override fun setBackgroundDrawable(background: Drawable?) {}

    override fun setBackground(background: Drawable?) {}

    // 设两角的半径（逻辑 px）与底色；重新布局一次，让引擎照新尺寸状态重画这一层
    fun set(topRadius: Double, bottomRadius: Double, color: Int) {
        this.topRadius = topRadius
        this.bottomRadius = bottomRadius
        paint.color = color
        rebuild()
        requestLayout()
        invalidate()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        rebuild()
    }

    // 按当前半径与边界重算路径
    private fun rebuild() {
        path.reset()
        hasPath = width > 0 && height > 0
        if (hasPath) {
            val density = resources.displayMetrics.density.toDouble()
            CornerShape.outline(
                PathSink(path), width.toDouble(), height.toDouble(),
                topRadius * density, bottomRadius * density
            )
        }
    }

    override fun onDraw(canvas: Canvas) {
        if (hasPath) {
            canvas.drawPath(path, paint)
        }
    }
}

/**
 * 连续曲率底色层：把一个 native-view 元素绑成自绘连续曲率底色的原生 View，调用方把它垫在面板内容下面
 */
object CornerLayer {

    /**
     * 给底色层设形状与颜色；第一次调用时创建原生 View，经 bind 交给调用方绑定。在主线程执行。
     * bound：元素上已绑定的原生 View，没有传 null；
     * radiusTop、radiusBottom：面板圆角；curveTop、curveBottom：直接指定的顶角、底角半径，hasCurve 为 false 时忽略；
     * color：底色（#RRGGBB 或 #AARRGGBB）。长度都是逻辑 px
     */
    fun applyKotlin(
        bound: View?, radiusTop: Number, radiusBottom: Number,
        curveTop: Number?, curveBottom: Number?, hasCurve: Boolean,
        color: String?, bind: (View) -> Unit
    ): Boolean {
        val activity = UTSAndroid.getUniActivity()
        if (activity == null) {
            return false
        }
        val panelTop = radiusTop.toDouble()
        val panelBottom = radiusBottom.toDouble()
        val cTop = curveTop?.toDouble()
        val cBottom = curveBottom?.toDouble()
        activity.runOnUiThread {
            val view = if (bound is CornerLayerView) bound else CornerLayerView(activity)
            val radii = CornerShape.resolve(panelTop, panelBottom, cTop, cBottom, hasCurve)
            view.set(radii[0], radii[1], parseColor(color))
            if (bound !is CornerLayerView) {
                bind(view)
            }
        }
        return true
    }

    // 解析底色；没给或格式不对用白色
    private fun parseColor(color: String?): Int {
        if (color == null) {
            return Color.WHITE
        }
        return try {
            Color.parseColor(color)
        } catch (e: Exception) {
            Color.WHITE
        }
    }
}
