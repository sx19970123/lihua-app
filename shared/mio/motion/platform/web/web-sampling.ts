import { curveFor } from '../../core/easing'
import { mergeChanges, type Change } from '../../core/activity'
import { interpreter } from '../../scene/expression'
import { clamp, transform, type Values } from '../../core/properties'
import type { SceneEvent, ScenePlan, SceneTrack } from '../../scene/scene-plan'
import { sample, type Track } from '../../core/timeline'

/** 将跨端序列化的曲线还原为本地可采样的轨道。 */
function timeline(track: SceneTrack): Track {
	return {
		key: 'value', implicit: false,
		spans: track.spans.map(span => {
			const [type, a, b, c, d] = span.curve
			return {
				...span,
				curve: curveFor(type === 0 ? 'linear' : type === 1 ? [a, b, c, d] :
					{ stiffness: a, damping: b, velocity: c }, span.end - span.start)
			}
		})
	}
}

/** 表达式按依赖顺序编译。反向走一遍，同时保留短路条件两侧可能用到的输入。 */
function dependencies(plan: ScenePlan, roots: number[]) {
	const needed = new Set(roots)
	for (let i = plan.code.length - 1; i >= 0; i--) {
		if (!needed.has(i)) continue
		const { op, args } = plan.code[i]
		if (op !== 'input' && op !== 'constant') for (const id of args) needed.add(id)
	}
	return needed
}

/** 同一声明只解析一次事件依赖。全部输入都参与时直接复用整组的变化区间。 */
export function eventInputs(plan: ScenePlan) {
	if (!plan.events.length) return null
	const inputs: number[] = []
	for (const id of dependencies(plan, plan.events)) {
		const { op, args } = plan.code[id]
		if (op === 'input') inputs.push(args[0])
	}
	return inputs.length === plan.inputs.length ? null : inputs
}

/** 将指定输入的变化区间投影到本次浏览器播放的时间轴。 */
function changesFor(tracks: SceneTrack[], indices?: number[]) {
	const spans: Change[] = []
	const count = indices ? indices.length : tracks.length
	for (let i = 0; i < count; i++) {
		const track = tracks[indices ? indices[i] : i]
		for (const span of track.spans) {
			if (span.from === span.to) continue
			const a = (span.start - track.position) * track.direction
			const b = (span.end - track.position) * track.direction
			if (Math.max(a, b) > 0) spans.push({ start: Math.max(0, Math.min(a, b)), end: Math.max(a, b) })
		}
	}
	return mergeChanges(spans)
}

/** 在同一个时间点计算全部输出。已知轨迹只在命令到达时生成关键帧。 */
export function sampler(plan: ScenePlan, tracks: SceneTrack[], watched = eventInputs(plan)) {
	const values = plan.inputs.slice()
	const vm = interpreter(plan.code, values)
	const lines = tracks.map(t => t.direction ? timeline(t) : null)
	const ends = tracks.map(t => t.direction > 0 ? t.duration - t.position : t.direction < 0 ? t.position : 0)
	const duration = Math.max(0, ...ends)
	const changes = changesFor(tracks)
	const eventChanges = watched ? changesFor(tracks, watched) : changes
	// 将文档时间转换为轨道局部时间，较短的轨道停在端点。
	function position(t: SceneTrack, ms: number) {
		return Math.min(t.duration, Math.max(0, t.position + ms * t.direction))
	}
	// 一次采样共用表达式缓存，避免不同节点重复求值。
	function begin(ms: number, indices?: number[] | null) {
		vm.begin()
		const count = indices ? indices.length : tracks.length
		for (let k = 0; k < count; k++) {
			const i = indices ? indices[k] : k
			const t = tracks[i]
			values[i] = t.direction ? sample(lines[i]!, position(t, ms)) : t.value
		}
	}
	/** 写入调用方的临时帧，生成关键点和向宿主写样式各自持有缓冲区。 */
	function pose(ms: number, frames: Values[]) {
		begin(ms)
		for (let i = 0; i < plan.layers.length; i++) {
			const frame = frames[i] ??= {}
			for (const { key, id } of plan.layers[i].bindings) frame[key] = clamp(key, vm.read(id))
		}
		return frames
	}
	/** 只有越过阈值时才复制上次的事件数组。读取快照始终返回独立的值。 */
	function events(ms: number, previous?: SceneEvent[]) {
		let result = previous ?? []
		if (!plan.events.length) return result
		begin(ms, watched)
		for (let i = 0; i < plan.events.length; i++) {
			const id = plan.events[i]
			const value = plan.code[id].op === 'step' ? vm.read(id) : !!vm.read(id)
			if (value === result[i]) continue
			if (result === previous) result = result.slice()
			result[i] = value
		}
		return result
	}
	// 求取指定的中间结果以定位映射和限幅拐点。
	function operand(id: number, ms: number) {
		begin(ms)
		return vm.read(id)
	}
	return { tracks, ends, changes, eventChanges, duration, pose, events, operand, positions: (ms: number) => tracks.map(t => position(t, ms)) }
}

type Sampler = ReturnType<typeof sampler>

