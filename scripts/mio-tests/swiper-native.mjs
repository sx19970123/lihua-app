import { setImmediate as flush } from 'node:timers/promises'
import { harmonyRuntime } from './harmony-runtime.mjs'
import { mioSource } from './runtime.mjs'
import { finger } from './swiper-view.mjs'

const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))

// 用真实 ArkTS 识别器和场景执行触摸。只替换系统帧时钟、原生节点，统计跨桥调用。
export async function nativeSwiper({ legacy, rejectScene, rejectPlan, fallbackClock } = {}) {
    const native = await harmonyRuntime()
    const { runtime } = native
    const calls = [], plans = [], drivers = []
    let receive
    const backend = createBridge({
        prepareMotionNode: native.prepare, stopMotion: native.stop,
        listenMotionScenes(fn) {
            receive = fn
            native.listenScenes((id, data) => {
                calls.push(JSON.parse(data).phase ?? 'scene')
                fn(id, data)
            })
        },
        attachMotionFollow(id, area, data) {
            drivers.push(id)
            return !legacy && native.follow(id, area, data)
        },
        attachMotionScene(id, data) {
            const plan = JSON.parse(data)
            plans.push(plan)
            return !(rejectScene && plan.follow) && !rejectPlan?.(plan) && native.scene(id, data)
        },
        readMotionScene(...args) { calls.push('read'); return native.read(...args) },
        updateMotionScene(...args) { calls.push('update'); return native.update(...args) }
    }, 'harmony')
    const clock = {
        now: () => runtime.now,
        subscribe() { throw Error('轮播意外使用脚本帧时钟') }
    }
    function touch(track, type, x, y = 20, ms = 10, id = 1) {
        runtime.now += ms
        const event = finger(x, y, id, type === 'end' || type === 'cancel')
        track['onTouch' + type]({ ...event, type: 'touch' + type, timeStamp: runtime.now })
    }
    async function advance(ms) {
        await flush()
        runtime.now += ms
        for (const source of [...runtime.displays]) source.frame?.({ timestamp: runtime.now * 1e6 })
        await flush()
    }
    const unavailable = () => receive(drivers.at(-1), JSON.stringify({ phase: 'unavailable' }))
    return { calls, plans, drivers, touch, advance, unavailable, displays: runtime.displays,
        engine: settings => createMotionEngine(settings, backend, fallbackClock ?? clock) }
}
