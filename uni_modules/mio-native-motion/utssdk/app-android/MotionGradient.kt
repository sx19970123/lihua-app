package uts.sdk.modules.mioNativeMotion

import android.graphics.*
import android.graphics.drawable.Drawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import org.json.JSONObject
import kotlin.math.*

internal fun argb(rgba: Long): Int {
    require(rgba in 0..0xffffffffL)
    return Integer.rotateRight(rgba.toInt(), 8)
}

// 共享 CSS 角度及中心投影。只移动亮带时复用 Shader，改变局部坐标即可。
internal class MotionGradient(data: JSONObject) {
    private class Frame(data: JSONObject) {
        val stops = data.getJSONArray("stops").numbers(256)
        val colors: IntArray
        val angle = data.number("angle")
        val width = data.number("width")
        val position = data.number("position")

        init {
            val raw = data.getJSONArray("colors")
            require(raw.length() == stops.size && stops.size >= 2)
            colors = IntArray(stops.size) { i ->
                require(stops[i] in 0.0..1.0 && (i == 0 || stops[i] >= stops[i - 1]))
                argb(raw.getLong(i))
            }
            require(width > 0 && width <= 1 && position in -.5..1.5)
        }
    }

    private val a = Frame(data.getJSONObject("from"))
    private val b = Frame(data.getJSONObject("to"))
    private val slide = a.angle == b.angle && a.width == b.width && a.stops.contentEquals(b.stops) && a.colors.contentEquals(b.colors)
    private val colors = IntArray(a.colors.size)
    private val stops = FloatArray(a.stops.size)
    private val matrix = Matrix()
    private var shader: LinearGradient? = null
    private var width = 0
    private var height = 0
    private var progress = -1.0

    init { require(a.colors.size == b.colors.size) }

    fun shader(w: Int, h: Int, t: Double): LinearGradient {
        val resize = w != width || h != height
        if (!resize && progress == t) return shader!!
        fun mix(x: Double, y: Double) = x * (1 - t) + y * t
        val angle = Math.toRadians(mix(a.angle, b.angle) % 360)
        val dx = sin(angle)
        val dy = -cos(angle)
        val span = abs(dx) * w + abs(dy) * h
        if (resize || !slide || shader == null) {
            for (i in colors.indices) {
                var color = 0
                for (s in 0..24 step 8) {
                    val x = a.colors[i] ushr s and 255
                    val y = b.colors[i] ushr s and 255
                    color = color or ((x + (y - x) * t).roundToInt() shl s)
                }
                colors[i] = color
                stops[i] = mix(a.stops[i], b.stops[i]).toFloat()
            }
            val half = span * mix(a.width, b.width) / 2
            shader = LinearGradient((w / 2.0 - dx * half).toFloat(), (h / 2.0 - dy * half).toFloat(),
                (w / 2.0 + dx * half).toFloat(), (h / 2.0 + dy * half).toFloat(), colors, stops, Shader.TileMode.CLAMP)
            width = w
            height = h
        }
        val offset = (mix(a.position, b.position) - .5) * span
        matrix.setTranslate((dx * offset).toFloat(), (dy * offset).toFloat())
        shader!!.setLocalMatrix(matrix)
        progress = t
        return shader!!
    }
}

// 文字与遮罩共享宿主的隔离层，让 SRC_IN / DST_IN 只读取本节点，不会擦掉父级和兄弟。
private object Isolation {
    private class Entry(val original: Int, val layer: Int, var count: Int = 1)
    private val entries = mutableMapOf<View, Entry>()

    fun acquire(view: View) {
        val entry = entries[view]
        if (entry != null) { entry.count++; return }
        val old = view.layerType
        val layer = if (old != View.LAYER_TYPE_NONE) old else if (view.isHardwareAccelerated)
            View.LAYER_TYPE_HARDWARE else View.LAYER_TYPE_SOFTWARE
        if (old != layer) view.setLayerType(layer, null)
        entries[view] = Entry(old, layer)
    }

    fun release(view: View) {
        val entry = entries[view] ?: return
        if (--entry.count > 0) return
        entries.remove(view)
        if (entry.original != entry.layer && view.layerType == entry.layer) view.setLayerType(entry.original, null)
    }
}

internal abstract class MotionDrawable : Drawable() {
    @Suppress("OVERRIDE_DEPRECATION")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
    override fun setColorFilter(filter: ColorFilter?) {}
    override fun setAlpha(alpha: Int) {}
}

