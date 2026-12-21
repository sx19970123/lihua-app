import { gradientBinding } from '../effects/gradient'
import { morphBinding } from '../effects/morph'
import type { Claim } from '../core/ownership'
import { channel, clamp, currentValues, isEffect, transforms, type Property, type Values } from '../core/properties'
import type { MotionBindings, MotionGradient, MotionMorph, MotionOperand } from '../types'
import type { expressions } from './expression'
import type { ScenePlan } from './scene-plan'

type Program = ReturnType<typeof expressions>

interface Layer {
	target: UniElement
	bindings: { key: Property, id: number }[]
	frame: Values
}

interface Paint extends Layer {
	effect: MotionGradient | MotionMorph
	morph?: string
}

const supported: Property[] = [...transforms, 'opacity', 'width', 'height', 'borderRadius']

/** 声明期间按目标合并绑定。确定写入权后只保留顺序数组，逐帧求值和提交都不再展开 Map。 */
export function sceneLayers(program: Program, check: () => void) {
	const layers = new Map<UniElement, Layer>()
	const effects = new Map<MotionGradient | MotionMorph, Paint>()

	/** 展开统一缩放并在声明阶段拒绝重复通道。 */
	function bindElement(target: UniElement, bindings: MotionBindings) {
		if (!target || typeof target.style?.setProperty !== 'function' || target.isConnected === false) {
			throw new TypeError('联动目标须为已挂载的可写节点')
		}
		const layer: Layer = layers.get(target) ?? { target, bindings: [], frame: {} }
		const names = Object.keys(bindings) as (keyof MotionBindings)[]
		if (!names.length) throw new RangeError('请指定联动属性')
		for (const name of names) {
			const id = program.number(bindings[name]!)
			const keys: Property[] = name === 'scale' ? ['scaleX', 'scaleY'] : [name]
			for (const key of keys) {
				if (!supported.includes(key)) throw new TypeError('不支持的联动属性 ' + key)
				if (layer.bindings.some(b => b.key === key)) throw new RangeError('重复的联动属性 ' + key)
				layer.bindings.push({ key, id })
			}
		}
		layers.set(target, layer)
	}

	// 微信会将压缩后的循环变量提升到函数作用域。把节点遍历与模块调用分开，只在声明时解析绘制层。
	function bind(target: UniElement | MotionGradient | MotionMorph, spec: MotionBindings | { value?: MotionOperand, blur?: MotionOperand }) {
		check()
		if (!target || !isEffect(target)) return bindElement(target, spec as MotionBindings)
		const morph = morphBinding(target)
		const paint = morph ?? gradientBinding(target)
		const keys = Object.keys(spec) as ('value' | 'blur')[]
		if (!paint || !keys.length || keys.some(key => key !== 'value' && (!morph || key !== 'blur'))) {
			throw new TypeError('联动需要已挂载的绘制层及 value 属性，文字层还支持 blur')
		}
		const layer: Paint = effects.get(target) ?? {
			effect: target, target: paint.node, bindings: [], frame: {}, morph: morph?.driver.id
		}
		for (const key of keys) {
			if (layer.bindings.some(b => b.key === key)) throw new RangeError('重复的联动属性 ' + key)
			layer.bindings.push({ key, id: program.number((spec as { value?: MotionOperand, blur?: MotionOperand })[key]!) })
		}
		effects.set(target, layer)
	}

	/** 动作与连续绑定不能争用同一通道，检查完成前不接管节点。 */
	function seal(actions: { target: UniElement, channels: Set<string> }[]) {
		if (actions.some(action => layers.get(action.target)?.bindings.some(b => action.channels.has(channel(b.key))))) {
			throw new RangeError('一次性动作不能覆盖同组的连续绑定')
		}
		const nodes = Array.from(layers.values())
		const paints = Array.from(effects.values())
		layers.clear()
		effects.clear()
		const claims: Claim[] = nodes.map(({ target, bindings }) => ({ target, keys: new Set(bindings.map(b => channel(b.key))) }))
		for (const { effect, bindings } of paints) claims.push({ target: effect, keys: bindings.map(b => b.key) })
		return { nodes, paints, claims }
	}

	return { bind, seal }
}

/** 先确认所有目标还在并计算整组属性，交给场景统一提交。 */
export function evaluateLayers(program: Program, nodes: Layer[], paints: Paint[]) {
	for (const { target, bindings, frame } of nodes) {
		if (target.isConnected === false) throw new Error('联动目标节点已卸载')
		for (const { key, id } of bindings) frame[key] = clamp(key, program.read(id))
	}
	for (const { target, effect, bindings, frame } of paints) {
		if (!effect.active || target.isConnected === false) throw new Error('绘制层已卸载')
		for (const { key, id } of bindings) frame[key] = clamp(key, program.read(id))
	}
}

/** 布局属性或不受平台支持的绘制层需要回到脚本侧整组求值。 */
export function layerFallback(nodes: Layer[], paints: Paint[], native: boolean) {
	const layout = nodes.some(layer => layer.bindings.some(b => !transforms.includes(b.key) && b.key !== 'opacity'))
	if (paints.length && (layout || !native || paints.some(layer => !layer.morph))) {
		return paints.some(layer => layer.effect.kind === 'motion-morph') ? '文字绘制联动使用通用时钟' : '渐变联动使用通用时钟'
	}
	return layout ? '布局或圆角联动使用通用时钟' : null
}

/** 仅在平台接管或手势需要时创建传输计划。文字层与同一宿主的变换共用节点。 */
export function planLayers(program: Program, nodes: Layer[], paints: Paint[], events: number[]) {
	const targets = nodes.map(layer => layer.target)
	const plan: ScenePlan = {
		version: 1, inputs: program.values.slice(), code: program.code, events,
		layers: nodes.map(({ target, bindings }) => {
			const state = currentValues(target)
			return { base: transforms.map(key => state[key]!), bindings: bindings.slice() }
		})
	}
	for (const layer of paints) {
		if (!layer.morph) break
		let index = targets.indexOf(layer.target)
		if (index < 0) {
			index = targets.push(layer.target) - 1
			plan.layers.push({ base: [0, 0, 0, 1, 1], bindings: [] })
		}
		plan.layers[index].morph = layer.morph
		plan.layers[index].bindings.push(...layer.bindings)
	}
	return { targets, plan }
}
