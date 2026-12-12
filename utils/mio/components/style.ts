import { normalizeStyle } from 'vue'
import type { StyleValue } from 'vue'

// 将字符串、对象或数组形式的样式归一化为可绑定的对象。
export function normalizeStyleObject(style: StyleValue): Record<string, string | number> {
	const normalized = normalizeStyle([style])
	return typeof normalized === 'object' ? normalized : {}
}
