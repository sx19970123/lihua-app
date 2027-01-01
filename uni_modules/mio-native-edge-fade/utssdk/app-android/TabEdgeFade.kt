package uts.sdk.modules.mioNativeEdgeFade

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewTreeObserver
import java.lang.ref.WeakReference
import java.util.WeakHashMap
import java.util.concurrent.atomic.AtomicLong

object TabEdgeFade {
    private data class Binding(val handle: Long, val mask: WeakReference<EdgeMask>)
    private val bindings = WeakHashMap<View, Binding>()
    private val counter = AtomicLong()
    private val main = Handler(Looper.getMainLooper())

    fun bind(target: View, viewport: View, track: View, width: Number): Number {
        val handle = counter.incrementAndGet()
        // 绑定和释放统一排队，保证快速卸载或重挂时按调用顺序处理。
        main.post {
            val band = width.toFloat().coerceAtLeast(0f) * viewport.resources.displayMetrics.density
            val old = bindings[target]?.mask?.get()
            if (old != null && old.viewport === viewport && old.track === track && old.band == band) {
                bindings[target] = Binding(handle, WeakReference(old))
            } else {
                old?.dispose()
                val mask = EdgeMask(target, viewport, track, band)
                bindings[target] = Binding(handle, WeakReference(mask))
                mask.attach()
            }
        }
        return handle.toDouble()
    }

    fun clear(handle: Number) {
        val id = handle.toLong()
        main.post {
            // 元素可能已经卸载。只释放本次绑定，旧句柄无法清掉新绑定。
            val entry = bindings.entries.firstOrNull { it.value.handle == id }
            if (entry != null) bindings.remove(entry.key)?.mask?.get()?.dispose()
        }
    }
}

// 蒙版画在目标视图自己的图层上，只擦掉该视图的像素。
private class EdgeMask(
    private val target: View,
    val viewport: View,
    val track: View,
    val band: Float
) : Drawable(), ViewTreeObserver.OnPreDrawListener, View.OnAttachStateChangeListener {
    private var observer: ViewTreeObserver? = null
    private val xy = IntArray(2)
    // DST_OUT 在最外侧五分之一完全擦除内容，往内逐渐减弱。
    private val ramp = LinearGradient(0f, 0f, 1f, 0f,
        intArrayOf(Color.BLACK, Color.BLACK, Color.argb(215, 0, 0, 0), Color.argb(128, 0, 0, 0),
            Color.argb(40, 0, 0, 0), Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
    private val transform = Matrix()
    private val paint = Paint().apply {
        shader = ramp
        xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT)
    }
    private var showing = false
    private var previousLayer = View.LAYER_TYPE_NONE
    private var left = 0f
    private var right = 0f
    private var leftBand = 0f
    private var rightBand = 0f

    fun attach() {
        target.addOnAttachStateChangeListener(this)
        if (target.isAttachedToWindow) onViewAttachedToWindow(target)
    }

    override fun onViewAttachedToWindow(v: View) {
        observer = v.viewTreeObserver.also { it.addOnPreDrawListener(this) }
        target.invalidate()
    }

    override fun onViewDetachedFromWindow(v: View) {
        observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
        observer = null
        hide()
    }

    fun dispose() {
        target.removeOnAttachStateChangeListener(this)
        onViewDetachedFromWindow(target)
    }

    private fun hide() {
        if (!showing) return
        target.overlay.remove(this)
        target.setLayerType(previousLayer, null)
        showing = false
    }

    private fun windowX(view: View): Int {
        view.getLocationInWindow(xy)
        return xy[0]
    }

    override fun onPreDraw(): Boolean {
        // 虽然只擦除边缘，独立图层仍按整个目标分配。超大目标先恢复原图层，缩回后可再次显示。
        if (!band.isFinite() || band <= 0f || track.width <= viewport.width || viewport.width <= 0 ||
            target.width !in 1..8192 || target.height !in 1..8192 || target.width * target.height > 4096 * 4096) {
            hide()
            return true
        }
        val start = windowX(viewport)
        val trackX = windowX(track)
        val x = windowX(target)
        val maxBand = minOf(band, viewport.width / 2f)
        val newLeftBand = (start - trackX).toFloat().coerceIn(0f, maxBand)
        val newRightBand = (trackX + track.width - start - viewport.width).toFloat().coerceIn(0f, maxBand)
        val newLeft = (start - x).toFloat()
        val newRight = newLeft + viewport.width
        val touchesLeft = newLeftBand > 0 && newLeft < target.width && newLeft + newLeftBand > 0
        val touchesRight = newRightBand > 0 && newRight > 0 && newRight - newRightBand < target.width
        if (!touchesLeft && !touchesRight) {
            hide()
            return true
        }
        val changed = newLeft != left || newRight != right || newLeftBand != leftBand || newRightBand != rightBand
        left = newLeft
        right = newRight
        leftBand = newLeftBand
        rightBand = newRightBand
        if (bounds.width() != target.width || bounds.height() != target.height) setBounds(0, 0, target.width, target.height)
        if (!showing) {
            previousLayer = target.layerType
            target.setLayerType(if (target.isHardwareAccelerated) View.LAYER_TYPE_HARDWARE else View.LAYER_TYPE_SOFTWARE, null)
            target.overlay.add(this)
            showing = true
        } else if (changed) invalidateSelf()
        return true
    }

    override fun draw(canvas: Canvas) {
        if (leftBand > 0) drawRamp(canvas, left, leftBand)
        if (rightBand > 0) drawRamp(canvas, right, -rightBand)
    }

    private fun drawRamp(canvas: Canvas, edge: Float, span: Float) {
        val a = maxOf(0f, minOf(edge, edge + span))
        val b = minOf(bounds.width().toFloat(), maxOf(edge, edge + span))
        if (a >= b) return
        transform.setScale(span, 1f)
        transform.postTranslate(edge, 0f)
        ramp.setLocalMatrix(transform)
        canvas.drawRect(a, 0f, b, bounds.height().toFloat(), paint)
    }

    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(colorFilter: ColorFilter?) {}
    @Deprecated("Deprecated in Android")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}
