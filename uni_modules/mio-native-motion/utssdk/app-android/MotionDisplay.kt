package uts.sdk.modules.mioNativeMotion

import android.app.Activity
import android.content.ContextWrapper
import android.os.Build
import android.view.Choreographer
import android.view.View
import android.view.ViewTreeObserver
import android.view.Window

internal fun nowMs() = System.nanoTime() / 1_000_000.0

// 每个前台窗口或目标 View 只保留一份高刷偏好，最后一个任务结束后归还原值。
internal object MotionDisplay {
    private val active = mutableSetOf<MotionClock>()
    private val votes = mutableMapOf<Any, Vote>()
    private class Vote(val before: Float, val rate: Float, var count: Int = 1)
    var highRate = false
        set(value) {
            if (value == field) return
            field = value
            for (clock in active.toList()) clock.refresh()
        }

    fun maximum(view: View): Float {
        val display = view.display ?: return 60f
        if (Build.VERSION.SDK_INT < 23) return display.refreshRate
        val current = display.mode
        var rate = current.refreshRate
        for (mode in display.supportedModes) {
            if (mode.physicalWidth == current.physicalWidth && mode.physicalHeight == current.physicalHeight)
                rate = maxOf(rate, mode.refreshRate)
        }
        return rate
    }

    private fun window(view: View): Window? {
        var context = view.context
        while (context is ContextWrapper) {
            if (context is Activity) return context.window.takeIf { it.decorView === view.rootView }
            val next = context.baseContext
            if (context === next) break
            context = next
        }
        return null
    }

    private fun set(owner: Any, rate: Float) {
        if (owner is Window) {
            val attrs = owner.attributes
            attrs.preferredRefreshRate = rate
            owner.attributes = attrs
        } else if (Build.VERSION.SDK_INT >= 35 && owner is View) owner.requestedFrameRate = rate
    }

    private fun current(owner: Any): Float = when {
        owner is Window -> owner.attributes.preferredRefreshRate
        Build.VERSION.SDK_INT >= 35 && owner is View -> owner.requestedFrameRate
        else -> 0f
    }

    fun acquire(view: View): Any? {
        val target = if (Build.VERSION.SDK_INT >= 35) view else window(view) ?: return null
        val existing = votes[target]
        if (existing != null) {
            existing.count++
            return target
        }
        val rate = maximum(view)
        if (rate <= 60.1f) return null
        val before = current(target)
        set(target, rate)
        votes[target] = Vote(before, rate)
        return target
    }

    fun release(target: Any) {
        val vote = votes[target] ?: return
        if (--vote.count > 0) return
        votes.remove(target)
        if (current(target) == vote.rate) set(target, vote.before)
    }

    fun start(clock: MotionClock) { active.add(clock) }
    fun stop(clock: MotionClock) { active.remove(clock) }
}

/** 只在播放、收尾或手势统计期间订阅。切到后台暂停订阅，恢复时按实际时间推进。 */
internal class MotionClock(private val host: View?, var preferHigh: Boolean?,
                          private val draw: (Double) -> Unit) :
    Choreographer.FrameCallback, ViewTreeObserver.OnWindowFocusChangeListener {
    private val clock = Choreographer.getInstance()
    private var request: Any? = null
    private var pending = false
    var active = false
        private set
    var waiting = false
        private set

    // 停留期间保留一次延迟帧，不持有窗口高刷请求。新命令可随时替换它。
    fun start(delay: Double = 0.0) {
        if (active && !waiting && delay < 16) return
        if (!active) {
            active = true
            MotionDisplay.start(this)
            host?.viewTreeObserver?.addOnWindowFocusChangeListener(this)
        } else if (pending) {
            clock.removeFrameCallback(this)
            pending = false
        }
        waiting = delay >= 16
        refresh()
        if (waiting) {
            pending = true
            clock.postFrameCallbackDelayed(this, delay.toLong().coerceAtMost(Int.MAX_VALUE.toLong()))
        } else post()
    }

    fun refresh() {
        val high = active && !waiting && (preferHigh ?: MotionDisplay.highRate) && host?.hasWindowFocus() == true
        // 刷新率只是偏好，设备拒绝时仍按系统显示时钟运行。
        if (high && request == null) host?.let { request = runCatching { MotionDisplay.acquire(it) }.getOrNull() }
        if (!high) {
            request?.let { runCatching { MotionDisplay.release(it) } }
            request = null
        }
    }

    private fun post() {
        if (active && !pending) {
            pending = true
            clock.postFrameCallback(this)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        refresh()
        if (hasFocus) post()
    }

    override fun doFrame(frameTimeNanos: Long) {
        pending = false
        if (!active || host != null && host.windowVisibility != View.VISIBLE && !host.hasWindowFocus()) return
        if (waiting) {
            waiting = false
            refresh()
        }
        draw(frameTimeNanos / 1_000_000.0)
        post()
    }

    fun stop() {
        if (!active) return
        active = false
        waiting = false
        if (pending) clock.removeFrameCallback(this)
        pending = false
        host?.viewTreeObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(this)
        MotionDisplay.stop(this)
        refresh()
    }
}
