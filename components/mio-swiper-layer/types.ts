import type { StyleValue } from 'vue'

export interface MioSwiperLayerProps {
	/** 绝对定位并铺满最近的定位容器，默认参与普通布局。 */
	fill?: boolean
	/** 平移模式下的主轴总位移倍率，1 与页面同速，0 保持静止并受页边裁切。 */
	factor?: number
	/** 居中和离开一页距离时的缩放，两个数均需大于 0。 */
	scale?: readonly [number, number]
	/** 居中和离开一页距离时的不透明度，取值 0 到 1。 */
	opacity?: readonly [number, number]
	/** 图层可见容器的类名。 */
	rootClass?: string
	/** 设置布局和层级，变换和透明度由 Motion 管理。 */
	rootStyle?: StyleValue
}