// 两端与中点可能都在平坦段。按表达式依赖顺序补齐拐点，后续映射也能看到前序的折返。
function expressionBreaks(plan: ScenePlan, run: Sampler, points: Set<number>) {
	const needed = dependencies(plan, plan.layers.flatMap(layer => layer.bindings.map(b => b.id)))
	const { code } = plan
	// 在已有分段内按输入值查找跨过边界的时刻。
	function cut(id: number, keys: number[]) {
		if (code[id].op === 'constant') return
		if (keys.length > 512) throw new RangeError('联动分段点过多')
		const edges = Array.from(points).sort((a, b) => a - b)
		let start = 0, from = run.operand(id, 0)
		for (const end of edges) {
			const to = run.operand(id, end)
			for (const key of keys) {
				if (key <= Math.min(from, to) || key >= Math.max(from, to)) continue
				let lo = start, hi = end
				let ms = start + (end - start) * ((key - from) / (to - from))
				for (let j = 0; j < 24; j++) {
					const v = run.operand(id, ms)
					if (v === key) break
					if ((v < key) === (from < to)) lo = ms
					else hi = ms
					ms = (lo + hi) / 2
				}
				points.add(ms)
				if (points.size >= 512) throw new RangeError('联动关键帧过多')
			}
			start = end
			from = to
		}
	}
	code.forEach(({ op, args, input }, i) => {
		if (!needed.has(i)) return
		const [a, b, c] = args
		// 两点映射和限幅也可能相减得到窄峰，两个端点都需保留。
		if (op === 'map') cut(a, input!)
		if (op === 'clamp') cut(a, [code[b].args[0], code[c].args[0]])
		if (op === 'abs') cut(a, [0])
		if (op === 'hypot' || (op === 'mul' && code[a].op !== 'constant' && code[b].op !== 'constant')) {
			cut(a, [0])
			if (a !== b) cut(b, [0])
		}
	})
}

// 线性段只留端点。对拐点和曲线细分，限制预采样成本，无法保持精度时整组交回脚本。
export function keyframes(plan: ScenePlan, run: Sampler) {
	const { duration, pose } = run
	const layers: Keyframe[][] = plan.layers.map(() => [])
	const bases = plan.layers.map(({ base: [x, y, rotate, scaleX, scaleY], bindings }) =>
		bindings.some(b => b.key !== 'opacity') ? { x, y, rotate, scaleX, scaleY } : null)
	// 写入独立的浏览器关键点，不保留临时帧引用。
	function append(ms: number, frames: Values[]) {
		if (layers[0].length >= 512) throw new RangeError('联动关键帧过多')
		for (let i = 0; i < frames.length; i++) {
			const frame = frames[i]
			const point: Keyframe = { offset: ms / duration }
			if (bases[i]) point.transform = transform(frame, bases[i]!)
			if (frame.opacity != null) point.opacity = frame.opacity
			layers[i].push(point)
		}
	}
	// 透明度和比例使用比像素位移更小的误差阈值。
	function differs(left: Values[], right: Values[], actual: Values[], t: number) {
		for (let i = 0; i < plan.layers.length; i++) {
			for (const { key } of plan.layers[i].bindings) {
				const tolerance = key === 'opacity' || key === 'scaleX' || key === 'scaleY' ? .0005 : .04
				if (Math.abs(left[i][key]! * (1 - t) + right[i][key]! * t - actual[i][key]!) > tolerance) return true
			}
		}
		return false
	}
	const centers: Values[][] = []
	const probe: Values[] = []
	/** 子区间仍要引用父区间中点，按递归深度分配。两个四分点只做比较，共用一份。 */
	function split(a: number, left: Values[], b: number, right: Values[], depth: number) {
		const mid = (a + b) / 2
		const center = pose(mid, centers[depth] ??= [])
		// 对称缓动和两端都被限幅的透明度在中点恰好落在线上。
		if (differs(left, right, center, .5) || differs(left, right, pose((a + mid) / 2, probe), .25) ||
			differs(left, right, pose((mid + b) / 2, probe), .75)) {
			if (!depth) throw new RangeError('联动变化过快')
			split(a, left, mid, center, depth - 1)
			split(mid, center, b, right, depth - 1)
		} else append(b, right)
	}
	const points = new Set([duration])
	let stride = 24
	for (const t of run.tracks) {
		for (const span of t.spans) {
			if (span.curve[0] === 2) {
				const frequency = Math.sqrt(Math.max(0, span.curve[1] - (span.curve[2] / 2) ** 2))
				if (frequency > 0) stride = Math.min(stride, 500 * Math.PI / frequency)
			}
			if (span.start === span.end) throw new RangeError('瞬变轨迹使用通用时钟')
			for (const edge of [span.start, span.end]) {
				const ms = (edge - t.position) * t.direction
				if (ms > 0 && ms < duration) points.add(ms)
			}
		}
	}
	const linear = plan.code.every(i => ['input', 'constant', 'add', 'sub', 'lt', 'lte', 'gt', 'gte', 'eq', 'and', 'or'].includes(i.op)) &&
		run.tracks.every(t => t.spans.every(s => s.curve[0] === 0))
	if (!linear) {
		for (const { start, end } of run.changes) {
			const count = Math.ceil((end - start) / stride)
			if (count > 500) throw new RangeError('联动轨迹过长或振荡过快')
			for (let i = 1; i < count; i++) points.add(start + i * stride)
			if (points.size > 512) throw new RangeError('联动关键帧过多')
		}
		expressionBreaks(plan, run, points)
	}
	let start = 0, from = pose(0, [])
	let to: Values[] = []
	append(0, from)
	for (const end of Array.from(points).sort((a, b) => a - b)) {
		pose(end, to)
		split(start, from, end, to, 14)
		start = end
		const previous = from
		from = to
		to = previous
	}
	return layers
}
