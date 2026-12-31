package uts.sdk.modules.mioNativeIllustration

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import java.io.File

/** 复用真实 View、DashPathEffect 和矩阵，透明像素与可见笔画分别计数。 */
class IllustrationTests : Activity() {
    private val bitmap = Bitmap.createBitmap(720, 448, Bitmap.Config.ARGB_8888)
    private val canvas = Canvas(bitmap)
    private val pixels = IntArray(bitmap.width * bitmap.height)

    private fun draw(view: View): Int {
        bitmap.eraseColor(0)
        view.draw(canvas)
        bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        return pixels.count { (it ushr 24) > 32 }
    }

    private fun test(name: String): String {
        val json = assets.open("$name.json").bufferedReader().use { it.readText() }
        val view = checkNotNull(MioIllustration.make(name, this, json))
        check(MioIllustration.make(name, this, json) == null)
        view.layout(0, 0, bitmap.width, bitmap.height)
        fun seek(time: Double): Int {
            check(MioIllustration.update(name, time, 0, false))
            return draw(view)
        }
        val first = seek(0.0)
        val middle = seek(0.8)
        val end = seek(1.6)
        check(seek(0.8) == middle && seek(0.0) == first)
        if (name == "shapes") {
            check(first > 50000 && end > 50000)
            check((pixels[224 * 720 + 360] and 0xffffff) == 0x5265EA)
            seek(1.0)
            check((pixels[224 * 720 + 360] and 0xffffff) == 0x06AB91)
        } else {
            check(first == 0 && middle in 1 until end && end > 14000)
            check(MioIllustration.update(name, 0.0, 1, false))
            SystemClock.sleep(60)
            check(draw(view) in 1 until end)
            // 自然到达末尾后，系统下一次重绘也应保持完成画面。
            check(MioIllustration.update(name, 1.2, 16, false))
            SystemClock.sleep(32)
            check(draw(view) == end && draw(view) == end)
            check(MioIllustration.update(name, 1.599, 1, true))
            SystemClock.sleep(50)
            check(draw(view) < middle)
        }
        MioIllustration.detach(name)
        check(!MioIllustration.update(name, 0, 1, false))
        return "$name=$first/$middle/$end"
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val result = try {
            check(MioIllustration.make("invalid", this, "{}") == null)
            "PASS " + listOf("done", "security", "shapes").joinToString(" ") { test(it) }
        } catch (e: Throwable) { e.stackTraceToString() }
        File(filesDir, "result").writeText(result)
    }
}
