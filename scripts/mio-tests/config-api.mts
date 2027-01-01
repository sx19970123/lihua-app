import { computed, reactive, ref, shallowRef, type App } from 'vue'
import {
	createMio, useMioConfig, useMioComponentConfig,
	type SwipeActionConfig, type SegmentedConfig, type CardConfig, type ListConfig, type ListItemConfig,
	type SheetConfig, type FloatingPanelConfig, type SheetStackConfig,
	type PopoverConfig, type PopoverTriggerConfig, type ContextMenuConfig, type TooltipConfig,
	type MioConfig, type MioConfigProviderProps, type MioComponentConfig, type MioGlobalConfig, type MioThemeConfig,
	type MioSize, type MioMotion, type MioFrameRate, type MioPlatform, type MioPlatformKey, type WithPlatform,
	type IconConfig, type TextConfig, type CountToConfig, type CountDownConfig, type ProgressConfig, type ProgressCircleConfig, type BadgeConfig, type LoadingConfig,
	type EmptyConfig, type IllustrationConfig, type TagConfig, type DividerConfig, type SpaceConfig, type MotionTransitionConfig, type MaskConfig, type ModalConfig,
	type RefreshScrollConfig, type ButtonConfig, type SwitchConfig, type AvatarConfig, type AvatarGroupConfig, type MenuConfig
} from '@/shared/mio/config/index'
import { createMio as install } from '@/shared/mio/config/create-mio'
import type { CollapseConfig, ImageCropperConfig, SwiperConfig, TabsConfig, StepsConfig } from '@/shared/mio/config/index'
import { useMioConfig as read } from '@/shared/mio/config/use-config'

declare const app: App
const key: MioPlatformKey = 'app-ios'
const platform: MioPlatform<MioGlobalConfig> = { [key]: { round: false } }
const button: WithPlatform<ButtonConfig> = { platform: { mp: { color: '' } } }
const toggle: SwitchConfig = { maxStretch: 0 }
const avatar: AvatarConfig = { shape: 'square' }
const avatarGroup: AvatarGroupConfig = { gap: 0 }
const icon: IconConfig = { opticalAlignment: false, motion: 'essential', frameRate: 'system' }
const illustration: IllustrationConfig = { size: 'small', motion: 'essential' }
// @ts-expect-error 循环由实例或 SVG 文件决定
const looping: IllustrationConfig = { loop: true }
// @ts-expect-error 连续旋转仅由图标实例控制
const spinningIcon: IconConfig = { spin: true }
const text: TextConfig = { motion: 'essential', frameRate: 'system' }
const countTo: CountToConfig = { separator: '', decimalSeparator: ',', trimTrailingZeros: false, direction: 'down' }
const countDown: CountDownConfig = { motion: 'essential', tabularDigits: true }
const progress: ProgressConfig = {
	size: 'medium', thick: false, pressable: true, pulse: true, motion: 'full',
	color: 'primary', trackColor: '#cceeff', showValue: true
}
const progressCircle: ProgressCircleConfig = {
	variant: 'sector', motion: 'essential', color: 'success', trackColor: '', showValue: false
}
const tag: TagConfig = { size: 'medium', color: '', round: false, motion: 'essential' }
const empty: EmptyConfig = { size: 'small' }
const loading: LoadingConfig = { color: '#9061dc' }
const refreshScroll: RefreshScrollConfig = { motion: 'essential', haptic: false, showScrollbar: false }
const list: ListConfig = { variant: 'plain', overflowVisible: true }
const listItem: ListItemConfig = { motion: 'essential', divider: false, dividerInset: 0, hover: false }
const segmented: SegmentedConfig = { size: 'medium', round: true, disabled: false, motion: 'full', haptic: false, hover: false, elastic: true }
const swipeAction: SwipeActionConfig = { disabled: false, divider: false, motion: 'essential', haptic: false }
const card: WithPlatform<CardConfig> = {
	motion: 'essential', hover: false, divider: true, bodyPadding: 0, radius: 8, overflowVisible: false,
	platform: { 'app-ios': { radius: 0 }, mp: { overflowVisible: true } }
}
const badge: BadgeConfig = { max: 0, showZero: true, bordered: false, frameRate: 'system' }
const divider: DividerConfig = { type: 'dashed', hairline: false }
const space: SpaceConfig = { gap: ['md', 8] }
const sheet: SheetConfig = { motion: 'full', inset: 0, radius: 24 }
const floatingPanel: FloatingPanelConfig = { motion: 'essential' }
const sheetStack: SheetStackConfig = { edgeOffset: 0 }
const mask: MaskConfig = { motion: 'essential' }
const popover: PopoverConfig = { contentWidth: 208, motion: 'full', elastic: false, duration: 220 }
const popoverTrigger: PopoverTriggerConfig = { motion: 'essential', haptic: true, disabled: false, holdDuration: 600 }
const contextMenu: ContextMenuConfig = { contentWidth: 216 }
const tooltip: WithPlatform<TooltipConfig> = { placement: 'left', offset: 0, maxWidth: 200, color: '', arrow: false,
	disabled: false, motion: 'full', frameRate: 'maximum', platform: { 'mp-weixin': { maxWidth: 168 } } }
