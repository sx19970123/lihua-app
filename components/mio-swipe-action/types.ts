import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion } from '../../shared/mio/config/types/base'

export type SwipeAction = {
	/** 操作名称。指定图标时保留该名称作为回传文案。 */
	text: string
	/** 同一侧内唯一，@action 原样回传操作对象。 */
	event: string
	/** 有图标显示圆钮，省略时显示文字胶囊。 */
	icon?: IconName
	/** 仅对最靠行边缘的操作生效。松手直接执行或进入确认，省略时只展开。 */
	fullSwipe?: 'execute' | 'confirm'
	/** 保留按钮位置，同时禁止点按与全滑。 */
	disabled?: boolean
	/** danger 使用危险色，默认使用主色。 */
	type?: string
	/** 语义色、预设色、十六进制或渐变，优先于 type。 */
	color?: string
	/** 点按时先显示确认按钮。全滑行为由 fullSwipe 单独决定。 */
	confirm?: boolean
	/** 点按和全滑进入确认时共用的文案。 */
	confirmText?: string
	/** left 在右滑时露出，缺省为 right。每侧按数组顺序从左向右显示。 */
	side?: string
	/** 业务数据，仅原样回传。 */
	data?: unknown
}

export interface MioSwipeActionProps {
	/** 左右操作，分别按 event 标识。 */
	actions: SwipeAction[]
	/** 禁止手势、打开和操作按钮。 */
	disabled?: boolean
	/** 行底分隔线，默认开启。普通 List 统一绘制并自动省略末行底线。 */
	divider?: boolean
	/** 冻结当前操作并显示加载提示，解除后收起。 */
	loading?: boolean
	/** 必要动效保留跟手和全滑提示，省去回弹与退场动画。 */
	motion?: MioMotion
	/** 首次越过全滑触发距离时轻震一次。 */
	haptic?: boolean
	/** 包住内容和两侧操作区的整行外壳。 */
	rootClass?: string
	/** 与 rootClass 作用于同一层。 */
	rootStyle?: StyleValue
}

export interface SwipeActionConfig extends Pick<MioGlobalConfig, 'disabled' | 'motion' | 'haptic'>,
	Pick<MioSwipeActionProps, 'divider'> {}

export type SwipeActionHandle = {
	/** 展开指定一侧，默认右侧。 */
	open: (side?: 'left' | 'right') => void
	/** 收起本行。 */
	close: () => void
	/** 播放移除动画，完成后由调用方删除行数据。 */
	remove: () => Promise<void>
}
