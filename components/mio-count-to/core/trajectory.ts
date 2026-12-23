// y 以行高为单位，blur 为字形虚化半径比例。
export interface Pose {
	y: number
	opacity?: number
	blur?: number
}
export interface Layer extends Pose { char: string, prepareDeep?: boolean, single?: boolean }
export interface Frame extends Required<Pose> { offset: number }
export interface Path { char: string, frames: Frame[] }

export const LIGHT_BLUR = .32
// 一档 200ms。连发时在 50ms 内读到目标，112ms 前恢复静止，余下时间不订阅帧。
export const READABLE = .25
export const ROLL_END = .56

function frame(offset: number, y = 0, opacity = 1, blur = 0): Frame {
	return { offset, y, opacity, blur }
}

function first(layer: Layer): Frame {
	return { offset: 0, y: layer.y, opacity: layer.opacity ?? 1, blur: layer.blur ?? 0 }
}

/** 两位相差 32ms，总错峰最多 56ms。先动的数位先停稳。 */
export function stagger(paths: Path[], rank: number, count: number) {
	if (count <= 1) return
	const gap = Math.min(.16, .28 / (count - 1))
	const delay = rank * gap
	const span = 1 - (count - 1) * gap
	for (const { frames } of paths) {
		for (const f of frames) f.offset = delay + span * f.offset
		if (delay) frames.unshift({ ...frames[0], offset: 0 })
		const last = frames[frames.length - 1]
		if (rank < count - 1) frames.push({ ...last, offset: 1 })
		else last.offset = 1
	}
}

/** 连发时每列只有一个字。加速移出，在速度峰值换字，再从另一侧减速入场。 */
export function rollingDigit(old: Layer | undefined, char: string | undefined, dir: number, previous?: string) {
	// 输入间隔可能比换字时间还短。被打断时直接接入最新数字，避免反复播放旧字的起步段。
	const turn = old && old.char === previous && old.char !== char && !old.single ? .1 : 0
	// 反向时可见的原字从当前姿态回位。尚未移出的字只需恢复占位。
	const returning = old && old.char === char
	const start = returning ? old.y : .17 * dir
	const strength = returning ? old.blur ?? 0 : 1
	const held = old && !old.single && old.blur != null ? { ...old, single: true } : old
	let delay = 0
	function offset(rank: number, count: number) {
		if (count > 1) delay = rank * Math.min(.075, .1 / (count - 1))
	}
	function sample(time: number): Layer[] {
		if (time <= delay) return held ? [held] : []
		const t = time < READABLE ? (time - delay) * READABLE / (READABLE - delay) : time
		if (char == null) {
			if (!old || t >= READABLE) return []
			const progress = t / READABLE
			// 连续改值时随剩余可见度缩短退场距离，避免反复叠加完整行程。
			const distance = old.single && previous == null ? old.opacity ?? 1 : 1
			return [{ char: old.char, single: true, y: old.y - .28 * dir * progress * distance,
				blur: progress, opacity: (old.opacity ?? 1) * (1 - progress) }]
		}
		if (start === 0) return [{ char, y: 0 }]
		if (old && t < turn) {
			const speed = t / turn
			return [{ char: old.char, single: true, y: old.y - .14 * dir * speed * speed, blur: speed, opacity: 1 }]
		}
		// 速度随剩余时间线性下降，位移按平方衰减。居中时笔画已清晰。
		if (t < .35) {
			const speed = (.35 - t) / (.35 - turn)
			return [{ char, single: true, y: start * speed * speed, blur: strength * speed, opacity: 1 }]
		}
		const u = (t - .35) / (ROLL_END - .35)
		const arc = 4 * u * (1 - u)
		return [{ char, single: true, y: -.012 * dir * arc * arc, blur: 0, opacity: 1 }]
	}
	return { offset, sample }
}

/** 新字从柔化轮廓逐渐显实，越过基线后沿原轴回到中心，字号始终不变。 */
export function arrive(layer: Layer | undefined, dir: number) {
	return [
		layer ? first(layer) : frame(0, .36 * dir, 0, 1),
		frame(.12, .28 * dir, .18, 1),
		frame(.24, .155 * dir, .6, 1),
		frame(.36, .048 * dir, .9, .72),
		frame(.44, 0, 1, .48),
		// 越过基线后逐渐减速，在折返点和归位处都接近静止。
		frame(.5, -.023 * dir, 1, LIGHT_BLUR),
		frame(.56, -.036 * dir, 1, .14),
		frame(.62, -.04 * dir, 1, .035),
		frame(.68, -.037 * dir),
		frame(.76, -.027 * dir),
		frame(.84, -.014 * dir),
		frame(.92, -.004 * dir),
		frame(1)
	]
}

/** 旧字移出时先柔化，再隐去。改回原值时从当前姿态折返。 */
export function depart(layer: Layer, dir: number) {
	const origin = first(layer)
	return [origin, frame(.06, -.018 * dir, .96, LIGHT_BLUR), frame(.17, -.09 * dir, .71, .92),
		frame(.26, -.18 * dir, .34, 1), frame(.38, -.32 * dir, 0, 1), frame(1, -.32 * dir, 0, 1)]
}

/** 布局有变化或平台未接管时，按与 Motion 节点关键帧相同的线性区间取样。 */
export function samplePath(path: Path, time: number): Layer {
	const { char, frames } = path
	let i = 1
	while (i < frames.length - 1 && frames[i].offset < time) i++
	const a = frames[i - 1], b = frames[i]
	const t = (time - a.offset) / (b.offset - a.offset)
	return {
		char, y: a.y + (b.y - a.y) * t, opacity: a.opacity + (b.opacity - a.opacity) * t,
		blur: a.blur + (b.blur - a.blur) * t
	}
}
