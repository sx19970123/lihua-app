import { cancelPopoverHold } from '@/shared/mio/popover/hold'
import type { MioPopoverController, MioPopoverHost, MioPopoverRequest } from './types'

/** 每个页面按需创建。只持有当前面板，不登记列表里的每个触发器。 */
export function usePopover<T = unknown>(): MioPopoverController<T> {
	let host: MioPopoverHost<T> | null = null
	let prepare: MioPopoverHost<T>['prepare']
	const controller: MioPopoverController<T> = {
		canPreview(value) {
			return host != null && (host.canPreview?.(value) ?? true)
		},
		isEmpty(value) {
			return host?.isEmpty?.(value) === true
		},
		get prepare() { return host?.prepare == null ? undefined : prepare },
		attach(target) {
			if (host != null) throw new Error('一个 usePopover 控制器只能绑定一个 mio-popover')
			host = target
			// 预排版能力可随内层宿主挂载而变化，调用权只属于当前绑定。
			const forward = (request: MioPopoverRequest<T>) => prepare === forward && host?.prepare?.(request) === true
			prepare = forward
			return () => {
				if (prepare !== forward) return
				prepare = undefined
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
