import { curveFor } from '../../core/easing'
import { interpreter } from '../../scene/expression'
import { clamp, transform, write, type Values } from '../../core/properties'
import { stationary, type AttachScene, type ScenePlan, type SceneTrack } from '../../scene/scene-plan'
import { sample, type Track } from '../../core/timeline'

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

/** 在同一个时间点计算全部输出。已知轨迹只在命令到达时生成关键帧。 */
function sampler(plan: ScenePlan, tracks: SceneTrack[]) {
	const values = plan.inputs.slice()
	const vm = interpreter(plan.code, values)
	const lines = tracks.map(timeline)
	const ends = tracks.map(t => t.direction > 0 ? t.duration - t.position : t.direction < 0 ? t.position : 0)
	const duration = Math.max(0, ...ends)
	function position(t: SceneTrack, ms: number) {
		return Math.min(t.duration, Math.max(0, t.position + ms * t.direction))
	}
	function begin(ms: number) {
		vm.begin()
		for (let i = 0; i < tracks.length; i++) {
			const t = tracks[i]
			values[i] = t.direction ? sample(lines[i], position(t, ms)) : t.value
		}
	}
	function pose(ms: number) {
		begin(ms)
		return plan.layers.map(layer => {
			const frame: Values = {}
			for (const { key, id } of layer.bindings) frame[key] = clamp(key, vm.read(id))
			return frame
		})
	}
	function events(ms: number) {
		begin(ms)
		return plan.events.map(id => plan.code[id].op === 'step' ? vm.read(id) : !!vm.read(id))
	}
	function operand(id: number, ms: number) {
		begin(ms)
		return vm.read(id)
	}
	return { tracks, ends, duration, pose, events, operand, positions: (ms: number) => tracks.map(t => position(t, ms)) }
}

type Sampler = ReturnType<typeof sampler>

