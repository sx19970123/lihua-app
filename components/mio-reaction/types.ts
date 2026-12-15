import type { StyleValue } from 'vue'

export type ReactionSize = 'small' | 'default' | 'large'

export interface ReactionProps {
	/** 当前是否激活，省略时由组件保存。 */
	modelValue?: boolean
	/** 爱心点赞或星形收藏。 */
	type?: 'like' | 'favorite'
	/** 激活和粒子使用的主题色、预设色或 HEX 色号。 */
	color?: string
	/** 图标与触区的尺寸档。 */
	size?: ReactionSize
	/** 图标字号，单位 px。 */
	iconSize?: number
	/** 保持当前外观并停止交互。 */
	readonly?: boolean
	/** 置灰并停止交互。 */
	disabled?: boolean
	/** 开启按压、激活和取消动画。 */
	animated?: boolean
	/** 激活时散出同形小图标。 */
	burst?: boolean
	/** 用户切换状态时触发轻震。 */
	haptic?: boolean
	/** 作用于图标和文字共同的外壳。 */
	rootClass?: string
	/** 作用于同一外壳的内联样式。 */
	rootStyle?: StyleValue
}

export type ReactionEmit = {
	/** 用户主动切换时更新布尔模型。 */
	(e: 'update:modelValue', value: boolean): void
	/** 一次操作只通知一次，外部更新不触发。 */
	(e: 'change', value: boolean): void
}
