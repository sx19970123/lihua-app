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
        val clicked = !accepted && !cancelled && !multi
        reset()
        end(time, cancelled)
        if (clicked && alive) tap()
    }

    override fun onTouch(v: View, e: MotionEvent): Boolean {
        if (!alive) return false
        val time = e.eventTime.toDouble()
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                finish(time, true)
                multi = false
                updates = 0
                touches = 0
                finger = e.getPointerId(0)
                area.getLocationOnScreen(location)
                claim(down((e.rawX - location[0]) / density, (e.rawY - location[1]) / density, time), time)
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
                claim(move((x - location[0]) / density, (y - location[1]) / density, time, up), time)
                if (up) finish(time, false)
            }
        }
        return true
    }

    override fun onViewDetachedFromWindow(v: View) {
        finish(nowMs(), true)
        super.onViewDetachedFromWindow(v)
    }
}
