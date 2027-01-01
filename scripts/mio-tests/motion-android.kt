package uts.sdk.modules.mioNativeMotion

import android.app.Activity
import android.graphics.*
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ScrollView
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
        page.postDelayed({ guarded { fixtures(); scrolling(); contacts(); drawings(); liveScene() } }, 200)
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
                    for (name in frame.keys()) {
                        val value = plan.poses[k][Channel.valueOf(name)]
                        if (name == "color" || name == "backgroundColor") check(value == frame.number(name))
                        else close(value, frame.number(name))
                    }
                }
                check(plan.events().toString() == sample.getJSONArray("events").toString())
                count++
            }
        }
        check(count > 6000)
        fun decode(binding: String) = MotionPlan(JSONObject("""{"version":1,"inputs":[0.5],"events":[],
            "code":[{"op":"input","args":[0]}],"layers":[{"base":[0,0,0,1,1],"bindings":[$binding]}]}"""))
        for (pair in listOf("[]", "[0]", "[0,1,2]", "[-1,0]", "[0,4294967296]", "[0,1.5]", "null", """["0",1]""")) {
            check(runCatching { decode("""{"key":"color","id":0,"colors":$pair}""") }.isFailure)
        }
        check(runCatching { decode("""{"key":"backgroundColor","id":0}""") }.isFailure)
        check(runCatching { decode("""{"key":"opacity","id":0,"colors":[0,1]}""") }.isFailure)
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

    private val scrollFixture by lazy { assets.open("scrollFixture.json").bufferedReader().use { JSONObject(it.readText()) } }
    private fun px(value: Number) = (value.toDouble() * density).roundToInt()
    private fun <T : FrameLayout> content(box: T): T {
        val side = View.MeasureSpec.makeMeasureSpec(px(120), View.MeasureSpec.EXACTLY)
        // ScrollView 沿滚动轴使用 UNSPECIFIED，空 View 需要提供自己的内容尺寸。
        box.addView(View(this).apply { minimumWidth = px(800); minimumHeight = px(800) })
        box.measure(side, side)
        box.layout(0, 0, px(120), px(120))
        return box
    }

    private fun scrolling() {
        val plan = scrollFixture.getJSONObject("plan").toString()
        val commands = scrollFixture.getJSONArray("commands")
        val id = "scroll"
        val row = content(HorizontalScrollView(this))
        val column = content(ScrollView(this))
        val marker = View(this)
        prepare(id, row, column, marker)
        check(!AndroidMotion.scene(id, plan) && marker.translationX == 0f)
        var writes = 0
        // getAndroidView() 返回外层宿主时，必须通过元素回调滚动真正的内容。
        val host = FrameLayout(this).apply { addView(row) }
        check(AndroidMotion.prepare(id, host) { horizontal, value ->
            check(horizontal)
            row.scrollX = px(value)
            writes++
        })
        check(AndroidMotion.prepare(id, column) { horizontal, value ->
            check(!horizontal)
            column.scrollY = px(value)
            writes++
        })
        prepare(id, marker)
        check(AndroidMotion.scene(id, plan))
        check(row.scrollX == px(12) && column.scrollY == px(36) && marker.translationX == -12 * density) {
            "scroll=${row.scrollX},${column.scrollY} marker=${marker.translationX} density=$density"
        }
        row.scrollX = px(60)
        column.scrollY = px(90)
        fun update(i: Int) = check(AndroidMotion.update(id, commands.getJSONObject(i).toString()))
        update(0)
        check(host.alpha == .5f && row.scrollX == px(60) && column.scrollY == px(90) && writes == 2)
        update(1)
        check(row.scrollX == px(80) && marker.translationX == -80 * density && column.scrollY == px(90))
        update(2)
        check(column.scrollY == 0 && writes == 4)
        row.scrollX = px(101)
        AndroidMotion.stop(id)
        check(row.scrollX == px(101) && host.scrollX == 0 && writes == 4)
    }

    private var now = SystemClock.uptimeMillis()
    private var downTime = now
    private fun touch(action: Int, x: Int, y: Int = 20, after: Long = 16) {
        now += after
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

    private fun axisFollow() {
        val plan = """{"axis":"x-delta","revision":0,"length":1,"position":0,"step":1,"slop":5,"inset":0}"""
        prepare("axis", area)
        check(AndroidMotion.follow("axis", area, plan))
        val styles = mutableMapOf<String, String>()
        var writes = 0
        check(AndroidMotion.prepare("axisScene", label, style = { key, css ->
            styles[key] = css
            writes++
        }))
        val row = content(HorizontalScrollView(this))
        check(AndroidMotion.prepare("axisScene", row) { _, _ ->
            error("可直接滚动的横向视口不应排队等待 UniElement 再写一帧")
        })
        check(AndroidMotion.scene("axisScene", scrollFixture.getJSONObject("follow").toString()))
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
            check(row.scrollX == px(i))
            val red = minOf(128, i)
            check(styles["color"] == "rgba($red,0,0,1.0)")
            check(styles["background-color"] == "rgba(${255 - red},255,255,1.0)")
            check(writes == 2 * (1 + red - 5))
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

        // 5.41 由元素传入逻辑屏幕坐标。切换输入后，View 不应再启动第二次手势。
        messages.clear()
        check(!AndroidMotion.touch("axisScene", "bind", 0, 0))
        check(AndroidMotion.touch("axis", "bind", 0, 0))
        touch(MotionEvent.ACTION_DOWN, 40)
        touch(MotionEvent.ACTION_UP, 40)
        check(messages.isEmpty())
        AndroidMotion.touch("axis", "down", 90, 20)
        check(!AndroidMotion.touch("axis", "move", 85, 20))
        check(AndroidMotion.touch("axis", "move", 40, 21) && interceptBlocked)
        close(label.translationX / density.toDouble(), -180.0, 1e-5)
        check(row.scrollX == px(180))
        AndroidMotion.touch("axis", "up", 35, 22)
        check(!interceptBlocked && messages.map { it.getString("phase") } == listOf("hold", "start", "release"))
        close(messages.last().getDouble("raw"), -55.0)
        AndroidMotion.touch("axis", "down", 20, 20)
        check(AndroidMotion.touch("axis", "move", 30, 20))
        AndroidMotion.touch("axis", "cancel", 0, 0)
        check(!interceptBlocked && messages.last().getString("phase") == "cancel")
        check(!AndroidMotion.touch("axis", "move", 60, 20))
        AndroidMotion.stop("axis")
        check(!AndroidMotion.touch("axis", "bind", 0, 0))
        check(AndroidMotion.find("axisScene") == null)
        axisRelease(plan)
    }

    private fun axisRelease(plan: String) {
        prepare("fling", area)
        check(AndroidMotion.follow("fling", area, plan))
        fun release(move: Int, duration: Long, up: Int, after: Long = 5, turn: Int? = null): Double {
            touch(MotionEvent.ACTION_DOWN, 40)
            touch(MotionEvent.ACTION_MOVE, 40 + move, after = duration)
            if (turn != null) touch(MotionEvent.ACTION_MOVE, 40 + turn, after = 6)
            touch(MotionEvent.ACTION_UP, 40 + up, after = after)
            val frame = messages.last()
            check(frame.getString("phase") == "release")
            close(frame.getDouble("raw"), up.toDouble(), 1e-5)
            return frame.getDouble("speed")
        }
        // OS105 直线快甩，预测的 MOVE 比真实 UP 多走了 12 至 20 个逻辑 px。
        check(release(297, 150, 285) > 0)
        check(release(-305, 96, -285) < 0)
        // 低速、大幅、间隔较久或已在 MOVE 中折返时，仍接受反向速度。
        check(release(297, 300, 285) < 0)
        check(release(297, 150, 255) < 0)
        check(release(297, 150, 285, after = 16) < 0)
        check(release(297, 150, 285, turn = 285) < 0)
        AndroidMotion.stop("fling")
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
        axisFollow()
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
        check(AndroidMotion.touch("drag", "bind", 0, 0))
        AndroidMotion.touch("drag", "down", 25, 20)
        AndroidMotion.touch("drag", "end", 0, 0)
        check(taps == 1) // 框架自行派发轻点，原生不补发 click。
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

        // 独立宿主只检查图层申请和释放，不给越界尺寸分配实际位图。
        val host = FrameLayout(this)
        val mask = gradient.replace("background", "mask")
        for ((w, h) in listOf(8193 to 1, 4097 to 4096)) {
            host.layout(0, 0, w, h)
            check(!AndroidMotion.gradient("large", host, mask) && host.layerType == View.LAYER_TYPE_NONE)
        }
        host.layout(0, 0, 240, 80)
        check(AndroidMotion.gradient("large", host, mask) && host.layerType != View.LAYER_TYPE_NONE)
        host.layout(0, 0, 0, 0)
        host.layout(0, 0, 240, 80)
        check(AndroidMotion.setGradient("large", .5))
        host.layout(0, 0, 4097, 4096)
        check(host.layerType == View.LAYER_TYPE_NONE && !AndroidMotion.setGradient("large", .7))
        AndroidMotion.stop("large")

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
                report("PASS $count 个 TypeScript 采样点、颜色、滚动与位移、跟手与管道、重排、拖动、二维手势、渐变、融合、跨阈值通知、呈现属性、卸载和反向播放")
            }
        })
        close(thumb.rotation.toDouble(), 180.0)
    }
}