const menu: MenuConfig = { motion: 'essential' }
const collapse: CollapseConfig = { motion: 'full', duration: 200, stiffness: 360, damping: 38, velocity: 0 }
const swiper: SwiperConfig = { motion: 'full', frameRate: 'maximum', haptic: false }
const steps: StepsConfig = { size: 'large', motion: 'essential', variant: 'avatar', disabled: false }
const tabs: TabsConfig = { motion: 'essential', variant: 'line', disabled: false, activeColor: 'primary', edgeFade: 'blur' }
const imageCropper: ImageCropperConfig = { motion: 'essential', frameRate: 'system' }
const modal: ModalConfig = { motion: 'essential', confirmVariant: 'danger', reverseButtons: false, buttonLayout: 'auto' }
const motionTransition: MotionTransitionConfig = { motion: 'essential', frameRate: 'system' }
const components: MioComponentConfig = {
	swipeAction, segmented, card, list, listItem, sheet, floatingPanel, sheetStack,
	popover, popoverTrigger, contextMenu, tooltip,
	motionTransition, mask, modal, menu, collapse, swiper, tabs, steps, imageCropper,
	icon, text, countTo, countDown, progress, progressCircle, badge, loading, empty, refreshScroll, tag, divider, space, button, switch: toggle, avatar, avatarGroup
}
const config: MioConfig = { size: 'medium', platform, ...components }
const options = ref<MioConfig | undefined>(config)
const local: MioConfigProviderProps = { config: options.value }
local.config = undefined
// @ts-expect-error 局部配置与应用配置共用组件类型
local.config = { avatar: { size: 'xxl' } }
local.config = { avatar: { size: 40 }, avatarGroup: { size: 'xl' } }

app.use(createMio())
app.use(createMio({ size: 'large', button: { round: false } }))
app.use(createMio(reactive(config)))
app.use(install(ref<MioConfig>({})))
app.use(createMio(options))
app.use(createMio(shallowRef(config)))
app.use(createMio(computed(() => options.value)))
options.value = undefined

const size: MioSize | undefined = read().get('size')
const motion: MioMotion | undefined = useMioConfig().get('motion')
const theme: MioThemeConfig | undefined = useMioConfig().get('theme')
const rate: MioFrameRate | undefined = useMioComponentConfig('switch').get('frameRate')

// @ts-expect-error 配置对象只接受已登记的字段
createMio({ unknown: true })
// @ts-expect-error 响应式输入沿用同一配置类型
createMio(ref({ size: 0 }))
// @ts-expect-error 不接受未登记的组件字段
createMio({ button: { readonly: false } })
// @ts-expect-error 读取器保留组件键约束
useMioComponentConfig('switch').get('color')
// @ts-expect-error 不从公共入口暴露内部注入键
import { MIO_CONFIG_KEY } from '@/shared/mio/config/index'
