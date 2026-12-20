import type { AvatarConfig } from '@/components/mio-avatar/types'
import type { AvatarGroupConfig } from '@/components/mio-avatar-group/types'
import type { ButtonConfig } from '@/components/mio-button/types'
import type { SwitchConfig } from '@/components/mio-switch/types'
import type { WithPlatform } from './platform'

/** 仅在汇总层引入组件类型，组件自身只依赖公共配置。 */
export interface MioComponentConfig {
	button?: WithPlatform<ButtonConfig>
	switch?: WithPlatform<SwitchConfig>
	avatar?: WithPlatform<AvatarConfig>
	avatarGroup?: WithPlatform<AvatarGroupConfig>
}
