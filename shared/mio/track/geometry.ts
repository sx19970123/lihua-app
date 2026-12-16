// 静止厚度和展开厚度，单位 px。
export const TRACK_METRICS = {
	small: { track: 3, expanded: 24 },
	default: { track: 4, expanded: 28 },
	large: { track: 5, expanded: 32 }
} as const

/** 按压展开与横向拉伸同时作用于轨道短边。 */
export function trackBreadth(track: number, expanded: number, press: number, thin: number) {
	return (track + (expanded - track) * press) * thin
}