// Vapor 的 text 在 super.draw（含自己的 overlay）返回后才画字形。
// 从父节点的 overlay 重放叶节点的公开 draw 方法，在独立画层内完成填色与遮罩。
// 原节点仍参与布局、命中与无障碍。仅抑制它原来的那一次合成。
private class LeafPaint(private val host: View, private val parent: View) :
    MotionDrawable(), ViewTreeObserver.OnPreDrawListener {
    companion object {
        private val layers = mutableMapOf<View, LeafPaint>()
        fun attach(view: View, surface: Drawable): LeafPaint {
            val layer = layers.getOrPut(view) {
                require(view.layerType == View.LAYER_TYPE_NONE && view.isHardwareAccelerated)
                LeafPaint(view, view.parent as View).also { it.start() }
            }
            layer.surfaces.add(surface)
            layer.invalidateSelf()
            return layer
        }
    }

    private val surfaces = mutableListOf<Drawable>()
    private val matrix = Matrix()
    private var alpha = 0f
    private var visible = false
    private var left = 0
    private var top = 0

    private fun start() {
        host.setLayerType(View.LAYER_TYPE_HARDWARE, Paint().apply { alpha = 0 })
        setBounds(0, 0, parent.width, parent.height)
        parent.overlay.add(this)
        parent.viewTreeObserver.addOnPreDrawListener(this)
    }

    override fun onPreDraw(): Boolean {
        val x = host.left - parent.scrollX
        val y = host.top - parent.scrollY
        val shown = host.visibility == View.VISIBLE
        if (host.isDirty || left != x || top != y || visible != shown || alpha != host.alpha ||
            host.matrix != matrix || bounds.width() != parent.width || bounds.height() != parent.height) {
            left = x
            top = y
            visible = shown
            alpha = host.alpha
            matrix.set(host.matrix)
            setBounds(0, 0, parent.width, parent.height)
            invalidateSelf()
        }
        return true
    }

    override fun draw(canvas: Canvas) {
        if (!visible || alpha <= 0 || host.parent !== parent) return
        val saved = canvas.save()
        canvas.translate(left.toFloat(), top.toFloat())
        canvas.concat(matrix)
        canvas.saveLayerAlpha(0f, 0f, host.width.toFloat(), host.height.toFloat(), (alpha * 255).roundToInt())
        canvas.clipRect(0, 0, host.width, host.height)
        host.draw(canvas)
        for (surface in surfaces) surface.draw(canvas)
        canvas.restoreToCount(saved)
    }

    fun remove(surface: Drawable) {
        surfaces.remove(surface)
        if (surfaces.isNotEmpty()) { invalidateSelf(); return }
        layers.remove(host)
        parent.viewTreeObserver.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
        parent.overlay.remove(this)
        if (host.layerType == View.LAYER_TYPE_HARDWARE) host.setLayerType(View.LAYER_TYPE_NONE, null)
    }
}

internal class GradientLayer(id: String, val host: View, data: JSONObject) :
    MotionSession(id, listOf(host)), View.OnLayoutChangeListener {
    private val clip = data.getString("clip")
    private val gradient = MotionGradient(data)
    private val background = host.background
    private var installed: Drawable? = null
    private var isolated = false
    private var leaf: LeafPaint? = null
    private var value = 0.0
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        xfermode = when (clip) {
            "text" -> PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            "mask" -> PorterDuffXfermode(PorterDuff.Mode.DST_IN)
            "background" -> null
            else -> error("未知的渐变裁切方式")
        }
    }
    private val surface = object : MotionDrawable() {
        private val outline = Outline()
        override fun draw(canvas: Canvas) {
            if (bounds.isEmpty) return
            paint.shader = gradient.shader(bounds.width(), bounds.height(), value)
            var radius = 0f
            if (Build.VERSION.SDK_INT >= 24 && clip == "background" && background != null) {
                background.getOutline(outline)
                radius = max(0f, outline.radius)
            }
            canvas.drawRoundRect(0f, 0f, bounds.width().toFloat(), bounds.height().toFloat(), radius, radius, paint)
        }
    }

    // 文字和遮罩会按宿主的物理尺寸建立独立图层。先限单边再相乘，避免 Int 溢出。
    private fun fitsLayer(width: Int, height: Int) =
        width in 0..8192 && height in 0..8192 && width * height <= 4096 * 4096

    override fun start() {
        require(host.width > 0 && host.height > 0)
        if (clip == "background") {
            val layer = if (background == null) surface else LayerDrawable(arrayOf(background, surface))
            installed = layer
            host.background = layer
            // setBackground 会先清空旧 Drawable 的 callback。
            if (layer is LayerDrawable) background?.callback = layer
        } else {
            require(fitsLayer(host.width, host.height))
            if (clip == "text") require(!host.isOpaque && (host !is ViewGroup || host.childCount == 0))
            surface.setBounds(0, 0, host.width, host.height)
            if (host !is ViewGroup && host !is android.widget.TextView) leaf = LeafPaint.attach(host, surface)
            else {
                Isolation.acquire(host)
                isolated = true
                host.overlay.add(surface)
            }
            host.addOnLayoutChangeListener(this)
        }
    }

    override fun onLayoutChange(v: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
        if (!fitsLayer(r - l, b - t)) {
            AndroidMotion.stop(id)
            return
        }
        surface.setBounds(0, 0, r - l, b - t)
    }

    fun draw(progress: Double) {
        require(progress in 0.0..1.0 && (installed == null || host.background === installed))
        if (progress != value) {
            value = progress
            (leaf ?: surface).invalidateSelf()
        }
    }

    override fun dispose() {
        host.removeOnLayoutChangeListener(this)
        leaf?.remove(surface)
        if (isolated) {
            host.overlay.remove(surface)
            Isolation.release(host)
        }
        if (installed != null && host.background === installed) host.background = background
    }
}
