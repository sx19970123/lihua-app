// tsc -p scripts/mio-tests/tsconfig.config-types.json
import type { MioStepsProps, StepsSlotProps, StepsClickEvent } from '@/components/mio-steps/types'
import type { MioConfig } from '@/shared/mio/config/types/index'
import type { MioMaskProps } from '@/components/mio-mask/types'
import type { MioPopoverProps, MioPopoverExpose } from '@/components/mio-popover/types'
import type { MioPopoverTriggerProps } from '@/components/mio-popover-trigger/types'
import type { MioButtonMenuProps } from '@/components/mio-button-menu/types'
import type { TooltipProps } from '@/components/mio-tooltip/types'
import type { MioMenuProps } from '@/components/mio-menu/types'
import type { MioDividerProps } from '@/components/mio-divider/types'
import type { MioCardProps } from '@/components/mio-card/types'
import type { MioSwipeActionProps, SwipeAction, SwipeActionHandle } from '@/components/mio-swipe-action/types'
import type { MioMotionTransitionProps } from '@/components/mio-motion-transition/types'
import type { MioCollapseProps, MioCollapseExpose, MioCollapseFrame } from '@/components/mio-collapse/types'
import type { MioSwiperProps, MioSwiperExpose, MioSwiperIndicatorSlot } from '@/components/mio-swiper/types'
import type { MioTabsProps, MioTabsExpose } from '@/components/mio-tabs/types'
import type { MioSwiperLayerProps } from '@/components/mio-swiper-layer/types'
import type { ImageCropperProps } from '@/components/mio-image-cropper/types'
import type { MioTagProps } from '@/components/mio-tag/types'
import type { MioTagGroupProps } from '@/components/mio-tag-group/types'
import type { EmptyProps } from '@/components/mio-empty/types'
import type { MioIllustrationProps, MioIllustrationExpose } from '@/components/mio-illustration/types'
import type { MioLoadingProps } from '@/components/mio-loading/types'
import type { MioRefreshScrollProps } from '@/components/mio-refresh-scroll/types'
import type { MioListProps, MioListExpose, MioListItemSlot } from '@/components/mio-list/types'
import type { MioListItemProps } from '@/components/mio-list-item/types'
import type { MioBadgeProps } from '@/components/mio-badge/types'
import type { MioProgressCircleProps, MioProgressCircleSlotProps } from '@/components/mio-progress-circle/types'
import type { MioProgressProps, MioProgressSlotProps } from '@/components/mio-progress/types'
import type { MioCountToProps } from '@/components/mio-count-to/types'
import type { MioSpaceProps } from '@/components/mio-space/types'
import type { ButtonProps } from '@/components/mio-button/types'
import type { SwitchProps } from '@/components/mio-switch/types'
import type { AvatarProps } from '@/components/mio-avatar/types'
import type { AvatarGroupProps } from '@/components/mio-avatar-group/types'

// 独立编译时只补足类型依赖用到的宿主 API，不替换组件和配置类型。
declare global {
	const process: { env: { NODE_ENV?: string } }
	interface UniElement {
		getBoundingClientRectAsync(): Promise<{ left: number, top: number, width: number, height: number }>
	}
	class UniResizeObserver {
		constructor(callback: () => void)
		observe(element: UniElement): void
		disconnect(): void
	}
	const uni: { getDeviceInfo(): { osVersion?: string } }
}

declare function check(config: MioConfig): void

const steps: MioStepsProps = { items: [{ value: 0 }, { value: '0', avatar: 'a.png' }], current: null, direction: 'vertical' }
const stepSlot: StepsSlotProps = { index: 0, value: 0, item: {}, status: 'finish', isCurrent: true, disabled: false }
const stepClick: StepsClickEvent = stepSlot
check({ steps: { variant: 'dot', size: 'small', platform: { web: { motion: 'essential' } } } })
// @ts-expect-error 当前值不允许继承
check({ steps: { current: 1 } })
// @ts-expect-error 点击授权只允许实例设置
check({ steps: { clickable: true } })
// @ts-expect-error 不存在进度百分比模式
check({ steps: { variant: 'progress' } })

const tip: TooltipProps = { animated: false, motion: 'full', frameRate: 'system', trigger: 'manual', visible: true }
check({ tooltip: { offset: 0, arrow: false, color: '', maxWidth: 200, placement: 'bottom', disabled: false,
	motion: 'essential', platform: { 'app-ios': { frameRate: 'maximum' }, mp: { arrow: true } } } })
