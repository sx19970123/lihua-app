// 形态清单与选择：大屏上（屏幕短边不小于宽窗口下限）且窗口放得下卡片的宽度（两侧留白不小于阈值）时居中，否则是手机形态、按 mode。
// 居中的尺寸档按屏幕短边选（设备定了就不随拖窗口变），手机上的卡片形态切到居中时用小号。
// 高度不参与判定：窗口矮了居中卡片自己压矮（见 form-center），拖窗口高度永远不会退回手机形态。
// 宽度放不放得下带迟滞：已在居中只要留白不小于阈值就保持，从手机形态切回居中每边要多留一个迟滞量（首次判定不带）
import type { SheetForm } from './sheet-form'
import { CENTER_GAP, CENTER_HYST } from './sheet-form'
import type { SheetProps } from '../sheet-context'
import type { SheetWindow } from '../core/sheet-window'
import { cardForm } from './form-card'
import { centerLg, centerMd, centerSm, centerSmall, CENTER_LG_MIN, CENTER_MD_MIN } from './form-center'
import { drawerForm } from './form-drawer'
import { peekForm } from './form-peek'
import { WIDE_MIN } from '@/utils/mio/form-factor'

// 手机形态：按 mode
export const phoneFormOf = (props : SheetProps) : SheetForm => {
	return props.mode === 'card' ? cardForm : props.mode === 'peek' ? peekForm : drawerForm
}

// 居中的尺寸档：按屏幕短边（折叠屏开合等于换了屏幕，那时才换档）
const centerFormOf = (props : SheetProps, win : SheetWindow) : SheetForm => {
	if (props.mode === 'card') {
		return centerSmall
	}
	const short = Math.min(win.screenW, win.screenH)
	return short >= CENTER_LG_MIN ? centerLg : short >= CENTER_MD_MIN ? centerMd : centerSm
}

// wasCenter=上一次的判定是不是居中（迟滞用）；null=还没判过，首次判定不带迟滞量
export const resolveForm = (props : SheetProps, win : SheetWindow, wasCenter : boolean | null) : SheetForm => {
	const phone = phoneFormOf(props)
	// 只在大屏上用居中（屏幕短边不小于宽窗口下限：手机横屏也不算），窗口宽度也要够宽窗口下限。
	// 高矮不参与：窗口矮了卡片压矮，不退回
	if (Math.min(win.screenW, win.screenH) < WIDE_MIN || win.width < WIDE_MIN) {
		return phone
	}
	const center = centerFormOf(props, win)
	const need = CENTER_GAP * 2 + (wasCenter === false ? CENTER_HYST * 2 : 0)
	return win.width >= center.cardWidth(props) + need ? center : phone
}
