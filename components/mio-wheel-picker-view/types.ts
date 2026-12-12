import type { WheelOption, WheelValue } from '@/components/mio-wheel-picker/types'

export type WheelPickerNode = WheelOption & {
	/** 已知的子选项，空数组表示叶子节点。 */
	children?: WheelPickerNode[]
	/** 异步模式中显式标记叶子节点。 */
	isLeaf?: boolean
}

/** 加载节点的子选项，path 包含当前节点的值。 */
export type WheelPickerLoadChildren = (node: WheelPickerNode, path: WheelValue[]) => Promise<WheelPickerNode[]>
