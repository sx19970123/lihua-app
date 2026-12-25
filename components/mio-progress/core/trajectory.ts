import type { Keyframe } from '@/shared/mio/motion/types'
import type { WaveKind } from './fog'

/** 雾层与基础扫光共用轨迹，ease 描述到达该帧之前的区间。 */
export function waveFrames(kind: WaveKind, width: number): Keyframe[] {
	if (kind === 'finish') return [
		{ x: -width, opacity: 0 },
		{ offset: .15, x: -.76 * width, opacity: .55 },
		{ offset: .54, x: .01 * width, opacity: .95 },
		{ offset: .78, x: .29 * width, opacity: .46 },
		{ x: .46 * width, opacity: 0 }
	]
	return [
		{ x: -width, opacity: 0 },
		{ offset: .12, x: -.84 * width, opacity: .58, ease: 'ease-out' },
		{ offset: .58, x: .12 * width, opacity: 1, ease: [.36, .12, .77, .5] },
		{ offset: .87, x: .85 * width, opacity: 0, ease: 'ease-out' },
		{ x: .85 * width, opacity: 0 }
	]
}
