import type { AvatarConfig } from '@/components/mio-avatar/types'
import type { AvatarGroupConfig } from '@/components/mio-avatar-group/types'
import type { IconConfig } from '@/components/mio-icon/types'
import type { MotionTransitionConfig } from '@/components/mio-motion-transition/types'
import type { CollapseConfig } from '@/components/mio-collapse/types'
import type { SwiperConfig } from '@/components/mio-swiper/types'
import type { TabsConfig } from '@/components/mio-tabs/types'
import type { StepsConfig } from '@/components/mio-steps/types'
import type { ImageCropperConfig } from '@/components/mio-image-cropper/types'
import type { TextConfig } from '@/components/mio-text/types'
import type { CountToConfig } from '@/components/mio-count-to/types'
import type { ProgressConfig } from '@/components/mio-progress/types'
import type { ProgressCircleConfig } from '@/components/mio-progress-circle/types'
import type { CountDownConfig } from '@/components/mio-count-down/types'
import type { EmptyConfig } from '@/components/mio-empty/types'
import type { IllustrationConfig } from '@/components/mio-illustration/types'
import type { LoadingConfig } from '@/components/mio-loading/types'
import type { RefreshScrollConfig } from '@/components/mio-refresh-scroll/types'
import type { TagConfig } from '@/components/mio-tag/types'
import type { BadgeConfig } from '@/components/mio-badge/types'
import type { DividerConfig } from '@/components/mio-divider/types'
import type { SpaceConfig } from '@/components/mio-space/types'
import type { ListConfig } from '@/components/mio-list/types'
import type { ListItemConfig } from '@/components/mio-list-item/types'
import type { SwipeActionConfig } from '@/components/mio-swipe-action/types'
import type { SegmentedConfig } from '@/components/mio-segmented/types'
import type { CardConfig } from '@/components/mio-card/types'
import type { MaskConfig } from '@/components/mio-mask/types'
import type { MenuConfig } from '@/components/mio-menu/types'
import type { SheetConfig } from '@/components/mio-sheet/types'
import type { FloatingPanelConfig } from '@/components/mio-floating-panel/types'
import type { SheetStackConfig } from '@/components/mio-sheet-stack/types'
import type { ModalConfig } from '@/components/mio-modal/types'
import type { PopoverConfig } from '@/components/mio-popover/types'
import type { PopoverTriggerConfig } from '@/components/mio-popover-trigger/types'
import type { ContextMenuConfig } from '@/components/mio-context-menu/types'
import type { TooltipConfig } from '@/components/mio-tooltip/types'
import type { ButtonConfig } from '@/components/mio-button/types'
import type { SwitchConfig } from '@/components/mio-switch/types'
import type { WithPlatform } from './platform'

/** 仅在汇总层引入组件类型，组件自身只依赖公共配置。 */
export interface MioComponentConfig {
	icon?: WithPlatform<IconConfig>
	motionTransition?: WithPlatform<MotionTransitionConfig>
	collapse?: WithPlatform<CollapseConfig>
	swiper?: WithPlatform<SwiperConfig>
	tabs?: WithPlatform<TabsConfig>
	steps?: WithPlatform<StepsConfig>
	imageCropper?: WithPlatform<ImageCropperConfig>
	text?: WithPlatform<TextConfig>
	countTo?: WithPlatform<CountToConfig>
	countDown?: WithPlatform<CountDownConfig>
	progress?: WithPlatform<ProgressConfig>
	progressCircle?: WithPlatform<ProgressCircleConfig>
	badge?: WithPlatform<BadgeConfig>
	loading?: WithPlatform<LoadingConfig>
	empty?: WithPlatform<EmptyConfig>
	illustration?: WithPlatform<IllustrationConfig>
	refreshScroll?: WithPlatform<RefreshScrollConfig>
	tag?: WithPlatform<TagConfig>
	divider?: WithPlatform<DividerConfig>
	space?: WithPlatform<SpaceConfig>
	list?: WithPlatform<ListConfig>
	listItem?: WithPlatform<ListItemConfig>
	swipeAction?: WithPlatform<SwipeActionConfig>
	segmented?: WithPlatform<SegmentedConfig>
	card?: WithPlatform<CardConfig>
	mask?: WithPlatform<MaskConfig>
	menu?: WithPlatform<MenuConfig>
	sheet?: WithPlatform<SheetConfig>
	floatingPanel?: WithPlatform<FloatingPanelConfig>
	sheetStack?: WithPlatform<SheetStackConfig>
	modal?: WithPlatform<ModalConfig>
	popover?: WithPlatform<PopoverConfig>
	popoverTrigger?: WithPlatform<PopoverTriggerConfig>
	contextMenu?: WithPlatform<ContextMenuConfig>
	tooltip?: WithPlatform<TooltipConfig>
	button?: WithPlatform<ButtonConfig>
	switch?: WithPlatform<SwitchConfig>
	avatar?: WithPlatform<AvatarConfig>
	avatarGroup?: WithPlatform<AvatarGroupConfig>
}
