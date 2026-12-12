// 子组件按帧同步高度，delta 为增量 px，duration 为过渡毫秒数。
export type ResizeTransitionNotify = (delta : number, duration : number) => void
export const RESIZE_TRANSITION_NOTIFY = 'mio-resize-transition-notify'

export type MioResizeTransitionExpose = {
	// 量取插槽最新高度。
	refresh : () => void
}
