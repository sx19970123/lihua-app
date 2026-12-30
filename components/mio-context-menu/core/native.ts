import { computed, shallowReactive, shallowRef, watch, type Ref } from 'vue'
import { buildNativeMenu, nativeSelection } from '@/components/mio-menu/native'
import { registerContext } from '@/shared/mio/context-press'
import type { BindContext } from '@/shared/mio/context-press'
import type {
	AttachContextMenu, PrepareContextMenu, UpdateContextMenu, EndContextMenuPress, DismissContextMenu, DetachContextMenu
} from '@/uni_modules/mio-native-menu/utssdk/interface.uts'
import type { MioContextMenuProps } from '../types'
import type { ContextSession, ContextPresentation } from './session'

type Bridge = {
	attach: AttachContextMenu
	prepare: PrepareContextMenu
	update: UpdateContextMenu
	end: EndContextMenuPress
	dismiss: DismissContextMenu
	detach: DetachContextMenu
}
type Press = {
	id: string
	token: string
	item: ContextPresentation
	suppress: () => void
	payload: string
	previewRadius?: number
	row?: Ref<boolean>
	released: boolean
	// ending 保留系统最后一次提交，closing 表示主动取消，只接收关闭通知。
	phase: 'active' | 'ending' | 'closing'
}
let nextId = 0

/** 每张卡片只持有系统交互。按下后单独为当前卡片构建菜单，抬手不代表菜单关闭。 */
export function useSystemContext(props: MioContextMenuProps, session: ContextSession, bridge: Bridge) {
	const active = shallowRef<Press | null>(null)
	const model = computed(() => {
		const press = active.value
		if (press == null || !session.available.value) return null
		return buildNativeMenu(session.options.value, {
			previewRadius: press.previewRadius, previewRow: press.row ? true : undefined
		})
	})

	/** 退场即停止跟踪选项。UIKit 最后确认选择时再按需读取本次按压的快照。 */
	function payloadToSync() {
		const press = active.value
		if (press != null && press.phase !== 'active') return
		return model.value?.payload
	}

	/** 清理先于 close 通知，页面可以在回调中移除卡片或切换模式。 */
	function finish(press: Press) {
		if (active.value !== press) return
		active.value = null
		if (press.row) press.row.value = false
		press.item.finish()
	}

	/** 页面隐藏或列表卸载不等待已不可见的系统动画。 */
	function dismiss(immediate = false) {
		const press = active.value
		if (press == null) return false
		if (press.phase !== 'closing') {
			press.phase = 'closing'
			// 确认长按前主动取消也要拦住本次松手的补发点击，普通轻点由 end 处理。
			if (!press.released) press.suppress()
			try { bridge.dismiss(press.id, press.token) } catch { finish(press) }
		}
		if (immediate) finish(press)
		return true
	}

	/** 选项变化只提交新快照。系统已接管的手势不能中途切换到第二套面板。 */
	// 同一轮里刚打开就换为不支持的配置时，前后 payload 都为空，还需比较会话。
	watch([active, payloadToSync], ([press, payload]) => {
		if (press == null || press.phase !== 'active' || press.payload === payload) return
		if (payload != null) {
			try {
				if (bridge.update(press.id, press.token, payload)) {
					press.payload = payload
					return
				}
			} catch { /* 基座不可用时结束本次交互。 */ }
		}
		dismiss()
	})

	const bind: BindContext = (element, suppress) => {
		const id = 'mio-context-' + ++nextId
		let sequence = 0

		/** 原生事件必须同时匹配卡片和按压序号，回调使用最新的业务对象。 */
		function action(token: string, event: string, path: string) {
			const press = active.value
			if (press == null || press.id !== id || press.token !== token) return
			if (event === 'close') return finish(press)
			if (press.phase === 'closing' || press.item.committed) return
			if (event === 'ending') {
				press.phase = 'ending'
				return
			}
			// 系统退场后只接收最后的提交，不再触发展示和子菜单加载。
			if (press.phase === 'ending' && event !== 'select' && event !== 'preview-click') return
			if (event === 'open') suppress()
			// 系统回调可能先于更新快照的 watch 到达，此时选项已清空或只能自绘。
			const menu = model.value
			if (menu == null) {
				dismiss()
				return
			}
			if (event === 'open') press.item.open()
			else if (event === 'preview-click') press.item.preview()
			else if (event === 'expand' || event === 'select') {
				const option = nativeSelection(menu, event, path)
				if (option != null) press.item.action(event, option)
			}
			if (press.item.committed && press.phase === 'active') press.phase = 'ending'
		}
		try {
			if (!bridge.attach(id, element, action)) return null
		} catch { return null }

		return {
			start(value, previewRadius, row) {
				// 原卡能再次收到单指按下时，上一轮退场或轻点的 close 可能还在桥上排队。
				// 在读取新卡片的选项前配对旧 close，不能让旧会话启动新触点的自绘计时。
				const previous = active.value
				if (previous != null) {
					if (previous.phase === 'active' && !previous.released) return true
					finish(previous)
				}
				if (!props.useNative) return false
				const item = session.begin(value, 'native')
				if (item == null) return false
				const token = String(++sequence)
				const press = shallowReactive<Press>({
					id, token, item, suppress, previewRadius, row, payload: '', released: false, phase: 'active'
				})
				active.value = press
				const payload = model.value?.payload
				if (payload != null) {
					press.payload = payload
					try {
						if (bridge.prepare(id, token, payload)) {
							// UIKit 接管时会取消原触点。只在本轮真正结束时撤下行底色。
							if (row && active.value === press) row.value = true
							return true
						}
					} catch { /* 不支持本次配置，原触点继续走自绘。 */ }
				}
				finish(press)
				return false
			},
			end() {
				const press = active.value
				if (press?.id !== id || press.phase !== 'active' || press.released) return
				press.released = true
				try { bridge.end(id, press.token) } catch { dismiss(true) }
			},
			detach() {
				const press = active.value
				if (press?.id === id) finish(press)
				try { bridge.detach(id) } catch { /* 基座卸载后不再调用。 */ }
			}
		}
	}

	// 切换开关不打断已经打开的菜单。退出后才解绑各卡片的原生交互。
	const enabled = computed(() => props.useNative === true || active.value != null)
	watch([() => props.controller, enabled], ([controller, ready], _old, cleanup) => {
		if (!ready) return
		const unregister = registerContext(controller, bind)
		cleanup(() => {
			unregister()
			dismiss(true)
		})
	}, { immediate: true, flush: 'sync' })
	return dismiss
}
