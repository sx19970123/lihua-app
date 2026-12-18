package uts.sdk.modules.mioNativeMotion

import android.graphics.*
import android.os.Build
import android.util.LruCache
import org.json.JSONObject
import kotlin.math.*

private fun Byte.unsigned() = toInt() and 255
private fun Float.alpha() = (this + .5f).toInt().coerceIn(0, 255).toByte()
private class Field(val alpha: ByteArray, val distance: FloatArray?)

// 仅缓存字形像素和距离，不保留任何 View、Canvas、颜色或页面回调。小字形也限制在 32 条内。
private val digits = object : LruCache<String, Field>(4 * 1024 * 1024) {
    override fun sizeOf(key: String, value: Field) =
        max(128 * 1024, value.alpha.size + (value.distance?.size ?: 0) * 4)
}

// 两次一维平方距离变换，分别求轮廓内外的最近点。边缘保留原字形的灰度。
internal fun signedDistance(alpha: ByteArray, width: Int, height: Int): FloatArray {
    val length = max(width, height)
    val row = FloatArray(length)
    val indices = IntArray(length)
    val cuts = DoubleArray(length + 1)
    fun line(data: FloatArray, offset: Int, stride: Int, n: Int) {
        var k = 0
        indices[0] = 0
        cuts[0] = Double.NEGATIVE_INFINITY
        cuts[1] = Double.POSITIVE_INFINITY
        row[0] = data[offset]
        for (i in 1 until n) {
            row[i] = data[offset + i * stride]
            var cut: Double
            while (true) {
                val j = indices[k]
                cut = (row[i].toDouble() - row[j] + i * i - j * j) / (2 * (i - j))
                if (cut > cuts[k]) break
                k--
            }
            indices[++k] = i
            cuts[k] = cut
            cuts[k + 1] = Double.POSITIVE_INFINITY
        }
        k = 0
        for (i in 0 until n) {
            while (cuts[k + 1] < i) k++
            val j = indices[k]
            data[offset + i * stride] = row[j] + (i - j) * (i - j)
        }
    }
    val outside = FloatArray(alpha.size)
    val inside = FloatArray(alpha.size)
    for (i in alpha.indices) {
        val a = alpha[i].unsigned()
        val delta = .5f - a / 255f
        outside[i] = if (a == 0) 1e7f else if (delta > 0) delta * delta else 0f
        inside[i] = if (a == 255) 1e7f else if (delta < 0) delta * delta else 0f
    }
    for (grid in arrayOf(outside, inside)) {
        for (y in 0 until height) line(grid, y * width, 1, width)
        for (x in 0 until width) line(grid, x, width, height)
    }
    for (i in outside.indices) outside[i] = sqrt(outside[i]) - sqrt(inside[i])
    return outside
}

internal class MotionGlyph(data: JSONObject) {
    val width = data.number("width").index()
    val height = data.number("height").index()
    val scale = data.number("scale")
    private val font = data.number("font").toFloat()
    private val pitch = data.number("pitch").toFloat()
    private val weight = data.number("weight").index()
    private val fade = data.getBoolean("fade")
    private val count = data.getString("from").length
    private val times: DoubleArray
    private val fields: Array<Field>
    val alpha: ByteArray

    init {
        require(width in 1..1024 && height in 1..512 && width * height <= 160000)
        require(scale > 0 && scale <= 4 && font in 6f..512f && pitch in 1f..1024f)
        require(count in 1..12 && weight in 400..700 && weight % 100 == 0)
        val via = data.getJSONArray("via")
        require(via.length() <= 6 && (!fade || via.length() == 0))
        times = DoubleArray(via.length() + 2)
        times[times.lastIndex] = 1.0
        for (i in 1 until times.lastIndex) {
            times[i] = via.getJSONObject(i - 1).number("at")
            require(times[i] > times[i - 1] && times[i] < 1)
        }
        fields = Array(times.size) { i ->
            when (i) {
                0 -> glyph(data.getString("from"))
                times.lastIndex -> glyph(data.getString("to"))
                else -> shape(via.getJSONObject(i - 1))
            }
        }
        alpha = ByteArray(width * height)
    }

