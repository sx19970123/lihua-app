package uts.sdk.modules.mioNativeIllustration

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.os.Looper
import android.os.SystemClock
import android.view.View
import org.json.JSONObject
import kotlin.math.min
import kotlin.math.roundToInt

/** 图形和画笔在加载时建立，播放只更新矩阵、颜色与虚线偏移。 */
private class Figure(data: JSONObject) {
    private val path = Path()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG)
    private val matrix = Matrix()
    private val values = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
    private val frames: Array<DoubleArray>
    private val row = FloatArray(17)
    private val dash: FloatArray
    private val gapCovers = data.getBoolean("gapCovers")
    private var phase = Float.NaN

    init {
        val points = data.getJSONArray("path")
        var i = 0
        fun next() = points.getDouble(i++).toFloat()
        while (i < points.length()) {
            when (points.getInt(i++)) {
                0 -> path.moveTo(next(), next())
                1 -> path.lineTo(next(), next())
                2 -> path.cubicTo(next(), next(), next(), next(), next(), next())
                3 -> path.close()
                else -> error("Invalid SVG path")
            }
        }
        if (data.getBoolean("evenOdd")) path.fillType = Path.FillType.EVEN_ODD
        pen.style = Paint.Style.STROKE
        pen.strokeCap = when (data.getString("cap")) {
            "round" -> Paint.Cap.ROUND
            "square" -> Paint.Cap.SQUARE
            else -> Paint.Cap.BUTT
        }
        pen.strokeJoin = when (data.getString("join")) {
            "round" -> Paint.Join.ROUND
            "bevel" -> Paint.Join.BEVEL
            else -> Paint.Join.MITER
        }
        pen.strokeMiter = data.getDouble("miter").toFloat()
        val pattern = data.getJSONArray("dash")
        dash = FloatArray(pattern.length()) { pattern.getDouble(it).toFloat() }
        require(dash.size % 2 == 0 && dash.all { it >= 0 } && (dash.isEmpty() || dash.any { it > 0 }))
        val keys = data.getJSONArray("frames")
        require(keys.length() > 0)
        frames = Array(keys.length()) { index ->
            val key = keys.getJSONArray(index)
            DoubleArray(17) { key.getDouble(it) }
        }
    }

    /** 二分后就地插值。时间戳保留双精度，避免在循环和离散边界选错帧。 */
    private fun sample(time: Double) {
        var lo = 0
        var hi = frames.size
        while (hi > lo + 1) {
            val mid = (lo + hi) / 2
            if (frames[mid][0] <= time) lo = mid else hi = mid
        }
        val a = frames[lo]
        if (hi == frames.size || time <= a[0]) {
            for (i in 1..16) row[i] = a[i].toFloat()
        } else {
            val b = frames[hi]
            val fraction = (time - a[0]) / (b[0] - a[0])
            for (i in 1..16) row[i] = (a[i] + (b[i] - a[i]) * fraction).toFloat()
        }
    }

    private fun color(i: Int) = Color.argb((row[i + 3] * 255).roundToInt(), row[i].roundToInt(),
        row[i + 1].roundToInt(), row[i + 2].roundToInt())

    /** Android 矩阵按行存放，SVG 向量顺序为 a,b,c,d,e,f。 */
    fun draw(canvas: Canvas, time: Double) {
        sample(time)
        val stroke = row[14] > 0 && row[15] > 0 && !(gapCovers && dash.isNotEmpty() && row[16] == dash[0])
        if ((!stroke && row[10] <= 0) || row[1] * row[4] == row[2] * row[3]) return
        values[0] = row[1]
        values[1] = row[3]
        values[2] = row[5]
        values[3] = row[2]
        values[4] = row[4]
        values[5] = row[6]
        matrix.setValues(values)
        canvas.save()
        canvas.concat(matrix)
        if (row[10] > 0) {
            fill.color = color(7)
            canvas.drawPath(path, fill)
        }
        if (stroke) {
            if (dash.isNotEmpty() && phase != row[16]) {
                phase = row[16]
                pen.pathEffect = DashPathEffect(dash, phase)
            }
            pen.color = color(11)
            pen.strokeWidth = row[15]
            canvas.drawPath(path, pen)
        }
        canvas.restore()
    }
}

/** 只在活动播放期间请求下一帧，暂停、结束和卸载无需常驻定时器。 */
private class IllustrationView(context: Context, data: JSONObject) : View(context) {
    private val box = data.getJSONArray("box").let { rect -> FloatArray(4) { rect.getDouble(it).toFloat() } }
    private val duration = data.getDouble("duration")
    private val figures = data.getJSONArray("figures").let { list -> Array(list.length()) { Figure(list.getJSONObject(it)) } }
    private var start = 0L
    private var origin = 0.0
    private var rate = 0.0
    private var loop = false

    init {
        require(box[2] > 0 && box[3] > 0 && duration > 0 && figures.isNotEmpty())
    }

    fun update(seconds: Double, speed: Double, repeat: Boolean) {
        origin = seconds.coerceIn(0.0, duration)
        rate = speed.coerceAtLeast(0.0)
        loop = repeat
        start = SystemClock.uptimeMillis()
        invalidate()
    }

    fun stop() { rate = 0.0 }

    override fun onDraw(canvas: Canvas) {
        if (width <= 0 || height <= 0) return
        val time = origin + (SystemClock.uptimeMillis() - start) * rate / 1000
        val seconds = if (loop && rate > 0) time % duration else min(time, duration)
        val scale = min(width / box[2], height / box[3])
        canvas.save()
        canvas.translate((width - box[2]*scale)/2 - box[0]*scale, (height - box[3]*scale)/2 - box[1]*scale)
        canvas.scale(scale, scale)
        for (figure in figures) figure.draw(canvas, seconds)
        canvas.restore()
        if (!loop && seconds >= duration) {
            // 后续布局或系统重绘可能早于脚本层的结束通知，先在 View 内固定末帧。
            origin = duration
            stop()
        }
        if (rate > 0 && isAttachedToWindow) postInvalidateOnAnimation()
    }
}

/** 仅在 UI 线程上登记和释放由 native-view 持有的画布。 */
object MioIllustration {
    private val instances = mutableMapOf<String, IllustrationView>()

    fun make(id: String, context: Context, data: String): View? {
        if (Looper.myLooper() !== Looper.getMainLooper() || id in instances) return null
        return try {
            IllustrationView(context, JSONObject(data)).also { instances[id] = it }
        } catch (_: Exception) { null }
    }

    fun update(id: String, seconds: Number, rate: Number, loop: Boolean): Boolean {
        val view = instances[id] ?: return false
        view.update(seconds.toDouble(), rate.toDouble(), loop)
        return true
    }

    fun detach(id: String) { instances.remove(id)?.stop() }
}
