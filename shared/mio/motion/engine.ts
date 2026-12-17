import { clock, type Clock } from './clock'
import { bindDrag } from './drag'
import type { Bind } from './drag-plan'
import { play, type Submit } from './playback'
import { effect } from './properties'
import { timeline } from './timeline'
import type { DragHandle, Motion, MotionOptions, PlatformPath, Playback, PlaybackOptions } from './types'

export interface Backend {
	path: PlatformPath
	submit: Submit
	bind?: Bind
}

export function createMotionEngine(options: MotionOptions = {}, backend?: Backend, time: Clock = clock): Motion {
	const forced = options.driver === 'script'
	const active = new Set<Playback>()
	const gestures = new Set<DragHandle>()

	function build(settings: PlaybackOptions = {}) {
		return timeline(settings, plan => play(plan, settings, active, time, backend, forced))
	}

	return {
		effect,
		timeline: build,
		set: (target, props) => build().set(target, props).play(),
		to: (target, props) => build(props).to(target, props).play(),
		fromTo: (target, from, to) => build(to).fromTo(target, from, to).play(),
		keyframes: (target, frames, timing = {}) => build(timing).keyframes(target, frames, timing).play(),
		bindDrag: (area, config) => bindDrag(area, config, gestures, time, backend?.bind, forced),
		dispose() {
			for (const gesture of Array.from(gestures)) gesture.dispose()
			for (const handle of Array.from(active)) handle.cancel()
		}
	}
}
