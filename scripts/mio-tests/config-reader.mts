import { provide, ref, type InjectionKey } from 'vue'
import { createMioConfigScope, MIO_CONFIG_KEY, type MioConfigScope } from '@/shared/mio/config/context'
import { resolveMioConfigField } from '@/shared/mio/config/resolve'
import { useMioComponentConfig, useMioConfig, useMioConfigScope } from '@/shared/mio/config/use-config'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioThemeConfig } from '@/shared/mio/config/types/theme'
import type { MioSpaceGap } from '@/components/mio-space/types'
import type { AvatarGroupDefaults } from '@/components/mio-avatar-group/types'
import { useButtonConfig } from '@/components/mio-button/core/button-config'
import { useSwitchConfig } from '@/components/mio-switch/core/switch-config'
import { useAvatarConfig } from '@/components/mio-avatar/core/avatar-config'
import { useAvatarGroupConfig } from '@/components/mio-avatar-group/core/config'
import type { AvatarSize } from '@/components/mio-avatar/types'

// 仅静态检查，验证注入、读取和来源都使用真实索引推导。
const parent = useMioConfigScope()
const scope = createMioConfigScope(() => ({ size: 'medium', button: { round: false } }), parent)
const key: InjectionKey<MioConfigScope> = MIO_CONFIG_KEY
provide(key, scope)
const global = useMioConfig()
const illustration = useMioComponentConfig('illustration')
const illustrationSize: MioSize | undefined = illustration.get('size')
const illustrationMotion: 'full' | 'essential' | undefined = illustration.get('motion')
// @ts-expect-error 素材由实例指定
illustration.get('src')
const tooltip = useMioComponentConfig('tooltip')
const tooltipSide: 'top' | 'bottom' | 'left' | 'right' | undefined = tooltip.get('placement')
const tooltipOffset: number | undefined = tooltip.get('offset')
const tooltipWidth: number | undefined = tooltip.get('maxWidth')
const tooltipArrow: boolean | undefined = tooltip.get('arrow')
const tooltipColor: string | undefined = tooltip.get('color')
const tooltipDisabled: boolean | undefined = tooltip.get('disabled')
const tooltipMotion: 'full' | 'essential' | undefined = tooltip.get('motion')
const tooltipRate: 'system' | 'maximum' | undefined = tooltip.get('frameRate')
// @ts-expect-error 显隐状态由实例控制
tooltip.get('visible')
const popover = useMioComponentConfig('popover')
const panelWidth: number | undefined = popover.get('contentWidth')
const panelMotion: 'full' | 'essential' | undefined = popover.get('motion')
const panelElastic: boolean | undefined = popover.get('elastic')
const panelDuration: number | undefined = popover.get('duration')
// @ts-expect-error 面板根样式只作用于实例
popover.get('rootStyle')
// @ts-expect-error 脚本数值轨道不申请平台刷新率
popover.get('frameRate')
const trigger = useMioComponentConfig('popoverTrigger')
const holdDisabled: boolean | undefined = trigger.get('disabled')
const holdHaptic: boolean | undefined = trigger.get('haptic')
const holdDuration: number | undefined = trigger.get('holdDuration')
const holdMotion: 'full' | 'essential' | undefined = trigger.get('motion')
// @ts-expect-error 触发器不控制弹层宽度
trigger.get('contentWidth')
// @ts-expect-error 按压轨道使用共享时钟
trigger.get('frameRate')
const contextMenu = useMioComponentConfig('contextMenu')
const contextWidth: number | undefined = contextMenu.get('contentWidth')
// @ts-expect-error 展示模式只由长按菜单实例选择
contextMenu.get('useNative')
// @ts-expect-error 动效由触发器、弹层和菜单各自继承
contextMenu.get('motion')
const menu = useMioComponentConfig('menu')
const menuMotion: 'full' | 'essential' | undefined = menu.get('motion')
// @ts-expect-error 揭示参数只能由实例传入
menu.get('reveal')
const sheet = useMioComponentConfig('sheet')
const sheetMotion: 'full' | 'essential' | undefined = sheet.get('motion')
const sheetInset: number | undefined = sheet.get('inset')
const sheetRadius: number | undefined = sheet.get('radius')
// @ts-expect-error 设备底角的兜底半径由实例决定
sheet.get('radiusBottom')
const floatingPanel = useMioComponentConfig('floatingPanel')
const floatingMotion: 'full' | 'essential' | undefined = floatingPanel.get('motion')
// @ts-expect-error 浮动面板不继承卡片边距
floatingPanel.get('inset')
const sheetStack = useMioComponentConfig('sheetStack')
const edgeOffset: number | undefined = sheetStack.get('edgeOffset')
// @ts-expect-error 各层各自读取动效偏好
sheetStack.get('motion')
const mask = useMioComponentConfig('mask')
const maskMotion: 'full' | 'essential' | undefined = mask.get('motion')
// @ts-expect-error 覆盖范围由遮罩实例决定
mask.get('coverTabBar')
// @ts-expect-error 数值轨道不申请平台刷新率
mask.get('frameRate')
const modal = useMioComponentConfig('modal')
const modalVariant: 'primary' | 'danger' | undefined = modal.get('confirmVariant')
const modalMotion: 'full' | 'essential' | undefined = modal.get('motion')
// @ts-expect-error 取消入口由实例决定
modal.get('showCancel')
const button = useMioComponentConfig('button')
const toggle = useMioComponentConfig('switch')
const avatar = useMioComponentConfig('avatar')
const group = useMioComponentConfig('avatarGroup')
const transition = useMioComponentConfig('motionTransition')
const collapse = useMioComponentConfig('collapse')
const swiper = useMioComponentConfig('swiper')
const swiperMotion: 'full' | 'essential' | undefined = swiper.get('motion')
const swiperRate: 'system' | 'maximum' | undefined = swiper.get('frameRate')
const swiperHaptic: boolean | undefined = swiper.get('haptic')
// @ts-expect-error 播放间隔由实例决定
swiper.get('interval')
const steps = useMioComponentConfig('steps')
const stepsVariant: 'number' | 'avatar' | 'dot' | undefined = steps.get('variant')
const stepsMotion: 'full' | 'essential' | undefined = steps.get('motion')
// @ts-expect-error 流程数据由实例提供
steps.get('items')

