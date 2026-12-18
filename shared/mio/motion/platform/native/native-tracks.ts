import { gradientBinding } from '../../effects/gradient'
import { morphBinding } from '../../effects/morph'
import { currentValues, isEffect, transforms } from '../../core/properties'
import { describeTrack, type SceneTrack } from '../../scene/scene-plan'
import type { Plan } from '../../core/timeline'

interface NativeLayer {
	base?: number[]
	morph?: string
	gradient?: string
	tracks: (SceneTrack & { key: string })[]
}

/** Android 和鸿蒙按独立属性采样，保留旋转方向、镜像和原始弹簧。布局或脚本回调仍由通用时钟整组推进。 */
export function compileNativeTracks(plan: Plan, position: number, backwards: boolean, path: 'android' | 'harmony') {
	const { duration, repeat, yoyo } = plan
	const elements: UniElement[] = []
	const layers: NativeLayer[] = []
	for (const { target, tracks } of plan.nodes) {
		const layer: NativeLayer = { tracks: [] }
		if (isEffect(target)) {
			const glyph = target.kind === 'motion-morph'
			const binding = glyph ? morphBinding(target) : gradientBinding(target)
			if (binding?.driver.path !== path || !binding.driver.id) return '数值或绘制效果由通用时钟执行'
			if (glyph) layer.morph = binding.driver.id
			else layer.gradient = binding.driver.id
			elements.push(binding.node)
		} else {
			const values = currentValues(target)
			layer.base = transforms.map(key => values[key]!)
			elements.push(target)
		}
		for (const track of tracks) {
			const key = track.key
			if (!isEffect(target) && key !== 'opacity' && !transforms.includes(key)) return '通用属性 · ' + key
			layer.tracks.push({ key, ...describeTrack(track, track.spans[0].from, 0, duration, 1) })
		}
		layers.push(layer)
	}
	return { elements, duration, repeat, yoyo, position, backwards, layers }
}
