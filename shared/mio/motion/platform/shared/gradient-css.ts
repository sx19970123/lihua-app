import { gradientPose, type AttachGradient, type GradientPose } from '../../effects/gradient'
import { styleValue } from '../../core/properties'

/** 以目标三倍长的渐变图留足两端行程。平移时只更新位置，横向或纵向的光带只放大一轴。 */
function axis(angle: number) {
	const rad = (angle % 360) * Math.PI / 180
	const sign = (v: number) => Math.abs(v) < 1e-10 ? 0 : Math.sign(v)
	const x = sign(Math.sin(rad)), y = sign(-Math.cos(rad))
	return {
		size: (x ? '300%' : '100%') + ' ' + (y ? '300%' : '100%'),
		position: (p: number) => (50 + (0.5 - p) * 50 * x) + '% ' + (50 + (0.5 - p) * 50 * y) + '%'
	}
}

function image({ angle, stops, colors, width }: GradientPose) {
	const entries = stops.map((stop, i) => styleValue('color', colors[i]) + ' ' + (50 + (stop - .5) * width * 100 / 3) + '%')
	return 'linear-gradient(' + (angle % 360) + 'deg,' + entries.join(',') + ')'
}

type InlineStyle = {
	getPropertyValue(key: string): string
	getPropertyPriority?(key: string): string
	setProperty(key: string, value: string, priority?: string): void
	removeProperty?(key: string): void
}

export function cssGradient(path: 'web' | 'weixin', supports?: (key: string, value: string) => boolean): AttachGradient {
	return (node, plan) => {
		const { clip, from, to, slide } = plan
		const mask = clip === 'mask'
		const text = clip === 'text'
		const prefix = mask ? (supports?.('mask-image', image(from)) ? 'mask-' : '-webkit-mask-') : 'background-'
		const key = prefix + 'position'
		const clipKey = supports?.('background-clip', 'text') ? 'background-clip' : '-webkit-background-clip'
		if (supports && (!supports(prefix + 'image', image(from)) ||
			(text && (!supports(clipKey, 'text') || !supports('-webkit-text-fill-color', 'transparent'))))) {
			return '宿主不支持渐变或裁切，保留原样'
		}

		const style = node.style as unknown as InlineStyle
		const saved = new Map<string, { before: string, priority: string, applied: string }>()
		function set(name: string, value: string) {
			let entry = saved.get(name)
			if (!entry) {
				entry = { before: style.getPropertyValue(name) || '', priority: path === 'web' && typeof style.getPropertyPriority === 'function' ? style.getPropertyPriority(name) : '', applied: '' }
				saved.set(name, entry)
			}
			style.setProperty(name, value)
			if (path === 'web') {
				entry.applied = style.getPropertyValue(name)
				if (!entry.applied) throw new Error('无法设置 ' + name)
			}
		}

		function dispose() {
			for (const [name, entry] of Array.from(saved).reverse()) {
				// 微信的过渡会直接写入终点。Web 的行内样式若被宿主接管，则保留新值。
				if (path === 'web' && style.getPropertyValue(name) !== entry.applied) continue
				if (!entry.before && typeof style.removeProperty === 'function') style.removeProperty(name)
				else if (entry.priority) style.setProperty(name, entry.before, entry.priority)
				else style.setProperty(name, entry.before)
			}
			saved.clear()
		}

		const initial = axis(from.angle)
		const at = (progress: number) => initial.position(from.position + (to.position - from.position) * progress)
		function draw(pose: GradientPose) {
			const layout = axis(pose.angle)
			set(prefix + 'image', image(pose))
			set(prefix + 'size', layout.size)
			set(key, layout.position(pose.position))
		}

		try {
			set(prefix + 'repeat', 'no-repeat')
			set(prefix + 'origin', 'border-box')
			draw(from)
			// 先确认渐变和裁切生效，再将原字色透明化。卸载时逆序恢复。
			if (text) {
				set(clipKey, 'text')
				set('-webkit-text-fill-color', 'transparent')
			}
			return {
				path, css: slide ? { key, at } : undefined, dispose,
				write(progress) {
					if (slide) set(key, at(progress))
					else draw(gradientPose(plan, progress))
				}
			}
		} catch (error) {
			dispose()
			throw error
		}
	}
}