const tabs = useMioComponentConfig('tabs')
const tabsMotion: 'full' | 'essential' | undefined = tabs.get('motion')
const tabsDisabled: boolean | undefined = tabs.get('disabled')
const tabsVariant: 'line' | 'pill' | 'text' | undefined = tabs.get('variant')
const tabsColor: string | undefined = tabs.get('activeColor')
const tabsFade: boolean | 'blur' | undefined = tabs.get('edgeFade')
// @ts-expect-error 选中项由调用方确认
tabs.get('modelValue')
// @ts-expect-error 连续页位由实例输入
tabs.get('progress')
const cropper = useMioComponentConfig('imageCropper')
const cropMotion: 'full' | 'essential' | undefined = cropper.get('motion')
const cropRate: 'system' | 'maximum' | undefined = cropper.get('frameRate')
// @ts-expect-error 导出质量由实例指定
cropper.get('quality')
const collapseTime: number | undefined = collapse.get('duration')
const collapseStiffness: number | undefined = collapse.get('stiffness')
const collapseDamping: number | undefined = collapse.get('damping')
const collapseVelocity: number | undefined = collapse.get('velocity')
// @ts-expect-error 折叠容器只读取独立的弹簧参数
collapse.get('ease')
const collapseMotion: 'full' | 'essential' | undefined = collapse.get('motion')
// @ts-expect-error 完全收起后是否销毁插槽由实例决定
collapse.get('destroyOnCollapse')
const transitionMotion: 'full' | 'essential' | undefined = transition.get('motion')
const transitionRate: 'system' | 'maximum' | undefined = transition.get('frameRate')
// @ts-expect-error 进退场开关只由当前实例决定
transition.get('leave')
const text = useMioComponentConfig('text')
const textMotion: 'full' | 'essential' | undefined = text.get('motion')
const textRate: 'system' | 'maximum' | undefined = text.get('frameRate')
// @ts-expect-error 文本字号不参与公共三档尺寸继承
text.get('size')
const countTo = useMioComponentConfig('countTo')
const direction: 'auto' | 'up' | 'down' | undefined = countTo.get('direction')
const trim: boolean | undefined = countTo.get('trimTrailingZeros')
const point: string | undefined = countTo.get('decimalSeparator')
// @ts-expect-error 实例决定小数精度
countTo.get('precision')
// @ts-expect-error 时长由组件内置
countTo.get('duration')
const circle = useMioComponentConfig('progressCircle')
const circleMotion: 'full' | 'essential' | undefined = circle.get('motion')
const circleVariant: 'ring' | 'sector' | undefined = circle.get('variant')
const circleValue: boolean | undefined = circle.get('showValue')
// @ts-expect-error 数值只来自实例
circle.get('percent')
// @ts-expect-error 格式化由实例提供
circle.get('valueFormatter')
const progress = useMioComponentConfig('progress')
const progressSize: MioSize | undefined = progress.get('size')
const progressMotion: 'full' | 'essential' | undefined = progress.get('motion')
const progressShowsText: boolean | undefined = progress.get('showValue')
// @ts-expect-error 阶段由任务提供
progress.get('phase')
// @ts-expect-error 读数处理仅用于实例
progress.get('valueFormatter')
const countDown = useMioComponentConfig('countDown')
const tabular: boolean | undefined = countDown.get('tabularDigits')
const countDownMotion: 'full' | 'essential' | undefined = countDown.get('motion')
// @ts-expect-error 倒计时的精度随实例格式确定
countDown.get('format')
// @ts-expect-error 计时调度与数字动画帧率独立
countDown.get('frameRate')
const tag = useMioComponentConfig('tag')
const tagVariant: 'filled' | 'outlined' | 'solid' | undefined = tag.get('variant')
const tagSize: 'small' | 'medium' | 'large' | undefined = tag.get('size')
const tagAlignment: boolean | undefined = tag.get('opticalAlignment')
// @ts-expect-error 显隐由实例控制
tag.get('show')
const empty = useMioComponentConfig('empty')
const emptySize: MioSize | undefined = empty.get('size')
// @ts-expect-error 文案与图形由实例提供
empty.get('description')
const loading = useMioComponentConfig('loading')
const indicatorColor: string | undefined = loading.get('color')
// @ts-expect-error 内置指示器没有帧率配置
loading.get('frameRate')
const refreshScroll = useMioComponentConfig('refreshScroll')
const scrollbar: boolean | undefined = refreshScroll.get('showScrollbar')
const feedback: boolean | undefined = refreshScroll.get('haptic')
const pullMotion: 'full' | 'essential' | undefined = refreshScroll.get('motion')
// @ts-expect-error 刷新能力由实例控制
refreshScroll.get('refresherEnabled')
// @ts-expect-error 跟手旋转不指定刷新率
refreshScroll.get('frameRate')
const list = useMioComponentConfig('list')
const groupOverflow: boolean | undefined = list.get('overflowVisible')
const groupVariant: 'plain' | 'card' | 'transparent' | undefined = list.get('variant')
// @ts-expect-error 滚动方式由当前列表决定
list.get('virtual')
const listItem = useMioComponentConfig('listItem')
const listFeedback: boolean | undefined = listItem.get('hover')
const listInset: number | undefined = listItem.get('dividerInset')
// @ts-expect-error 操作状态由页面决定
listItem.get('disabled')
const badge = useMioComponentConfig('badge')
const badgeMax: number | undefined = badge.get('max')
const badgeBorder: boolean | undefined = badge.get('bordered')
const badgeZero: boolean | undefined = badge.get('showZero')
const badgeMotion: 'full' | 'essential' | undefined = badge.get('motion')
const badgeRate: 'system' | 'maximum' | undefined = badge.get('frameRate')
// @ts-expect-error 类型和文案由实例控制
badge.get('dot')
const card = useMioComponentConfig('card')
const cardHover: boolean | undefined = card.get('hover')
const cardDivider: boolean | undefined = card.get('divider')
const cardVisible: boolean | undefined = card.get('overflowVisible')
const cardPadding: number | undefined = card.get('bodyPadding')
const cardRadius: number | undefined = card.get('radius')
const cardMotion: 'full' | 'essential' | undefined = card.get('motion')
// @ts-expect-error 卡片禁用由实例控制，不继承全局禁用
card.get('disabled')
// @ts-expect-error 描边状态由实例控制
card.get('selected')
const divider = useMioComponentConfig('divider')
const dividerType: 'solid' | 'dashed' | 'dotted' | undefined = divider.get('type')
const dividerHairline: boolean | undefined = divider.get('hairline')
// @ts-expect-error 滚动由 Text 消费动效配置
divider.get('motion')
const space = useMioComponentConfig('space')
const gap: MioSpaceGap | undefined = space.get('gap')
const gapDepth: number | undefined = resolveMioConfigField(scope, 'space', 'gap')?.source.depth
// @ts-expect-error Space 的方向由实例控制
space.get('direction')

