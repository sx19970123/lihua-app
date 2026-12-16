package uts.sdk.modules.mioNativeProgressCircle

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer
import android.view.View
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicLong

// UTS 调用按顺序送到界面线程。注册表不持有页面，旧句柄也无法更新复用后的视图。
object ProgressCircle {
    private val main = Handler(Looper.getMainLooper())
    private val counter = AtomicLong()
    private val layers = mutableMapOf<Long, WeakReference<CircleLayer>>()

    fun bind(host: View, attached: Boolean, onExit: (Number) -> Unit): Number {
        val id = counter.incrementAndGet()
        main.post {
            val layer = CircleLayer(host, attached, onExit)
            layers[id] = WeakReference(layer)
            layer.attach()
        }
        return id.toDouble()
    }

    fun update(handle: Number, center: View?, generation: Number, active: Boolean, phase: String,
               value: Number, side: Number, diameter: Number, stroke: Number, ring: Boolean,
               color: String, track: String, shadow: String, mask: Number) {
        main.post {
            val layer = layers[handle.toLong()]?.get() ?: return@post
            layer.painter.configure(side.toFloat(), diameter.toFloat(), stroke.toFloat(), ring,
                color, track, shadow, mask.toFloat())
            layer.update(center, generation, active, phase, value.toFloat())
        }
    }

    fun clear(handle: Number) {
        main.post { layers.remove(handle.toLong())?.get()?.dispose() }
    }
}

// 覆盖层只占用宿主已有的矩形，中心文字和插槽仍由组件排版。
private class CircleLayer(
    private val host: View,
    attached: Boolean,
    private val onExit: (Number) -> Unit
) : Drawable(), Choreographer.FrameCallback, View.OnAttachStateChangeListener {
    val painter = CirclePainter()
    private val motion = CircleMotion(attached)
    private val frames = Choreographer.getInstance()
    private var center: View? = null
    private var generation: Number = 0
    private var scheduled = false
    private var lastFrame = 0L
    private var finished = false
    private val layout = View.OnLayoutChangeListener { _, l, t, r, b, _, _, _, _ ->
        setBounds(0, 0, r - l, b - t)
        invalidateSelf()
    }

    fun attach() {
        host.addOnAttachStateChangeListener(this)
        host.addOnLayoutChangeListener(layout)
        setBounds(0, 0, host.width, host.height)
        host.overlay.add(this)
    }

    fun update(label: View?, token: Number, active: Boolean, phase: String, value: Float) {
        if (center !== label) center?.alpha = 1f
        center = label
        generation = token
        val now = SystemClock.uptimeMillis()
        if (phase != motion.phase) {
            lastFrame = 0L
            finished = false
        }
        motion.update(phase, value, active, now)
        render(0f)
    }

    private fun render(dt: Float) {
        val running = motion.advance(dt)
        center?.alpha = motion.opacity
        invalidateSelf()
        if (running && host.isAttachedToWindow) {
            if (!scheduled) {
                scheduled = true
                frames.postFrameCallback(this)
            }
        } else {
            stop()
        }
        if (!finished && motion.leaving && motion.exit >= 1f) {
            finished = true
            onExit(generation)
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        scheduled = false
        val elapsed = if (lastFrame == 0L) 0f else (frameTimeNanos - lastFrame).coerceAtLeast(0L) / 1_000_000f
        lastFrame = frameTimeNanos
        render(elapsed)
    }

    override fun draw(canvas: Canvas) {
        if (motion.exit >= 1f || motion.appear <= 0f) return
        painter.draw(canvas, bounds.width(), bounds.height(), host.resources.displayMetrics.density, motion.phase,
            motion.value, motion.appear, motion.exit, motion.clock, motion.strength, motion.opacity)
    }

    private fun stop() {
        if (scheduled) frames.removeFrameCallback(this)
        scheduled = false
        lastFrame = 0L
    }

    override fun onViewDetachedFromWindow(v: View) = stop()
    override fun onViewAttachedToWindow(v: View) = render(0f)

    fun dispose() {
        stop()
        host.removeOnAttachStateChangeListener(this)
        host.removeOnLayoutChangeListener(layout)
        host.overlay.remove(this)
        center?.alpha = 1f
        center = null
    }

    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(colorFilter: ColorFilter?) {}
    @Deprecated("Deprecated in Android")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
}
