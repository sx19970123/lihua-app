package uts.sdk.modules.mioNativePickerFling

import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.core.view.NestedScrollingChild2
import androidx.core.view.ViewCompat

object PickerFling {
    fun stopHandoffAtEdge(pickerHost: View) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            retainEdgeDrag(pickerHost)
        } else {
            pickerHost.post { retainEdgeDrag(pickerHost) }
        }
    }

    private fun retainEdgeDrag(pickerHost: View) {
        if (!pickerHost.isAttachedToWindow) return
        // 只约束滚轮之外的父节点，滚轮仍可处理本次触摸和回拉。
        pickerHost.parent?.requestDisallowInterceptTouchEvent(true)
        stopNestedScroll(pickerHost, ViewCompat.TYPE_TOUCH)
    }

    fun stopHandoffAfterRelease(pickerHost: View) {
        // 等原生控件处理完抬手并启动自身的惯性，再断开向外层传递惯性的位置通道。
        pickerHost.post {
            if (pickerHost.isAttachedToWindow) stopNestedScroll(pickerHost, ViewCompat.TYPE_NON_TOUCH)
        }
    }

    private fun stopNestedScroll(view: View, type: Int) {
        if (view is NestedScrollingChild2) {
            view.stopNestedScroll(type)
        }
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                stopNestedScroll(view.getChildAt(index), type)
            }
        }
    }
}
