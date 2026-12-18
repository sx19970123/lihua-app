import type { MorphTextOptions, Motion, MotionMorph, PlaybackOptions } from '@/shared/mio/motion/types'

/** 预设、参数形态和编排示例都走同一个公开接口。 */
export const morphModes = [
	{ value: 'liquid', label: '连珠', hint: '数字先连成一串，再分开。播放时点「中点」可以停在相连处。' },
	{ value: 'direct', label: '直接融合', hint: '不经过中间形态，直接从旧笔画变到新笔画。' },
	{ value: 'dots', label: '圆点', hint: '每一位各自缩成圆点，三个圆点之间留有空隙。' },
	{ value: 'capsule', label: '胶囊', hint: '三个字位合成一条胶囊，再展开成新数字。' },
	{ value: 'fade', label: '虚化换字', hint: '先虚化旧数字，再交叉淡化换字，最后恢复清晰。' },
	{ value: 'soft', label: '虚化融合', hint: '轮廓相连时加深虚化，分开时逐渐清晰。只有数字参与虚化。' },
	{ value: 'gradient', label: '渐变融合', hint: '渐变只填充数字轮廓。反向播放，观察颜色是否一起退回。' },
	{ value: 'custom', label: '自定义', hint: '先收成三个圆点，再让高低错开的椭圆平滑相连。' },
	{ value: 'pan', label: '手势融合', hint: '按住数字向右拖动 80 px，向左可拉回。松手时吸附到较近的一端。' },
	{ value: 'interrupt', label: '连续打断', hint: '连续点击切换 123、456、789，下一段从屏幕上的轮廓开始。' }
] as const

export type MorphMode = typeof morphModes[number]['value']

/** 按三组数字轮转，方便把打断换目标与原路返回区分开。 */
export function morphTarget(mode: MorphMode, step: number) {
	return ['123', '456', '789'][step % (mode === 'interrupt' ? 3 : 2)]
}

export function morphStyle(mode: MorphMode, palette: { emphasisColor: string, primaryText: string, dangerText: string }) {
	const style: Pick<MorphTextOptions, 'color' | 'effect' | 'via' | 'fill'> = { color: palette.emphasisColor }
	if (mode === 'direct') style.via = []
	if (mode === 'dots' || mode === 'capsule') style.via = mode
	if (mode === 'fade') style.effect = 'crossfade'
	if (mode === 'gradient') {
		const a = palette.primaryText, b = palette.dangerText
		style.fill = { colors: [a, b, a], angle: 90, width: .8, position: .25, to: { position: .75 } }
	}
	if (mode === 'custom') {
		style.via = [
			{ at: .32, shape: 'dots' },
			{ at: .66, shape: {
				smoothness: .16,
				ellipses: [
					{ x: .19, y: .56, radiusX: .18, radiusY: .18 },
					{ x: .5, y: .44, radiusX: .2, radiusY: .32 },
					{ x: .81, y: .56, radiusX: .18, radiusY: .18 }
				]
			} }
		]
	}
	return style
}

/** 前景虚化可在换字前开始，也可跟随轮廓变化。两种安排复用同条时间线。 */
export function playMorph(fx: Motion, paint: MotionMorph, host: UniElement, mode: MorphMode,
	target: number, scale: boolean, speed: number, options: PlaybackOptions) {
	const duration = (mode === 'interrupt' ? 900 : 600) / speed
	const line = fx.timeline(options)
	const ease = 'ease-in-out'
	if (mode === 'fade') {
		line.to(paint, { blur: 4, duration: duration * .3, ease }, 0)
			.to(paint, { value: target, duration: duration * .4, ease }, duration * .3)
			.to(paint, { blur: 0, duration: duration * .3, ease }, duration * .7)
	} else {
		line.to(paint, { value: target, duration, ease }, 0)
		if (mode === 'soft') {
			line.to(paint, { blur: 3, duration: duration / 2, ease }, 0)
				.to(paint, { blur: 0, duration: duration / 2, ease }, duration / 2)
		}
	}
	if (scale) {
		line.to(host, { scale: 1.24, duration: duration / 2, ease }, 0)
			.to(host, { scale: 1, duration: duration / 2, ease }, duration / 2)
	}
	return line.play()
}

/** 手势和松手吸附共享融合进度，只在松手时向示例汇报目标。 */
export function bindMorph(fx: Motion, paint: MotionMorph, host: UniElement, area: UniElement, scale: boolean,
	choose: (text: string) => void, fail: (reason: string) => void, onView?: (data: string) => void) {
	return fx.scene(s => {
		const pan = s.pan(area, { onView })
		const progress = pan.x.div(80).clamp(0, 1)
		s.bind(paint, { value: progress })
		if (scale) s.bind(host, { scale: progress.map([0, .5, 1], [1, 1.24, 1]) })
		pan.release({
			cases: [{ when: pan.x.gte(40), key: '456', to: { x: 80, y: 0 }, duration: 240 }],
			fallback: { key: '123', to: { x: 0, y: 0 }, duration: 240 }
		})
		pan.on('release', event => choose(event.key))
	}, { onError: fail })
}