    private fun glyph(text: String): Field {
        require(text.length == count && text.all { it in '0'..'9' })
        val key = "$width/$height/$font/$pitch/$weight/$text/$fade"
        digits.get(key)?.let { return it }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            color = Color.WHITE
            textAlign = Paint.Align.CENTER
            textSize = font
            typeface = if (Build.VERSION.SDK_INT >= 28) Typeface.create(Typeface.SANS_SERIF, weight, false)
                else if (weight >= 600) Typeface.DEFAULT_BOLD else Typeface.SANS_SERIF
        }
        val bounds = Rect()
        paint.getTextBounds("0123456789", 0, 10, bounds)
        val baseline = height / 2f - bounds.exactCenterY()
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        for (i in text.indices) canvas.drawText(text, i, i + 1, width / 2f + (i - (count - 1) / 2f) * pitch, baseline, paint)
        val pixels = IntArray(width * height)
        bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
        bitmap.recycle()
        val alpha = ByteArray(pixels.size) { (pixels[it] ushr 24).toByte() }
        require(alpha.any { it.toInt() != 0 })
        val field = Field(alpha, if (fade) null else signedDistance(alpha, width, height))
        digits.put(key, field)
        return field
    }

    private fun shape(data: JSONObject): Field {
        val smooth = data.number("smooth")
        val blobs = data.getJSONArray("blobs")
        require(smooth in 0.0..512.0 && blobs.length() in 1..16)
        val distance = FloatArray(width * height) { 1e6f }
        for (n in 0 until blobs.length()) {
            val blob = blobs.getJSONObject(n)
            val x = blob.number("x")
            val y = blob.number("y")
            val rx = blob.number("rx")
            val ry = blob.number("ry")
            val reach = blob.number("reach")
            require(rx >= .5 && ry >= .5 && reach >= 0)
            val unit = min(rx, ry)
            for (j in 0 until height) {
                val dy = (j + .5 - y) / ry
                for (i in 0 until width) {
                    val dx = max(0.0, abs(i + .5 - x) - reach) / rx
                    val next = (sqrt(dx * dx + dy * dy) - 1) * unit
                    val index = j * width + i
                    val prev = distance[index].toDouble()
                    val overlap = smooth - abs(prev - next)
                    distance[index] = (min(prev, next) - if (overlap > 0) overlap * overlap / (4 * smooth) else 0.0).toFloat()
                }
            }
        }
        return Field(ByteArray(distance.size) { ((.5f - distance[it]) * 255).alpha() }, distance)
    }

    fun retarget(text: String, progress: Double) {
        val target = glyph(text)
        val capture = if (fade) null else FloatArray(alpha.size)
        blend(progress, capture)
        fields[0] = Field(alpha.copyOf(), capture)
        fields[fields.lastIndex] = target
    }

    fun blend(progress: Double, capture: FloatArray? = null) {
        var i = 0
        while (i + 1 < times.lastIndex && times[i + 1] < progress) i++
        val a = fields[i]
        val b = fields[i + 1]
        val u = ((progress - times[i]) / (times[i + 1] - times[i])).toFloat()
        if (u <= 0 || u >= 1) {
            val field = if (u <= 0) a else b
            field.alpha.copyInto(alpha)
            if (capture != null) field.distance!!.copyInto(capture)
        } else if (fade) {
            for (j in alpha.indices) alpha[j] = (a.alpha[j].unsigned() * (1 - u) + b.alpha[j].unsigned() * u).alpha()
        } else {
            val left = a.distance!!
            val right = b.distance!!
            val t = if (fields.size > 2) u * u * (3 - 2 * u) else u
            val swell = font * .1f * t * (1 - t)
            for (j in alpha.indices) {
                val d = left[j] * (1 - t) + right[j] * t - swell
                if (capture != null) capture[j] = d
                alpha[j] = ((.5f - d) * 255).alpha()
            }
        }
    }
}
