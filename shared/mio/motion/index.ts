import { createMotionEngine, type Backend } from './engine'
import type { MotionOptions } from './types'
export type * from './types'

let backend: Backend | undefined
// @mio:standard
// #ifdef APP-IOS
import { ios } from './ios'
backend = ios
// #endif
// @mio:end

/** 组件或页面创建独立实例，卸载时调用 dispose()。不需要批量收尾时可以直接使用 motion。 */
export function createMotion(options: MotionOptions = {}) {
	return createMotionEngine(options, backend)
}

export const motion = createMotion()
