import { effectScope, getCurrentScope, isReactive, isRef, onScopeDispose, type App, type Ref } from 'vue'
import { createMioConfigScope, MIO_CONFIG_KEY, type MioConfigScope } from './context'
import type { MioConfig } from './types/index'

/** 应用支持卸载回调时由应用释放缓存，否则在最后一个使用者离开时释放。 */
function createAppScope(app: App, getConfig: MioConfigScope['getConfig']): MioConfigScope {
	const owner = effectScope(true)
	if ('onUnmount' in app && typeof app.onUnmount === 'function') {
		app.onUnmount(() => owner.stop())
		return createMioConfigScope(getConfig, undefined, owner)
	}

	let shared: MioConfigScope | undefined
	let users = 0
	/** 旧版 Vue 的计算属性会订阅外部配置，需要主动解除。 */
	function release() {
		if (--users > 0) return
		shared?.owner?.stop()
		shared = undefined
	}
	return {
		getConfig,
		/** 非组件上下文的直接读取不占用缓存。 */
		acquire() {
			if (!getCurrentScope()) return undefined
			shared ??= owner.run(() => createMioConfigScope(getConfig, undefined, effectScope()))
			users++
			onScopeDispose(release)
			return shared
		}
	}
}

/** 传入普通对象、响应式对象或可整体替换的配置引用。 */
export function createMio(options?: MioConfig | Ref<MioConfig | undefined>) {
	return {
		/** 每个应用独立创建根作用域，消费字段时再读取最新配置。 */
		install(app: App) {
			const replaceable = isRef(options)
			// 读取时再解开 ref，保留 computed 的惰性和整层替换能力。
			const getConfig = replaceable ? () => options.value : () => options
			// 固定对象保留直接读取，不建立字段缓存。
			const scope = replaceable || isReactive(options) ? createAppScope(app, getConfig) : { getConfig }
			app.provide(MIO_CONFIG_KEY, scope)
		}
	}
}
