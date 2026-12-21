package uts.sdk.modules.mioNativeMotion

import android.view.View
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal fun Double.pixels(density: Float) = (this * density).toFloat()

// 只改 Motion 拥有的属性，不接管布局、背景、触摸区域或宿主自己的 Animator。
internal class MotionOutput(private val view: View, private val pose: Pose,
                            morphId: String? = null, gradientId: String? = null) {
    private val density = view.resources.displayMetrics.density
    private val morph = morphId?.let { AndroidMotion.find(it) as MorphLayer }
    private val gradient = gradientId?.let { AndroidMotion.find(it) as GradientLayer }
    init {
        require((gradient == null || gradient.host === view && morph == null) &&
            (morph == null || morph.host === view))
        require(!pose.has(Channel.blur) || morph != null)
        require(!pose.has(Channel.value) || morph != null || gradient != null)
    }

    fun paint() {
        if (morph != null) {
            check(AndroidMotion.find(morph.id) === morph)
            morph.draw(if (pose.has(Channel.value)) pose[Channel.value] else -1.0,
                if (pose.has(Channel.blur)) pose[Channel.blur] else -1.0)
        }
        if (gradient != null) {
            check(AndroidMotion.find(gradient.id) === gradient)
            gradient.draw(pose[Channel.value])
        }
        if (pose.has(Channel.opacity)) {
            val opacity = pose[Channel.opacity].toFloat()
            if (view.alpha != opacity) view.alpha = opacity
        }
        if (pose.transforms) {
            val x = pose[Channel.x].pixels(density)
            val y = pose[Channel.y].pixels(density)
            val rotation = pose[Channel.rotate].toFloat()
            val sx = pose[Channel.scaleX].toFloat()
            val sy = pose[Channel.scaleY].toFloat()
            if (view.translationX != x) view.translationX = x
            if (view.translationY != y) view.translationY = y
            if (view.rotation != rotation) view.rotation = rotation
            if (view.scaleX != sx) view.scaleX = sx
            if (view.scaleY != sy) view.scaleY = sy
        }
    }

    fun presentation(): JSONObject {
        val angle = Math.toRadians(view.rotation.toDouble())
        val c = cos(angle)
        val s = sin(angle)
        val matrix = JSONArray().put(c * view.scaleX).put(s * view.scaleX).put(-s * view.scaleY).put(c * view.scaleY)
            .put((view.translationX / density).toDouble()).put((view.translationY / density).toDouble())
        return JSONObject().put("transform", matrix).put("opacity", view.alpha.toDouble())
    }
}

internal class MotionPlayback(id: String, views: List<View>, data: JSONObject,
                              private val done: (String) -> Unit) : MotionSession(id, views) {
    private val duration = data.number("duration")
    private val repeat = data.number("repeat")
    private val yoyo = data.getBoolean("yoyo")
    private val position = data.number("position")
    private val backwards = data.getBoolean("backwards")
    private val limit = duration * (repeat + 1)
    private val clock = MotionClock(views.first(), data.preference(), ::advance)
    private var started = 0.0
    private var failure = "Android 播放已中断"
    private val layers: Array<Layer>
    private val constant: Boolean
    private var previousRound = Double.NaN

    private class Layer(data: JSONObject, view: View, duration: Double) {
        private val pose = Pose(data.optJSONArray("base")?.numbers(5) ?: doubleArrayOf(0.0, 0.0, 0.0, 1.0, 1.0))
        private val tracks = data.getJSONArray("tracks").items(8) {
            pose.register(it.getString("key")) to MotionTrack(it).also { track -> require(track.duration == duration) }
        }
        val output = MotionOutput(view, pose, data.optString("morph").ifEmpty { null }, data.optString("gradient").ifEmpty { null })

        init { require(tracks.isNotEmpty()) }

        val constant = tracks.all { it.second.constant }
        private var next = 0.0
        private var changed = false

        // 每层缓存本轮下一次变化的位置，交错等待的节点不读取 View，也不重复求值。
        fun sample(t: Double, reverse: Boolean, reset: Boolean): Double {
            val cursor = if (reverse) -t else t
            changed = reset || cursor >= next
            if (!changed) return next - cursor
            var delay = Double.POSITIVE_INFINITY
            for ((key, track) in tracks) {
                pose[key] = track.sample(t)
                if (delay > 0) delay = min(delay, track.delay(t, reverse))
            }
            next = cursor + max(0.0, delay)
            return delay
        }

        fun paint() { if (changed) output.paint() }
    }

    init {
        require(duration > 0 && repeat >= -1 && floor(repeat) == repeat && limit.isFinite())
        require(repeat == -1.0 || position in 0.0..limit)
        val items = data.getJSONArray("layers")
        require(items.length() == views.size)
        layers = Array(views.size) { Layer(items.getJSONObject(it), views[it], duration) }
        constant = layers.all { it.constant }
    }

    override fun start() {
        val delay = paint(position)
        started = nowMs()
        if (delay.isFinite()) clock.start(delay)
    }

    private fun paint(at: Double): Double {
        val round = floor(at / duration)
        val offset = at - round * duration
        val t = when {
            repeat >= 0 && at >= limit -> if (yoyo && repeat % 2 != 0.0) 0.0 else duration
            yoyo && round % 2 != 0.0 -> duration - offset
            else -> offset
        }
        val reverse = backwards != (yoyo && round % 2 != 0.0)
        var delay = if (reverse) t else duration - t
        for (layer in layers) delay = min(delay, layer.sample(t, reverse, previousRound != round))
        for (layer in layers) layer.paint()
        previousRound = round
        if (!constant) return delay
        return if (repeat < 0) Double.POSITIVE_INFINITY else if (backwards) at else limit - at
    }

    private fun advance(now: Double) {
        val elapsed = max(0.0, now - started)
        val at = position + if (backwards) -elapsed else elapsed
        val finished = repeat >= 0 && (if (backwards) at <= 0 else at >= limit)
        try {
            val delay = paint(if (repeat < 0) at else at.coerceIn(0.0, limit))
            if (!finished && delay >= 16) clock.start(delay)
        } catch (_: Exception) {
            AndroidMotion.stop(id)
            return
        }
        if (finished) {
            failure = ""
            AndroidMotion.stop(id)
        }
    }

    override fun dispose() {
        clock.stop()
        // 即使取消也回收一次性 UTS 回调。桥接层通过轮次丢弃已过期的通知。
        done(failure)
    }
}
