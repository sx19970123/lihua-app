import { computed, shallowRef, watch } from 'vue'
import { buildNativeMenu, nativeSelection } from '@/components/mio-menu/native'
import { registerContext } from '@/components/shared/mio/context-press'
import type { BindContext } from '@/components/shared/mio/context-press'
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
	payload: string
	previewRadius?: number
	released: boolean
	ending: boolean
	closing: boolean
}
let nextId = 0

/** 每张卡片只持有系统交互。按下后单独为当前卡片构建菜单，抬手不代表菜单关闭。 */
export function useSystemContext(props: MioContextMenuProps, session: ContextSession, bridge: Bridge) {
	const active = shallowRef<Press | null>(null)
	const model = computed(() => active.value == null || !session.available.value
		? null : buildNativeMenu(session.options.value, { previewRadius: active.value.previewRadius }))

	/** 清理先于 close 通知，页面可以在回调中移除卡片或切换模式。 */
	function finish(press: Press) {
		if (active.value !== press) return
		active.value = null
		press.item.finish()
	}

	/** 页面隐藏或列表卸载不等待已不可见的系统动画。 */
	function dismiss(immediate = false) {
		const press = active.value
		if (press == null) return false
		if (!press.closing) {
			press.closing = true
			try { bridge.dismiss(press.id, press.token) } catch { finish(press) }
		}
		if (immediate) finish(press)
		return true
	}

	/** 选项变化只提交新快照。系统已接管的手势不能中途切换到第二套面板。 */
	// 同一轮里刚打开就换为不支持的配置时，前后 payload 都为空，还需比较会话。
	watch([active, () => model.value?.payload], ([press, payload]) => {
		if (press == null || press.closing || press.ending || press.payload === payload) return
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
			if (event === 'close') finish(press)
			// 系统退场时仍可能提交最后一项操作，等动画完成或下一次按压才释放。
			else if (event === 'ending') press.ending = true
			else if (!press.closing) {
				if (event === 'open') {
					suppress()
					press.item.open()
				} else if (event === 'preview-click') press.item.preview()
				else if (event === 'expand' || event === 'select') {
					const option = nativeSelection(model.value, event, path)
					if (option != null) press.item.action(event, option)
				}
			}
		}
		try {
			if (!bridge.attach(id, element, action)) return null
		} catch { return null }

		return {
			start(value, previewRadius) {
				// 原卡能再次收到单指按下时，上一轮退场或轻点的 close 可能还在桥上排队。
				// 在读取新卡片的选项前配对旧 close，不能让旧会话启动新触点的自绘计时。
				const previous = active.value
				if (previous != null) {
					if (!previous.ending && !previous.released && !previous.closing) return true
					finish(previous)
				}
				if (!props.useNative) return false
				const item = session.begin(value)
				if (item == null) return false
				const token = String(++sequence)
				const press = { id, token, item, previewRadius, payload: '', released: false, ending: false, closing: false }
				active.value = press
				const payload = model.value?.payload
				if (payload != null) {
					press.payload = payload
					try {
						if (bridge.prepare(id, token, payload)) return true
					} catch { /* 不支持本次配置，原触点继续走自绘。 */ }
				}
				finish(press)
				return false
			},
			end() {
				const press = active.value
				if (press?.id !== id || press.closing || press.released || press.ending) return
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
