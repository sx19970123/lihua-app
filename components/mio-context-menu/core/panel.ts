import { computed, watch } from 'vue'
import type { MioMenuOption } from '@/components/mio-menu/types'
import { usePopover } from '@/components/mio-popover/popover'
import type { MioPopoverHost, MioPopoverRequest } from '@/components/mio-popover/types'
import { HOLD_PREVIEW_SCALE } from '@/shared/mio/popover/hold'
import type { ContextSession, ContextPresentation } from './session'

type PanelRequest = {
	preparing: boolean
	source: MioPopoverRequest
	request: MioPopoverRequest
	item: ContextPresentation
}

/** 转交原请求的量测、滑选和复位操作，只补充菜单数据与生命周期。 */
export function createContextPanel(session: ContextSession, hasPreview: () => boolean) {
	const panel = usePopover()
	let current: PanelRequest | null = null

	// 系统菜单自行判断选项能否继续展示，自绘层不订阅它的选项。
	const native = computed(() => session.active.value?.target === 'native')
	const options = computed(() => native.value ? [] : session.options.value)
	// 关闭回调里可能立即换卡。即使两次都清空，也要分别释放各自的请求。
	watch([session.active, () => native.value || session.available.value], ([entry, ready]) => {
		if (entry != null && !ready) panel.close()
	})

	/** 安卓可提前排版。正式打开时必须复用同一请求，避免预览和菜单重复挂载。 */
	function present(source: MioPopoverRequest, prepare: boolean) {
		const existing = current
		if (existing != null) {
			if (prepare || !existing.preparing || existing.source !== source) return false
			existing.preparing = false
			if (session.available.value && panel.open(existing.request)) return true
			panel.cancel(existing.request)
			return false
		}
		if (!hasPreview()) return false
		const item = session.begin(source.value, 'panel')
		if (item == null) return false
		const request: MioPopoverRequest = {
			...source,
			// 预排版时原卡仍在放大，保留触发器的实时交接比例。
			get scale() { return source.scale },
			previewScale: source.previewScale ?? HOLD_PREVIEW_SCALE,
			onPreview(event) {
				if (current?.request !== request) return
				if (event === 'open') item.open()
				else if (event === 'click') item.preview()
				else {
					current = null
					item.finish()
				}
			}
		}
		current = { preparing: prepare, source, request, item }
		const accepted = prepare ? panel.prepare?.(request) === true : panel.open(request)
		if (!accepted) request.onPreview?.('release')
		return accepted
	}

	const host: MioPopoverHost = {
		canPreview: () => hasPreview() && session.active.value == null,
		isEmpty: session.isEmpty,
		get prepare() { return panel.prepare == null ? undefined : (source: MioPopoverRequest) => present(source, true) },
		open: source => present(source, false),
		refresh: panel.refresh,
		close: panel.close,
		cancel(source) {
			if (source === current?.source) panel.cancel(current.request)
		}
	}
	/** 换控制器或宿主卸载时同步恢复原卡。 */
	function reset() {
		if (current != null) panel.cancel(current.request)
	}
	return {
		panel, host, reset, options,
		select: (option: MioMenuOption) => current?.item.action('select', option),
		expand: (option: MioMenuOption) => current?.item.action('expand', option)
	}
}
