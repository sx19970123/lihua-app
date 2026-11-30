// 形态清单与选择：窗口够宽（短边不小于宽窗口下限）且放得下卡片时居中——原卡片形态用小号，其余用大号；否则是手机形态，按 mode
import type { SheetForm } from './sheet-form'
import type { SheetProps } from '../sheet-context'
import { cardForm } from './form-card'
import { drawerForm } from './form-drawer'
import { createCenterForm } from './form-center'
import { peekForm } from './form-peek'
import { isWideWindow } from '@/utils/form-factor'

const centerLarge = createCenterForm(false)
const centerSmall = createCenterForm(true)

export const resolveForm = (props : SheetProps, win : { width : number, height : number }) : SheetForm => {
	const center = props.mode === 'card' ? centerSmall : centerLarge
	const inset = Math.max(0, props.inset ?? 8)
	if (isWideWindow(win.width, win.height) && win.width >= center.cardWidth(props) + inset * 2) {
		return center
	}
	return props.mode === 'card' ? cardForm : props.mode === 'peek' ? peekForm : drawerForm
}
