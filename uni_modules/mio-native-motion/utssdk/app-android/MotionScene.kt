package uts.sdk.modules.mioNativeMotion

import android.view.View
import android.widget.FrameLayout
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

internal fun DoubleArray.json() = JSONArray().also { array -> for (value in this) array.put(value) }

// 只比较前后两次指令。别的轨道刷新时，不把手动滚动或惯性拉回旧位置。
private class ScrollOutput(view: View, private val pose: Pose, private val write: (Boolean, Number) -> Unit) {
    private val viewport = view as? FrameLayout
    private val density = view.resources.displayMetrics.density
    private var left = Double.NaN
    private var top = Double.NaN

    // 5.41 的 scrollLeft 属性可能延后一帧。仅在宿主本身就是横向滚动视口时同步写入，
    // 未布局、外层包装或虚拟列表仍交给元素。布局和滚动范围可在场景存活期间改变。
    private fun scrollLeft(value: Double) {
        val box = viewport
        if (box != null && box.width > 0 && box.childCount == 1 && box.getChildAt(0).width > box.width &&
            (box.canScrollHorizontally(-1) || box.canScrollHorizontally(1))) {
            box.scrollTo((value * density).roundToInt(), box.scrollY)
        } else write(true, value)
    }

    fun paint() {
        if (pose.has(Channel.scrollLeft) && left != pose[Channel.scrollLeft]) {
            left = pose[Channel.scrollLeft]
            scrollLeft(left)
        }
        if (pose.has(Channel.scrollTop) && top != pose[Channel.scrollTop]) {
            top = pose[Channel.scrollTop]
            write(false, top)
        }
    }
}

// 仅在量化后的 RGBA 改变时生成样式，交给本地 UniElement 处理文本和背景。
private class ColorOutput(private val pose: Pose, private val key: Channel, private val write: (String, String) -> Unit) {
    private val name = if (key == Channel.color) "color" else "background-color"
    private var last = -1L

    fun paint() {
        val rgba = pose[key].toLong()
        if (rgba == last) return
        last = rgba
        write(name, "rgba(${rgba shr 24},${(rgba shr 16) and 255},${(rgba shr 8) and 255},${(rgba and 255) / 255.0})")
    }
}

internal class SceneOutputs(val plan: MotionPlan, targets: MotionTargets) {
    private val outputs: Array<MotionOutput>
    private val scroll = mutableListOf<ScrollOutput>()
    private val colors = mutableListOf<ColorOutput>()
    init {
        val views = targets.views
        require(views.size == plan.poses.size && views.distinct().size == views.size)
        outputs = Array(views.size) {
            val pose = plan.poses[it]
            if (pose.has(Channel.color)) colors.add(ColorOutput(pose, Channel.color, requireNotNull(targets.style[it])))
            if (pose.has(Channel.backgroundColor)) colors.add(ColorOutput(pose, Channel.backgroundColor, requireNotNull(targets.style[it])))
            if (pose.has(Channel.scrollLeft) || pose.has(Channel.scrollTop)) {
                scroll.add(ScrollOutput(views[it], pose, requireNotNull(targets.scroll[it])))
            }
            MotionOutput(views[it], pose, plan.morphs[it])
        }
    }

    fun paint(): Boolean {
        val changed = plan.evaluate()
        for (item in outputs) item.paint()
        for (i in colors.indices) colors[i].paint()
        for (i in scroll.indices) scroll[i].paint()
        return changed
    }

    fun presentation() = JSONArray().also { result -> for (item in outputs) result.put(item.presentation()) }
}

/** 输入和轨道共用一组输出。只在阈值、到站、显式读取或失效时回传快照。 */
internal class MotionScene(id: String, targets: MotionTargets, data: JSONObject) : MotionSession(id, targets.views) {
    private val plan = MotionPlan(data)
    private val outputs = SceneOutputs(plan, targets)
    private val measure = data.optBoolean("measureFrameIntervals")
    private val clock = MotionClock(targets.views.firstOrNull(), plan.preference, ::advance)
    private val follow = plan.follow?.let { AndroidMotion.find(it.getString("id")) as MotionFollow }
    private var tracks = emptyArray<MotionTrack>()
    private var revision = 0L
    private var positions = DoubleArray(plan.inputs.size)
    private var next = DoubleArray(plan.inputs.size)
    private var started = 0.0
    private var holdUntil = 0.0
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
        schedule(0.0)
        return true
    }

    // 共用一条显示时钟。最早的输入开始变化或到站时才需要下一次采样。
    private fun schedule(elapsed: Double) {
        var delay = Double.POSITIVE_INFINITY
        for (i in tracks.indices) {
            val track = tracks[i]
            val t = positions[i]
            if (track.direction == 0.0 || track.end == t) continue
            delay = if (measure) 0.0 else minOf(delay, kotlin.math.abs(track.end - t), track.delay(t, track.direction < 0))
            if (delay <= 0) break
        }
        holdUntil = if (delay.isFinite() && delay >= 16) elapsed + delay else 0.0
        if (delay.isFinite()) clock.start(delay) else clock.stop()
    }

    // 停留时没有显示帧，命令交接仍按已经走过的时间读回。
    private fun currentPositions(): DoubleArray {
        if (holdUntil == 0.0) return positions
        val elapsed = (nowMs() - started).coerceIn(0.0, holdUntil)
        return DoubleArray(tracks.size) { i ->
            val track = tracks[i]
            (track.position + track.direction * elapsed).coerceIn(0.0, track.duration)
        }
    }

    fun report(presentation: Boolean = false, error: String? = null, finished: Boolean = false): String {
        val frame = JSONObject().put("revision", revision).put("positions", currentPositions().json()).put("events", plan.events())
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

    // 同轴接管时冻结最后绘制的位置，未锁方向的按压不会打断吸附。
    fun captureAxis() {
        clock.stop()
        holdUntil = 0.0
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
                if (t != positions[i]) plan.inputs[i] = track.sample(t)
                if (t != track.end) running = true else if (positions[i] != t) reached = true
            }
            outputs.paint()
        } catch (_: Exception) { return fail("联动表达式或绘制目标已失效") }
        commit()
        schedule(elapsed)
        if (changed || reached) AndroidMotion.emit?.invoke(id, report(finished = !running))
    }
}
