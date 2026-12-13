package uts.sdk.modules.mioNativeMask

import android.app.Activity
import android.content.Context
import android.graphics.Outline
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import io.dcloud.uts.UTSAndroid
import io.dcloud.uts.UTSArray
import kotlin.math.roundToInt

/**
 * 原生遮罩条带：页顶条带挂在宿主页的页面根视图上，窗口条带挂在页面 decorView 上
 */
object MaskOverlay {
    // 当前挂着的条带
    private val strips = ArrayList<View>()
    private var topStrip: View? = null

    /**
     * 挂条带（替换已有）：contentTop 为页面内容区顶边（逻辑 px，窗口坐标），取 0 不挂页顶条带；
     * rects 为窗口条带的 [top, bottom, top, bottom…]（逻辑 px，窗口坐标）。
     * 页顶条带挂 host（宿主页的页面根视图）；host 为空或不贴着窗口顶时不挂
     */
    fun showKotlin(host: View?, contentTop: Number, rects: UTSArray<Number>, topAlpha: Number, windowAlpha: Number, onTopTap: () -> Unit, onWindowTap: () -> Unit, onReady: (Boolean) -> Unit) {
        val activity = UTSAndroid.getUniActivity()
        if (activity == null) {
            onReady(false)
            return
        }
        activity.runOnUiThread {
            removeAll()
            val decor = activity.window.decorView as? FrameLayout
            if (decor == null || decor.height <= 0) {
                onReady(false)
                return@runOnUiThread
            }
            val density = activity.resources.displayMetrics.density
            val pageTop = contentTop.toFloat()
            val pageHost = host as? ViewGroup
            val location = IntArray(2)
            pageHost?.getLocationInWindow(location)
            // 条带自窗口顶起算：挂在有纵向偏移的视图上会错位
            if (pageTop > 0 && pageHost != null && pageHost.isAttachedToWindow && location[1] == 0) {
                val strip = newStrip(activity, topAlpha.toFloat(), onTopTap)
                // 与页面根视图里最高的子 View 同层高才盖得住导航栏；轮廓留空，不给自己画投影
                var highest = 0F
                for (index in 0 until pageHost.childCount) {
                    highest = maxOf(highest, pageHost.getChildAt(index).elevation)
                }
                strip.elevation = highest
                strip.outlineProvider = object : ViewOutlineProvider() {
                    override fun getOutline(view: View, outline: Outline) {}
                }
                // 未加约束的子 View 落在父视图左上角；布局参数由父视图自行转换
                pageHost.addView(strip, ViewGroup.MarginLayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (pageTop * density).toInt()))
                topStrip = strip
                strips.add(strip)
            }
            var i = 0
            while (i + 1 < rects.size) {
                // 分屏时屏幕底边可能远超当前窗口，超出窗口的部分绝不能折算为可点击高度。
                val top = rects[i].toFloat()
                val bottom = minOf(rects[i + 1].toFloat(), decor.height / density)
                if (top >= 0 && bottom > top) {
                    addWindowStrip(decor, bottom - top, density, windowAlpha.toFloat(), onWindowTap)
                }
                i += 2
            }
            onReady(pageTop <= 0 || topStrip != null)
        }
    }

    /**
     * 改全部条带的透明度（0~1）
     */
    fun setAlphaKotlin(topAlpha: Number, windowAlpha: Number) {
        val activity = UTSAndroid.getUniActivity()
        if (activity == null) {
            return
        }
        activity.runOnUiThread {
            for (view in strips) {
                setShade(view, if (view === topStrip) topAlpha.toFloat() else windowAlpha.toFloat())
            }
        }
    }

    /**
     * 移除全部条带
     */
    fun hideKotlin() {
        val activity = UTSAndroid.getUniActivity()
        if (activity == null) {
            return
        }
        activity.runOnUiThread {
            removeAll()
        }
    }

    // 挂一条窗口条带：铺满 decorView 的宽、贴住 decorView 的底，高度取窗口坐标 [top, bottom] 的高度；宿主高度变化时不用重算位置
    private fun addWindowStrip(decor: FrameLayout, height: Float, density: Float, alpha: Float, onTap: () -> Unit) {
        val view = newStrip(decor.context, alpha, onTap)
        val params = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (height * density).toInt())
        params.gravity = Gravity.BOTTOM
        decor.addView(view, params)
        strips.add(view)
    }

    // 仅修改绘制颜色，透明时保留宿主的点击和触摸。
    private fun setShade(view: View, alpha: Float) {
        view.setBackgroundColor((alpha.coerceIn(0f, 1f) * 255).roundToInt() shl 24)
    }

    // 创建一段可点击的矩形遮罩。
    private fun newStrip(context: Context, alpha: Float, onTap: () -> Unit): View {
        val view = View(context)
        setShade(view, alpha)
        view.isClickable = true
        view.setOnClickListener { onTap() }
        return view
    }

    private fun removeAll() {
        for (view in strips) {
            (view.parent as? ViewGroup)?.removeView(view)
        }
        topStrip = null
        strips.clear()
    }
}
