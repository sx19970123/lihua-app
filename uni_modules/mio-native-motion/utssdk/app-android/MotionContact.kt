package uts.sdk.modules.mioNativeMotion

import android.view.MotionEvent
import android.view.View
import kotlin.math.roundToInt
import org.json.JSONObject

internal enum class Claim { Pending, Accept, Yield }

/** 跟踪首个触点，用屏幕坐标避免目标自身移动影响增量。父级拦截与拖动采样分别管理。 */
internal abstract class MotionContact(id: String, protected val area: View, views: List<View>,
                                      preference: Boolean?, private val measure: Boolean = false) :
    MotionSession(id, views + area), View.OnTouchListener {
    protected val density = area.resources.displayMetrics.density.toDouble()
    private val location = IntArray(2)
    private val current = IntArray(2)

    // 只在布局变化后测量。位移仍用相同的屏幕坐标计算，避免把父级偏移误计为速度。
    protected fun shift(horizontal: Boolean): Double {
        area.getLocationOnScreen(current)
        val axis = if (horizontal) 0 else 1
        return (current[axis] - location[axis]) / density
    }
    private var finger = -1
    private var accepted = false
    private var interceptBlocked = false
    private var multi = false
    private var updates = 0
    private var touches = 0
    private var firstTouch = 0.0
    private var lastTouch = 0.0
    private var firstUpdate = 0.0
    private var lastUpdate = 0.0
    protected val display = MotionClock(area, preference) { time ->
        if (measure) {
            if (updates++ == 0) firstUpdate = time
            lastUpdate = time
        }
        if (nowMs() - lastMovement > 100) idle()
    }
    private var lastMovement = 0.0
    private var installed = false

    protected abstract fun down(x: Double, y: Double, time: Double): Claim
    protected abstract fun move(x: Double, y: Double, time: Double, up: Boolean): Claim
    protected abstract fun end(time: Double, cancelled: Boolean)

    protected fun listen() {
        area.setOnTouchListener(this)
        installed = true
    }

    // 普通拖动和二维手势没有认领的轻点仍交给宿主。跟手控件自行处理 tap。
    protected open fun tap() {
        if (area.hasOnClickListeners()) area.performClick()
    }

    private fun idle() { display.stop() }

    protected fun blockIntercept() {
        if (interceptBlocked) return
        area.parent?.requestDisallowInterceptTouchEvent(true)
        interceptBlocked = true
    }

    protected fun reset() {
        if (interceptBlocked) area.parent?.requestDisallowInterceptTouchEvent(false)
        interceptBlocked = false
        accepted = false
        finger = -1
        idle()
    }

    override fun dispose() {
        reset()
        if (installed) area.setOnTouchListener(null)
    }

    protected fun cadence(): JSONObject? {
        if (!measure || touches < 2 || updates < 2 || lastTouch <= firstTouch || lastUpdate <= firstUpdate) return null
        return JSONObject().put("maximum", MotionDisplay.maximum(area).roundToInt())
            .put("updates", (1000 * (updates - 1) / (lastUpdate - firstUpdate)).roundToInt())
            .put("touches", (1000 * (touches - 1) / (lastTouch - firstTouch)).roundToInt())
    }

    private fun claim(state: Claim, time: Double) {
        if (!alive || finger < 0) return
        when (state) {
            Claim.Pending -> return
            Claim.Yield -> reset()
            Claim.Accept -> {
                blockIntercept()
                accepted = true
                // 普通跟手已在触摸事件内写完，不为没有统计和高刷需求的手势另开显示回调。
                if (!measure && !(display.preferHigh ?: MotionDisplay.highRate)) return idle()
                if (measure) {
                    if (touches++ == 0) firstTouch = time
                    lastTouch = time
                }
                lastMovement = nowMs()
                display.start()
            }
        }
    }

    private fun finish(time: Double, cancelled: Boolean) {
        if (finger < 0) return
        // 框架分发的轻点已有 click，只有 View 消费的事件才需要补发。
        val clicked = installed && !accepted && !cancelled && !multi
        reset()
        end(time, cancelled)
        if (clicked && alive) tap()
    }

    /** 在按下时固定参照点。两种输入都用屏幕物理像素进入，识别器只处理逻辑像素。 */
    private fun begin(pointer: Int, x: Double, y: Double, time: Double) {
        finish(time, true)
        multi = false
        updates = 0
        touches = 0
        finger = pointer
        area.getLocationOnScreen(location)
        claim(down((x - location[0]) / density, (y - location[1]) / density, time), time)
    }

    private fun sample(x: Double, y: Double, time: Double, up: Boolean) {
        if (finger < 0) return
        claim(move((x - location[0]) / density, (y - location[1]) / density, time, up), time)
        if (up) finish(time, false)
    }

    /** 框架已筛选首指。绑定后只保留这一条输入，避免同一次移动被重复采样。 */
    fun touch(phase: String, x: Double, y: Double): Boolean {
        if (!alive) return false
        if (phase == "bind") {
            if (installed) area.setOnTouchListener(null)
            installed = false
            return true
        }
        if (installed) return false
        val time = nowMs()
        when (phase) {
            "down" -> begin(0, x * density, y * density, time)
            "move", "up" -> sample(x * density, y * density, time, phase == "up")
            "end" -> finish(time, false)
            "cancel" -> finish(time, true)
            else -> return false
        }
        return accepted
    }

    override fun onTouch(v: View, e: MotionEvent): Boolean {
        if (!alive || !installed) return false
        val time = e.eventTime.toDouble()
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                begin(e.getPointerId(0), e.rawX.toDouble(), e.rawY.toDouble(), time)
                return finger >= 0
            }
            MotionEvent.ACTION_POINTER_DOWN -> multi = true
            MotionEvent.ACTION_CANCEL -> finish(time, true)
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> {
                val index = e.findPointerIndex(finger)
                if (index < 0) return false
                val up = e.actionMasked != MotionEvent.ACTION_MOVE
                if (up && e.actionIndex != index) return true
                val x = e.rawX + (e.getX(index) - e.x)
                val y = e.rawY + (e.getY(index) - e.y)
                sample(x.toDouble(), y.toDouble(), time, up)
            }
        }
        return true
    }

    override fun onViewDetachedFromWindow(v: View) {
        finish(nowMs(), true)
        super.onViewDetachedFromWindow(v)
    }
}
