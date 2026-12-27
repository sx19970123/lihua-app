package uts.sdk.modules.mioNativeRipple

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.PixelCopy
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt

/** 左侧为系统 Material Button，右侧只给宿主设置圆角，绘制使用仓库内的 UTS 产物。 */
class RippleTests : Activity() {
    private class Sample(val button: Button, val layer: View, val fill: GradientDrawable, val argb: String, val highlight: Int) {
        var idle = 0
        var corner = 0
    }
    private val samples = mutableListOf<Sample>()
    private val ui = Handler(Looper.getMainLooper())
    private val log = StringBuilder()
    private fun dp(n: Int) = (n * resources.displayMetrics.density).roundToInt()
    private fun hex(value: Int) = "#%06x".format(value and 0xffffff)
    private fun delta(a: Int, b: Int) = maxOf(abs(Color.red(a) - Color.red(b)),
        abs(Color.green(a) - Color.green(b)), abs(Color.blue(a) - Color.blue(b)))

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setTheme(android.R.style.Theme_Material_Light_NoActionBar)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(32), 0, dp(42))
        }
        val data = JSONArray(assets.open("samples.json").bufferedReader().use { it.readText() })
        for (i in 0 until data.length()) {
            val item = data.getJSONObject(i)
            val dark = item.getBoolean("dark")
            val context = ContextThemeWrapper(this, if (dark) android.R.style.Theme_Material_NoActionBar
                else android.R.style.Theme_Material_Light_NoActionBar)
            val button = Button(context)
            val attributes = context.obtainStyledAttributes(intArrayOf(android.R.attr.colorControlHighlight))
            val highlight = attributes.getColorStateList(0)!!.getColorForState(
                intArrayOf(android.R.attr.state_enabled, android.R.attr.state_pressed), 0)
            attributes.recycle()
            fun row() = LinearLayout(context).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(12), 0, dp(12), 0)
                setBackgroundColor(if (dark) 0xff191a1c.toInt() else 0xfff8f9fb.toInt())
                root.addView(this, LinearLayout.LayoutParams(-1, 0, 1f))
            }
            fun label(host: LinearLayout, text: String, weight: Float) {
                host.addView(TextView(context).apply {
                    setText(text)
                    textSize = 12f
                    gravity = if (weight == 1f) Gravity.START else Gravity.CENTER
                    typeface = Typeface.MONOSPACE
                }, LinearLayout.LayoutParams(0, -2, weight))
            }
            if (item.isNull("background")) {
                val title = row()
                label(title, if (dark) "DARK" else "LIGHT", 1f)
                label(title, "Android", 1.55f)
                label(title, "Mio UTS", 1.55f)
            }
            val line = row()
            val background = item.optString("background", "")
            label(line, if (item.isNull("background")) "Default" else background, 1f)
            if (!item.isNull("background")) button.backgroundTintList = ColorStateList.valueOf(Color.parseColor(background))
            line.addView(button, LinearLayout.LayoutParams(0, -1, 1.55f))
            val fill = GradientDrawable().apply { cornerRadius = dp(if (i % 2 == 0) 7 else 60).toFloat() }
            val layer = View(context)
            val host = FrameLayout(context).apply {
                setBackground(fill)
                clipToOutline = true
                addView(layer, FrameLayout.LayoutParams(-1, -1))
            }
            line.addView(host, LinearLayout.LayoutParams(0, -1, 1.55f).apply { setMargins(dp(6), dp(5), dp(6), dp(5)) })
            samples.add(Sample(button, layer, fill, item.getString("argb"), highlight))
        }
        setContentView(root)
        root.postDelayed({ capture { idle ->
            for (s in samples) {
                // 含系统默认按钮在内，使用渲染后的实际底色作为对照。
                s.idle = pixel(idle, s.button)
                s.fill.setColor(s.idle)
                s.corner = pixel(idle, s.layer, true)
            }
            root.postDelayed({ hold() }, 120)
        } }, 500)
    }

    private fun pixel(bitmap: Bitmap, view: View, corner: Boolean = false): Int {
        val origin = IntArray(2)
        view.getLocationInWindow(origin)
        return if (corner) bitmap.getPixel(origin[0], origin[1])
            else bitmap.getPixel(origin[0] + view.width / 2, origin[1] + view.height / 2)
    }

    /** 按住到扩散完成再采样。主题默认值不一致的设备仍记录实测，以便区分厂商差异。 */
    private fun hold() {
        for (s in samples) {
            s.button.drawableHotspotChanged(s.button.width / 2f, s.button.height / 2f)
            s.button.isPressed = true
            check(pressDrawable(s.layer, 0.5, 0.5, s.argb))
        }
        ui.postDelayed({ capture { image ->
            File(filesDir, "hold.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
            for (s in samples) {
                val native = pixel(image, s.button)
                val mio = pixel(image, s.layer)
                log.appendLine("${hex(s.idle)}  #%08x".format(s.highlight) + "  ${hex(native)}  ${s.argb}  ${hex(mio)}")
                check(delta(s.idle, mio) > 3) { "反馈不可见 ${hex(s.idle)}" }
                if (s.highlight == Color.parseColor(s.argb)) {
                    check(delta(native, mio) <= 3) { "同色波纹偏差过大 ${hex(native)} / ${hex(mio)}" }
                }
                check(delta(s.corner, pixel(image, s.layer, true)) <= 2) { "波纹溢出圆角" }
                s.button.isPressed = false
                stopDrawable(s.layer, false)
            }
            ui.postDelayed({ repeatPress() }, 550)
        } }, 650)
    }

    /** 正常淡出后快速重按，从边缘扩散。滚动取消必须比普通松手更早回到底色。 */
    private fun repeatPress() = capture { image ->
        for (s in samples) {
            check(delta(pixel(image, s.layer), s.idle) <= 2) { "松手残留" }
            check(pressDrawable(s.layer, 0.5, 0.5, s.argb))
            stopDrawable(s.layer, false)
            check(pressDrawable(s.layer, 0.01, 0.02, s.argb))
        }
        ui.postDelayed({ capture { edge ->
            for (s in samples) {
                check(delta(pixel(edge, s.layer), s.idle) > 3) { "边缘重按未扩散" }
                stopDrawable(s.layer, true)
            }
            ui.postDelayed({ capture { cancelled ->
                for (s in samples) check(delta(pixel(cancelled, s.layer), s.idle) <= 2) { "取消后仍有波纹" }
                finishTest("PASS ${samples.size} 组 Android Material 对照、裁切、重按、淡出与取消\n底色      系统高亮    系统结果  Mio 高亮    Mio 结果\n$log")
            } }, 90)
        } }, 600)
    }

    private fun capture(checkPixels: (Bitmap) -> Unit) {
        val root = window.decorView
        val image = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        PixelCopy.request(window, image, { status ->
            try {
                check(status == PixelCopy.SUCCESS) { "PixelCopy 失败 $status" }
                checkPixels(image)
            } catch (problem: Throwable) {
                finishTest("FAIL $problem\n$log")
            } finally {
                image.recycle()
            }
        }, ui)
    }

    private fun finishTest(message: String) {
        val file = File(filesDir, "pending")
        file.writeText(message)
        file.renameTo(File(filesDir, "result"))
    }
}
