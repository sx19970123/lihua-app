import { isNativePath } from '../types'
import { clock, type Clock } from './clock'
import { bindDrag } from '../gesture/drag'
import type { Bind } from '../gesture/drag-plan'
import { mountGradient, type AttachGradient } from '../effects/gradient'
import { mountMorph, type AttachMorph } from '../effects/morph'
import type { AttachFollow } from '../gesture/follow'
import { axisDrivers, type AttachAxis } from '../gesture/axis-follow'
import type { AttachPan } from '../gesture/pan'
import { trackScopes } from '../scene/linked-tracks'
import { cleanup } from './ownership'
import { play, type Submit } from './playback'
import { effect } from './properties'
import { sceneScope } from '../scene/scene'
import type { AttachScene } from '../scene/scene-plan'
import { timeline } from './timeline'
import type { DragHandle, Motion, MotionGradient, MotionMorph, MotionOptions, PlatformPath, Playback, PlaybackOptions } from '../types'

export interface Backend {
	path: PlatformPath
	submit: Submit
	bind?: Bind
	attachGradient?: AttachGradient
	attachMorph?: AttachMorph
	attachScene?: AttachScene
	attachPan?: AttachPan
	attachFollow?: AttachFollow
	attachAxis?: AttachAxis
}

export function createMotionEngine(options: MotionOptions = {}, backend?: Backend, time: Clock = clock): Motion {
	const forced = options.driver === 'script'
	const active = new Set<Playback>()
	const paints = new Set<MotionGradient>()
	const morphs = new Set<MotionMorph>()
	const native = isNativePath(backend?.path)
	const attach = forced && native ? undefined : backend?.attachGradient
	const gestures = new Set<DragHandle>()
	let disposing = false
	let scenes: ReturnType<typeof sceneScope> | undefined

	function shared() {
		return scenes ??= sceneScope(time, forced, fx, () => disposing, forced ? undefined : backend)
	}

	function build(settings: PlaybackOptions = {}) {
		return timeline(settings, plan => play(plan, settings, active, time, backend, forced, disposing))
	}

	const fx: Motion = {
		effect,
		morphText: (target, config) => mountMorph(morphs, disposing ? undefined : backend?.attachMorph, target, config),
		gradient: (target, from, to) => mountGradient(paints, disposing ? undefined : attach, target, from.clip ?? 'background', from, to),
		mask: (target, from, to) => mountGradient(paints, disposing ? undefined : attach, target, 'mask', from, to),
		value: initial => shared().value(initial),
		scene: (declare, options) => shared().scene(declare, options),
		timeline: build,
		set: (target, props) => build().set(target, props).play(),
		to: (target, props) => build(props).to(target, props).play(),
		fromTo: (target, from, to) => build(to).fromTo(target, from, to).play(),
		keyframes(target, frames, timing = {}) {
			const { startDelay = 0, translateUnit = 'px' } = timing
			if (!Number.isFinite(startDelay)) throw new RangeError('首次延迟须为有限毫秒数')
			if (translateUnit !== 'px' && translateUnit !== '%') throw new RangeError('位移单位须为 px 或 %')
			return timeline(timing, plan => {
				if (translateUnit === '%') plan.translateUnit = '%'
				return play(plan, timing, active, time, backend, forced, disposing, startDelay)
			}).keyframes(target, frames, timing).play()
		},
		bindDrag: (area, config) => bindDrag(area, config, gestures, time, backend?.bind, forced, disposing),
		dispose() {
			if (disposing) return
			disposing = true
			try {
				cleanup([
					...Array.from(trackScopes.get(fx)?.stops ?? []),
					() => scenes?.dispose(),
					...Array.from(gestures, handle => handle.dispose),
					...Array.from(active, handle => handle.cancel),
					...Array.from(paints, handle => handle.dispose),
					...Array.from(morphs, handle => handle.dispose)
				])
			} finally { disposing = false }
		}
	}
	if (!forced && native && backend?.attachScene) trackScopes.set(fx, { attach: backend.attachScene, clock: time, stops: new Set() })
	if (!forced && native && backend?.attachAxis) axisDrivers.set(fx, backend.attachAxis)
	return fx
}
