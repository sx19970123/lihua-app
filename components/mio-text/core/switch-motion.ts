import type { Motion, MotionFrameRate, MotionGradient, Playback, PlaybackOptions } from '@/shared/mio/motion/index'
import type { useTextInk } from './ink'

export interface TextPlane {
	host: UniElement
	label: UniElement
	surface?: UniElement
}

const EXIT = 200
const SWEEP = 800
const REST = 2200

/** 每层独立持有播放句柄。打断入场时保留当前遮罩和光带，等这一层淡出后再释放。 */
export function createTextTrack(motion: () => Motion, frameRate: () => MotionFrameRate | undefined,
	ink: ReturnType<typeof useTextInk>, fail: () => void) {
	let job: Playback | undefined
	let mask: MotionGradient | undefined
	let light: MotionGradient | undefined
	let revision = 0
	let delay = 0

	/** cancel 会把平台动画的当前帧写回，下一次 to 可直接从该帧接手。 */
	function freeze() {
		revision++
		job?.cancel()
		job = undefined
	}

	/** 清理一层的绘制资源，保留宿主节点供下次复用。 */
	function release() {
		freeze()
		mask?.dispose()
		light?.dispose()
		mask = light = undefined
	}

	/** 同步失败、异步失败和旧动画晚回都不能盖住最新文案。 */
	function play(start: (options: PlaybackOptions) => Playback, done?: () => void) {
		const token = ++revision
		/** 先作废本次播放，再允许回调启动后续轨道。 */
		function finish(callback?: () => void) {
			if (token !== revision) return
			revision++
			job = undefined
			callback?.()
		}
		try {
			const next = start({
				frameRate: frameRate(), onComplete: () => finish(done),
				onCancel: () => finish(fail), onError: () => finish(fail)
			})
			if (token !== revision) return
			if (next.state === 'running') job = next
			else finish(next.state === 'finished' ? done : fail)
		} catch {
			finish(fail)
		}
	}

	/** 换文只在第一次扫光时显现字形，后续周期沿用同一个渐变层。 */
	function loop() {
		const paint = light
		if (!paint) return
		play(options => motion().fromTo(paint, { value: 0 }, {
			...options, value: 1, duration: SWEEP, delay: REST, repeat: -1, ease: 'linear'
		}))
	}

	/** 鸿蒙的遮罩与文字必须画在同一块 native-view 上。 */
	function prepare(plane: TextPlane, reveal: boolean, shine: boolean, ratio: number) {
		const { label, surface } = plane
		const fx = motion()
		if (shine) {
			const paint = ink.attach(fx, label, surface)
			if (paint.active) light = paint
		}
		if (!reveal) return
		// #ifdef APP-HARMONY
		if (!surface || (shine && !light)) return
		if (!light) {
			if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(ink.base.value)) return
			const solid = fx.gradient(label, { clip: 'text', surface, colors: [ink.base.value, ink.base.value] })
			if (!solid.active) return
			light = solid
		}
		// #endif
		const edge = Math.max(.06, Math.min(.22, .7 / ratio))
		const wipe = fx.mask(surface ?? label, {
			colors: ['#000f', '#0000'], width: edge, position: -edge / 2
		}, { position: 1 + edge / 2 })
		if (wipe.active) mask = wipe
	}

	/** ratio 是单行字宽与行高之比。多行或缺少绘制能力时使用透明度过渡。 */
	function enter(plane: TextPlane, ratio: number, reveal: boolean, shine: boolean, overlap: boolean, done: () => void) {
		if (ratio > 0 && (reveal || shine)) prepare(plane, reveal, shine, ratio)
		delay = overlap && mask ? 55 : 0
		play(options => {
			const line = motion().timeline(options)
			line.fromTo(plane.host, { opacity: 0 }, { opacity: 1, duration: mask ? 175 : EXIT, ease: 'linear' }, delay)
			if (mask) line.to(mask, { value: 1, duration: Math.min(670, Math.round(420 + 16 * ratio)), ease: 'linear' }, delay)
			if (shine && light) line.to(light, { value: 1, duration: SWEEP, ease: 'linear' }, delay)
			return line.play()
		}, () => {
			mask?.dispose()
			mask = undefined
			if (!shine) {
				light?.dispose()
				light = undefined
			}
			done()
		})
	}

	/** 旧文案保持原来的布局和绘制进度，只降低整体不透明度。 */
	function leave(host: UniElement, done: () => void) {
		freeze()
		play(options => motion().to(host, { ...options, opacity: 0, duration: EXIT, ease: [0, 0, .58, 1] }), done)
	}

	return {
		enter, leave, release, loop,
		/** 首次挂载或尺寸恢复时，直接显示完整文字。 */
		shine(plane: TextPlane) {
			prepare(plane, false, true, 0)
			loop()
		},
		get lit() { return !!light },
		get waiting() { return job != null && job.time <= delay },
		pause() { job?.pause() },
		resume() { job?.resume() }
	}
}
