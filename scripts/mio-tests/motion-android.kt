package uts.sdk.modules.mioNativeMotion

import android.app.Activity
import android.graphics.*
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.*

class MotionTests : Activity() {
    private lateinit var page: FrameLayout
    private lateinit var area: View
    private lateinit var thumb: View
    private lateinit var fill: View
    private lateinit var label: View
    private val density get() = resources.displayMetrics.density
    private var interceptBlocked = false
    private var count = 0
    private var closed = false
    private val messages = mutableListOf<JSONObject>()
    private val drags = mutableListOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        page = object : FrameLayout(this) {
            override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
                interceptBlocked = disallowIntercept
                super.requestDisallowInterceptTouchEvent(disallowIntercept)
            }
        }
        fun node() = View(this).also { page.addView(it, (120 * density).roundToInt(), (40 * density).roundToInt()) }
        area = node()
        thumb = node()
        fill = node()
        label = node()
        setContentView(page)
        AndroidMotion.listenScenes { _, data -> messages.add(JSONObject(data)) }
        AndroidMotion.listenDrags { _, phase, _, _ -> drags.add(phase) }
        page.postDelayed({ guarded { fixtures(); contacts(); drawings(); liveScene() } }, 200)
    }

    private fun report(message: String) {
        if (closed) return
        closed = true
        val file = File(filesDir, "tmp")
        file.writeText(message)
        file.renameTo(File(filesDir, "result"))
    }

    private fun guarded(body: () -> Unit) {
        try { body() } catch (e: Throwable) { report(e.stackTraceToString()) }
    }

    private fun close(got: Double, expected: Double, epsilon: Double = 1e-7) {
        check(abs(got - expected) <= epsilon * max(1.0, abs(expected))) { "sample $count: $got != $expected" }
    }

    private fun fixtures() {
        fun data(name: String): JSONArray = assets.open(name + ".json").bufferedReader().use { JSONArray(it.readText()) }
        val steps = MotionTrack(JSONObject("""{"value":1,"position":0,"direction":1,"duration":50,"spans":[
            {"start":10,"end":10,"from":1,"to":2,"curve":[0]},
            {"start":10,"end":10,"from":2,"to":3,"curve":[0]},
            {"start":30,"end":50,"from":3,"to":5,"curve":[0]}]}"""))
        check(steps.delay(0.0, false) == 10.0 && steps.delay(10.0, false) == 20.0)
        check(steps.delay(20.0, true) == 10.0 && steps.delay(10.0, true) == 0.0)
        check(steps.delay(40.0, true) <= 0 && steps.delay(50.0, false).isInfinite())
        val tracks = data("tracks")
        for (i in 0 until tracks.length()) {
            val record = tracks.getJSONObject(i)
            val track = MotionTrack(record.getJSONObject("track"))
            val samples = record.getJSONArray("samples")
            for (j in 0 until samples.length()) {
                val sample = samples.getJSONObject(j)
                close(track.sample(sample.number("time")), sample.number("value"))
                count++
            }
        }
        val scenes = data("scenes")
        for (i in 0 until scenes.length()) {
            val record = scenes.getJSONObject(i)
            val plan = MotionPlan(record.getJSONObject("plan"))
            val samples = record.getJSONArray("samples")
            for (j in 0 until samples.length()) {
                val sample = samples.getJSONObject(j)
                sample.getJSONArray("inputs").numbers().copyInto(plan.inputs)
                plan.evaluate()
                val frames = sample.getJSONArray("frames")
                for (k in plan.poses.indices) {
                    val frame = frames.getJSONObject(k)
                    for (name in frame.keys()) close(plan.poses[k][Channel.valueOf(name)], frame.number(name))
                }
                check(plan.events().toString() == sample.getJSONArray("events").toString())
                count++
            }
        }
        check(count > 6000)
        // 同一帧的后一个绑定出错，不能留下前一个节点的新位移。
        val group = MotionPlan(JSONObject("""{"version":1,"inputs":[3,2],"events":[],"code":[
            {"op":"input","args":[0]},{"op":"input","args":[1]},{"op":"div","args":[0,1]}],
            "layers":[{"base":[0,0,0,1,1],"bindings":[{"key":"x","id":0},{"key":"y","id":2}]}]}"""))
        group.inputs[0] = 6.0
        group.inputs[1] = 0.0
        check(runCatching { group.evaluate() }.isFailure)
        close(group.poses[0][Channel.x], 3.0)
        close(group.poses[0][Channel.y], 1.5)
        group.inputs[1] = 3.0
        group.evaluate()
        close(group.poses[0][Channel.y], 2.0)
    }

    private var now = SystemClock.uptimeMillis()
    private var downTime = now
    private fun touch(action: Int, x: Int, y: Int = 20) {
        now += 16
        if (action == MotionEvent.ACTION_DOWN) downTime = now
        val offset = IntArray(2)
        area.getLocationOnScreen(offset)
        val event = MotionEvent.obtain(downTime, now, action, offset[0] + x * density, offset[1] + y * density, 0)
        event.setLocation(x * density, y * density)
        try { area.dispatchTouchEvent(event) } finally { event.recycle() }
    }

    private fun prepare(id: String, vararg nodes: View) {
        for (node in nodes) check(AndroidMotion.prepare(id, node))
    }

    // 页面可能在子节点收到首个 MOVE 前就拦截。命中竖向把手时从 DOWN 起保留触摸，
    // 但不能提前进入拖动态，也不能占用空轨或横向让位后的触摸。
    private fun verticalSlider(follow: String) {
        val w = area.width
        val h = area.height
        area.layout(0, 0, h, w)
        val plan = JSONObject(follow).put("axis", "y").put("position", 50)
        prepare("vertical", thumb, fill)
        check(AndroidMotion.follow("vertical", area, plan.toString()))
        touch(MotionEvent.ACTION_DOWN, 20, 15)
        check(!interceptBlocked)
        touch(MotionEvent.ACTION_MOVE, 20, 36)
        check(!interceptBlocked)
        touch(MotionEvent.ACTION_UP, 20, 36)
        fun hold() {
            touch(MotionEvent.ACTION_DOWN, 20, 60)
            check(interceptBlocked && messages.last().getString("phase") == "hold")
        }
        hold()
        touch(MotionEvent.ACTION_MOVE, 20, 62)
        check(interceptBlocked && messages.last().getString("phase") == "hold")
        touch(MotionEvent.ACTION_UP, 20, 62)
        check(!interceptBlocked && !messages.last().has("cadence"))
        hold()
        touch(MotionEvent.ACTION_MOVE, 34, 60)
        check(!interceptBlocked && messages.last().getString("phase") == "yield")
        hold()
        touch(MotionEvent.ACTION_CANCEL, 20, 60)
        check(!interceptBlocked && messages.last().getString("phase") == "cancel")
        hold()
        touch(MotionEvent.ACTION_MOVE, 20, 85)
        check(interceptBlocked && messages.last().getString("phase") == "move")
        close(thumb.translationY / density.toDouble(), 75.0, 1e-5)
        touch(MotionEvent.ACTION_UP, 20, 85)
        check(!interceptBlocked && messages.last().getString("phase") == "release")
        touch(MotionEvent.ACTION_DOWN, 20, 85)
        check(interceptBlocked)
        check(AndroidMotion.sync("vertical", plan.put("revision", 2).toString()))
        check(!interceptBlocked)
        hold()
        AndroidMotion.stop("vertical")
        check(!interceptBlocked)
        area.layout(0, 0, w, h)
    }

    private fun axisFollow(pipe: String) {
        val plan = """{"axis":"x-delta","revision":0,"length":1,"position":0,"step":1,"slop":5,"inset":0}"""
        prepare("axis", area)
        check(AndroidMotion.follow("axis", area, plan))
        prepare("axisScene", label)
        check(AndroidMotion.scene("axisScene", pipe.replace("slider", "axis")))
        messages.clear()
        touch(MotionEvent.ACTION_DOWN, 90)
        touch(MotionEvent.ACTION_MOVE, 85)
        check(!interceptBlocked && messages.size == 1)
        touch(MotionEvent.ACTION_MOVE, 81, 30)
        touch(MotionEvent.ACTION_UP, 81, 30)
        check(!interceptBlocked && messages.map { it.getString("phase") } == listOf("hold", "yield"))

        messages.clear()
        touch(MotionEvent.ACTION_DOWN, 90)
        for (i in 6..150) {
            touch(MotionEvent.ACTION_MOVE, 90 - i)
            close(label.translationX / density.toDouble(), -i.toDouble(), 1e-5)
        }
        check(interceptBlocked && messages.map { it.getString("phase") } == listOf("hold", "start"))
        touch(MotionEvent.ACTION_UP, -60)
        check(!interceptBlocked && messages.last().getString("phase") == "release")
        close(messages.last().getDouble("raw"), -150.0, 1e-5)
        check(messages.last().getDouble("speed") < 0)
        touch(MotionEvent.ACTION_DOWN, 40)
        touch(MotionEvent.ACTION_MOVE, 60)
        touch(MotionEvent.ACTION_CANCEL, 60)
        check(!interceptBlocked && messages.last().getString("phase") == "cancel")
        close(messages.last().getDouble("raw"), 20.0, 1e-5)
        close(messages.last().getDouble("position"), -130.0, 1e-5)
        AndroidMotion.stop("axis")
        check(AndroidMotion.find("axisScene") == null)
    }

    private fun contacts() {
        val base = "[0,0,0,1,1]"
        val follow = """{"axis":"x","revision":1,"inset":20,"length":100,"position":20,"step":10,"slop":4}"""
        prepare("slider", thumb, fill)
        check(AndroidMotion.follow("slider", area, follow))
        prepare("pipe", label)
        val layer = """{"base":$base,"bindings":[{"key":"x","id":0}]}"""
        val input = """{"op":"input","args":[0]}"""
        val pipe = """{"version":2,"inputs":[0],"code":[$input],"events":[],"layers":[$layer],"follow":{"id":"slider","index":0}}"""
        check(AndroidMotion.scene("pipe", pipe))
        touch(MotionEvent.ACTION_DOWN, 30)
        check(!interceptBlocked)
        touch(MotionEvent.ACTION_MOVE, 61)
        check(interceptBlocked)
        close(thumb.translationX / density.toDouble(), 51.0, 1e-5)
        close(label.translationX.toDouble(), thumb.translationX.toDouble())
        close(fill.translationX / density.toDouble(), -49.0, 1e-5)
        touch(MotionEvent.ACTION_UP, 61)
        check(!interceptBlocked)
        check(messages.map { it.getString("phase") } == listOf("hold", "move", "release"))
        touch(MotionEvent.ACTION_DOWN, 61)
        touch(MotionEvent.ACTION_MOVE, 61, 4)
        check(messages.last().getString("phase") == "yield")
        touch(MotionEvent.ACTION_DOWN, 61)
        touch(MotionEvent.ACTION_MOVE, 100)
        touch(MotionEvent.ACTION_CANCEL, 100)
        check(messages.last().getString("phase") == "cancel")
        check(AndroidMotion.sync("slider", follow.replace("1,\"inset", "2,\"inset")))
        close(label.translationX / density.toDouble(), 20.0)
        touch(MotionEvent.ACTION_DOWN, 30)
        touch(MotionEvent.ACTION_MOVE, 51)
        val width = area.width
        val delta = (10 * density).roundToInt()
        area.layout(delta, 0, width - delta, area.height)
        val resized = JSONObject(follow).put("revision", 2).put("length", 80).put("position", 32)
        check(AndroidMotion.sync("slider", resized.toString()))
        touch(MotionEvent.ACTION_MOVE, 52)
        close(thumb.translationX / density.toDouble(), 42.0, 1e-5)
        close(label.translationX.toDouble(), thumb.translationX.toDouble())
        touch(MotionEvent.ACTION_UP, 52)
        area.layout(0, 0, width, area.height)
        // 真机快速直线拖动时，最后一个 MOVE 有时越过了 UP。保留松手位置，
        // 一次容差内的回偏不应把滑行方向倒过来。拖动中主动折返仍立即生效。
        fun release(move: Int, up: Int, turn: Int? = null): JSONObject {
            check(AndroidMotion.sync("slider", JSONObject(follow).put("revision", 3).put("position", 50).toString()))
            touch(MotionEvent.ACTION_DOWN, 60)
            touch(MotionEvent.ACTION_MOVE, move)
            if (turn != null) touch(MotionEvent.ACTION_MOVE, turn)
            touch(MotionEvent.ACTION_UP, up)
            val sample = messages.last()
            check(sample.getString("phase") == "release")
            close(sample.getDouble("position"), up - 10.0, 1e-5)
            return sample
        }
        val forward = release(84, 81)
        check(forward.getDouble("speed") > 0 && forward.getDouble("age") == 16.0)
        check(release(36, 39).getDouble("speed") < 0)
        check(release(84, 78).getDouble("speed") > 0)
        check(release(68, 62).getDouble("speed") < 0)
        check(release(84, 71).getDouble("speed") < 0)
        check(release(84, 81, 81).getDouble("speed") < 0)
        AndroidMotion.stop("slider")
        check(AndroidMotion.find("pipe") == null)
        axisFollow(pipe)
        verticalSlider(follow)
        prepare("switch", thumb, fill)
        val toggle = JSONObject(follow).put("axis", "x-opacity").put("preferHighFrameRate", true)
        check(FollowPlan(toggle).preferHighFrameRate == true)
        check(AndroidMotion.follow("switch", area, toggle.toString()))
        touch(MotionEvent.ACTION_DOWN, 40)
        touch(MotionEvent.ACTION_MOVE, 90)
        close(fill.alpha.toDouble(), .7)
        touch(MotionEvent.ACTION_UP, 90)
        AndroidMotion.stop("switch")

        val drag = """{"axis":"x","min":0,"max":100,"step":10,"overshoot":10,"initial":20,
            "changes":true,"inertia":false,"layers":[{"base":$base,"mappings":[{"key":"x","from":0,"to":100}]}]}"""
        prepare("drag", thumb)
        check(AndroidMotion.drag("drag", area, drag))
        var taps = 0
        area.setOnClickListener { taps++ }
        touch(MotionEvent.ACTION_DOWN, 25)
        touch(MotionEvent.ACTION_UP, 25)
        check(taps == 1 && drags.isEmpty())
        touch(MotionEvent.ACTION_DOWN, 25)
        touch(MotionEvent.ACTION_MOVE, 119)
        check(thumb.translationX / density in 100f..110f)
        touch(MotionEvent.ACTION_CANCEL, 119)
        check(taps == 1 && drags == listOf("start", "change", "cancel"))
        AndroidMotion.setDrag("drag", 72)
        check(AndroidMotion.stop("drag") == 70.0)
        area.setOnClickListener(null)

        messages.clear()
        val pan = """{"scene":{"version":1,"inputs":[0,0,0,0,0],"code":[$input,{"op":"input","args":[1]}],
            "layers":[{"base":$base,"bindings":[{"key":"x","id":0},{"key":"y","id":1}]}],"events":[]},
            "rules":[{"x":0,"y":0,"duration":0,"curve":[0],"lock":false}]}"""
        prepare("pan", thumb)
        check(AndroidMotion.pan("pan", area, pan))
        touch(MotionEvent.ACTION_DOWN, 30, 10)
        touch(MotionEvent.ACTION_MOVE, 80, 28)
        close(thumb.translationX / density.toDouble(), 50.0)
        close(thumb.translationY / density.toDouble(), 18.0)
        touch(MotionEvent.ACTION_UP, 80, 28)
        check(messages.map { it.getString("phase") } == listOf("release", "settled"))
        close(thumb.translationX.toDouble(), 0.0)
        AndroidMotion.stop("pan")
    }

    private fun drawings() {
        val frame = """{"angle":90,"width":1,"position":0.5,"colors":[4278190335,65535],"stops":[0,1]}"""
        val gradient = """{"clip":"background","from":$frame,"to":$frame}"""
        val old = label.background
        check(AndroidMotion.gradient("fill", label, gradient))
        val bitmap = Bitmap.createBitmap(label.width, label.height, Bitmap.Config.ARGB_8888)
        label.draw(Canvas(bitmap))
        check(Color.red(bitmap.getPixel(1, 1)) > 240 && Color.blue(bitmap.getPixel(label.width - 2, 1)) > 240)
        check(!AndroidMotion.setGradient("fill", Double.NaN))
        AndroidMotion.stop("fill")
        check(label.background === old)
        val plan = """{"width":121,"height":48,"font":32,"scale":1,"pitch":22.4,"weight":700,
            "from":"123","to":"456","color":255,"fade":false,"via":[]}"""
        check(AndroidMotion.morph("digits", label, plan))
        fun render(): IntArray {
            bitmap.eraseColor(Color.TRANSPARENT)
            label.draw(Canvas(bitmap))
            return IntArray(bitmap.width * bitmap.height).also {
                bitmap.getPixels(it, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
            }
        }
        val start = render()
        check(start.any { it != 0 })
        check(AndroidMotion.setMorph("digits", .35, 0))
        val middle = render()
        check(!start.contentEquals(middle))
        check(!AndroidMotion.retarget("digits", "A"))
        check(AndroidMotion.retarget("digits", "789") && AndroidMotion.retarget("digits", "999"))
        check(AndroidMotion.setMorph("digits", 0, -1) && render().contentEquals(middle))
        check(AndroidMotion.setMorph("digits", -1, 3) && !render().contentEquals(middle))
        AndroidMotion.stop("digits")
        check(render().all { it == 0 })
        check(!AndroidMotion.morph("bad", label, plan.replace("121", "5000")))
    }

    private fun liveScene() {
        prepare("scene", thumb, fill)
        val scene = """{"version":1,"inputs":[0],"measureFrameIntervals":true,"preferHighFrameRate":true,
            "code":[{"op":"input","args":[0]},{"op":"constant","args":[0.5]},{"op":"gte","args":[0,1]},
            {"op":"constant","args":[50]},{"op":"mul","args":[0,3]}],"events":[2],
            "layers":[{"base":[0,0,0,1,1],"bindings":[{"key":"x","id":4}]},
            {"base":[0,0,0,1,1],"bindings":[{"key":"opacity","id":0}]}]}"""
        check(AndroidMotion.scene("scene", scene))
        val batch = """{"revision":1,"tracks":[{"duration":250,"position":50,"value":0.2,"direction":1,
            "spans":[{"from":0,"to":1,"start":0,"end":250,"curve":[0]}]}]}"""
        var entered = false
        AndroidMotion.listenScenes { id, text ->
            guarded {
                check(id == "scene")
                val frame = JSONObject(text)
                val at = frame.getJSONArray("positions").getDouble(0)
                check(frame.getInt("revision") == 1 && frame.getJSONArray("events").getBoolean(0))
                check(at >= 125 && (!entered || at == 250.0))
                entered = true
                val current = JSONObject(AndroidMotion.read(id, true))
                val layers = current.getJSONArray("presentation")
                close(layers.getJSONObject(0).getJSONArray("transform").getDouble(4), at / 5, 1e-5)
                close(layers.getJSONObject(1).number("opacity"), at / 250, 1e-5)
                if (at == 250.0) {
                    close(current.getJSONArray("positions").getDouble(0), at)
                    frame.optJSONObject("frameStats")?.let {
                        check(it.getInt("intervals") > 0 && it.number("elapsedMs") >= it.number("longestMs"))
                    }
                    AndroidMotion.stop(id)
                    check(AndroidMotion.read(id, false).isEmpty())
                    playback()
                }
            }
        }
        check(AndroidMotion.update("scene", batch))
        check(!AndroidMotion.update("scene", batch))
        close(thumb.translationX / density.toDouble(), 10.0)
        close(fill.alpha.toDouble(), .2)
    }

    private fun playback() {
        val track = """{"key":"rotate","value":0,"position":0,"direction":1,"duration":80,
            "spans":[{"from":0,"to":360,"start":0,"end":80,"curve":[0]}]}"""
        val group = """{"position":40,"backwards":true,"repeat":0,"duration":80,"yoyo":false,"layers":[{"tracks":[$track]}]}"""
        prepare("reject", thumb, fill)
        check(!AndroidMotion.play("reject", group) { error("拒绝整组时不应异步通知") })
        check(AndroidMotion.find("reject") == null)
        prepare("detach", label)
        var interrupted = false
        check(AndroidMotion.play("detach", group) { interrupted = it.isNotEmpty() })
        page.removeView(label)
        check(interrupted && AndroidMotion.find("detach") == null)
        prepare("reverse", thumb)
        check(AndroidMotion.play("reverse", group) { error ->
            guarded {
                check(error.isEmpty() && thumb.rotation == 0f)
                report("PASS $count 个 TypeScript 采样点、跟手与管道、重排、拖动、二维手势、渐变、融合、跨阈值通知、呈现属性、卸载和反向播放")
            }
        })
        close(thumb.rotation.toDouble(), 180.0)
    }
}
