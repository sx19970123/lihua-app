import { isNativePath } from '../types'
import type { Clock } from '../core/clock'
import { attachTouches } from './touch'
import { claim, release, type Claim } from '../core/ownership'
import { channel } from '../core/properties'
import { prepare, drawDrag, snapped, type Phase, type Gesture, type Bind } from './drag-plan'
import type { DragOptions, DragHandle, ExecutionPath } from '../types'

export function bindDrag(area: UniElement, options: DragOptions, active: Set<DragHandle>, clock: Clock,
	bind: Bind | undefined, forced: boolean, disposing: boolean): DragHandle {
	if (!area) throw new TypeError('需要可接收手势的节点')
	const plan = prepare(options)
	const claims: Claim[] = [{ target: area, keys: ['drag'] }]
	for (const { target, mappings } of plan.layers) {
		claims.push({ target, keys: mappings.map(m => channel(m.key)) })
	}
	let current = plan.initial
	let path: ExecutionPath = 'script'
	let reason: string | null = null
	let driver: Gesture | null = null
	const owner = { cancel: () => handle.dispose() }

	function input(phase: Phase, value: number, velocity: number) {
		if (!active.has(handle)) return
		current = value
		// 原生只回传必要的档位和生命周期。终态同步缓存，避免用 JS 重写每个触摸位置。
		if (isNativePath(driver?.path) && phase !== 'change') drawDrag(plan, current, true)
		if (phase === 'start') options.onStart?.(current)
		if (phase === 'change') options.onChange?.(current)
		if (phase === 'release') options.onRelease?.(current, velocity)
		if (phase === 'complete') options.onComplete?.(current)
		if (phase === 'cancel') options.onCancel?.(current)
	}

	const handle: DragHandle = {
		get active() { return active.has(handle) },
		get path() { return forced ? 'script' : driver?.path ?? path },
		get reason() { return driver?.reason ?? reason },
		get value() { return current },
		set(value) {
			if (!active.has(handle)) return
			if (!Number.isFinite(value)) throw new RangeError('位置须为有限数')
			const next = snapped(plan, value)
			if (current === next) return
			current = next
			driver?.set(current)
			if (isNativePath(driver?.path)) drawDrag(plan, current, true)
		},
		dispose() {
			if (!active.delete(handle)) return
			path = handle.path
			reason = handle.reason
			release(owner, claims)
			const position = driver?.dispose()
			if (typeof position === 'number' && Number.isFinite(position)) {
				drawDrag(plan, position, true)
				current = snapped(plan, position)
			}
			driver = null
		}
	}

	if (disposing) return handle
	active.add(handle)
	try {
		claim(owner, claims)
		if (!handle.active) return handle
		drawDrag(plan, current)
		if (forced || !bind) reason = forced ? '已指定兼容实现' : '当前构建没有原生执行层'
		else {
			try {
				const result = bind(area, plan, input)
				if (typeof result === 'string') reason = result
				else {
					path = result.path ?? 'script'
					driver = result
				}
			} catch (error) {
				reason = '原生手势绑定失败 · ' + String(error)
			}
		}
		if (!driver) {
			driver = attachTouches(area, plan, input, clock, cause => {
				handle.dispose()
				reason = String(cause)
			}, options.onView, forced)
			if (driver.path && !forced) reason = null
		}
		return handle
	} catch (error) {
		handle.dispose()
		throw error
	}
}
