package uts.sdk.modules.mioNativeMotion

import android.graphics.*
import android.os.Build
import android.view.View
import org.json.JSONObject
import java.nio.ByteBuffer
import kotlin.math.max

// Android 12 起，把已着色的字形单独交给 RenderThread 虚化，避免影响宿主背景。
@android.annotation.TargetApi(31)
private class GlyphBlur {
    private val node = RenderNode("MioMotionGlyph")
    private var sigma = 0f

    fun draw(canvas: Canvas, mask: Bitmap, paint: Paint, radius: Float) {
        node.setPosition(0, 0, mask.width, mask.height)
        if (sigma != radius) {
            node.setRenderEffect(RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.DECAL))
            sigma = radius
        }
        val recording = node.beginRecording()
        try { recording.drawBitmap(mask, 0f, 0f, paint) } finally { node.endRecording() }
        canvas.drawRenderNode(node)
    }
}

internal class MorphLayer(id: String, val host: View, data: JSONObject) :
    MotionSession(id, listOf(host)), View.OnLayoutChangeListener {
    private val glyph = MotionGlyph(data)
    private val gradient = data.optJSONObject("fill")?.let { MotionGradient(it) }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
        color = if (gradient == null) argb(data.getLong("color")) else Color.WHITE
    }
    private val mask = Bitmap.createBitmap(glyph.width, glyph.height, Bitmap.Config.ALPHA_8).apply {
        density = Bitmap.DENSITY_NONE
    }
    private val bytes = ByteBuffer.allocate(mask.byteCount)
    private var gpu: GlyphBlur? = null
    private var software: Bitmap? = null
    private var progress = -1.0
    private var blur = 0.0
    private var fillStart = 0.0
    private fun tint(t: Double) = fillStart + (1 - fillStart) * t

    private val surface = object : MotionDrawable() {
        override fun draw(canvas: Canvas) {
            if (bounds.isEmpty || progress < 0) return
            val saved = canvas.save()
            canvas.scale(bounds.width().toFloat() / glyph.width, bounds.height().toFloat() / glyph.height)
            val sigma = (blur * glyph.scale).toFloat()
            if (sigma <= .01f) canvas.drawBitmap(mask, 0f, 0f, paint)
            else if (Build.VERSION.SDK_INT >= 31 && canvas.isHardwareAccelerated) {
                val layer = gpu ?: GlyphBlur().also { gpu = it }
                layer.draw(canvas, mask, paint, sigma)
            } else {
                // 旧版本硬件 Canvas 不支持 BlurMaskFilter，只在离屏字形上应用。
                val layer = software ?: Bitmap.createBitmap(glyph.width, glyph.height, Bitmap.Config.ARGB_8888)
                    .also { it.density = Bitmap.DENSITY_NONE; software = it }
                layer.eraseColor(Color.TRANSPARENT)
                paint.maskFilter = BlurMaskFilter(max(.01f, (sigma - .5f) * 1.73205f), BlurMaskFilter.Blur.NORMAL)
                Canvas(layer).drawBitmap(mask, 0f, 0f, paint)
                paint.maskFilter = null
                canvas.drawBitmap(layer, 0f, 0f, null)
            }
            canvas.restoreToCount(saved)
        }
    }

    override fun start() {
        require(host.width > 0 && host.height > 0)
        surface.setBounds(0, 0, host.width, host.height)
        host.overlay.add(surface)
        host.addOnLayoutChangeListener(this)
        draw(0.0, 0.0)
    }

    override fun onLayoutChange(v: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
        surface.setBounds(0, 0, r - l, b - t)
    }

    fun draw(value: Double, radius: Double) {
        require((value == -1.0 || value in 0.0..1.0) && (radius == -1.0 || radius in 0.0..32.0))
        val next = if (value < 0) progress else value
        val soft = if (radius < 0) blur else radius
        if (next == progress && soft == blur) return
        if (next != progress) {
            glyph.blend(next)
            bytes.rewind()
            if (mask.rowBytes == glyph.width) bytes.put(glyph.alpha)
            else for (y in 0 until glyph.height) {
                bytes.position(y * mask.rowBytes)
                bytes.put(glyph.alpha, y * glyph.width, glyph.width)
            }
            bytes.rewind()
            mask.copyPixelsFromBuffer(bytes)
            paint.shader = gradient?.shader(glyph.width, glyph.height, tint(next))
            progress = next
        }
        blur = soft
        surface.invalidateSelf()
    }

    fun retarget(text: String): Boolean {
        glyph.retarget(text, progress)
        fillStart = tint(progress)
        progress = 0.0
        return true
    }

    override fun dispose() {
        host.removeOnLayoutChangeListener(this)
        host.overlay.remove(surface)
    }
}
