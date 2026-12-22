import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type WatchSource } from 'vue'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import { layoutWidth, watchTextSize } from './size'
import { fitText, type TextLayout, type TextOptions, type TextRun } from './truncate'

/** 收展写入的是布局高度。Web 的可视矩形还包含祖先的缩放，不能直接写回。 */
async function readLayout(node: UniElement | null) {
	// #ifdef WEB
	if (node) {
		const width = layoutWidth(node)
		const height = node.offsetHeight
		if (width > 0 && Number.isFinite(height) && height > 0) return { width, height }
	}
	// #endif
	const rect = await readElementRect(node)
	return validBox(rect) ? rect : null
}

/** 在同宽隐藏层验证每个候选。只保留当前排版结果，点击展开和收起无需再量。 */
export function useTextMeasure(options: () => TextOptions, typography: WatchSource, windowStyles: WatchSource[]) {
	const ruler = shallowRef<UniElement | null>(null)
	const sample = shallowRef<UniElement | null>(null)
	const candidate = shallowRef<TextRun>({ body: '', action: '' })
	const layout = shallowRef<TextLayout | null>(null)
	const pending = ref(true)
	let revision = 0
	let alive = true
	let measuredWidth = 0
	let measuredLineHeight = 0
	let retry: ReturnType<typeof setTimeout> | undefined

	/** 新文案、尺寸变更或卸载后，旧请求不再改写量测层。 */
	async function measure(attempt = 0) {
		if (!alive) return
		const request = ++revision
		clearTimeout(retry)
		if (!layout.value) pending.value = true
		const spec = options()
		try {
			await nextTick()
			if (request !== revision) return
			const base = await readLayout(ruler.value)
			if (request !== revision) return
			if (!base) throw new Error('文本窗口尚未就绪')
			const { width, height } = base
			if (layout.value && measuredWidth === width && measuredLineHeight === height) {
				pending.value = false
				return
			}

			/** 每次只替换测量文字，保持和可见文本相同的行内节点结构。 */
			async function read(run: TextRun) {
				if (request !== revision) throw new Error('文字已变化')
				candidate.value = run
				await nextTick()
				if (request !== revision) throw new Error('文字已变化')
				const rect = await readLayout(sample.value)
				if (request !== revision || !rect || Math.abs(rect.width - width) > 0.5) {
					throw new Error('文本量测已失效')
				}
				return rect.height
			}

			const result = await fitText(spec, height, read)
			if (request !== revision) return
			measuredWidth = width
			measuredLineHeight = height
			layout.value = result
		} catch {
			if (request !== revision) return
			if (attempt < 2) {
				retry = setTimeout(() => measure(attempt + 1), 32)
				return
			}
			// 持续无法量测时展示完整正文。
			layout.value = null
		} finally {
			if (request === revision && candidate.value.body) candidate.value = { body: '', action: '' }
		}
		if (request === revision) pending.value = false
	}

	/** 清除旧文案，合并同一轮的属性更新。 */
	function refresh() {
		layout.value = null
		measure()
	}

	/** 窗口只改了底色等样式时，沿用现有截断和正在播放的过渡。 */
	function checkSize() {
		measure()
	}

	watch([options, typography], refresh)
	// 只观察单行标尺，收展中的高度变化不会触发重新排版。
	watchTextSize(ruler, windowStyles, checkSize)
	onMounted(checkSize)
	onBeforeUnmount(() => {
		alive = false
		revision++
		clearTimeout(retry)
	})
	return { ruler, sample, candidate, layout, pending, checkSize }
}
