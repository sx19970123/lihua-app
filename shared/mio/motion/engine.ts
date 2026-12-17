import { clock, type Clock } from './clock'
import { bindDrag } from './drag'
import type { Bind } from './drag-plan'
import type { AttachFollow } from './follow'
import type { AttachPan } from './pan'
import { trackScopes } from './linked-tracks'
import { play, type Submit } from './playback'
import { effect } from './properties'
import { sceneScope } from './scene'
import type { AttachScene } from './scene-plan'
import { timeline } from './timeline'
import type { DragHandle, Motion, MotionOptions, PlatformPath, Playback, PlaybackOptions } from './types'

export interface Backend {
	path: PlatformPath
	submit: Submit
	bind?: Bind
	attachScene?: AttachScene
	attachPan?: AttachPan
	attachFollow?: AttachFollow
}

export function createMotionEngine(options: MotionOptions = {}, backend?: Backend, time: Clock = clock): Motion {
	const forced = options.driver === 'script'
	const active = new Set<Playback>()
	const gestures = new Set<DragHandle>()
	let scenes: ReturnType<typeof sceneScope> | undefined

	function shared() {
		return scenes ??= sceneScope(time, forced, fx, forced ? undefined : backend)
	}

	function build(settings: PlaybackOptions = {}) {
		return timeline(settings, plan => play(plan, settings, active, time, backend, forced))
	}

	const fx: Motion = {
		effect,
		value: initial => shared().value(initial),
		scene: (declare, options) => shared().scene(declare, options),
		timeline: build,
		set: (target, props) => build().set(target, props).play(),
		to: (target, props) => build(props).to(target, props).play(),
		fromTo: (target, from, to) => build(to).fromTo(target, from, to).play(),
		keyframes: (target, frames, timing = {}) => build(timing).keyframes(target, frames, timing).play(),
		bindDrag: (area, config) => bindDrag(area, config, gestures, time, backend?.bind, forced),
		dispose() {
			for (const stop of Array.from(trackScopes.get(fx)?.stops ?? [])) stop()
			scenes?.dispose()
			for (const gesture of Array.from(gestures)) gesture.dispose()
			for (const handle of Array.from(active)) handle.cancel()
		}
	}
	if (!forced && backend?.path === 'ios' && backend.attachScene) trackScopes.set(fx, { attach: backend.attachScene, clock: time, stops: new Set() })
	return fx
}