// @ts-expect-error 只接受四个方向
check({ tooltip: { placement: 'auto' } })
// @ts-expect-error 宽度只接收像素数值
check({ tooltip: { maxWidth: '80%' } })
// @ts-expect-error 显隐状态属于实例
check({ tooltip: { visible: tip.visible } })
// @ts-expect-error 触发方式由锚点决定
check({ tooltip: { trigger: tip.trigger } })
// @ts-expect-error 停留时间由调用方控制
check({ tooltip: { duration: 300 } })
// @ts-expect-error 平台设置也不能注入文案
check({ tooltip: { platform: { web: { content: '内容' } } } })

const popover: MioPopoverProps = { contentWidth: 0, motion: 'full', anchorBlock: true, elastic: false, duration: 0 }
declare const panel: MioPopoverExpose
panel.refresh()
check({ popover: { motion: 'essential', contentWidth: 232, elastic: true, duration: 250,
	platform: { 'mp-weixin': { contentWidth: 0, elastic: false, duration: 0 } } } })
// @ts-expect-error 入场时长使用毫秒数
check({ popover: { duration: '250ms' } })
// @ts-expect-error 回弹只提供开关
check({ popover: { elastic: 1 } })
// @ts-expect-error 锚点宽度由实例布局决定
check({ popover: { anchorBlock: true } })
// @ts-expect-error 控制器只绑定一个宿主
check({ popover: { controller: popover.controller } })
// @ts-expect-error 玻璃表面由实例选择
check({ popover: { platform: { 'app-ios': { glass: { enabled: true } } } } })
// @ts-expect-error 宽度使用逻辑像素
check({ popover: { contentWidth: '80%' } })

declare const card: MioPopoverTriggerProps
check({ popoverTrigger: { disabled: false, haptic: true, motion: 'full', platform: { web: { haptic: false, holdDuration: 500 } } } })
// @ts-expect-error 长按时长使用毫秒数
check({ popoverTrigger: { holdDuration: '500ms' } })
// @ts-expect-error 每个触发器独立传入当前项
check({ popoverTrigger: { value: card.value } })
// @ts-expect-error 控制器只在页面内共享
check({ popoverTrigger: { platform: { 'app-ios': { popover: card.popover } } } })
// @ts-expect-error 裁剪和圆角由实例决定
check({ popoverTrigger: { rootStyle: {} } })
// @ts-expect-error 轻震只提供开关
check({ popoverTrigger: { haptic: 'light' } })

check({ contextMenu: { contentWidth: 250, platform: { web: { contentWidth: 0 } } } })
// @ts-expect-error 宽度使用逻辑像素
check({ contextMenu: { contentWidth: '250px' } })
// @ts-expect-error 控制器只在页面内共享
check({ contextMenu: { controller: card.popover } })
// @ts-expect-error 卡片选项由调用方提供
check({ contextMenu: { menuOptions: [] } })
// @ts-expect-error 玻璃表面由实例选择
check({ contextMenu: { platform: { 'app-ios': { glass: { enabled: true } } } } })

const buttonMenu: MioButtonMenuProps = {
	text: '片单', size: 'medium', disabled: false, round: false, loading: true, useNative: true,
	menuOptions: [{ key: 'shared', label: '共享片单', children: [{ key: 'wait', loading: true }] }]
}
// @ts-expect-error 按钮菜单沿用 button 配置，不单独登记偏好
check({ buttonMenu: { size: 'large' } })
// @ts-expect-error 选项由实例提供
check({ button: { menuOptions: buttonMenu.menuOptions } })
// @ts-expect-error 菜单触发按钮不提交表单
buttonMenu.formType = 'submit'

check({ menu: { motion: 'essential', platform: { web: { motion: 'full' } } } })
const menu: MioMenuProps = { options: [], motion: 'full', reveal: { duration: 360, stiffness: 360, damping: 38, velocity: 1 } }
menu.reveal = { stiffness: 200 }
menu.reveal = { damping: 32 }
menu.reveal = { velocity: 0 }
// @ts-expect-error 菜单揭示不再接受嵌套的 ease
menu.reveal = { ease: { stiffness: 200, damping: 24 } }
// @ts-expect-error 阻尼只接受数值
menu.reveal = { damping: '32' }
// @ts-expect-error 揭示时长和弹簧参数属于当前实例
check({ menu: { reveal: { duration: 0 } } })
// @ts-expect-error 加载状态和数据不能从平台配置继承
check({ menu: { platform: { web: { options: [] } } } })

