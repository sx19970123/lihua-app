package uts.sdk.modules.mioNativeRipple

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.animation.DecelerateInterpolator
import kotlin.math.ceil
import kotlin.math.hypot

object RippleMotion {
    private val main = Handler(Looper.getMainLooper())
    private val pressedState = intArrayOf(android.R.attr.state_enabled, android.R.attr.state_pressed)
    private val idleState = intArrayOf(android.R.attr.state_enabled)

    fun pressDrawableKotlin(view: View, x: Number, y: Number, color: String, radius: Number, layoutWidth: Number, opacity: Number): Boolean {
        if (!view.isAttachedToWindow) return false
        onMain {
            if (!view.isAttachedToWindow) return@onMain
            val parsed = Color.parseColor(color)
            val tint = (parsed and 0x00ffffff) or ((255 * opacity.toFloat()).toInt() shl 24)
            val corner = if (radius.toFloat() < 0) view.height / 2f else radius.toFloat() * view.width / layoutWidth.toFloat()
            val ripple = (view.background as? RippleDrawable) ?: RippleDrawable(
                ColorStateList.valueOf(tint), null, GradientDrawable().apply { setColor(Color.WHITE) }
            ).also { view.background = it }
            (ripple.findDrawableByLayerId(android.R.id.mask) as? GradientDrawable)?.cornerRadius = corner
            ripple.setColor(ColorStateList.valueOf(tint))
            // 坐标比例消除 UniApp 逻辑像素与 Android 原生像素的差异。
            val hotX = x.toFloat() * view.width
            val hotY = y.toFloat() * view.height
            if (Build.VERSION.SDK_INT >= 23) {
                // 默认半径只按中心计算；边缘按下也要扩散到反馈层最远角。
                val farX = maxOf(hotX, view.width - hotX)
                val farY = maxOf(hotY, view.height - hotY)
                ripple.radius = ceil(hypot(farX.toDouble(), farY.toDouble())).toInt()
            }
            ripple.setHotspot(hotX, hotY)
            ripple.state = pressedState
        }
        return true
    }

    fun releaseDrawableKotlin(view: View) {
        onMain {
            (view.background as? RippleDrawable)?.state = idleState
        }
    }

    fun expandKotlin(view: View, solid: Boolean): Boolean {
        if (!view.isAttachedToWindow) return false
        onMain {
            if (!view.isAttachedToWindow) return@onMain
            view.alpha = 0f
            view.scaleX = 0.02f
            view.scaleY = 0.02f
            // 走原生视图的合成属性动画，不逐帧经过 UVue 的样式更新。
            view.animate()
                .alpha(if (solid) 1f else 0.28f)
                .scaleX(1f)
                .scaleY(1f)
                .setDuration(420L)
                .setInterpolator(DecelerateInterpolator(1.5f))
                .start()
        }
        return true
    }

    fun fadeKotlin(view: View, duration: Number): Boolean {
        if (!view.isAttachedToWindow) return false
        onMain {
            if (!view.isAttachedToWindow) return@onMain
            view.animate()
                .alpha(0f)
                .setDuration(duration.toLong())
                .setInterpolator(DecelerateInterpolator())
                .start()
        }
        return true
    }

    private fun onMain(action: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) action()
        else main.post { action() }
    }
}
