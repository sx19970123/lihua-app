import { onScopeDispose, ref } from 'vue'

interface MotionPreference {
	matches?: boolean
	addEventListener?: (type: 'change', listener: () => void) => void
	removeEventListener?: (type: 'change', listener: () => void) => void
}

/** 非浏览器环境可能没有媒体查询，或仅提供一次性读数。 */
function motionPreference() {
	try {
		const host = globalThis as { matchMedia?: (query: string) => MotionPreference }
		return host.matchMedia?.('(prefers-reduced-motion: reduce)')
	} catch {
		return undefined
	}
}

/** 判断当前环境是否开启减少动态效果。 */
export function prefersReducedMotion(): boolean {
	return Boolean(motionPreference()?.matches)
}

// 同一页面的循环动效共用系统偏好，最后一个卸载时释放监听。
const reduced = ref(false)
let subscribers = 0
let disconnect: (() => void) | undefined

/** 持续动效跟随系统设置变化。一次性过渡仍可在起播前直接读取。 */
export function useReducedMotion() {
	if (subscribers === 0) {
		const media = motionPreference()
		const update = () => { reduced.value = Boolean(media?.matches) }
		update()
		if (media?.addEventListener && media.removeEventListener) {
			media.addEventListener('change', update)
			disconnect = () => media.removeEventListener?.('change', update)
		}
	}
	subscribers++
	onScopeDispose(() => {
		if (--subscribers > 0) return
		disconnect?.()
		disconnect = undefined
	})
	return reduced
}