const disclosure: MioCollapseProps = { expanded: true, collapsedHeight: 12, appear: true, contentHeight: 200, destroyOnCollapse: true }
const slides: MioSwiperProps = { count: 4, resetKey: 0, fullscreen: true, circular: true, effect: 'wipe', motion: 'full' }
const calendar: MioSwiperProps = { min: -12, max: 12, height: 144, modelValue: 0, duration: 0 }
const monthSwiper: MioSwiperProps = {
	min: 1, max: 12, indicator: 'line', indicatorPosition: 'left', pageGap: 12, indicatorDraggable: true, bounce: false, haptic: false
}
const layer: MioSwiperLayerProps = { fill: true, factor: .35, scale: [1, 1.08], opacity: [1, 0] }
declare const pager: MioSwiperExpose
const locate: MioSwiperIndicatorSlot['goTo'] = pager.goTo
check({ swiper: { motion: 'full', bounce: false, indicatorDraggable: true, platform: { 'app-ios': { frameRate: 'maximum', haptic: true } } } })
// @ts-expect-error 单次时长由实例控制
check({ swiper: { duration: 0 } })
// @ts-expect-error 页间距是布局参数
check({ swiper: { pageGap: 12 } })
// @ts-expect-error 位置由实例决定
check({ swiper: { indicatorPosition: 'top' } })
// @ts-expect-error 当前实例的页序由调用方维护
check({ swiper: { resetKey: 'channels' } })
// @ts-expect-error 平台配置同样不允许改变循环和页码
check({ swiper: { platform: { app: { circular: true } } } })

const titles: MioTabsProps = { options: [{ value: 'a', label: '标题' }], modelValue: 'a', indicatorWidth: 0, centered: true }
const measureTitles: MioTabsExpose = { refresh() {} }
check({ tabs: { motion: 'full', disabled: false, variant: 'pill', activeColor: '#986244', edgeFade: 'blur',
	platform: { mp: { motion: 'essential', edgeFade: false }, web: { variant: 'text' } } } })
// @ts-expect-error 渐隐仅支持开关和渐进模糊
check({ tabs: { edgeFade: 'fade' } })
// @ts-expect-error 布局与指示器尺寸由实例决定
check({ tabs: { platform: { app: { indicatorWidth: 0 } } } })
// @ts-expect-error 整行居中取决于页面布局
check({ tabs: { centered: true } })
// @ts-expect-error 选项不能由配置代填
check({ tabs: { options: [] } })
// @ts-expect-error 玻璃效果由实例决定
check({ tabs: { glass: { enabled: true } } })
// @ts-expect-error 联动进度只属于当前实例
check({ tabs: { progress: 0 } })
// @ts-expect-error 指示器的数值轨道不申请刷新率
check({ tabs: { frameRate: 'maximum' } })

const crop: ImageCropperProps = { src: 'avatar.jpg', enterAnimation: false, outputSize: 0, motion: 'full', frameRate: 'system' }
check({ imageCropper: { motion: 'essential', platform: { 'app-ios': { frameRate: 'maximum' } } } })
// @ts-expect-error 图片、取景和导出由本次裁剪决定
check({ imageCropper: { outputSize: 512 } })
// @ts-expect-error 相册返回时才跳过入场
check({ imageCropper: { platform: { app: { enterAnimation: false } } } })
const measureDisclosure: MioCollapseExpose = { refresh() {} }
disclosure.revealKey = 0
disclosure.revealKey = 'results'
disclosure.maxRevealHeight = 238.5
// @ts-expect-error 可见高度只接受数字像素
disclosure.maxRevealHeight = '238px'
const frame: MioCollapseFrame = { height: 52, targetHeight: 156, phase: 'start' }
// @ts-expect-error 完成与中断是两个不同的阶段
frame.phase = 'finish'
// @ts-expect-error 版本号仅属于当前实例
check({ collapse: { revealKey: 2 } })
// @ts-expect-error 揭示上限由实例所在滚动区决定
check({ collapse: { maxRevealHeight: 238 } })
disclosure.stiffness = 360
disclosure.damping = 0
disclosure.velocity = -1
// @ts-expect-error 折叠容器不再接受嵌套的弹簧参数
disclosure.ease = { stiffness: 360, damping: 38 }
check({ collapse: { duration: 0, motion: 'essential', stiffness: 225, platform: { web: { damping: 30, velocity: 0 } } } })
// @ts-expect-error 通用曲线不属于折叠容器配置
check({ collapse: { ease: 'linear' } })
// @ts-expect-error 折叠内容的实例状态不可继承
check({ collapse: { expanded: false } })
// @ts-expect-error 内容高度取决于具体布局
check({ collapse: { platform: { mp: { contentHeight: 72 } } } })
const transition: MioMotionTransitionProps = { name: 'fade', enter: false, motion: 'full', frameRate: 'system' }
check({ motionTransition: { motion: 'essential', platform: { app: { frameRate: 'maximum' } } } })
// @ts-expect-error 预设由本次挂载决定
check({ motionTransition: { name: 'modal' } })
// @ts-expect-error 显示状态不参与继承
check({ motionTransition: { platform: { web: { show: true } } } })
// @ts-expect-error 脚本曲线不能用作插槽过渡
const curve: MioMotionTransitionProps = { name: 'move' }

