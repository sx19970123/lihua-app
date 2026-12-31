import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { readElementRect } from '@/utils/mio/components/measure'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import { layoutWidth, watchTextSize } from './size'

export interface MotionLineProps {
	/** 单行正文和排版。 */
	text: string
	fontClass: string
	decorationClass: string
	alignClass: string
	selectable?: boolean
	/** 窗口变更时重新确认可用宽度。 */
	windowClass?: string
	windowStyle: Record<string, string | number>
	copyable?: boolean
	active: boolean
}

/** 只在需要动效时测量自然行宽。读数不变时不打断正在运行的动画。 */
export function useMotionLine(props: MotionLineProps, canPlay?: () => boolean) {
	const viewport = shallowRef<UniElement | null>(null)
	const sample = shallowRef<UniElement | null>(null)
	const lineWidth = ref(0)
	const available = ref(0)
	const measuring = ref(false)
	const config = useMioComponentConfig('text')
	const reduced = useReducedMotion()
	const content = computed(() => props.text.replace(/[\r\n]+/g, ' '))
	const enabled = computed(() => props.active && !reduced.value && config.get('motion') !== 'essential'
		&& !!content.value.trim() && (canPlay?.() ?? true))
	const ready = computed(() => enabled.value && available.value > 0 && lineWidth.value > 0)
	const overflows = computed(() => {
		// #ifdef WEB
		return lineWidth.value > available.value
		// #endif
		// #ifndef WEB
		// 原生和小程序两次独立的尺寸读数可能有半像素舍入差。
		return lineWidth.value > available.value + 0.5
		// #endif
	})
	const measureStyle = computed(() => 'width:' + Math.max(128, content.value.length * 64) + 'px;')
	let revision = 0
	let alive = true
	let retry: ReturnType<typeof setTimeout> | undefined

	/** 失效旧请求时一并取消尚未提交的补测。 */
	function invalidate() {
		revision++
		clearTimeout(retry)
	}

	/** 自然宽度在独立的单行窗口中量取，不随可见窗口宽度变化。 */
	async function readWidths(recheck: boolean) {
		if (!alive || !enabled.value || !viewport.value) return
		invalidate()
		const request = revision
		measuring.value = true
		await nextTick()
		if (request !== revision) return
		const box = viewport.value
		const label = sample.value
		let width = 0
		let natural = 0
		if (box && label) {
			width = layoutWidth(box)
			natural = layoutWidth(label)
			if (!(width > 0 && natural > 0)) {
				const [outer, inner] = await Promise.all([readElementRect(box), readElementRect(label)])
				if (request !== revision) return
				width = outer?.width ?? 0
				natural = inner?.width ?? 0
			}
		}
		// 隐藏时清除旧尺寸，恢复到相同宽度也会触发一次新的起播。
		available.value = Number.isFinite(width) && width > 0 ? width : 0
		lineWidth.value = Number.isFinite(natural) && natural > 0 ? natural : 0
		// 条件渲染的量测节点可能晚一轮挂载，只补测一次。
		if (!recheck && box && !lineWidth.value) {
			retry = setTimeout(() => readWidths(true), 32)
			return
		}
		measuring.value = false
	}

	/** 文字和字形没变时只复核窗口。微信异步读宽也沿用原行宽，无需再挂载量测文字。 */
	async function measure() {
		const box = viewport.value
		if (!alive || !enabled.value || !box) return
		if (!lineWidth.value) return readWidths(false)
		const request = ++revision
		const width = layoutWidth(box) || (await readElementRect(box))?.width || 0
		if (request === revision) available.value = Number.isFinite(width) && width > 0 ? width : 0
	}

	watch([viewport, enabled, content, () => props.fontClass], ([node, active]) => {
		invalidate()
		available.value = 0
		lineWidth.value = 0
		measuring.value = false
		if (node && active) measure()
	}, { flush: 'post' })
	watchTextSize(() => enabled.value ? viewport.value : null,
		[() => props.windowClass, () => props.windowStyle, () => props.copyable], measure)
	onBeforeUnmount(() => {
		alive = false
		invalidate()
	})
	return { viewport, sample, content, lineWidth, ready, overflows, measuring, measureStyle, measure, config }
}
