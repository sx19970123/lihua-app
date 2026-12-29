import { WIDE_MIN } from '@/utils/mio/form-factor'
import { drawerForm } from '@/shared/mio/sheet/form/form-drawer'
import { CENTER_GAP } from '@/shared/mio/sheet/form/sheet-form'
import type { SheetForm } from '@/shared/mio/sheet/form/sheet-form'
import { PANEL_WIDTH, widePanelTier } from '@/shared/mio/sheet/form/size'

/** 只调整左右留白。窗口宽度变化时，底边、目标档位和滚动容器保持不变。 */
export const floatingForm: SheetForm = {
	...drawerForm,
	peek: true,
	style: win => {
		const wide = Math.min(win.screenW, win.screenH, win.width) >= WIDE_MIN
		const width = wide ? PANEL_WIDTH[widePanelTier(win)] : win.width
		const gap = (win.width - width) / 2
		const inset = gap >= CENTER_GAP ? gap + 'px' : '0px'
		return { left: inset, right: inset }
	},
	cls: () => 'mio-sheet-panel-float'
}