check({})
check({
	sheet: { motion: 'essential', inset: 0, radius: 20, platform: { 'app-ios': { radius: 28 } } },
	floatingPanel: { motion: 'full', platform: { mp: { motion: 'essential' } } },
	sheetStack: { edgeOffset: 0, platform: { web: { edgeOffset: 16 } } }
})
// @ts-expect-error 模式会影响多档抽屉，保留为实例属性
check({ sheet: { mode: 'card' } })
// @ts-expect-error 全局偏好不改变关闭策略
check({ sheet: { closable: false } })
// @ts-expect-error 平台设置也不开放玻璃选项
check({ sheet: { platform: { 'app-ios': { glass: { enabled: true } } } } })
// @ts-expect-error 档位由实例管理
check({ floatingPanel: { anchors: [0, 0.5] } })
// @ts-expect-error 露出量由实例管理
check({ floatingPanel: { peekHeight: 0 } })
// @ts-expect-error 全局设置不改变背景交互
check({ floatingPanel: { overlay: true } })
// @ts-expect-error 层间距只接受像素数值
check({ sheetStack: { edgeOffset: '12px' } })

const mask: MioMaskProps = {
	visible: true, transparent: false, keepOn: true, contained: true, duration: 0, easing: 'ease-out', coverTabBar: false, motion: 'full'
}
check({ mask: { motion: 'essential', platform: { 'app-ios': { motion: 'full' } } } })
// @ts-expect-error 显隐状态属于实例
check({ mask: { visible: true } })
// @ts-expect-error 零进度拦截不能继承
check({ mask: { keepOn: true } })
// @ts-expect-error 透明模式由宿主决定
check({ mask: { platform: { web: { transparent: true } } } })
// @ts-expect-error 局部布局不能继承
check({ mask: { contained: true } })
// @ts-expect-error 时长来自实例或关联面板
check({ mask: { duration: 0 } })
// @ts-expect-error 动效强度只有 full 和 essential 两档
check({ mask: { motion: 'none' } })
check({ modal: { buttonLayout: 'auto', reverseButtons: true, platform: { 'mp-weixin': { confirmVariant: 'danger' } } } })
// @ts-expect-error 加载状态只由实例控制
check({ modal: { confirmLoading: true } })
// @ts-expect-error 关闭策略不跟随平台配置
check({ modal: { platform: { web: { closeOnOverlay: true } } } })
// @ts-expect-error 确认回调不进入外观配置
check({ modal: { onConfirm: () => false } })
// @ts-expect-error 排布只接受 auto、horizontal 或 vertical
check({ modal: { buttonLayout: 'grid' } })
const empty: EmptyProps = { text: '', icon: '', description: '没有匹配项', size: 'default' }
const movie: MioIllustrationProps = { src: '/static/done.svg', size: 'large', autoplay: false, speed: 2, loop: true }
declare const controller: MioIllustrationExpose
controller.seek(controller.duration / 2)
// @ts-expect-error 当前时间只读，使用 seek 定位
controller.currentTime = 0
check({ illustration: { size: 'medium', platform: { app: { motion: 'essential', size: 'small' } } } })
// @ts-expect-error 固定宽高由 root-style 指定，size 只接受三个公共档位
check({ illustration: { size: 180 } })
// @ts-expect-error 播放倍速由实例提供
check({ illustration: { speed: 2 } })
// @ts-expect-error 播放素材不能放进全局偏好
check({ illustration: { src: '/static/sample.svg' } })
check({ empty: { size: 'medium', platform: { app: { size: 'small' }, web: { size: 'large' } } } })
// @ts-expect-error 旧值只用于兼容实例
check({ empty: { size: 'default' } })
// @ts-expect-error 空状态文案由调用方决定
check({ empty: { text: '暂无数据' } })
// @ts-expect-error 图形由实例决定
check({ empty: { image: '/empty.png' } })
// @ts-expect-error 静态组件不读取动效配置
check({ empty: { motion: 'full' } })
const spinner: MioLoadingProps = { size: 20, primary: true, paused: false, color: '' }
check({ loading: { color: '', platform: { 'app-ios': { color: '#9061dc' } } } })
// @ts-expect-error 暂停由调用方控制
check({ loading: { paused: true } })
// @ts-expect-error 图标边长不参与公共尺寸继承
check({ loading: { size: 24 } })
// @ts-expect-error 主色开关属于实例
check({ loading: { primary: true } })
const list: MioRefreshScrollProps = { refresh: async () => {}, haptic: false, motion: 'essential', scrollTop: 0 }
check({ refreshScroll: { motion: 'full', haptic: false, platform: { web: { showScrollbar: false } } } })
// @ts-expect-error 下拉阈值由实例决定
check({ refreshScroll: { refreshThreshold: 40 } })
// @ts-expect-error 滚动定位由调用方控制
check({ refreshScroll: { scrollTop: 0 } })
// @ts-expect-error 请求由具体列表提供
check({ refreshScroll: { loadMore: async () => {} } })

