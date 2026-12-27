import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion } from '../../shared/mio/config/types/base'

/** resize-frame 事件的当前占位和最终目标，均为布局像素。 */
export interface MioCollapseFrame {
	height: number
	targetHeight: number
	phase: 'start' | 'update' | 'end' | 'cancel'
}

export interface MioCollapseProps {
	/** 展开至内容高度，默认展开。省略时仅跟随内容尺寸变化。 */
	expanded?: boolean
	/** 收起后保留的高度（px），最多保留全部内容，默认为 0。 */
	collapsedHeight?: number
	/** 已知的内容总高度（px）。传入后跳过量测，撤销后恢复自动量测。 */
	contentHeight?: number
	/** 首次显示时也从收起位置开始播放。 */
	appear?: boolean
	/** 完全收起后释放插槽。保留部分内容时始终挂载。 */
	destroyOnCollapse?: boolean
	/** 单次过渡时长（ms），默认 360，0 表示直接落位。 */
	duration?: number
	/** 弹簧刚度，须为正数，默认 360。 */
	stiffness?: number
	/** 弹簧阻尼，须为非负数，默认 38。 */
	damping?: number
	/** 单位距离的初始速度（每秒），默认 0。 */
	velocity?: number
	/** 仅必要动效时立即落位，系统减少动态效果优先。 */
	motion?: MioMotion
	/** 内容更新后主动重测，供没有尺寸监听的平台使用。 */
	refreshKey?: string | number | boolean
	/** 展开期间更换内容版本，从顶部重新揭示。首次挂载仍由 appear 控制。 */
	revealKey?: string | number
	/** 仅限制 revealKey 换文时的揭示高度（px）。结束后恢复内容全高，0 表示直接显示。 */
	maxRevealHeight?: number
	/** 内容外观层的类名，内距和描边计入自然高度。 */
	rootClass?: string
	/** 与 rootClass 作用于同一内容层，不覆盖外层的裁切高度。 */
	rootStyle?: StyleValue
}

export interface MioCollapseExpose {
	/** 在插槽布局提交后重新测量自然高度。 */
	refresh: () => void
}

/** 展开状态、内容尺寸及插槽生命周期由每个实例决定。 */
export interface CollapseConfig extends Pick<MioGlobalConfig, 'motion'>,
	Pick<MioCollapseProps, 'duration' | 'stiffness' | 'damping' | 'velocity'> {}
