package uts.sdk.modules.mioNativeMotion

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal fun Double.checked() = also { require(it.isFinite()) }
internal fun Double.index() = toInt().also { require(it.toDouble() == this && it >= 0) }
internal fun JSONObject.number(key: String) = getDouble(key).checked()
internal fun JSONObject.optional(key: String) = if (isNull(key)) null else number(key)
internal fun JSONObject.preference() = if (isNull("preferHighFrameRate")) null else getBoolean("preferHighFrameRate")
internal fun JSONArray.numbers(limit: Int = 1024): DoubleArray {
    require(length() <= limit)
    return DoubleArray(length()) { getDouble(it).checked() }
}

internal inline fun <reified T> JSONArray.items(limit: Int, decode: (JSONObject) -> T): Array<T> {
    require(length() <= limit)
    return Array(length()) { decode(getJSONObject(it)) }
}

// 曲线编号与 describeTrack 一致。弹簧速度按秒，时间轴与轨道位置按毫秒。
internal class MotionCurve(private val p: DoubleArray) {
    private val kind = p.first().index()
    private var decay = 0.0
    private var omega = 0.0
    private var oscillating = false

    init {
        when (kind) {
            0, 3, 4, 5, 6 -> require(p.size == 1)
            1 -> require(p.size == 5 && p[1] in 0.0..1.0 && p[3] in 0.0..1.0)
            2 -> {
                require(p.size == 4 && p[1] > 0 && p[2] >= 0)
                decay = p[2] / 2
                val delta = (p[1] - decay * decay).checked()
                omega = sqrt(abs(delta))
                oscillating = delta > 0
            }
            7 -> require(p.size == 2)
            else -> error("未知的曲线")
        }
    }

    private fun cubic(t: Double, a: Double, b: Double): Double {
        val u = 1 - t
        return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
    }

    private fun bezier(t: Double): Double {
        val x1 = p[1]
        val x2 = p[3]
        var lo = 0.0
        var hi = 1.0
        var x = t
        for (i in 0 until 18) {
            val delta = cubic(x, x1, x2) - t
            if (abs(delta) < 1e-7) break
            if (delta < 0) lo = x else hi = x
            val u = 1 - x
            val slope = 3 * (u * u * x1 + 2 * u * x * (x2 - x1) + x * x * (1 - x2))
            val next = x - delta / slope
            x = if (next > lo && next < hi) next else (lo + hi) / 2
        }
        return cubic(x, p[2], p[4])
    }

    private fun spring(t: Double, duration: Double): Double {
        if (t <= 0 || t >= 1) return t
        val seconds = t * duration / 1000
        val bias = p[3] - decay
        val error = when {
            omega < 1e-5 -> (bias * seconds - 1) * exp(-decay * seconds)
            oscillating -> {
                val a = omega * seconds
                (bias * sin(a) / omega - cos(a)) * exp(-decay * seconds)
            }
            else -> {
                val slow = exp((-decay + omega) * seconds)
                val fast = exp((-decay - omega) * seconds)
                (bias / omega * (slow - fast) - slow - fast) / 2
            }
        }
        if (t <= .8) return 1 + error
        val u = (1 - t) * 5
        return 1 + error * u * u * (3 - 2 * u)
    }

    fun at(t: Double, duration: Double): Double = when (kind) {
        0 -> t
        1 -> bezier(t)
        2 -> spring(t, duration)
        3 -> (1 - cos(t * PI)) / 2
        4 -> t * t * t * (10 + t * (-15 + 6 * t))
        5 -> (1 - (1 + 8 * t) * exp(-8 * t)) / (1 - 9 * exp(-8.0))
        6 -> t * (2 - t)
        else -> t * t * (3 - 2 * t) + p[1] * t * (1 - t) * (1 - t)
    }
}

private class Span(data: JSONObject) {
    val start = data.number("start")
    val end = data.number("end")
    val from = data.number("from")
    val to = data.number("to")
    val curve = MotionCurve(data.getJSONArray("curve").numbers(5))
}

internal class MotionTrack(data: JSONObject) {
    val position = data.number("position")
    val duration = data.number("duration")
    val direction = data.number("direction")
    private val value = data.number("value")
    private val spans = data.getJSONArray("spans").items(4096, ::Span)
    private val changes = spans.filterIndexed { i, span ->
        span.from != span.to || i > 0 && spans[i - 1].to != span.from
    }
    val constant get() = changes.isEmpty()
    val end = if (direction > 0) duration else 0.0

    init {
        require(position in 0.0..duration && (direction == 1.0 || direction == -1.0 ||
            (direction == 0.0 && duration == 0.0)))
        require((direction == 0.0) == spans.isEmpty())
        var prior = 0.0
        for (span in spans) {
            require(span.start >= prior && span.end in span.start..duration && (span.to - span.from).isFinite())
            prior = span.end
        }
    }

    // 到下一段变化的距离。反向越过离散边界时，下一帧仍须还原边界前的值。
    fun delay(time: Double, reverse: Boolean): Double {
        var lo = 0
        var hi = changes.size
        while (lo < hi) {
            val mid = (lo + hi) / 2
            val span = changes[mid]
            val edge = if (reverse || span.from == span.to) span.start else span.end
            if (edge <= time) lo = mid + 1 else hi = mid
        }
        if (!reverse) return if (lo == changes.size) Double.POSITIVE_INFINITY else changes[lo].start - time
        if (lo == 0) return Double.POSITIVE_INFINITY
        val span = changes[lo - 1]
        return time - if (span.from == span.to) span.start else span.end
    }

    fun sample(time: Double): Double {
        if (spans.isEmpty()) return value
        var lo = 0
        var hi = spans.size
        while (lo + 1 < hi) {
            val mid = (lo + hi) / 2
            if (time >= spans[mid].start) lo = mid else hi = mid
        }
        val span = spans[lo]
        if (time < span.start) return span.from
        if (time >= span.end) return span.to
        val length = span.end - span.start
        val progress = span.curve.at((time - span.start) / length, length)
        return (span.from + (span.to - span.from) * progress).checked()
    }
}