const previewCard: MioCardProps = {
	headerLayout: 'vertical', title: '标题', extra: '说明', footer: '页脚', hover: true, disabled: false,
	selectable: true, selected: false, overflowVisible: false, glass: { enabled: true }
}
check({ card: { hover: false, bodyPadding: 0, radius: 0, divider: false, overflowVisible: true,
	platform: { 'app-android': { motion: 'essential' } } } })
// @ts-expect-error 不从全局配置注入卡片文案
check({ card: { title: '标题' } })
// @ts-expect-error 选中状态归调用方
check({ card: { selected: true } })
// @ts-expect-error 可选模式归调用方
check({ card: { selectable: false } })
// @ts-expect-error 玻璃属于实例
check({ card: { platform: { 'app-ios': { glass: { enabled: true } } } } })
// @ts-expect-error 标题方向受实例内容影响
check({ card: { headerLayout: 'vertical' } })
// @ts-expect-error 独立禁用只影响整卡点击
check({ card: { disabled: true } })
// @ts-expect-error 不开放任意根样式
check({ card: { rootStyle: 'padding:0px' } })
// @ts-expect-error 统一使用数字像素内距
check({ card: { bodyPadding: '0px' } })
type Album = { id: number, name: string }
const albums: MioListProps<Album> = {
	items: [{ id: 0, name: '周末' }] as const, virtual: true, itemKey: item => item.id,
	itemType: (_, index) => index % 2, sourceKey: 0, refresh: async () => {}, loadMore: async () => {}
}
declare const albumsView: MioListExpose
const accepted: boolean = albumsView.scrollToKey(0) && albumsView.scrollToIndex(2)
declare const album: MioListItemSlot<Album>
const albumRow: MioListItemProps = {
	title: album.item.name, value: album.index, align: 'top', layout: 'vertical', arrowDirection: 'up', required: true
}
check({ list: { variant: 'transparent', overflowVisible: false, platform: { web: { overflowVisible: true } } }, listItem: { dividerInset: 0, platform: { web: { hover: false } } } })
// @ts-expect-error 动态高度由内容决定
const fixedList: MioListProps<Album> = { itemHeight: 52 }
// @ts-expect-error 虚拟滚动不能配置为所有列表的默认行为
check({ list: { virtual: true } })
// @ts-expect-error 箭头与必填标记由每行决定
check({ listItem: { arrow: true, required: true } })
// @ts-expect-error 方向取值受限
const invalidArrow: MioListItemProps = { arrowDirection: 'center' }
const amount: MioCountToProps = { value: 1234, mode: 'roll', prefix: '¥', suffix: '元', decimalSeparator: '.', trimTrailingZeros: true }
check({ countTo: {
	direction: 'auto', tabularDigits: true, separator: ',', decimalSeparator: '.', trimTrailingZeros: false,
	motion: 'full', platform: { app: { frameRate: 'maximum' }, mp: { direction: 'up' } }
} })
// @ts-expect-error 数字、前后缀及模式由实例给出
check({ countTo: { prefix: '+' } })
// @ts-expect-error 只接收三种滚动方向
check({ countTo: { direction: 'left' } })
// @ts-expect-error 动画时长由组件管理
const timed: MioCountToProps = { value: 4, duration: 180 }
// @ts-expect-error 数值始终由组件按位排版
const formatted: MioCountToProps = { value: 4, formatter: String }
// @ts-expect-error 不开放单位换算
const abbreviated: MioCountToProps = { value: 4, notation: 'compact' }
const circle: MioProgressCircleProps = {
	min: -1, max: 1, value: 0, motion: 'full', valueFormatter: (percent, phase, { value }) => phase + value + percent
}
const legacyCircle: MioProgressCircleProps = { percent: 20, valueFormatter: (n, phase) => phase + n }
const readCircle = ({ value, min, max, percent, phase, color }: MioProgressCircleSlotProps) =>
	[value, min, max, percent, phase, color]
