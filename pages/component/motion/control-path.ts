import type { FollowCadence } from '@/shared/mio/motion/gesture/follow'

export type ControlStatus = { motionPath?: string, motionPipe?: boolean, motionCadence?: FollowCadence | null }

export function controlCadence(control?: ControlStatus | null) {
	const rate = control?.motionCadence
	if ((control?.motionPath !== 'ios' && control?.motionPath !== 'android' && control?.motionPath !== 'harmony') || !rate || ![rate.maximum, rate.updates, rate.touches].every(Number.isFinite)) return ''
	return (control.motionPath === 'harmony' ? '系统报告 ' : '屏幕上限 ') + rate.maximum + ' Hz · 更新回调 ' + rate.updates + ' Hz · 触摸 ' + rate.touches + ' Hz'
}

/** 显示组件实际选中的跟手路径，包括系统控件和插件不可用时的通用输入。 */
export function controlPath(path: string | undefined, system: string, linked = false) {
	const suffix = linked ? ' + 管道' : ''
	switch (path) {
		case 'system': return system
		case 'harmony': return 'Motion · 鸿蒙手势' + suffix
		case 'android': return 'Motion · Android 手势' + suffix
		case 'ios': return 'Motion · iOS 手势' + suffix
		case 'web': return 'Motion · Web 指针' + suffix
		case 'weixin': return 'Motion · 微信 WXS'
		case 'script': return 'Motion · 通用手势' + suffix
		default: return '准备中'
	}
}
