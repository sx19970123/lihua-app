export type SwipeAction = {
	// 按钮文案
	text : string
	// 事件标识，同一侧内唯一，@action 原样回传。
	event : string
	// danger=红底（危险操作），默认蓝底
	type ?: string
	// 配色种子（语义色、预设色、十六进制或渐变），优先于 type
	color ?: string
	// 首次点击进入确认态，点击确认条后触发 @action
	confirm ?: boolean
	// 确认条文案
	confirmText ?: string
	// 所属侧：left=左组（右滑展开）；缺省 right=右组（左滑展开）——单集合按业务自由拼装
	side ?: string
	// 业务透传负载（组件不读，@action 原样回传——放 id/record 等，
	// 循环消费免维护 event→业务 的映射）
	data ?: unknown
}

export type SwipeActionHandle = {
	/** 展开指定一侧，默认右侧。 */
	open: (side?: 'left' | 'right') => void
	/** 收起本行。 */
	close: () => void
	/** 播放移除动画，完成后由调用方删除行数据。 */
	remove: () => Promise<void>
}