check({ progressCircle: { color: 'purple', showValue: false, platform: { mp: { variant: 'sector', motion: 'essential' } } } })
// @ts-expect-error 圆形外径只对实例有效
check({ progressCircle: { size: 48 } })
// @ts-expect-error 范围不进入默认配置
check({ progressCircle: { min: 0 } })
// @ts-expect-error 上传遮罩和图片绑定
check({ progressCircle: { mask: true } })
// @ts-expect-error 阶段由调用方决定
check({ progressCircle: { platform: { web: { phase: 'failed' } } } })
// @ts-expect-error 只支持圆环和扇形
check({ progressCircle: { variant: 'bar' } })
const progress: MioProgressProps = {
	min: -10, max: 190, value: 57, phase: 'paused', size: 'medium',
	valueFormatter: ({ value, max, min, phase, percent }) => [value, max, min, phase, percent].join(' ')
}
const readProgress = ({ value, min, max, percent, text, expanded, color, phase }: MioProgressSlotProps) =>
	({ value, min, max, percent, text, expanded, color, phase })
check({ progress: { size: 'large', thick: false, color: 'primary', trackColor: '#ffffff',
	showValue: true, pressable: false, pulse: true, motion: 'full',
	platform: { 'mp-weixin': { motion: 'essential', thick: true } } } })
// @ts-expect-error 旧签名不能混用于新的范围格式化
const oldProgress: MioProgressProps = { valueFormatter: (value: number, phase: string) => phase + value }
// @ts-expect-error 任务进度仅属于实例
check({ progress: { value: 30 } })
// @ts-expect-error 上下限由任务决定
check({ progress: { max: 70 } })
// @ts-expect-error 轨道像素厚度留在实例
check({ progress: { trackSize: 4 } })
// @ts-expect-error 阶段不能从平台配置继承
check({ progress: { platform: { web: { phase: 'completed' } } } })
// @ts-expect-error 仅完整与基础两种效果
check({ progress: { motion: 'none' } })
// @ts-expect-error 不提供条纹
check({ progress: { striped: true } })
// @ts-expect-error 状态图标由读数插槽提供
check({ progress: { showIcon: true } })
// @ts-expect-error 实例同样只接收读数插槽
const iconProgress: MioProgressProps = { showIcon: true }
check({ countDown: { motion: 'essential', tabularDigits: true, platform: { web: { tabularDigits: false } } } })
// @ts-expect-error 时长由调用方定义
check({ countDown: { time: 60000 } })
// @ts-expect-error 截止时间由调用方定义
check({ countDown: { deadline: 0 } })
// @ts-expect-error 是否自动启动只由实例决定
check({ countDown: { autoStart: false } })
// @ts-expect-error 实例可以关闭滚动，继承的动效偏好使用 motion
check({ countDown: { animated: false } })
const tag: MioTagProps = { show: true, showCheck: true, wrap: true, disabled: false, readonly: true, size: 'medium' }
check({ tag: { round: false, color: '', variant: 'outlined', opticalAlignment: false, platform: { app: { motion: 'essential' } } } })
// @ts-expect-error 选中值和关闭能力由实例控制
check({ tag: { checked: false } })
// @ts-expect-error 不允许全局开启关闭按钮
check({ tag: { closable: true } })
// @ts-expect-error 中档已统一为 medium
const legacyTag: MioTagProps = { size: 'default' }
const tagGroup: MioTagGroupProps = {
	options: [{ label: '可选', value: 0, wrap: true, icon: 'star', color: '', round: false }, { label: '只读', value: '', readonly: true }],
	multiple: true, modelValue: [0, ''], min: 0, max: 2, disabled: false, readonly: false, showCheck: true,
	size: 'medium', variant: 'outlined', round: true, gap: ['md', 0], justify: 'evenly', glass: { enabled: true }
}
// @ts-expect-error 标签组复用 tag 和 space 配置
check({ tagGroup: { size: 'large' } })
// @ts-expect-error 组内自动换行，正文换行由选项决定
const groupWrap: MioTagGroupProps = { options: [], wrap: true }
// @ts-expect-error 选中状态由组的 modelValue 决定
const checkedOption: MioTagGroupProps = { options: [{ label: '手动', value: 'x', checked: true }] }
const badge: MioBadgeProps = { value: '03', position: 'bottom-left', offset: [-1, 3], color: 'success' }
check({ badge: { max: 0, showZero: false, bordered: true, motion: 'essential', platform: { app: { frameRate: 'maximum' } } } })
// @ts-expect-error 消息数由实例决定
check({ badge: { value: 2 } })
// @ts-expect-error 锚点与偏移仅在当前实例设置
check({ badge: { position: 'top-left' } })
// @ts-expect-error 偏移必须给出水平和垂直两个值
const halfOffset: MioBadgeProps = { offset: [0] }
// @ts-expect-error 动画时长由组件管理
const timedBadge: MioBadgeProps = { duration: 200 }
const pair = ['sm', 0] as const
const space: MioSpaceProps = { wrap: true, gap: pair, justify: 'evenly', inline: true }
check({ space: { gap: pair, platform: { mp: { gap: 'none' }, app: { gap: 0 } } } })
// @ts-expect-error 仅允许预设或像素数
check({ space: { gap: '12px' } })
// @ts-expect-error 双轴间距须同时指定水平和垂直值
check({ space: { gap: [10] } })
// @ts-expect-error 换行由各个 Space 实例决定
check({ space: { wrap: true } })
// @ts-expect-error 间距是 Space 的专属字段
check({ gap: 8 })
const divider: MioDividerProps = { text: '未读消息', overflow: 'marquee', position: 'left' }
check({ divider: { type: 'dotted', hairline: false, platform: { mp: { type: 'solid' } } } })
// @ts-expect-error 线型限定为实线、虚线和点线
check({ divider: { type: 'double' } })
// @ts-expect-error 文字和位置由实例决定
check({ divider: { text: '未读消息' } })
// @ts-expect-error 溢出策略不参与配置继承
check({ divider: { overflow: 'marquee' } })
// @ts-expect-error 方向只在单个实例上指定
check({ divider: { vertical: true } })
// @ts-expect-error 溢出策略与 Text 保持一致
const invalidDivider: MioDividerProps = { overflow: 'scroll' }
check({ text: { motion: 'essential', platform: { 'app-ios': { frameRate: 'maximum' } } } })
// @ts-expect-error 播放状态由单个实例维护
check({ text: { active: true } })
// @ts-expect-error 效果由单个实例选定
check({ text: { effect: 'shimmer' } })
// @ts-expect-error 文案过渡只在实例上开启
check({ text: { transition: 'reveal' } })
check({
	size: 'medium', round: true, disabled: false, readonly: true, motion: 'full', frameRate: 'maximum', haptic: false,
	theme: { primary: '#6366f1', success: '#16a34a', warning: '#d97706', danger: '#dc2626' },
	platform: {
		app: { size: 'large' },
		'app-ios': { haptic: true },
		'app-android': { frameRate: 'system' },
		'app-harmony': { disabled: true },
		web: { readonly: false, round: false },
		mp: { motion: 'essential', theme: { primary: '#07c160' } },
		'mp-weixin': { size: 'small' }
	},
	button: {
		size: 'medium', round: true, disabled: false, opticalAlignment: false,
		platform: { mp: { round: false, size: 'medium', color: 'primary' } }
	},
	switch: {
		size: 'small', round: false, disabled: false, motion: 'full', haptic: true, frameRate: 'system',
		elastic: false, checkedColor: 'success', uncheckedColor: '', thumbColor: '#fff',
		platform: { web: { maxStretch: 0, readonly: false } }
	},
	avatar: {
		size: 'large', motion: 'essential', color: '#fff', background: 'primary',
		platform: { app: { shape: 'rounded', radius: 0, borderColor: '#000', borderWidth: 0 } }
	},
	avatarGroup: {
		size: 'medium', motion: 'full', gap: -8, stackOrder: 'left',
		avatarProps: { shape: 'circle', radius: 0, borderColor: '#fff', borderWidth: 2 },
		platform: { 'mp-weixin': { gap: 0, avatarProps: { borderWidth: 0 } } }
	}
})
check({ size: undefined, theme: { danger: undefined }, button: { round: undefined } })

