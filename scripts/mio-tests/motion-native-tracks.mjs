import assert from 'node:assert/strict'
import test from 'node:test'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const timing = { duration: 200, ease: 'linear' }

function node() {
    const values = {}
    return { values, style: { setProperty(name, value) { values[name] = value } } }
}

for (const [path, target, platform] of [
    ['android', 'APP-ANDROID', 'Android'],
    ['harmony', 'APP-HARMONY', '鸿蒙']
]) {
    const source = name => import(mioSource('shared/mio/motion/' + name + '.ts', new Set(['APP', target])))
    const { createBridge } = await source('platform/native/bridge')
    const { createMotionEngine } = await source('core/engine')

    function rig(options = {}) {
        const time = frameClock()
        const plans = [], staged = [], stopped = [], paints = []
        const plugin = {
            prepareMotionNode(_, view) { staged.push(view); return !view.reject },
            playMotion(id, data, done) { plans.push({ id, ...JSON.parse(data), done }); return true },
            stopMotion(id) { stopped.push(id) },
            attachMotionGradient(id) { paints.push(id); return true },
            attachMotionMorph(id) { paints.push(id); return true },
            setMotionGradient() { return true }, setMotionMorph() { return true }, retargetMotionMorph() { return true },
            detachMotionGradient() {}, detachMotionMorph() {}
        }
        const bridge = createBridge(plugin, path)
        return { ...time, fx: createMotionEngine(options, bridge, time.clock), plugin, plans, staged, stopped, paints }
    }

    test(platform + ' 保留原始弹簧、整圈和镜像，反向时沿用相位，迟到的旧结束消息不能结束新任务', () => {
        const { fx, plans, staged, stopped, frames, advance } = rig()
        const a = node(), b = node()
        const job = fx.timeline({ repeat: 2, yoyo: true, frameRate: 'maximum' })
            .to(a, { rotate: 720, duration: 200, ease: { stiffness: 80, damping: 11, velocity: -2 } })
            .to(b, { ...timing, scaleX: -1 }, 0).play()
        assert.equal(job.path, path)
        assert.equal(frames.size, 0)
        assert.deepEqual(staged, [a, b])
        const [first] = plans
        assert.deepEqual([first.repeat, first.yoyo, first.preferHighFrameRate], [2, true, true])
        const [spin, flip] = first.layers.map(layer => layer.tracks[0].spans[0])
        assert.deepEqual(spin.curve, [2, 80, 11, -2])
        assert.deepEqual([spin.to, flip.to], [720, -1])
        advance(230)
        job.reverse()
        assert.deepEqual(stopped, [first.id])
        assert.deepEqual([plans[1].position, plans[1].backwards], [230, true])
        first.done('旧任务已取消')
        assert.equal(job.state, 'running')
        plans[1].done('')
        assert.equal(job.state, 'finished')
        fx.dispose()
    })

    test(platform + ' 不支持的属性、用户回调及不可解析的节点都整组走通用时钟，不遗留已暂存目标', () => {
        const { fx, plans, staged, stopped, frames } = rig()
        const a = node(), b = node()
        const mixed = fx.timeline().to(a, { x: 30 }).fromTo(b, { width: 10 }, { width: 30 }).play()
        assert.equal(mixed.path, 'script')
        assert.equal(staged.length, 0)
        mixed.cancel()
        const effect = fx.effect(0, () => {})
        assert.equal(fx.to(effect, { value: 1, ...timing }).path, 'script')
        b.reject = true
        const rejected = fx.to([a, b], { ...timing, y: 2 })
        assert.deepEqual(staged, [a, b])
        assert.equal(stopped.length, 1)
        assert.equal(plans.length, 0)
        assert.equal(rejected.path, 'script')
        assert.match(rejected.reason, new RegExp(platform))
        fx.dispose()
        assert.equal(frames.size, 0)
    })

    test(platform + ' 渐变可改变色标并与数字的轮廓和虚化同帧提交，强制兼容只保留可写的字形', () => {
        const config = { from: '123', to: '456', fontSize: 20, width: 100, height: 42 }
        const fill = { colors: ['#f00', '#ff0'] }
        const { fx, paints, plans } = rig()
        const light = fx.gradient({ ...node(), tagName: 'NATIVE-VIEW' }, fill, { colors: ['#0ff', '#00f'], angle: 120 })
        const digits = fx.morphText(node(), config)
        const job = fx.timeline().to(light, { ...timing, value: 1 }).to(digits, { ...timing, value: 1, blur: 3 }, 0).play()
        assert.equal(job.path, path)
        const [a, b] = plans[0].layers
        assert.deepEqual([a.gradient, b.morph], paints)
        assert.deepEqual(b.tracks.map(track => track.key).sort(), ['blur', 'value'])
        fx.dispose()
        const forced = rig({ driver: 'script' })
        assert.equal(forced.fx.gradient(node(), fill).active, false)
        const text = forced.fx.morphText(node(), config)
        assert.equal(text.path, path)
        assert.equal(forced.fx.to(text, { ...timing, value: 1 }).path, 'script')
        assert.equal(forced.plans.length, 0)
        forced.fx.dispose()
    })

    test(platform + ' 图层播放中断只回退一次，继续使用当前进度并保留回退原因', () => {
        const { fx, plans, advance, frames } = rig()
        const a = node()
        const job = fx.to(a, { opacity: 0, ...timing })
        advance(60)
        plans[0].done('目标已卸载')
        assert.equal(job.path, 'script')
        assert.equal(job.reason, '目标已卸载')
        assert.equal(+a.values.opacity, .7)
        job.pause()
        job.resume()
        assert.equal(plans.length, 1)
        advance(140)
        assert.equal(job.state, 'finished')
        assert.equal(frames.size, 0)
    })

    test(platform + ' 文字绘制层只传递宿主引用，不将节点序列化进渐变计划', () => {
        const { fx, plugin, staged } = rig()
        const label = node(), surface = node()
        surface.self = surface
        const fill = { clip: 'text', colors: ['#f00', '#00f'] }
        if (path === 'harmony') {
            const missing = fx.gradient(label, fill)
            assert.equal(missing.active, false)
            assert.match(missing.reason, /native-view/)
        }
        let plan
        plugin.attachMotionGradient = (_id, view, data) => {
            assert.equal(view, label)
            plan = JSON.parse(data)
            return true
        }
        const text = fx.gradient(label, { ...fill, surface })
        assert.equal(text.path, path)
        assert.equal(plan.clip, 'text')
        assert.deepEqual(staged, path === 'harmony' ? [surface] : [])
        fx.dispose()
    })
}
