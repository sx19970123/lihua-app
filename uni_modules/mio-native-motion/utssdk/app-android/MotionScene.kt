package uts.sdk.modules.mioNativeMotion

import android.view.View
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max

internal fun DoubleArray.json() = JSONArray().also { array -> for (value in this) array.put(value) }

internal class SceneOutputs(val plan: MotionPlan, views: List<View>) {
    private val outputs: Array<MotionOutput>
    init {
        require(views.size == plan.poses.size && views.distinct().size == views.size)
        outputs = Array(views.size) { MotionOutput(views[it], plan.poses[it], plan.morphs[it]) }
    }

    fun paint(): Boolean {
        val changed = plan.evaluate()
        for (item in outputs) item.paint()
        return changed
    }

    fun presentation() = JSONArray().also { result -> for (item in outputs) result.put(item.presentation()) }
}

/** 输入和轨道共用一组输出。只在阈值、到站、显式读取或失效时回传快照。 */
internal class MotionScene(id: String, views: List<View>, data: JSONObject) : MotionSession(id, views) {
    private val plan = MotionPlan(data)
    private val outputs = SceneOutputs(plan, views)
    private val measure = data.optBoolean("measureFrameIntervals")
    private val clock = MotionClock(views.firstOrNull(), plan.preference, ::advance)
    private val follow = plan.follow?.let { AndroidMotion.find(it.getString("id")) as MotionFollow }
    private var tracks = emptyArray<MotionTrack>()
    private var revision = 0L
    private var positions = DoubleArray(plan.inputs.size)
    private var next = DoubleArray(plan.inputs.size)
    private var started = 0.0
    private var first = 0.0
    private var previous = 0.0
    private var longest = 0.0
    private var intervals = 0

    override fun start() {
        if (follow != null) {
            require(follow.output == null && !follow.fade)
            plan.inputs[plan.followIndex] = follow.position
            follow.output = this
        }
        outputs.paint()
    }

    override fun dispose() {
        clock.stop()
        if (follow?.output === this) follow.output = null
    }

    private fun commit() {
        val last = positions
        positions = next
        next = last
    }

    fun update(command: JSONObject): Boolean {
        val token = command.getLong("revision")
        val commands = command.getJSONArray("tracks").items(256, ::MotionTrack)
        require(token > revision && commands.size == plan.inputs.size)
        for (i in commands.indices) {
            val track = commands[i]
            next[i] = track.position
            if (i == plan.followIndex) require(track.direction == 0.0)
            else plan.inputs[i] = track.sample(track.position)
        }
        outputs.paint()
        commit()
        tracks = commands
        revision = token
        started = nowMs()
        previous = 0.0
        longest = 0.0
        intervals = 0
        if (tracks.any { it.direction != 0.0 }) clock.start() else clock.stop()
        return true
    }

    fun report(presentation: Boolean = false, error: String? = null, finished: Boolean = false): String {
        val frame = JSONObject().put("revision", revision).put("positions", positions.json()).put("events", plan.events())
        if (follow != null) frame.put("followPosition", plan.inputs[plan.followIndex])
        if (error != null) frame.put("error", error)
        if (presentation) frame.put("presentation", outputs.presentation())
        if (finished && intervals > 0) frame.put("frameStats", JSONObject().put("intervals", intervals)
            .put("elapsedMs", previous - first).put("longestMs", longest))
        return frame.toString()
    }

    private fun fail(reason: String) {
        val data = report(error = reason)
        AndroidMotion.stop(id)
        AndroidMotion.emit?.invoke(id, data)
    }

    override fun onViewDetachedFromWindow(v: View) {
        if (alive) fail("联动目标节点已卸载")
    }

    fun move(position: Double) {
        if (plan.inputs[plan.followIndex] == position) return
        plan.inputs[plan.followIndex] = position
        val changed = try { outputs.paint() } catch (_: Exception) { return fail("跟手联动目标已失效") }
        if (changed) AndroidMotion.emit?.invoke(id, report())
    }

    private fun advance(now: Double) {
        if (measure) {
            val time = nowMs()
            if (previous > 0) {
                intervals++
                longest = max(longest, time - previous)
            } else first = time
            previous = time
        }
        val elapsed = max(0.0, now - started)
        var running = false
        var reached = false
        val changed = try {
            for (i in tracks.indices) {
                val track = tracks[i]
                if (i == plan.followIndex) continue
                val t = (track.position + track.direction * elapsed).coerceIn(0.0, track.duration)
                next[i] = t
                plan.inputs[i] = track.sample(t)
                if (t != track.end) running = true else if (positions[i] != t) reached = true
            }
            outputs.paint()
        } catch (_: Exception) { return fail("联动表达式或绘制目标已失效") }
        commit()
        if (!running) clock.stop()
        if (changed || reached) AndroidMotion.emit?.invoke(id, report(finished = !running))
    }
}
