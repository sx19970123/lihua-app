import type { StyleValue } from 'vue'
import type { MioPopoverController } from '../mio-popover/types'
import type { MioMenuOptions } from '../mio-menu/types'
// @mio:standard
import type { GlassOptions } from '@/utils/mio/components/glass'
// @mio:end

export interface MioContextMenuProps<T = unknown> {
	/** 与列表中所有 mio-popover-trigger 共用，页面上只绑定一份。 */
	controller: MioPopoverController<T>
	/** 按当前卡片同步取值。请求由 open / expand 发起，等待期间返回 loading 占位项。 */
	menuOptions: MioMenuOptions | ((value: T) => MioMenuOptions)
	/** 自绘菜单内容宽度，默认 250px，最多占用窗口安全区内的可用宽度。 */
	contentWidth?: number
	/** 作用于自绘菜单外壳，不改变卡片本身。 */
	rootClass?: string
	/** 作用于自绘菜单外壳。 */
	rootStyle?: StyleValue
	// @mio:standard
	/** iOS 26+ 可优先使用系统长按预览。 */
	useNative?: boolean
	/** 仅自绘菜单使用玻璃表面。 */
	glass?: Pick<GlassOptions, 'enabled' | 'tintColor'>
	// @mio:end
}