// 两端与中点可能都在平坦段。按表达式依赖顺序补齐拐点，后续映射也能看到前序的折返。
function expressionBreaks(plan: ScenePlan, run: Sampler, points: Set<number>) {
	const needed = new Set(plan.layers.flatMap(layer => layer.bindings.map(b => b.id)))
	const { code } = plan
	// 仅为样式预采样。事件中的短路分支不能提前求值。
	for (let i = code.length - 1; i >= 0; i--) {
		const { op, args } = code[i]
		if (needed.has(i) && op !== 'input' && op !== 'constant') args.forEach(id => needed.add(id))
	}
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
function keyframes(plan: ScenePlan, run: Sampler) {
	const { duration, pose } = run
	const layers: Keyframe[][] = plan.layers.map(() => [])
	const bases = plan.layers.map(({ base: [x, y, rotate, scaleX, scaleY], bindings }) =>
		bindings.some(b => b.key !== 'opacity') ? { x, y, rotate, scaleX, scaleY } : null)
	function append(ms: number, frames: Values[]) {
		if (layers[0].length >= 512) throw new RangeError('联动关键帧过多')
		frames.forEach((frame, i) => {
			const point: Keyframe = { offset: ms / duration }
			if (bases[i]) point.transform = transform(frame, bases[i]!)
			if (frame.opacity != null) point.opacity = frame.opacity
			layers[i].push(point)
		})
	}
	function split(a: number, left: Values[], b: number, right: Values[], depth: number) {
		const mid = (a + b) / 2
		const center = pose(mid)
		function differs(actual: Values[], t: number) {
			return plan.layers.some(({ bindings }, i) => bindings.some(({ key }) => {
				const tolerance = key === 'opacity' || key === 'scaleX' || key === 'scaleY' ? .0005 : .04
				return Math.abs(left[i][key]! * (1 - t) + right[i][key]! * t - actual[i][key]!) > tolerance
			}))
		}
		// 对称缓动和两端都被限幅的透明度在中点恰好落在线上。
		if (differs(center, .5) || differs(pose((a + mid) / 2), .25) || differs(pose((mid + b) / 2), .75)) {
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
		if (duration / stride > 500) throw new RangeError('联动轨迹过长或振荡过快')
		for (let ms = stride; ms < duration; ms += stride) points.add(ms)
		expressionBreaks(plan, run, points)
	}
	let start = 0, from = pose(0)
	append(0, from)
	for (const end of Array.from(points).sort((a, b) => a - b)) {
		const to = pose(end)
		split(start, from, end, to, 14)
		start = end
		from = to
	}
	return layers
}

export const attachWebScene: AttachScene = (targets, plan, notify, clock) => {
	const elements = targets as unknown as Element[]
	if (!elements.length || elements.some(node => typeof node.animate !== 'function' ||
		node.ownerDocument !== elements[0].ownerDocument)) return '联动节点需要同一个文档中的 Web Animations'
	// 不把条件跳变平滑成过渡，也不跳过除零检查。事件本身可以在浏览器时间线上按帧判断。
	if (plan.code.some(i => i.op === 'when' || (i.op === 'div' &&
		(plan.code[i.args[1]].op !== 'constant' || plan.code[i.args[1]].args[0] === 0)))) {
		return '条件切换或动态除数使用通用时钟'
	}
	const animations: Animation[] = []
	let off: (() => void) | null = null
	let revision = 0, ended = false, start: number | null = null, last = 0
	let run = sampler(plan, plan.inputs.map(stationary))
	function stop() {
		off?.()
		off = null
		for (const item of animations.splice(0)) {
			item.onfinish = item.oncancel = null
			item.cancel()
		}
	}
	function elapsed() {
		if (!animations.length) return last
		for (const item of animations) {
			const ms = item.currentTime
			if (typeof ms === 'number' && Number.isFinite(ms)) {
				last = Math.max(0, Math.min(ms, run.duration))
				return last
			}
		}
		const now = elements[0].ownerDocument?.timeline?.currentTime
		if (start == null || typeof now !== 'number' || !Number.isFinite(now)) return null
		last = Math.max(0, Math.min(now - start, run.duration))
		return last
	}
	function paint(ms: number) {
		const pose = run.pose(ms)
		if (targets.some(node => node.isConnected === false)) throw new Error('联动目标节点已卸载')
		pose.forEach((frame, i) => write(targets[i], frame, true))
	}
	function frame(ms: number) {
		return { revision, positions: run.positions(ms), events: run.events(ms) }
	}
	paint(0)
	return {
		path: 'web',
		update(id, tracks) {
			if (ended) return false
			stop()
			revision = id
			last = 0
			run = sampler(plan, tracks)
			const { duration } = run
			if (!duration) { paint(0); return true }
			const points = keyframes(plan, run)
			let events = run.events(0), previous = 0
			const origin = elements[0].ownerDocument?.timeline?.currentTime
			start = typeof origin === 'number' && Number.isFinite(origin) ? origin : null
			function abort(error: unknown) {
				// 条件求值也可能溢出。此时不能再次求值或提交异常帧。
				last = previous
				stop()
				notify({ revision, positions: run.positions(previous), events, error: String(error) })
			}
			function report(cancel: boolean) {
				if (ended || revision !== id || !animations.length) return
				// cancel 会清掉 currentTime。整组取消且文档也不活跃时，从最后一次有效读数接回。
				const ms = cancel ? elapsed() ?? last : duration
				if (targets.some(n => n.isConnected === false)) return abort('联动目标节点已卸载')
				let next
				try {
					next = frame(ms)
					if (!cancel) paint(ms)
				} catch (error) { return abort(error) }
				last = ms
				stop()
				notify(cancel ? { ...next, fallback: '浏览器中断了联动' } : next)
			}
			let pending = elements.length
			for (let i = 0; i < elements.length; i++) {
				const item = elements[i].animate(points[i], { duration, fill: 'both', easing: 'linear' })
				if (!item || typeof item.cancel !== 'function') return false
				animations.push(item)
				if (start != null) item.startTime = start
				item.onfinish = () => { if (--pending === 0) report(false) }
				item.oncancel = () => report(true)
			}
			// 只有阈值或多段到站需要检查时钟。样式仍全程由浏览器更新。
			if (events.length || run.ends.some(end => end > 0 && end < duration)) {
				off = clock.subscribe(() => {
					if (ended || revision !== id) return
					const ms = elapsed()
					if (ms == null || ms >= duration) return
					let next: typeof events
					try { next = run.events(ms) } catch (error) { return abort(error) }
					const changed = next.some((v, i) => v !== events[i]) ||
						run.ends.some(end => end > previous && end <= ms)
					previous = ms
					events = next
					if (changed) notify({ revision, positions: run.positions(ms), events })
				})
			}
			return true
		},
		read() {
			const ms = elapsed()
			return ms == null ? null : frame(ms)
		},
		dispose() { ended = true; stop() }
	}
}
