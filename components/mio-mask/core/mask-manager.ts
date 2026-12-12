// 同页实例共享原生条带。登记顺序即打开顺序；尺寸更新不改变点击优先级。
import { onMaskTap, showMaskRegionsChecked, setMaskRegionAlphas, hideMask } from '@/uni_modules/mio-native-mask'
import { MIO_MASK_ALPHA } from '@/utils/mio/tokens'
import type { MaskContext } from '../mask-context'
import type { MaskStrips } from './mask-platform'

type Entry = { ctx : MaskContext, strips : MaskStrips }
const entries : Entry[] = []
let visible : Entry[] = []
type Geometry = { page : UniPage | null, contentTop : number, barTop : number, barBottom : number }
type Registration = Geometry & { status : 'pending' | 'ready' | 'failed' }
let registration : Registration | null = null
const retryDelays = [64, 128, 240]
let retryTimer : number | null = null

// 仅重试转场中的临时失败。宿主页、几何或登记变化时由下一轮重新计算。
function cancelRetry() {
	if (retryTimer != null) clearTimeout(retryTimer)
	retryTimer = null
}

function retryLater(attempt : number) {
	if (attempt >= retryDelays.length || retryTimer != null) return
	retryTimer = setTimeout(() => {
		retryTimer = null
		for (const entry of visible) {
			entry.ctx.platform.syncBottom()
			entry.strips = entry.ctx.platform.buildStrips()
		}
		refreshNativeMasks(attempt + 1)
	}, retryDelays[attempt])
}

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
		const transmission = 1 - ctx.progress * MIO_MASK_ALPHA
		if (strips.contentTop > 0) topTransmission *= transmission
		if (strips.window.length > 0) barTransmission *= transmission
	}
	return { top: 1 - topTransmission, bar: 1 - barTransmission }
}

export function updateMaskProgress(ctx : MaskContext) {
	if (registration && visible.some(entry => entry.ctx === ctx)) {
		const alpha = alphas()
		setMaskRegionAlphas(alpha.top, alpha.bar)
	}
}

export function refreshNativeMasks(attempt : number = 0) {
	cancelRetry()
	visible = entries.filter(entry => !entry.ctx.platform.isCovered())
	// 同一宿主页共用页面顶边和 tabBar 几何，只有 coverTabBar 的选择随实例变化。
	const topEntry = visible.find(entry => entry.strips.contentTop > 0)
	const barEntry = visible.find(entry => entry.strips.window.length > 0)
	const owner = topEntry ?? barEntry
	if (visible.some(entry => entry.strips.pending)) retryLater(attempt)
	if (!owner) {
		if (registration) {
			registration = null
			hideMask()
		}
		return
	}
	const page = owner.ctx.page
	const contentTop = topEntry?.strips.contentTop ?? 0
	const windowStrips = barEntry?.strips.window ?? []
	const barTop = windowStrips[0]?.top ?? 0
	const barBottom = windowStrips[0]?.bottom ?? 0
	const alpha = alphas()
	if (registration && registration.status !== 'failed' &&
		registration.page === page && registration.contentTop === contentTop &&
		registration.barTop === barTop && registration.barBottom === barBottom) {
		setMaskRegionAlphas(alpha.top, alpha.bar)
		return
	}
	if (!tapRegistered) {
		onMaskTap((windowStrip : boolean) => {
			if (registration != null) tapRegion(windowStrip)
		})
		tapRegistered = true
	}
	// UI 线程完成挂载后才确认成功，过期回调不能覆盖更新的挂载或复活已摘除的条带。
	const request : Registration = { page, contentTop, barTop, barBottom, status: 'pending' }
	registration = request
	showMaskRegionsChecked(owner.ctx.platform.pageId(), contentTop, windowStrips, alpha.top, alpha.bar, (ready : boolean) => {
		if (registration !== request || request.status !== 'pending') return
		request.status = ready ? 'ready' : 'failed'
		if (!ready) retryLater(attempt)
	})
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