// @ts-expect-error 旧尺寸仅在运行时容错
check({ size: 'default' })
// @ts-expect-error 未知尺寸
check({ button: { size: 'sahdkhasjk' } })
// @ts-expect-error 非法动效强度
check({ motion: 'reduced' })
// @ts-expect-error 刷新率只接受 Motion 策略
check({ frameRate: 120 })
// @ts-expect-error 只读开关为布尔值
check({ readonly: 'false' })
// @ts-expect-error 胶囊偏好为布尔值
check({ round: 'circle' })
// @ts-expect-error 明暗模式由宿主管理
check({ theme: { mode: 'dark' } })
// @ts-expect-error 语义色为字符串
check({ platform: { web: { theme: { primary: 123 } } } })
// @ts-expect-error 未支持的平台
check({ platform: { ios: {} } })
// @ts-expect-error 公共平台配置不能包含组件
check({ platform: { mp: { size: 'small', button: { round: true } } } })
// @ts-expect-error 公共平台配置不能递归嵌套
check({ platform: { app: { platform: { web: {} } } } })
// @ts-expect-error 组件平台配置不能递归嵌套
check({ switch: { platform: { mp: { platform: {} } } } })
// @ts-expect-error Button 未选择只读能力
check({ button: { readonly: true } })
// @ts-expect-error Button 不消费动效强度
check({ button: { motion: 'essential' } })
// @ts-expect-error Button 的平台覆盖同样不接受动效强度
check({ button: { platform: { web: { motion: 'full' } } } })
// @ts-expect-error Switch 不能使用 Button 专属字段
check({ switch: { platform: { web: { opticalAlignment: true } } } })
// @ts-expect-error 组件不能单独声明整套主题
check({ button: { theme: { primary: 'red' } } })
// @ts-expect-error 倒计时状态不继承
check({ button: { countdown: { deadline: 123 } } })
// @ts-expect-error 不允许确认回调
check({ switch: { beforeChange: () => true } })
// @ts-expect-error 原生开关不进入公共配置
check({ switch: { useNative: true } })
// @ts-expect-error 玻璃参数不进入公共配置
check({ button: { glass: { enabled: true } } })
// @ts-expect-error 头像保留独立轮廓
check({ avatar: { round: true } })
// @ts-expect-error 头像图片地址属于实例
check({ avatar: { src: 'avatar.jpg' } })
check({ avatar: { size: 'xl', platform: { web: { size: 48 } } }, avatarGroup: { size: 52, platform: { app: { size: 'xl' } } } })
// @ts-expect-error 公共尺寸不接受扩展档
check({ size: 'xl' })
// @ts-expect-error 公共平台尺寸不接受像素
check({ platform: { app: { size: 52 } } })
// @ts-expect-error Switch 只支持公共尺寸
check({ switch: { size: 'xl' } })
// @ts-expect-error 旧头像尺寸只在运行时兜底
check({ avatar: { size: 'default' } })
// @ts-expect-error 组内子项尺寸由组统一决定
check({ avatarGroup: { avatarProps: { size: 'small' } } })
// @ts-expect-error 组内成员数据不进入配置
check({ avatarGroup: { items: [] } })
// @ts-expect-error 配置键使用已登记的 contextMenu
check({ 'context-menu': {} })

