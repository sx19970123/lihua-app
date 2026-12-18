import { createMotionEngine, type Backend } from './core/engine'
import { createFrameRateSetter } from './core/frame-rate'
import type { MotionOptions } from './types'
export type * from './types'

let backend: Backend | undefined
let updateFrameRate: ((enabled: boolean) => void) | undefined
// #ifdef WEB
import { web } from './platform/web/web'
backend = web
// #endif
// #ifdef MP-WEIXIN
import { weixin } from './platform/weixin/weixin'
export { onMotionDrag } from './platform/weixin/weixin-drag'
export { onMotionPan } from './platform/weixin/weixin-pan'
backend = weixin
// #endif
// @mio:standard
// #ifdef APP-IOS || APP-ANDROID || APP-HARMONY
import { nativeMotion } from './platform/native/native'
import { setMotionHighFrameRate } from '@/uni_modules/mio-native-motion'
backend = nativeMotion
if (typeof setMotionHighFrameRate === 'function') updateFrameRate = setMotionHighFrameRate
// #endif
// @mio:end

/** 组件或页面创建独立实例，卸载时调用 dispose()。不需要批量收尾时可以直接使用 motion。 */
export function createMotion(options: MotionOptions = {}) {
	return createMotionEngine(options, backend)
}

/** 设置全局刷新率偏好并返回前值。默认跟随系统。 */
export const setMotionFrameRate = createFrameRateSetter(updateFrameRate)
export const motion = createMotion()
