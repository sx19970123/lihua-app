import { ref, shallowRef, type ComponentInternalInstance, type Ref } from 'vue'
import type { MioMaskProps } from './types'
import { supportsMaskStrips } from './core/mask-native'
import type { MaskHandles, MaskPlatform } from './core/mask-platform'

export type MaskContext = MaskHandles & {
	emit: (event: 'click') => void
	// 同一宿主的同层遮罩按打开顺序接收点击。
	owner: object
	nativeReady: boolean
	progress: number
	shown: Ref<boolean>
	platform: MaskPlatform
}

/** 每个实例只跟踪挂载状态。逐帧进度由 Motion 直接写到绘制层。 */
export function createMaskContext(props: MioMaskProps, emit: MaskContext['emit'], instance: ComponentInternalInstance | null,
	hidden: MaskHandles['hidden'], createPlatform: (handles: MaskHandles) => MaskPlatform): MaskContext {
	const visible = props.visible === true
	const page = instance?.proxy?.$page ?? null
	const handles: MaskHandles = {
		props, page, hidden, rootEl: shallowRef<UniElement | null>(null)
	}
	return {
		...handles, emit, owner: instance?.parent ?? page ?? instance?.root ?? handles,
		nativeReady: supportsMaskStrips(), progress: visible ? 1 : 0,
		shown: ref(visible || props.keepOn === true), platform: createPlatform(handles)
	}
}