const size: MioSize | undefined = button.get('size')
const round: boolean | undefined = button.get('round')
const stretch: number | undefined = toggle.get('maxStretch')
const readonly: boolean | undefined = toggle.get('readonly')
const shape: 'rounded' | 'circle' | 'square' | undefined = avatar.get('shape')
const defaults: AvatarGroupDefaults | undefined = group.get('avatarProps')
const theme: MioThemeConfig | undefined = global.get('theme')
const depth: number | undefined = resolveMioConfigField(scope, 'switch', 'maxStretch')?.source.depth
const colorDepth: number | undefined = resolveMioConfigField(scope, undefined, 'theme')?.source.primary?.depth

// 接入后已兜底的字段不需要二次判空，未指定的颜色仍由 type 决定。
const resolved = useButtonConfig({ type: 'default', disabled: false })
const buttonSize: MioSize = resolved.size.value
const flags: boolean[] = [resolved.round.value, resolved.disabled.value, resolved.opticalAlignment.value]
const buttonColor: string | undefined = resolved.color.value
// @ts-expect-error 未设置颜色时需保留预设
const fixedColor: string = resolved.color.value
// @ts-expect-error 尺寸不能退化为任意字符串或 any
const legacySize: 'default' = resolved.size.value
// @ts-expect-error 暴露只读的计算结果
resolved.round.value = true

