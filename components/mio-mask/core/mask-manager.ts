// 页内和原生条带共用打开顺序。量测、切换透明度和跨页恢复都不改变顺序。
import { onMaskTap, showMaskRegionsChecked, setMaskRegionAlphas, hideMask } from '@/uni_modules/mio-native-mask'
// #ifdef APP-IOS
import { setMaskFrame } from '@/uni_modules/mio-native-mask'
// #endif
import { maskAlpha } from './mask-platform'
import type { MaskContext } from '../mask-context'

const entries: MaskContext[] = []
let visible: MaskContext[] = []
type Registration = {
	page: UniPage | null
	contentTop: number
	barTop: number
	barBottom: number
	status: 'pending' | 'ready' | 'failed'
}
let registration: Registration | null = null
const retryDelays = [64, 128, 240]
let retryTimer: number | null = null
let tapRegistered = false

/** 仅同一宿主的遮罩互相接管。独立弹窗和抽屉由各自的外层决定命中。 */
export function tapMask(source: MaskContext, event?: UniPointerEvent) {
	if (!source.shown.value || source.hidden.value) return
	for (let i = entries.length - 1; i >= 0; i--) {
		const ctx = entries[i]
		if (ctx.owner !== source.owner || ctx.hidden.value) continue
		// #ifdef WEB
		// 页内 tabBar 可能只有下层覆盖，仅在两层范围不同时检查实际底边。
		if (source.props.coverTabBar && !ctx.props.coverTabBar && event != null) {
			const rect = ctx.rootEl.value?.getBoundingClientRect()
			if (rect && event.clientY >= rect.bottom) continue
		}
		// #endif
		ctx.emit('click')
		return
	}
}

/** 原生点击按所在区域选择最近打开的实例，透明层同样参与。 */
function tapRegion(windowStrip: boolean) {
	if (!registration) return
	for (let i = visible.length - 1; i >= 0; i--) {
		const ctx = visible[i]
		if (ctx.hidden.value) continue
		if (windowStrip ? ctx.props.coverTabBar && registration.barBottom > 0 : registration.contentTop > 0) {
			ctx.emit('click')
			return
		}
	}
}

/** 按透射率叠色，尚未创建页内节点的实例只能拦截触摸。 */
function alphas(contentTop: number, barBottom: number, painting?: MaskContext) {
	let topTransmission = 1
	let barTransmission = 1
	for (const ctx of visible) {
		if (ctx === painting || ctx.props.transparent || ctx.rootEl.value == null) continue
		const transmission = 1 - ctx.progress * maskAlpha(ctx.props.opacity)
		if (contentTop > 0) topTransmission *= transmission
		if (barBottom > 0 && ctx.props.coverTabBar) barTransmission *= transmission
	}
	return { top: 1 - topTransmission, bar: 1 - barTransmission }
}

/** 原生插件方法缺失时，后续帧只更新页内节点，下一次几何变化再尝试挂载。 */
function releaseRegions() {
	if (!registration) return
	registration = null
	try { hideMask() } catch { /* 旧基座可能没有条带接口。 */ }
}

/** 独立更新条带失败不能打断页内动画。 */
function paintRegions(alpha: { top: number, bar: number }) {
	try { setMaskRegionAlphas(alpha.top, alpha.bar) } catch { releaseRegions() }
}

/** iOS 合帧成功时页内节点已写入，调用方跳过单独的样式提交。 */
export function updateMaskProgress(ctx: MaskContext, opacity: number): boolean {
	if (!registration || !visible.includes(ctx)) return false
	const alpha = alphas(registration.contentTop, registration.barBottom)
	// #ifdef APP-IOS
	const element = ctx.rootEl.value
	if (element != null) {
		try {
			if (setMaskFrame(element, opacity, alpha.top, alpha.bar)) return true
		} catch {
			// 旧基座没有合帧能力时分别写入。
		}
	}
	// #endif
	paintRegions(alpha)
	return false
}

/** 只对转场期间的临时失败做有限次重试。 */
function retryLater(attempt: number) {
	if (attempt >= retryDelays.length || retryTimer != null) return
	retryTimer = setTimeout(() => {
		retryTimer = null
		refreshNativeMasks(undefined, attempt + 1)
	}, retryDelays[attempt])
}

/** 新页面可能已创建遮罩，但还没出现在 getCurrentPages 中。 */
function waitingForPage(ctx: MaskContext) {
	return ctx.nativeReady && ctx.page != null && !ctx.hidden.value
}

/** 同页只量一次悬浮栏，所有页内遮罩和共享条带沿用同一条分界线。 */
export function refreshNativeMasks(painting?: MaskContext, attempt = 0) {
	if (retryTimer != null) clearTimeout(retryTimer)
	retryTimer = null
	visible = entries.filter(ctx => ctx.nativeReady && !ctx.platform.isCovered())
	const owner = visible.find(ctx => ctx.props.coverTabBar) ?? visible[0]
	const strips = owner?.platform.buildStrips()
	if (strips) {
		for (const ctx of visible) ctx.platform.syncBottom(strips.inset)
	}
	// iOS 和 Android 切页时，栈顶可能暂时还是已隐藏的旧页。仅退到后台则没有新页等待。
	const pendingPage = (!owner || owner.hidden.value) && entries.some(waitingForPage)
	if (strips?.pending || pendingPage) retryLater(attempt)
	if (!strips || !(strips.contentTop > 0 || strips.window.length)) {
		releaseRegions()
		return
	}
	const { page } = owner
	const { contentTop, window: windowStrips } = strips
	const barTop = windowStrips[0]?.top ?? 0
	const barBottom = windowStrips[0]?.bottom ?? 0
	if (registration && registration.status !== 'failed' &&
		registration.page === page && registration.contentTop === contentTop &&
		registration.barTop === barTop && registration.barBottom === barBottom) {
		// 新节点紧接着会提交页内和条带的合帧，不能在这里提前单写条带。
		if (!painting) paintRegions(alphas(contentTop, barBottom))
		return
	}
	// UI 线程完成挂载后才确认成功，旧回执不能覆盖新登记。
	const alpha = alphas(contentTop, barBottom, painting)
	const request: Registration = { page, contentTop, barTop, barBottom, status: 'pending' }
	registration = request
	try {
		if (!tapRegistered) {
			onMaskTap(tapRegion)
			tapRegistered = true
		}
		showMaskRegionsChecked(owner.platform.pageId(), contentTop, windowStrips, alpha.top, alpha.bar, ready => {
			if (registration !== request || request.status !== 'pending') return
			request.status = ready ? 'ready' : 'failed'
			if (!ready) retryLater(attempt)
		})
	} catch {
		if (registration === request) releaseRegions()
	}
}

/** 宽高由所有实例共享，窗口变化只交给当前页的第一个实例处理。 */
export function resizeNativeMasks(ctx: MaskContext) {
	if (!ctx.shown.value || ctx.hidden.value) return
	const first = visible.find(item => !item.hidden.value) ?? entries.find(waitingForPage)
	if (first === ctx) refreshNativeMasks()
}

/** 开始拦截时登记，原生插件不可用的平台只维护页内顺序。 */
export function attachMask(ctx: MaskContext) {
	if (entries.includes(ctx)) return
	entries.push(ctx)
	if (ctx.nativeReady) refreshNativeMasks()
}

/** 关闭或卸载后恢复下层的暗度与点击。 */
export function detachMask(ctx: MaskContext) {
	const index = entries.indexOf(ctx)
	if (index < 0) return
	entries.splice(index, 1)
	if (ctx.nativeReady) refreshNativeMasks()
}
