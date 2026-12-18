package uts.sdk.modules.mioNativeMotion

import android.view.View
import org.json.JSONObject
import kotlin.math.*

internal class MotionDrag(id: String, area: View, views: List<View>, data: JSONObject) :
    MotionContact(id, area, views, data.preference()) {
    private class Mapping(val key: Channel, val from: Double, val to: Double)
    private class Layer(view: View, data: JSONObject) {
        val pose = Pose(data.getJSONArray("base").numbers(5))
        val mappings = data.getJSONArray("mappings").items(6) {
            Mapping(pose.register(it.getString("key")), it.number("from"), it.number("to"))
        }
        val output = MotionOutput(view, pose)
    }

    private val horizontal = data.getString("axis") == "x"
    private val min = data.number("min")
    private val max = data.number("max")
    private val step = data.number("step")
    private val limit = data.number("overshoot")
    private val changes = data.getBoolean("changes")
    private val inertia = data.getBoolean("inertia")
    private val clock = MotionClock(area, data.preference(), ::advance)
    private val layers: Array<Layer>
    var position = data.number("initial")
        private set
    private var last = position
    private var initial = position
    private var base = position
    private var dragging = false
    private var origin = 0.0
    private var cross = 0.0
    private var previous = 0.0
    private var stamp = 0.0
    private var speed = 0.0
    private var from = 0.0
    private var to = 0.0
    private var spring = false
    private var duration = 0.0
    private var started = 0.0
    private var revision = 0

    init {
        require(horizontal || data.getString("axis") == "y")
        require(min < max && step >= 0 && limit >= 0 && position in min..max)
        val raw = data.getJSONArray("layers")
        require(views.isNotEmpty() && raw.length() == views.size)
        layers = Array(views.size) { Layer(views[it], raw.getJSONObject(it)) }
    }

    override fun start() {
        paint(position, false)
        listen()
    }

    fun set(value: Double) {
        reset()
        interrupt()
        paint(snap(value), false)
    }

    private fun send(phase: String, velocity: Double = 0.0) {
        AndroidMotion.dragInput?.invoke(id, phase, last, velocity)
    }

    private fun snap(px: Double): Double {
        val value = px.coerceIn(min, max)
        if (step == 0.0) return value
        val nearest = min + floor((value - min) / step + .5) * step
        return if (max - value < abs(nearest - value)) max else min(max, nearest)
    }

    private fun paint(px: Double, notify: Boolean = true) {
        position = px
        val ratio = (px - min) / (max - min)
        for (layer in layers) {
            for (m in layer.mappings) layer.pose[m.key] = m.from + ratio * (m.to - m.from)
            layer.output.paint()
        }
        val value = snap(px)
        if (value != last) {
            last = value
            if (notify && changes) send("change")
        }
    }

    private fun interrupt() {
        clock.stop()
        dragging = false
        revision++
    }

    override fun down(x: Double, y: Double, time: Double): Claim {
        val moving = clock.active
        interrupt()
        initial = position
        origin = if (horizontal) x else y
        cross = if (horizontal) y else x
        stamp = time
        previous = 0.0
        speed = 0.0
        val edge = position.coerceIn(min, max)
        val extra = position - edge
        base = if (extra != 0.0 && limit > abs(extra)) edge + extra * limit / (.4 * (limit - abs(extra))) else position
        if (!moving) return Claim.Pending
        dragging = true
        send("start")
        return Claim.Accept
    }

    override fun move(x: Double, y: Double, time: Double, up: Boolean): Claim {
        val delta = (if (horizontal) x else y) - origin
        val side = (if (horizontal) y else x) - cross
        if (!dragging) {
            if (max(abs(delta), abs(side)) < 4) return Claim.Pending
            if (abs(side) > abs(delta)) return Claim.Yield
            dragging = true
            send("start")
            if (!dragging) return Claim.Yield
        }
        if (delta == previous) return Claim.Accept
        if (time > stamp) speed = (delta - previous) * 1000 / (time - stamp)
        stamp = time
        previous = delta
        val raw = base + delta
        val edge = raw.coerceIn(min, max)
        val over = (raw - edge) * .4
        paint(if (limit > 0) edge + limit * over / (limit + abs(over)) else edge)
        return Claim.Accept
    }

    override fun end(time: Double, cancelled: Boolean) {
        if (!dragging) return
        interrupt()
        if (cancelled) {
            paint(snap(initial), false)
            send("cancel")
            return
        }
        val velocity = if (time - stamp > 80) 0.0 else speed
        val ticket = revision
        send("release", velocity)
        if (ticket != revision || !alive) return
        from = position
        spring = from !in min..max
        val coast = inertia && abs(velocity) >= 120 && !spring
        to = snap(if (coast) from + velocity * abs(velocity) / 12000 else from)
        if (from == to) return send("complete")
        duration = if (spring) 380.0 else if (coast) (abs(velocity) / 6).coerceIn(80.0, 320.0) else 160.0
        started = nowMs()
        clock.start()
    }

    private fun advance(now: Double) {
        val t = ((now - started) / duration).coerceIn(0.0, 1.0)
        val p = if (spring) 1 - exp(-7 * t) * (cos(10 * t) + .7 * sin(10 * t)) else t * (2 - t)
        val ticket = revision
        paint(if (t == 1.0) to else from + (to - from) * p)
        if (t == 1.0 && ticket == revision && alive) {
            interrupt()
            send("complete")
        }
    }

    override fun dispose() {
        interrupt()
        super.dispose()
    }
}
