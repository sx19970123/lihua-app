import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import type { Motion, MotionValue } from '@/shared/mio/motion/types'

interface Sweep {
	readonly value: number
	readonly animated: boolean
}

/** 已从视图树移除的节点不再接收旋转写入。 */
function ready(node: UniElement | null): node is UniElement {
	return !!node?.style?.setProperty && node.isConnected !== false
}

/** 右半圈从十二点转到六点，左半圈接续。静态展示只需初始角度，连续改值复用同一个 Motion 场景。 */
export function useCircleSweep(props: Sweep, ring: Readonly<Ref<boolean>>, create: () => Motion) {
	const right = shallowRef<UniElement | null>(null)
	const left = shallowRef<UniElement | null>(null)
	const bottom = shallowRef<UniElement | null>(null)
	const tip = shallowRef<UniElement | null>(null)
	const resting = ref(props.value)
	const moving = ref(false)
	const whole = computed(() => props.value === 100 && (!props.animated || !moving.value))
	const partial = computed(() => !whole.value && (moving.value || props.value > 0))
	const angle = computed(() => resting.value * 3.6)
	const rightPose = computed(() => ({ transform: 'rotate(' + Math.min(180, angle.value) + 'deg)' }))
	const leftPose = computed(() => ({
		transform: 'rotate(' + Math.max(0, angle.value - 180) + 'deg)', opacity: angle.value > 180 ? 1 : 0
	}))
	const bottomPose = computed(() => ({ opacity: angle.value > 270 ? 1 : 0 }))
	const tipPose = computed(() => ({ transform: 'rotate(' + angle.value + 'deg)' }))

	let fx: Motion | undefined
	let input: MotionValue | undefined
	let revision = 0

	/** 先使完成回调失效，保留节点时再同步目标角度。 */
	function release(snap: boolean) {
		revision++
		const previous = fx, current = input
		fx = undefined
		input = undefined
		// 回到起点时声明式样式没变，Vue 不会替我们抹掉 Motion 留下的中间角度。
		if (snap) current?.set(props.value)
		previous?.dispose()
	}

	/** 失败、换模式和离屏均按当前上报值直接显示。 */
	function settle() {
		release(true)
		resting.value = props.value
		moving.value = false
	}

	watch([() => props.value, () => props.animated, ring], ([value, active, outline], [previous, wasActive, wasOutline]) => {
		if (active && wasActive && outline === wasOutline && value !== previous) moving.value = true
		else settle()
	})

	// 从 0 或 100 起步时，先挂载裁切层再交给 Motion。尺寸和配色改变不会重建轨迹。
	watch([moving, () => props.value, right, left, bottom, tip], () => {
		if (!moving.value) return
		const first = right.value, second = left.value, base = bottom.value, end = tip.value
		if (!ready(first) || !ready(second) || !ready(base) || (ring.value && !ready(end))) {
			settle()
			return
		}
		const turn = ++revision
		const done = () => { if (turn === revision) settle() }
		if (!input) {
			fx = create()
			const progress = fx.value(resting.value)
			input = progress
			fx.scene(scene => {
				const degrees = progress.mul(3.6)
				scene.bind(first, { rotate: degrees.clamp(0, 180) })
				scene.bind(second, { rotate: degrees.sub(180).clamp(0, 180), opacity: degrees.sub(180).clamp(0, 1) })
				scene.bind(base, { opacity: degrees.sub(270).clamp(0, 1) })
				if (ready(end)) scene.bind(end, { rotate: degrees })
			}, { onError: settle })
		}
		if (!input || turn !== revision) return
		const distance = props.value - input.value
		if (!distance) return settle()
		const duration = 90 + 130 * Math.sqrt(Math.abs(distance) / 100)
		// 同向时接续上一段速度，反向时重新缓出。限制斜率，避免越过目标。
		const slope = Math.min(2, Math.max(0, input.velocity * duration / (1000 * distance)))
		input.to(props.value, {
			duration, ease: [1 / 3, (slope || 2) / 3, 2 / 3, 1], onComplete: done, onError: done
		})
	}, { flush: 'post' })
	onBeforeUnmount(() => release(false))
	return { whole, partial, right, left, bottom, tip, rightPose, leftPose, bottomPose, tipPose }
}
