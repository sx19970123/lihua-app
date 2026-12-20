import type { MioConfigScope } from './config/context'
import type { MioSize } from './config/types/base'
import type { ComputedRef, InjectionKey } from 'vue'

/** 头像预设尺寸档位。 */
export type AvatarPresetSize = MioSize | 'xl'
/** 头像尺寸：预设档位或数值（px）。 */
export type AvatarSize = AvatarPresetSize | number
/** 头像轮廓形状。 */
export type AvatarShape = 'circle' | 'rounded' | 'square'

export interface AvatarAppearance {
	shape: ComputedRef<AvatarShape | undefined>
	radius: ComputedRef<number | undefined>
	borderColor: ComputedRef<string | undefined>
	borderWidth: ComputedRef<number | undefined>
}

/** 头像组向子头像提供的默认外观配置，单项显式属性优先。 */
export interface AvatarGroupContext extends AvatarAppearance {
	/** 仅直接组合时由子头像分担横向间距。 */
	halfGap?: ComputedRef<number>
	size: ComputedRef<AvatarSize | undefined>
	appearanceFor?: (scope?: MioConfigScope) => AvatarAppearance
}

export const AVATAR_GROUP_KEY: InjectionKey<AvatarGroupContext> = Symbol('mio-avatar-group')
