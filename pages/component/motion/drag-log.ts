import { ref } from 'vue'
import type { Clock } from '@/shared/mio/motion/core/clock'
import type { DragCase } from './scenes'

const PREFIX = '[MIO-DRAG] '
const STORAGE = 'mio.motion.lab.drags.v1'
const KEEP = 40
const MAX_INTERVALS = 4096

type Start = {
	run: number
	group: DragCase
	driver: 'auto' | 'script'
	path: string
	readout: boolean
	from: number
}
type End = 'release' | 'end' | 'cancel' | 'reset' | 'hide' | 'unmount' | 'regrab' | 'resize'

function ms(n: number) {
	return Math.round(n * 10) / 10
}

// 首尾通常不足一整帧，单列等待时间。只在手势结束后计算分位数。
function intervals() {
	const gaps: number[] = []
	let count = 0, first = 0, last = 0, max = 0, peakAt = 0, over25 = 0, over40 = 0
	function add(elapsed: number) {
		if (count === 0) first = elapsed
		else {
			const gap = elapsed - last
			if (gaps.length < MAX_INTERVALS) gaps.push(gap)
			if (gap > max) { max = gap; peakAt = last }
			if (gap > 25) over25++
			if (gap > 40) over40++
		}
		count++
		last = elapsed
	}
	function summary(duration: number) {
		gaps.sort((a, b) => a - b)
		const percentile = (p: number) => gaps.length ? ms(gaps[Math.ceil(gaps.length * p) - 1]) : null
		return {
			count, first: count ? ms(first) : null, tail: count ? ms(duration - last) : null,
			p50: percentile(0.5), p95: percentile(0.95), max: count > 1 ? ms(max) : null,
			peakAt: count > 1 ? ms(peakAt) : null, over25, over40, capped: count > MAX_INTERVALS + 1
		}
	}
	return { add, summary }
}

function deviceInfo() {
	try {
		const { osName, osVersion, deviceModel } = uni.getDeviceInfo()
		return { osName, osVersion, deviceModel }
	} catch { return {} }
}

/** 每个调试页独立持有。拖动时只写普通数字，不测布局、不刷界面、不增加原生通知。 */
export function createDragLog(clock: Clock) {
	const enabled = ref(false)
	const size = ref(0)
	const message = ref('')
	const session = Date.now()
	const history: string[] = []
	let serial = 0
	let loaded = false
	let dirty = false
	let saveTimer: ReturnType<typeof setTimeout> | null = null
	let device: ReturnType<typeof deviceInfo>
	let active: ReturnType<typeof capture> | null = null

	function load() {
		if (loaded) return
		loaded = true
		device = deviceInfo()
		try {
			const text = uni.getStorageSync(STORAGE)
			if (typeof text === 'string') {
				for (const line of text.split('\n').slice(-KEEP)) if (line.startsWith(PREFIX)) history.push(line)
			}
		} catch { /* 没有本地存储时仍可复制本页记录。 */ }
		size.value = history.length
	}

	function save() {
		if (saveTimer != null) clearTimeout(saveTimer)
		saveTimer = null
		if (!dirty || active) return
		try {
			if (history.length) uni.setStorageSync(STORAGE, history.join('\n'))
			else uni.removeStorageSync(STORAGE)
			dirty = false
		} catch { message.value = '本机保存失败，离页前请复制日志。' }
	}

	function capture(meta: Start) {
		const started = clock.now()
		const time = Date.now()
		const frames = intervals()
		const changes = intervals()
		let current = meta.from, distance = 0, maxJump = 0, direction = 0, turns = 0
		let batch = 0, maxBatch = 0, stageUpdates = 0
		const bound = meta.group === 'F' || meta.group === 'G'
		let pending = -1, flushes = 0, totalWait = 0, maxWait = 0
		const unsubscribe = clock.subscribe(now => {
			frames.add(now - started)
			batch = 0
		})
		function input(value: number) {
			const now = clock.now()
			changes.add(now - started)
			if (bound && pending < 0) pending = now
			const delta = value - current
			if (delta && direction * delta < 0) turns++
			if (delta) direction = delta
			distance += Math.abs(delta)
			maxJump = Math.max(maxJump, Math.abs(delta))
			current = value
			maxBatch = Math.max(maxBatch, ++batch)
		}
		// 同一轮多次写入只等一次，量到父页绑定值的 post watcher，无法推断合成和上屏时间。
		function modelFlushed() {
			if (pending < 0) return
			const wait = clock.now() - pending
			pending = -1
			flushes++
			totalWait += wait
			maxWait = Math.max(maxWait, wait)
		}
		function finish(reason: End, to: number | null) {
			const duration = clock.now() - started
			unsubscribe()
			const row = {
				v: 1, session, id: ++serial, time, ...device, ...meta, reason, to, duration: ms(duration),
				clock: typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function' ? 'raf' : 'timer',
				frames: frames.summary(duration), changes: meta.group === 'A' ? null : {
					...changes.summary(duration), distance, maxJump, turns, maxBatch
				},
				stageUpdates: meta.group === 'G' ? null : stageUpdates,
				model: bound ? { flushes, avgWait: flushes ? ms(totalWait / flushes) : null,
					maxWait: flushes ? ms(maxWait) : null, pending: pending >= 0 } : null
			}
			const line = PREFIX + JSON.stringify(row)
			console.log(line)
			if (history.length === KEEP) history.shift()
			history.push(line)
			size.value = history.length
			message.value = meta.group + ' · ' + Math.round(duration) + ' ms · ' +
				(row.changes ? '数值回调 ' + row.changes.count + ' 次' : '未订阅数值回调')
			dirty = true
			if (saveTimer != null) clearTimeout(saveTimer)
			saveTimer = setTimeout(save, 500)
		}
		return { run: meta.run, input, finish, modelFlushed, stageUpdated() { stageUpdates++ } }
	}

	function end(run: number, reason: End, to: number | null = null) {
		if (!active || active.run !== run) return
		const previous = active
		active = null
		previous.finish(reason, to)
	}
	function start(meta: Start) {
		if (!enabled.value) return
		load()
		if (active) end(active.run, 'regrab')
		active = capture(meta)
	}
	function clear() {
		history.length = size.value = 0
		message.value = ''
		dirty = true
		save()
	}
	function copy() {
		if (!history.length) return
		const fail = () => { message.value = '复制失败，可在控制台搜索 [MIO-DRAG]。' }
		try {
			uni.setClipboardData({ data: history.join('\n'), fail })
		} catch { fail() }
	}
	return {
		enabled, size, message, load, save, start, end, clear, copy,
		input(run: number, value: number) { if (active?.run === run) active.input(value) },
		stageUpdated(run: number) { if (active?.run === run) active.stageUpdated() },
		modelFlushed() { active?.modelFlushed() }
	}
}

export type DragLog = ReturnType<typeof createDragLog>
