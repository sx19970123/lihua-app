import { cancelPopoverHold } from '@/shared/mio/popover/hold'
import type { MioPopoverController, MioPopoverHost } from './types'

/** 每个页面按需创建。只持有当前面板，不登记列表里的每个触发器。 */
export function usePopover<T = unknown>(): MioPopoverController<T> {
	let host: MioPopoverHost<T> | null = null
	const controller: MioPopoverController<T> = {
		get prepare() { return host?.prepare },
		attach(target) {
			if (host != null) throw new Error('一个 usePopover 控制器只能绑定一个 mio-popover')
			host = target
			return () => {
				if (host !== target) return
				cancelPopoverHold(controller)
				host = null
			}
		},
		open(request) {
			return host?.open(request) ?? false
		},
		openAt(anchor) {
			return host?.openAt?.(anchor) ?? false
		},
		refresh() {
			host?.refresh?.()
		},
		close() {
			cancelPopoverHold(controller)
			host?.close()
		},
		cancel(request) {
			host?.cancel(request)
		}
	}
	return controller
}
