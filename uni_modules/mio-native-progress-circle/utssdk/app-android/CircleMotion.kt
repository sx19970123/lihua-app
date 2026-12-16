package uts.sdk.modules.mioNativeProgressCircle

import kotlin.math.abs
import kotlin.math.sqrt

// 与 shared/mio/progress/value.ts 一致。只在上报时重算速度，连续上报从上一帧接续。
private class Fill {
    var value = 0f
        private set
    private var from = 0f
    private var target = 0f
    private var velocity = 0f
    private var initial = 0f
    private var speed = 0f
    private var follow = 0f
    private var brake = 0f
    private var report = 0L
    private var elapsed = 0f

    fun update(next: Float, animate: Boolean, now: Long) {
        if (!animate || next == value) {
            value = next
            target = next
            from = next
            velocity = 0f
            return
        }
        if (next == target) return
        val distance = next - value
        val same = distance * (target - from) > 0f
        val interval = now - report
        from = value
        target = next
        elapsed = 0f
        report = now
        follow = if (same && interval in 0L..220L) (interval + 16).coerceIn(32, 200).toFloat() else 0f
        initial = when {
            !same -> 0f
            abs(velocity * follow) > abs(distance) -> distance / follow
            else -> velocity
        }
        brake = if (follow > 0f) minOf(64f, 220f - follow) else 90f + 130f * sqrt(abs(distance) / 100f)
        speed = (2f * distance - initial * follow) / (follow + brake)
    }

    fun advance(dt: Float): Boolean {
        if (value == target) return false
        elapsed += dt
        if (elapsed >= follow + brake) {
            velocity = 0f
            value = target
            return false
        }
        if (elapsed < follow) {
            velocity = initial + (speed - initial) * elapsed / follow
            value = from + (initial + velocity) * elapsed / 2f
        } else {
            val remaining = follow + brake - elapsed
            velocity = speed * remaining / brake
            value = target - velocity * remaining / 2f
        }
        return true
    }
}

private fun smooth(t: Float): Float {
    val x = t.coerceIn(0f, 1f)
    return x * x * (3f - 2f * x)
}

// 与 core/motion.ts 共用阶段语义。角度、遮罩和进度在同一个显示帧中采样。
internal class CircleMotion(private val attached: Boolean) {
    private val fill = Fill()
    private var spinTime = 0f
    private var exitStrength = 0f
    var phase = ""
        private set
    var active = false
        private set
    var appear = 1f
        private set
    var exit = 0f
        private set
    var strength = 0f
        private set
    val clock get() = maxOf(0f, spinTime)
    val value get() = fill.value
    val opacity get() = smooth(appear * 1.7f) * (1f - smooth(exit))
    val leaving get() = attached && phase == "completed"

    fun update(next: String, target: Float, visible: Boolean, now: Long) {
        val previous = phase
        val wasActive = active
        fill.update(target, active && visible && next == "running" && phase == next, now)
        active = visible
        phase = next
        if (leaving && (!active || !wasActive)) {
            exit = 1f
            return
        }
        // 暂停和恢复不重播点扩展。尺寸、颜色及进度变化也不重置阶段时钟。
        if (previous == phase) return
        exit = 0f
        if (leaving) {
            exitStrength = if (previous == "finishing") strength else 0f
            return
        }
        if (phase == "preparing" || (attached && previous == "completed")) appear = 0f
        strength = 0f
        spinTime = if (phase == "preparing") -(1f - appear) * 300f + 24f else -90f
    }

    // 静态进度无需继续请求显示帧。退场时限制单帧步长，慢帧不会跳过整段镂空。
    fun advance(delta: Float): Boolean {
        if (!active || exit >= 1f) return false
        val dt = if (leaving) minOf(48f, delta) else delta
        appear = minOf(1f, appear + dt / 300f)
        if (leaving) {
            exit = minOf(1f, exit + dt / 460f)
            spinTime += dt
            strength = exitStrength * (1f - smooth(exit * 460f / 96f))
            return exit < 1f
        }
        if (phase == "preparing" || phase == "finishing") {
            spinTime += dt
            strength = smooth(spinTime / 140f)
            return true
        }
        return fill.advance(dt) || appear < 1f
    }
}
