export interface TabOption {
	label: string
	value: string
	disabled?: boolean
}

export type TabsVariant = 'line' | 'pill' | 'text'

// 轮播页仅对应可选标签，顺序与标题栏一致。
export function enabledTabs(options: TabOption[]): TabOption[] {
	return options.filter(item => !item.disabled)
}
