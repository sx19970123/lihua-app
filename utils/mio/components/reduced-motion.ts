/** 判断当前环境是否开启减少动态效果。 */
export function prefersReducedMotion(): boolean {
	try {
		const host = globalThis as { matchMedia?: (query: string) => { matches?: boolean } }
		if (typeof host.matchMedia === 'function') {
			return Boolean(host.matchMedia('(prefers-reduced-motion: reduce)')?.matches)
		}
	} catch {
		// 非浏览器环境或接口不可用时默认允许轻微过渡。
	}
	return false
}
