// 弹出层与对话框使用相同的返回优先级，由最近打开的一层先处理返回。
export const OVERLAY_PRIORITY = 1001
let lastLayer = OVERLAY_PRIORITY - 1

/** 每次挂载浮层时分配层号，退场期间重新打开沿用原层号。 */
export function nextOverlayLayer(): number {
	return ++lastLayer
}
