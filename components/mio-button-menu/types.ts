import type { ButtonProps } from '../mio-button/types'
import type { MioMenuOptions } from '../mio-menu/types'

/** 外观与根样式直接作用于触发按钮，不接入表单提交和平台开放能力。 */
export type MioButtonMenuProps = Pick<ButtonProps,
	'text' | 'icon' | 'ariaLabel' | 'type' | 'variant' | 'size' | 'color' | 'round' | 'block' |
	'disabled' | 'loading' | 'rootClass' | 'rootStyle'
> & {
	/** 复用菜单的选项和分组，空列表或全部为空组时禁用按钮。 */
	menuOptions: MioMenuOptions
	// @mio:standard
	/** iOS 26+ 优先由系统托管按钮和菜单，根样式作用于按钮宿主。不支持时使用跨端实现。 */
	useNative?: boolean
	/** 仅在跨端实现中生效，按钮与弹层共享玻璃开关和着色，interactive 仅控制按钮按压。 */
	glass?: ButtonProps['glass']
	// @mio:end
}
