package uts.sdk.modules.mioNativeCorner

import android.app.Activity
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.os.Build
import android.view.RoundedCorner
import io.dcloud.uts.UTSAndroid

/**
 * 屏幕圆角：读系统登记的圆弧半径，并给出真机对照用的信息
 */
object ScreenCorner {

    // 屏幕圆角的四个位置
    private val CORNER_POSITIONS = intArrayOf(
        RoundedCorner.POSITION_TOP_LEFT, RoundedCorner.POSITION_TOP_RIGHT,
        RoundedCorner.POSITION_BOTTOM_LEFT, RoundedCorner.POSITION_BOTTOM_RIGHT
    )

    /**
     * 读屏幕圆角半径（逻辑 px）：四个角取最大；系统不支持（Android 12 以下）或读不到返回 0
     */
    fun radiusKotlin(): Double {
        val activity = UTSAndroid.getUniActivity() ?: return 0.0
        val radius = readRadiusPx(activity)
        return if (radius > 0) radius.toDouble() / activity.resources.displayMetrics.density.toDouble() else 0.0
    }

    /**
     * 读屏幕圆角信息，返回一段对照用的文本
     */
    fun probeKotlin(): String {
        val activity = UTSAndroid.getUniActivity() ?: return "no activity"
        val metrics = activity.resources.displayMetrics
        val lines = ArrayList<String>()
        lines.add("API ${Build.VERSION.SDK_INT} ${Build.MANUFACTURER} ${Build.MODEL}")
        lines.add("display ${metrics.widthPixels}x${metrics.heightPixels}px density ${metrics.density}")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            lines.add("roundedCorner / shape: 需 Android 12，当前 API ${Build.VERSION.SDK_INT}")
        } else {
            lines.add("radius = ${readRadiusPx(activity)}px = ${radiusKotlin()} logical px")
            val display = activity.display
            for (position in CORNER_POSITIONS) {
                val corner = display.getRoundedCorner(position)
                lines.add("roundedCorner $position: " + (corner?.let { "radius ${it.radius}px center ${it.center}" } ?: "null"))
            }
            val insets = activity.window.decorView.rootWindowInsets
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                lines.add("display shape: " + describeShape(display.getShape()?.path))
                lines.add("window shape: " + describeShape(insets?.displayShape?.path))
            } else {
                lines.add("display shape: 需 Android 14，当前 API ${Build.VERSION.SDK_INT}")
            }
        }
        return lines.joinToString("\n")
    }

    // 读屏幕物理圆角半径（px）：四个角取最大；系统不支持或读不到返回 0
    private fun readRadiusPx(activity: Activity): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return 0
        }
        val display = activity.display
        var max = 0
        for (position in CORNER_POSITIONS) {
            val radius = display.getRoundedCorner(position)?.radius ?: continue
            if (radius > max) {
                max = radius
            }
        }
        return max
    }

    // 轮廓路径的概要：边界、长度、右下角的采样点（离右边与底边的距离，px）。采样点全贴着矩形边=厂商没登记曲线
    private fun describeShape(path: Path?): String {
        if (path == null) {
            return "null"
        }
        val bounds = RectF()
        path.computeBounds(bounds, true)
        val measure = PathMeasure(path, false)
        val length = measure.length
        if (length <= 0f) {
            return "empty"
        }
        val pos = FloatArray(2)
        val tan = FloatArray(2)
        val reach = Math.min(bounds.width(), bounds.height()) * 0.4f
        val corner = ArrayList<FloatArray>()
        var curved = 0
        val count = 400
        for (i in 0..count) {
            if (!measure.getPosTan(length * i / count, pos, tan)) {
                continue
            }
            val dx = bounds.right - pos[0]
            val dy = bounds.bottom - pos[1]
            if (dx < reach && dy < reach) {
                if (dx > 1f && dy > 1f) {
                    curved++
                }
                corner.add(floatArrayOf(dx, dy))
            }
        }
        val text = StringBuilder()
        text.append("bounds ${bounds.width().toInt()}x${bounds.height().toInt()} length ${length.toInt()}")
        text.append(if (curved == 0) " rect" else " curved($curved)")
        text.append(" BR:")
        val step = Math.max(1, corner.size / 16)
        var i = 0
        while (i < corner.size) {
            val p = corner[i]
            text.append(" (${Math.round(p[0] * 10f) / 10f},${Math.round(p[1] * 10f) / 10f})")
            i += step
        }
        return text.toString()
    }
}
