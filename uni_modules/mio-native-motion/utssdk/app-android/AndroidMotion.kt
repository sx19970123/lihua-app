package uts.sdk.modules.mioNativeMotion

import android.os.Handler
import android.os.Looper
import android.view.View
import org.json.JSONObject

internal fun payload(data: String): JSONObject {
    require(data.length <= 1024 * 1024)
    return JSONObject(data)
}

internal fun mainThread() = Looper.myLooper() === Looper.getMainLooper()

// 原生视图可能只是外层宿主，保留由 UniElement 写逻辑 px 的滚动入口。
internal class MotionTargets {
    val views = mutableListOf<View>()
    val scroll = mutableMapOf<Int, (Boolean, Number) -> Unit>()
    val style = mutableMapOf<Int, (String, String) -> Unit>()
}

// 解析和挂载在同一次同步调用中完成。任何节点或轨道不可用都拒绝整组。
object AndroidMotion {
    private val pending = mutableMapOf<String, MotionTargets>()
    private val sessions = mutableMapOf<String, MotionSession>()
    internal var emit: ((String, String) -> Unit)? = null
        private set
    internal var dragInput: ((String, String, Number, Number) -> Unit)? = null
        private set

    fun highRate(enabled: Boolean) {
        if (mainThread()) MotionDisplay.highRate = enabled
    }

    fun listenScenes(input: (String, String) -> Unit) { emit = input }
    fun listenDrags(input: (String, String, Number, Number) -> Unit) { dragInput = input }

    fun prepare(id: String, view: View?, style: ((String, String) -> Unit)? = null,
                scroll: ((Boolean, Number) -> Unit)? = null): Boolean {
        if (!mainThread() || view == null || sessions.containsKey(id)) return false
        val targets = pending.getOrPut(id) { MotionTargets() }
        if (targets.views.size >= 256) return false
        if (style != null) targets.style[targets.views.size] = style
        if (scroll != null) targets.scroll[targets.views.size] = scroll
        targets.views.add(view)
        return true
    }

    internal fun find(id: String) = sessions[id]

    fun touch(id: String, phase: String, x: Number, y: Number): Boolean = mainThread() &&
        (sessions[id] as? MotionContact)?.touch(phase, x.toDouble(), y.toDouble()) == true

    private inline fun attach(id: String, create: (MotionTargets) -> MotionSession): Boolean {
        if (!mainThread() || sessions.containsKey(id)) return false
        val targets = pending.remove(id) ?: MotionTargets()
        val item = try { create(targets) } catch (_: Exception) { return false }
        sessions[id] = item
        return try {
            item.mount()
            true
        } catch (_: Exception) {
            stop(id)
            false
        }
    }

    fun stop(id: String): Number? {
        if (!mainThread()) {
            Handler(Looper.getMainLooper()).post { stop(id) }
            return null
        }
        pending.remove(id)
        val item = sessions.remove(id) ?: return null
        item.unmount()
        return (item as? MotionDrag)?.position
    }

    fun play(id: String, data: String, done: (String) -> Unit) = attach(id) {
        MotionPlayback(id, it.views, payload(data), done)
    }

    fun scene(id: String, data: String) = attach(id) { MotionScene(id, it, payload(data)) }
    fun update(id: String, data: String): Boolean = mainThread() && runCatching {
        (sessions[id] as? MotionScene)?.update(payload(data)) == true
    }.getOrDefault(false)

    fun read(id: String, presentation: Boolean): String {
        if (!mainThread()) return ""
        return when (val session = sessions[id]) {
            is MotionScene -> session.report(presentation)
            is MotionPan -> session.report("read")
            else -> ""
        }
    }

    fun pan(id: String, area: View?, data: String) = attach(id) {
        MotionPan(id, requireNotNull(area), it, payload(data))
    }

    fun drag(id: String, area: View?, data: String) = attach(id) {
        MotionDrag(id, requireNotNull(area), it.views, payload(data))
    }

    fun setDrag(id: String, value: Number) {
        if (mainThread()) (sessions[id] as? MotionDrag)?.set(value.toDouble())
    }

    fun follow(id: String, area: View?, data: String) = attach(id) {
        MotionFollow(id, requireNotNull(area), it.views, FollowPlan(payload(data)))
    }

    fun sync(id: String, data: String): Boolean = mainThread() && runCatching {
        (sessions[id] as? MotionFollow)?.sync(FollowPlan(payload(data))) == true
    }.getOrDefault(false)

    fun gradient(id: String, view: View?, data: String) = attach(id) {
        GradientLayer(id, requireNotNull(view), payload(data))
    }

    fun setGradient(id: String, value: Number): Boolean = mainThread() && runCatching {
        (sessions[id] as? GradientLayer)?.draw(value.toDouble()) != null
    }.getOrDefault(false)

    fun morph(id: String, view: View?, data: String) = attach(id) {
        MorphLayer(id, requireNotNull(view), payload(data))
    }

    fun setMorph(id: String, value: Number, blur: Number): Boolean = mainThread() && runCatching {
        (sessions[id] as? MorphLayer)?.draw(value.toDouble(), blur.toDouble()) != null
    }.getOrDefault(false)

    fun retarget(id: String, text: String): Boolean = mainThread() && runCatching {
        (sessions[id] as? MorphLayer)?.retarget(text) == true
    }.getOrDefault(false)
}

internal abstract class MotionSession(val id: String, views: List<View>) : View.OnAttachStateChangeListener {
    private val watched = views.distinct()
    protected val alive get() = AndroidMotion.find(id) === this

    fun mount() {
        for (v in watched) v.addOnAttachStateChangeListener(this)
        start()
    }

    fun unmount() {
        for (v in watched) v.removeOnAttachStateChangeListener(this)
        dispose()
    }

    abstract fun start()
    abstract fun dispose()
    override fun onViewAttachedToWindow(v: View) {}
    override fun onViewDetachedFromWindow(v: View) { AndroidMotion.stop(id) }
}