const resolvedSwitch = useSwitchConfig({ maxStretch: 0, haptic: false })
const handle: 'circle' | 'capsule' = resolvedSwitch.thumbShape.value
const limit: number = resolvedSwitch.maxStretch.value
const switchFlags: boolean[] = [resolvedSwitch.locked.value, resolvedSwitch.haptic.value, resolvedSwitch.elastic.value]
const avatarSizes: (AvatarSize | undefined)[] = [avatar.get('size'), group.get('size')]
const collection = useAvatarGroupConfig({ size: 52 }, ref(280), ref(false), ref(false), scope)
const member = useAvatarConfig({ size: 'xl' }, collection.defaults)
const diameter: number = member.size.value
const radius: number | undefined = member.radius.value
// @ts-expect-error 扩展尺寸不能缩窄成公共三档
const tooNarrow: MioSize | undefined = avatar.get('size')
// @ts-expect-error 业务确认只从实例输入
toggle.get('beforeChange')

// @ts-expect-error 只接受登记过的组件键
useMioComponentConfig('avatar-group')
// @ts-expect-error 拼写错误
button.get('szie')
// @ts-expect-error Button 没有只读能力
button.get('readonly')
// @ts-expect-error 公共 motion 不属于 Button 的可读字段
button.get('motion')
// @ts-expect-error 未命中时可以是 undefined
const required: boolean = button.get('round')
// @ts-expect-error 类型不能退化为 any
const wrong: string | undefined = toggle.get('maxStretch')
// @ts-expect-error 平台内部结构不作为字段返回
toggle.get('platform')
// @ts-expect-error theme 只从公共配置读取
avatar.get('theme')
// @ts-expect-error 组内外观不含 size
group.get('avatarProps')?.size
// @ts-expect-error 公共读取器不返回组件对象
global.get('button')
// @ts-expect-error 纯解析入口同样受索引约束
resolveMioConfigField(scope, 'avatar', 'round')

const swipeAction = useMioComponentConfig('swipeAction')
const swipeDivider: boolean | undefined = swipeAction.get('divider')
const swipeMotion: 'full' | 'essential' | undefined = swipeAction.get('motion')
// @ts-expect-error 操作集合由行实例提供
swipeAction.get('actions')

const segmented = useMioComponentConfig('segmented')
const segmentedSize: 'small' | 'medium' | 'large' | undefined = segmented.get('size')
const segmentedElastic: boolean | undefined = segmented.get('elastic')
const segmentedHaptic: boolean | undefined = segmented.get('haptic')
// @ts-expect-error 材质由实例传入
segmented.get('glass')
// @ts-expect-error 方向由实例决定
segmented.get('vertical')
