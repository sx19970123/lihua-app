import { provide, type InjectionKey } from 'vue'
import { createMioConfigScope, MIO_CONFIG_KEY, type MioConfigScope } from '@/shared/mio/config/context'
import { resolveMioConfigField } from '@/shared/mio/config/resolve'
import { useMioComponentConfig, useMioConfig, useMioConfigScope } from '@/shared/mio/config/use-config'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioThemeConfig } from '@/shared/mio/config/types/theme'
import type { AvatarGroupDefaults } from '@/components/mio-avatar-group/types'

// 仅静态检查，验证注入、读取和来源都使用真实索引推导。
const parent = useMioConfigScope()
const scope = createMioConfigScope(() => ({ size: 'medium', button: { round: false } }), parent)
const key: InjectionKey<MioConfigScope> = MIO_CONFIG_KEY
provide(key, scope)
const global = useMioConfig()
const button = useMioComponentConfig('button')
const toggle = useMioComponentConfig('switch')
const avatar = useMioComponentConfig('avatar')
const group = useMioComponentConfig('avatarGroup')

const size: MioSize | undefined = button.get('size')
const round: boolean | undefined = button.get('round')
const stretch: number | undefined = toggle.get('maxStretch')
const readonly: boolean | undefined = toggle.get('readonly')
const shape: 'rounded' | 'circle' | 'square' | undefined = avatar.get('shape')
const defaults: AvatarGroupDefaults | undefined = group.get('avatarProps')
const theme: MioThemeConfig | undefined = global.get('theme')
const depth: number | undefined = resolveMioConfigField(scope, 'switch', 'maxStretch')?.source.depth
const colorDepth: number | undefined = resolveMioConfigField(scope, undefined, 'theme')?.source.primary?.depth

// @ts-expect-error 只接受登记过的组件键
useMioComponentConfig('avatar-group')
// @ts-expect-error 拼写错误
button.get('szie')
// @ts-expect-error Button 没有只读能力
button.get('readonly')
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