// Button 的尺寸中档与配置一致，type 仍允许 default。
const button = { size: 'medium', type: 'default', round: false } satisfies ButtonProps
// @ts-expect-error 旧尺寸名仅在运行时回退
const legacyButton = { size: 'default' } satisfies ButtonProps
const toggle = { size: 'medium', thumbShape: 'capsule', beforeChange: () => true } satisfies SwitchProps
// @ts-expect-error 旧尺寸只在运行时兜底
const legacySwitch = { size: 'default' } satisfies SwitchProps
const avatar = { size: 'xl' } satisfies AvatarProps
const group = { size: 48, avatarProps: { borderWidth: 0 } } satisfies AvatarGroupProps
// @ts-expect-error 不向 Props 添加配置专用字段
const direct = { motion: 'full' } satisfies ButtonProps
// @ts-expect-error 平台覆盖仅用于配置
const directSwitch = { platform: { web: { size: 'small' } } } satisfies SwitchProps

const swipe: MioSwipeActionProps = {
	actions: [{ event: 'later', text: '延后' },
		{ event: 'delete', text: '删除', icon: 'trash', disabled: false, confirm: true, fullSwipe: 'execute' }],
	motion: 'full', haptic: false, loading: true
}
declare const swipeHandle: SwipeActionHandle
swipeHandle.open('left')
swipeHandle.close()
const removed: Promise<void> = swipeHandle.remove()
check({ swipeAction: { disabled: false, divider: false, haptic: true, platform: { mp: { motion: 'essential' } } } })
// @ts-expect-error 加载状态不能全局继承
check({ swipeAction: { loading: true } })
// @ts-expect-error 业务操作只能配置在实例上
check({ swipeAction: { actions: swipe.actions } })
// @ts-expect-error 全滑只由具体操作显式启用
check({ swipeAction: { fullSwipe: 'execute' } })
// @ts-expect-error 全滑需要指定执行或确认
const automatic: SwipeAction = { event: 'remove', text: '删除', fullSwipe: true }
// @ts-expect-error 图标模式仍需保留操作名称
const unnamed: SwipeAction = { event: 'remove', icon: 'trash', fullSwipe: 'confirm' }

check({ segmented: { size: 'medium', round: false, hover: false, disabled: true, motion: 'full',
	haptic: true, platform: { 'app-ios': { elastic: false }, mp: { motion: 'essential' } } } })
// @ts-expect-error 分段器的选项由实例提供
check({ segmented: { options: ['A', 'B'] } })
// @ts-expect-error 绑定值不能继承
check({ segmented: { modelValue: 'A' } })
// @ts-expect-error 布局不从上层继承
check({ segmented: { block: false } })
// @ts-expect-error 原生分支由实例选择
check({ segmented: { useNative: true } })
// @ts-expect-error 配置使用 round，shape 仅供 Props
check({ segmented: { shape: 'round' } })
// @ts-expect-error 配置使用统一的中档名
check({ segmented: { size: 'default' } })
