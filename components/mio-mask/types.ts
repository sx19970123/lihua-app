export type MioMaskExpose = {
	/** 外层动画可在进度为零时保留触摸拦截，卸载浮层时一并释放。 */
	setProgress: (progress: number, keepOn?: boolean) => void
}
