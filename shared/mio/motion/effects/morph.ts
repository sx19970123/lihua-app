import { fitsDigits, morphPlan, type MorphPlan } from './morph-plan'
import { cancelWriter, claim, cleanup, release } from '../core/ownership'
import { clamp } from '../core/properties'
import type { MorphTextOptions, MotionMorph, MotionTarget, PlatformPath } from '../types'

export interface MorphDriver {
	path: PlatformPath
	/** 原生时钟通过 id 解析本地纹理。 */
	id?: string
	write(value?: number, blur?: number): void
	retarget(to: string): void
	dispose(): void
}

export type AttachMorph = (node: UniElement, plan: MorphPlan, context?: CanvasRenderingContext2D) => MorphDriver | string

const bindings = new WeakMap<MotionTarget, { node: UniElement, driver: MorphDriver }>()

/** 仅挂载成功的句柄可提交给时间线和场景。 */
export function morphBinding(target: MotionTarget) {
	return bindings.get(target)
}

/** 每个宿主只有一个文字层。替换或释放时同时撤销进度与前景虚化的写入权。 */
export function mountMorph(active: Set<MotionMorph>, attach: AttachMorph | undefined, node: UniElement,
	options: MorphTextOptions): MotionMorph {
	if (!node || node.isConnected === false || !node.style?.setProperty) throw new TypeError('文字融合需要已挂载的独立宿主')
	const plan = morphPlan(options)
	const count = options.from?.length
	const claims = [{ target: node, keys: ['morph'] }]
	const owner = { cancel: dispose }
	let driver: MorphDriver | undefined
	let value = 0, blur = 0, revision = 0
	let reason: string | null = null
	let closing = false

	/** 两个通道可以分属不同的任务，同一时间线只合成一次。 */
	function stop() {
		cleanup([() => cancelWriter(handle, 'value'), () => cancelWriter(handle, 'blur')])
	}

	/** 先撤下画面再通知取消，允许取消回调重新挂载。 */
	function dispose() {
		if (!active.delete(handle)) return
		revision++
		closing = true
		release(owner, claims)
		bindings.delete(handle)
		const previous = driver
		driver = undefined
		try { previous?.dispose() } finally {
			try { stop() } finally { closing = false }
		}
	}

	const handle: MotionMorph = {
		kind: 'motion-morph',
		get active() { return active.has(handle) },
		get path() { return driver?.path ?? 'instant' },
		get reason() { return reason },
		get value() { return value },
		get blur() { return blur },
		write(progress, radius) {
			if (closing) return
			if (!driver || node.isConnected === false) throw new Error('文字绘制层已释放或宿主已卸载')
			if ((progress !== undefined && !Number.isFinite(progress)) || (radius !== undefined && !Number.isFinite(radius))) {
				throw new RangeError('融合进度和虚化半径必须是有限数')
			}
			const next = progress === undefined ? undefined : Math.min(1, Math.max(0, progress))
			const soft = radius === undefined ? undefined : clamp('blur', radius)
			driver.write(next, soft)
			value = next ?? value
			blur = soft ?? blur
		},
		retarget(to) {
			if (!driver || closing) return false
			if (!fitsDigits(to, count) || node.isConnected === false) {
				reason = '无法在当前字位内换文，显示目标文字'
				dispose()
				return false
			}
			const turn = ++revision
			stop()
			if (!driver || turn !== revision) return false
			try {
				driver.retarget(to)
				value = 0
				return true
			} catch (error) {
				reason = String(error)
				dispose()
				return false
			}
		},
		dispose
	}
	Object.freeze(handle)
	if (!attach || typeof plan === 'string') {
		reason = typeof plan === 'string' ? plan : '当前构建没有文字绘制层，显示目标文字'
		// 例如 99 → 100 无法复用当前字位，必须先移除旧一轮留在宿主上的图层。
		if (attach) cancelWriter(node, 'morph')
		return handle
	}
	active.add(handle)
	try {
		claim(owner, claims)
		if (!handle.active) return handle
		const result = attach(node, plan, options.context)
		if (typeof result === 'string') reason = result
		else {
			driver = result
			bindings.set(handle, { node, driver })
			return handle
		}
	} catch (error) { reason = String(error) }
	dispose()
	return handle
}
