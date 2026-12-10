import { computed } from 'vue'

/** 内容和顺序相同就沿用原数组，避免滚轮把等价的数据更新当作重新定位。 */
export function stableList<T>(read: () => T[]) {
	let previous: T[] = []
	return computed(() => {
		const next = read()
		if (next.length !== previous.length || next.some((item, index) => item !== previous[index])) previous = next
		return previous
	})
}
