package uts.sdk.modules.mioNativeMotion

import android.view.View
import org.json.JSONObject
import kotlin.math.*

internal class FollowPlan(data: JSONObject) {
    val revision = data.getLong("revision")
    val axis = data.getString("axis")
    val delta = axis == "x-delta" || axis == "y-delta"
    val length = data.number("length")
    val position = data.number("position")
    val step = data.number("step")
    val slop = data.number("slop")
    val inset = data.number("inset")
    val preferHighFrameRate = data.preference()
    val stretch = data.optional("stretch") ?: 0.0
    val travel = data.optional("travel") ?: length
    val flipped = data.optBoolean("flipped")
    init {
        require(if (delta) inset == 0.0 else inset > 0 && (axis == "x" || axis == "y" || axis == "x-opacity"))
        require(length > 0 && step > 0 && slop >= 0 && (length / step).isFinite())
    }
}

// 把手、填充和读数在一次触摸中提交。单轴模式仅向关联场景传位移，不写触摸区。
internal class MotionFollow(id: String, area: View, private val views: List<View>, private var plan: FollowPlan) :
    MotionContact(id, area, views, null, !plan.delta && plan.axis != "x-opacity") {
    val fade = plan.axis == "x-opacity"
    private val horizontal = plan.axis != "y" && plan.axis != "y-delta"
    private var size = plan.length
    private var held = false
    private var tracking = false
    private var dragging = false
    private var start = 0.0
    private var side = 0.0
    private var base = 0.0
    private var layoutShift = 0.0
    private var raw = 0.0
    private var tick = 0.0
    private var stamp = 0.0
    private var speed = 0.0
    private var previous = 0.0
    var position = 0.0
        private set
    var output: MotionScene? = null

    init {
        require(if (plan.delta) views.size == 1 && area === views[0]
                else views.size == 2 && views[0] !== views[1] && area !in views)
    }

    override fun start() {
        paint(plan.position)
        listen()
    }

    fun sync(next: FollowPlan): Boolean {
        if (next.delta || next.axis != plan.axis) return false
        if (next.revision < plan.revision) return true
        if (tracking && next.revision == plan.revision) {
            if (abs(next.length - size) > .5) {
                plan = next
                size = next.length
                layoutShift = shift(horizontal)
                paint(next.position)
            } else if (fade) {
                // 按下拉长开关滑钮后，可见位移变短，量程不变。
                plan = next
                if (!dragging) {
                    base = next.position
                    raw = base
                }
                paint(if (dragging) position else next.position)
            }
            return true
        }
        if (tracking) reset()
        tracking = false
        plan = next
        size = next.length
        paint(next.position)
        return true
    }

    private fun paint(px: Double) {
        if (plan.delta) {
            position = px
            output?.move(px)
            return
        }
        val thumb = views[0]
        val fill = views[1]
        position = px.coerceIn(0.0, size)
        val ratio = position / size
        val steps = plan.length / plan.step
        val value = (if (plan.flipped) 1 - ratio else ratio) * steps
        tick = floor(value + min(1e-9, 2 * Math.ulp(1.0) * steps) + .5)
        val offset = ((if (plan.flipped) position else position - size) * density).toFloat()
        val travel = (ratio * (size + plan.travel - plan.length) * density).toFloat()
        if (horizontal) {
            thumb.translationX = travel
            if (fade) fill.alpha = ratio.toFloat() else fill.translationX = offset
        } else {
            thumb.translationY = travel
            fill.translationY = offset
        }
        output?.move(position)
    }

    private fun send(phase: String, time: Double) {
        val frame = JSONObject().put("revision", plan.revision).put("phase", phase)
            .put("position", position).put("raw", raw).put("length", size)
            .put("speed", speed).put("age", max(0.0, time - stamp))
        if (phase == "release" && dragging && !plan.delta) frame.put("cadence", cadence())
        AndroidMotion.emit?.invoke(id, frame.toString())
    }

    override fun down(x: Double, y: Double, time: Double): Claim {
        display.preferHigh = plan.preferHighFrameRate
        val length = (if (horizontal) area.width else area.height) / density - plan.inset
        if (length <= 0) {
            send("unavailable", time)
            return Claim.Yield
        }
        if (!plan.delta && abs(length - size) > .5) {
            val ratio = position / size
            size = length
            paint(size * ratio)
        }
        start = if (horizontal) x else y
        side = if (horizontal) y else x
        val distance = start - plan.inset / 2
        val cross = side - (if (horizontal) area.height else area.width) / density / 2
        speed = 0.0
        previous = 0.0
        stamp = time
        layoutShift = 0.0
        base = position + plan.stretch
        held = plan.delta || fade || abs(distance - base) <= plan.inset / 2 && abs(cross) <= plan.inset / 2
        raw = if (plan.delta) 0.0 else if (held) base else distance
        dragging = false
        tracking = true
        // 竖向把手与页面同轴，首个 MOVE 可能先被父级截走。只在命中把手时提前保留触摸，
        // 方向和起拖阈值仍由 move 判断，横向让位、取消或松手时由 reset 归还。
        if (held && !horizontal) blockIntercept()
        if (held) send("hold", time)
        return Claim.Pending
    }

    override fun move(x: Double, y: Double, time: Double, up: Boolean): Claim {
        if (!tracking) return Claim.Yield
        val main = (if (horizontal) x else y) - start
        val cross = (if (horizontal) y else x) - side
        val dt = time - stamp
        val delta = main - previous
        // 快甩时最后一个 MOVE 可能越过真实抬手点。仍用 UP 的坐标落位，
        // 仅忽略这一次容差内的反向测速，保留原采样时间让停留自然消耗惯性。
        // 单轴长甩在半个平滑窗口内抬手时，预测偏差可超过两倍起拖距离。
        // 只为这一帧放宽上限，额外容差同时受 8ms 速度和本次净行程约束。
        val correction = if (up && !fade && dragging && delta * speed < 0) {
            val cap = 2 * plan.slop
            val limit = if (plan.delta && dt <= 8) max(cap, abs(main) * .1) else cap
            abs(delta) <= (abs(speed) * 8).coerceIn(plan.slop, limit)
        } else false
        val moved = if (plan.delta) delta != 0.0 else abs(delta) >= 1
        if (moved && !correction) {
            if (dt >= (if (plan.delta) 4 else 5)) {
                val velocity = delta / dt
                val keep = if (dt > 90 || speed * velocity <= 0) 0.0 else .7.pow(dt / 16)
                speed = speed * keep + velocity * (1 - keep)
                previous = main
                stamp = time
            } else if (delta * speed < 0) speed = 0.0
        }
        val first = !dragging
        if (first) {
            if (max(abs(main), abs(cross)) <= plan.slop) return Claim.Pending
            if (!held || abs(cross) >= abs(main)) {
                tracking = false
                if (held) send("yield", time)
                return Claim.Yield
            }
            dragging = true
        }
        if (plan.delta) {
            raw = main
            if (first) {
                output?.captureAxis()
                send("start", time)
            }
            if (tracking) paint(base + main)
            return Claim.Accept
        }
        val old = tick
        val outside = raw != position
        val edge = position == 0.0 || position == size
        raw = base + main - layoutShift
        paint(raw)
        if (first || old != tick || outside || raw != position || edge != (position == 0.0 || position == size))
            send("move", time)
        return Claim.Accept
    }

    override fun tap() {}

    override fun end(time: Double, cancelled: Boolean) {
        if (!tracking) return
        tracking = false
        if (held) send(if (cancelled) "cancel" else "release", time)
        else if (!cancelled) send("tap", time)
    }

    override fun dispose() {
        tracking = false
        super.dispose()
        output?.let { AndroidMotion.stop(it.id) }
    }
}
