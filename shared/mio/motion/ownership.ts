import type { MotionTarget } from './types'

interface Writer {
	cancel(): void
}

export interface Claim {
	target: MotionTarget
	keys: Iterable<string>
}

const writers = new WeakMap<MotionTarget, Map<string, Writer>>()

/** 整组交接，防止同一条时间线中只剩下半组节点还在运动。 */
export function claim(owner: Writer, claims: Claim[]): boolean {
	const conflicts = new Set<Writer>()
	for (const { target, keys } of claims) {
		let map = writers.get(target)
		if (!map) {
			map = new Map()
			writers.set(target, map)
		}
		for (const key of keys) {
			const prior = map.get(key)
			if (prior && prior !== owner) conflicts.add(prior)
			map.set(key, owner)
		}
	}
	conflicts.forEach(previous => previous.cancel())
	return conflicts.size > 0
}

export function release(owner: Writer, claims: Claim[]) {
	for (const { target, keys } of claims) {
		const map = writers.get(target)
		for (const key of keys) {
			if (map?.get(key) === owner) map.delete(key)
		}
	}
}
