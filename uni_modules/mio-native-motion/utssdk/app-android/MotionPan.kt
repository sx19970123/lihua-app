package uts.sdk.modules.mioNativeMotion

import android.view.View
import org.json.JSONObject
import kotlin.math.*

internal class MotionPan(id: String, area: View, targets: MotionTargets, data: JSONObject) :
    MotionContact(id, area, targets.views, data.getJSONObject("scene").preference()) {
    private class Rule(val test: Int?, val x: Double?, val y: Double?, val duration: Double,
                       val curve: MotionCurve, val lock: Boolean) {
        constructor(data: JSONObject) : this(data.optional("test")?.index(), data.optional("x"), data.optional("y"),
            data.number("duration"), MotionCurve(data.getJSONArray("curve").numbers(5)), data.getBoolean("lock"))
    }

    private val plan = MotionPlan(data.getJSONObject("scene"))
    private val outputs = SceneOutputs(plan, targets)
    private val values = plan.inputs
    private val rules = data.getJSONArray("rules").items(256, ::Rule)
    private val restore = Rule(null, 0.0, 0.0, 220.0, MotionCurve(doubleArrayOf(1.0, 0.0, 0.0, .58, 1.0)), false)
    private val clock = MotionClock(area, plan.preference, ::advance)
    private var locked = false
    private var dragging = false
    private var turn = 0
    private var x0 = 0.0
    private var y0 = 0.0
    private var px = 0.0
    private var py = 0.0
    private var stamp = 0.0
    private var index: Int? = null
    private var rule = restore
    private var fromX = 0.0
    private var fromY = 0.0
    private var toX = 0.0
    private var toY = 0.0
    private var started = 0.0

    init {
        require(plan.follow == null && values.contentEquals(DoubleArray(5)) && rules.isNotEmpty())
        for ((i, item) in rules.withIndex()) {
            require(item.duration >= 0 && (item.x != null || item.y != null))
            require((i == rules.lastIndex) == (item.test == null))
            if (item.test != null) require(plan.isCondition(item.test))
        }
    }

    override fun start() {
        outputs.paint()
        listen()
    }

    fun report(phase: String, sample: DoubleArray = values) = JSONObject()
        .put("turn", turn).put("phase", phase).put("values", sample.json()).put("events", plan.events())
        .put("index", index).toString()

    private fun send(phase: String, sample: DoubleArray = values) {
        AndroidMotion.emit?.invoke(id, report(phase, sample))
    }

    private fun fail(): Boolean {
        AndroidMotion.stop(id)
        AndroidMotion.emit?.invoke(id, JSONObject().put("turn", turn).put("error", "手势表达式或绘制目标已失效").toString())
        return false
    }

    private fun paint(x: Double, y: Double, vx: Double, vy: Double, held: Boolean, silent: Boolean = false): Boolean {
        values[0] = x
        values[1] = y
        values[2] = vx
        values[3] = vy
        values[4] = if (held) 1.0 else 0.0
        val changed = try { outputs.paint() } catch (_: Exception) { return fail() }
        val ticket = turn
        if (changed && !silent) send("cross")
        return alive && ticket == turn
    }

    override fun down(x: Double, y: Double, time: Double): Claim {
        if (locked) return Claim.Yield
        dragging = clock.active
        clock.stop()
        turn++
        index = null
        px = x
        py = y
        x0 = x - values[0]
        y0 = y - values[1]
        stamp = time
        if (!dragging) return Claim.Pending
        return if (paint(values[0], values[1], 0.0, 0.0, true)) Claim.Accept else Claim.Yield
    }

    override fun move(x: Double, y: Double, time: Double, up: Boolean): Claim {
        val dx = x - px
        val dy = y - py
        if (!dragging && max(abs(dx), abs(dy)) < 4) return Claim.Pending
        if (x == px && y == py) return Claim.Accept
        dragging = true
        val rate = if (time > stamp) 1000 / (time - stamp) else 0.0
        px = x
        py = y
        stamp = time
        return if (paint(x - x0, y - y0, dx * rate, dy * rate, true)) Claim.Accept else Claim.Yield
    }

    override fun end(time: Double, cancelled: Boolean) {
        if (!dragging) return
        dragging = false
        fromX = values[0]
        fromY = values[1]
        if (time - stamp > 80 && !paint(fromX, fromY, 0.0, 0.0, true)) return
        // 沿用最后一个触摸帧的条件，按声明顺序只取第一个命中项。
        if (!cancelled) {
            index = try { rules.indexOfFirst { it.test == null || plan.matches(it.test) } }
            catch (_: Exception) { fail(); return }
        }
        rule = index?.let { rules[it] } ?: restore
        val sample = values.copyOf()
        locked = rule.lock
        if (!paint(fromX, fromY, 0.0, 0.0, false, !cancelled)) return
        toX = rule.x ?: fromX
        toY = rule.y ?: fromY
        started = nowMs()
        val ticket = turn
        if (rule.duration > 0 && (fromX != toX || fromY != toY)) clock.start()
        if (!cancelled) send("release", sample)
        if (alive && turn == ticket && !clock.active) finish()
    }

    private fun finish() {
        clock.stop()
        if (paint(toX, toY, 0.0, 0.0, false, true)) send(if (index == null) "cancel" else "settled")
    }

    private fun advance(now: Double) {
        val ms = rule.duration
        val t = max(0.0, now - started) / ms
        if (t >= 1) return finish()
        val dx = toX - fromX
        val dy = toY - fromY
        val p = rule.curve.at(t, ms)
        val rate = (rule.curve.at(min(1.0, t + .0001), ms) - p) * 10_000_000 / ms
        paint(fromX + dx * p, fromY + dy * p, dx * rate, dy * rate, false)
    }

    override fun dispose() {
        turn++
        dragging = false
        clock.stop()
        super.dispose()
    }
}
