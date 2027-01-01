import { computed, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import type { MioSwipeActionProps, SwipeAction } from './types'
import type { SwipePage } from './core/mutex'
import { createSwipeSurface } from './core/swipe-platform'
import { SIDE_R, confirmationWidth, fitSwipeSide, swipeLayout, type Side, type SwipeButton } from './core/swipe-side'
import { createSwipeMotion } from './core/swipe-motion'
import { createSwipeGear } from './core/swipe-gear'
import { createSwipeConfirm } from './core/swipe-confirm'
import { createSwipeGesture } from './core/swipe-gesture'

type SwipeEmit = {
	(e: 'action', action: SwipeAction): void
	(e: 'open', side: string): void
	(e: 'close'): void
}

interface Preferences {
	disabled: ComputedRef<boolean>
	essential: ComputedRef<boolean>
	haptic: ComputedRef<boolean>
	hidden: Readonly<Ref<boolean>>
}

let nextRow = 0

/** 只把阶段切换交给 Vue。逐帧位置、触点身份和目标档位保留在当前行。 */
function createState(props: MioSwipeActionProps, emit: SwipeEmit, page: SwipePage, preferences: Preferences) {
	const prefix = 'mio-swipe-' + (++nextRow) + '-'
	const width = ref(Infinity)
	const natural = computed(() => swipeLayout(props.actions, prefix))
	const buttons = computed(() => natural.value.buttons)
	const layout = computed(() => ({
		buttons: buttons.value, width: width.value,
		sides: natural.value.sides.map(group => fitSwipeSide(group, width.value))
	}))
	const confirmation = shallowRef<SwipeButton | null>(null)
	const confirmWidth = computed(() => {
		const item = confirmation.value
		return item ? confirmationWidth(item, layout.value.sides[item.side].total, width.value) : 0
	})
	const submitted = shallowRef<{ item: SwipeButton, source: 'tap' | 'swipe' } | null>(null)
	const armed = shallowRef<SwipeButton | null>(null)
	const press = usePressFeedback({ type: 'surface' })
	const pressedButton = shallowRef<SwipeButton | null>(null)
	const removing = ref(false)
	const visibleSide = ref<Side>(SIDE_R)
	const surface = createSwipeSurface()

	return {
		props, emit, page, ...preferences, buttons, layout, width, surface, armed, confirmation, confirmWidth,
		submitted, removing, visibleSide, press, pressedButton,
		cancelRowPress: undefined as (() => void) | undefined,
		currentX: 0, target: null as Side | null, dragTouchId: null as number | null,
		disposed: false, tapBlocked: false, boundButtons: null as SwipeButton[] | null,
		/** 换源后到模板提交前，旧触点不能命中新操作。 */
		get actionsReady(): boolean {
			return this.boundButtons === buttons.value
		},
		/** 同步核对位置和操作身份，拦截模板更新前到达的旧点击。 */
		valid(item: SwipeButton) {
			return buttons.value[item.slot] === item && !item.disabled && !item.action.disabled
		},
		/** 确认按钮的触摸不会冒泡到整行，切换档位也要单独丢弃它的迟到点击。 */
		cancelPress() {
			if (!pressedButton.value) return
			this.tapBlocked = true
			press.cancel()
			pressedButton.value = null
		},
		/** 回位和互斥清理时同时撤销确认与待回写标记。 */
		resetAction() {
			armed.value = null
			confirmation.value = null
			submitted.value = null
		}
	}
}

export type SwipeState = ReturnType<typeof createState>

/** 依次组装画面、档位、提交与手势，回调始终读取当前行状态。 */
export function createSwipeContext(props: MioSwipeActionProps, emit: SwipeEmit, page: SwipePage, preferences: Preferences) {
	const state = createState(props, emit, page, preferences)
	const motion = createSwipeMotion(state)
	const gear = createSwipeGear(state, motion)
	const confirm = createSwipeConfirm(state, motion, gear)
	const gesture = createSwipeGesture(state, motion, gear, confirm)
	return Object.assign(state, { motion, gear, confirm, gesture })
}

export type SwipeContext = ReturnType<typeof createSwipeContext>
