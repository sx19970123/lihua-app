import type { IconName } from '@/components/mio-icon/types'

export type Sample = { key: number, label: string, icon: IconName, note?: string }
export const initial: Sample[] = [
	{ key: 1, label: '通知', icon: 'bell' },
	{ key: 2, label: '显示与亮度', icon: 'settings', note: '跟随系统' },
	{ key: 3, label: '隐私与安全', icon: 'lock' }
]
