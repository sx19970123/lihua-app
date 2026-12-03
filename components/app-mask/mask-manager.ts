// 同页实例共享原生条带。登记顺序即打开顺序；尺寸更新不改变点击优先级。
import { onMaskTap, showMaskRegions, setMaskRegionAlphas, hideMask } from '@/uni_modules/lihua-mask'
import { STD_MASK_ALPHA } from '@/utils/tokens-std'
import type { MaskContext } from './mask-context'
import type { MaskStrips } from './mask-platform'

type Entry = { ctx : MaskContext, strips : MaskStrips }
const entries : Entry[] = []
let visible : Entry[] = []
type Geometry = { page : UniPage | null, contentTop : number, barTop : number, barBottom : number }
let mounted : Geometry | null = null
let tapRegistered = false

function tapRegion(windowStrip : boolean) {
	for (let i = visible.length - 1; i >= 0; i--) {
		const entry = visible[i]
		if (windowStrip ? entry.strips.window.length > 0 : entry.strips.contentTop > 0) {
			entry.ctx.emit('click')
			return
		}
	}
}

function alphas() {
	let topTransmission = 1
	let barTransmission = 1
	for (const { ctx, strips } of visible) {
		const transmission = 1 - ctx.progress * STD_MASK_ALPHA
		if (strips.contentTop > 0) topTransmission *= transmission
		if (strips.window.length > 0) barTransmission *= transmission
	}
	return { top: 1 - topTransmission, bar: 1 - barTransmission }
}

export function updateMaskProgress(ctx : MaskContext) {
	if (mounted && visible.some(entry => entry.ctx === ctx)) {
		const alpha = alphas()
		setMaskRegionAlphas(alpha.top, alpha.bar)
	}
}

export function refreshNativeMasks() {
	visible = entries.filter(entry => !entry.ctx.platform.isCovered())
	// 同一宿主页共用页面顶边和 tabBar 几何，只有 coverTabBar 的选择随实例变化。
	const topEntry = visible.find(entry => entry.strips.contentTop > 0)
	const barEntry = visible.find(entry => entry.strips.window.length > 0)
	const owner = topEntry ?? barEntry
	if (!owner) {
		if (mounted) {
			hideMask()
		}
		mounted = null
		return
	}
	const page = owner.ctx.page
	const contentTop = topEntry?.strips.contentTop ?? 0
	const windowStrips = barEntry?.strips.window ?? []
	const barTop = windowStrips[0]?.top ?? 0
	const barBottom = windowStrips[0]?.bottom ?? 0
	const alpha = alphas()
	if (mounted && mounted.page === page && mounted.contentTop === contentTop &&
		mounted.barTop === barTop && mounted.barBottom === barBottom) {
		setMaskRegionAlphas(alpha.top, alpha.bar)
		return
	}
	if (!tapRegistered) {
		onMaskTap((windowStrip : boolean) => {
			if (mounted != null) tapRegion(windowStrip)
		})
		tapRegistered = true
	}
	mounted = { page, contentTop, barTop, barBottom }
	showMaskRegions(owner.ctx.platform.pageId(), contentTop, windowStrips, alpha.top, alpha.bar)
}

export function attachMask(ctx : MaskContext) {
	const strips = ctx.platform.buildStrips()
	const existing = entries.find(entry => entry.ctx === ctx)
	if (existing) {
		existing.strips = strips
	} else {
		entries.push({ ctx, strips })
	}
	refreshNativeMasks()
}

export function detachMask(ctx : MaskContext) {
	const index = entries.findIndex(entry => entry.ctx === ctx)
	if (index < 0) {
		return
	}
	entries.splice(index, 1)
	refreshNativeMasks()
}
