import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { mountConfigTree } from './config-fixture.mjs'
import { view } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const folder = 'shared/mio/icon-motion/'
const { iconTrajectory, restingPose } = await import(mioSource(folder + 'trajectory.ts'))
const { particlePaths, particleStyle } = await import(mioSource(folder + 'particles.ts'))
const { MIO_GAP_SM } = await import(mioSource('utils/mio/tokens.ts'))

// 逐轴比较图标平移、旋转及缩放，避免小数插值误差影响精确时点的断言。
function checkPose(pose, expected) {
    assert.equal(pose.length, 5)
    pose.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6, pose + ' != ' + expected))
}

test('五星接力按延迟逐个起跳，已按下的末星先回正，等待期不提前起跳', () => {
    const held = iconTrajectory({ kind: 'press' }, restingPose, false).sample(500)
    checkPose(held, [0, .85, 0, .947, .91])
    for (let i = 0; i < 5; i++) {
        const delay = i * 70
        const last = i === 4
        const plan = iconTrajectory({ kind: last ? 'pop' : 'cross', delay }, last ? held : restingPose, false)
        if (last) {
            checkPose(plan.sample(0), held)
            checkPose(plan.sample(140), restingPose)
            checkPose(plan.sample(210), restingPose)
        }
        checkPose(plan.sample(delay), restingPose)
        assert.equal(plan.end, delay + (last ? 518 : 426))
        if (last) checkPose(plan.sample(delay + .402 * 518), [0, -7.4, 4, 1.17, 1.15])
        else checkPose(plan.sample(delay + .4 * 426), [.95, -5.6, 4.5, 1.11, 1.09])
        checkPose(plan.sample(plan.end), restingPose)
    }
})

test('横滑一次经过后自动回正，快速反向从当前画面接续', () => {
    const right = iconTrajectory({ kind: 'glide', velocity: .5 }, restingPose, false)
    const current = right.sample(.3 * 296)
    checkPose(current, [1.625, -3.45, 4.25, 1.1, 1.08])
    const left = iconTrajectory({ kind: 'glide', velocity: -.5 }, current, false)
    checkPose(left.sample(0), current)
    checkPose(left.sample(.3 * 296), [-1.625, -3.45, -4.25, 1.1, 1.08])
    checkPose(left.sample(296), restingPose)
    checkPose(left.sample(1000), restingPose)
})

test('点赞收藏从按压姿态直接起跳，粒子在上升期间散开，轻点也不会二次下压', () => {
    const press = iconTrajectory({ kind: 'press' }, restingPose, true)
    checkPose(press.sample(56), [0, 1, -3, .88, .84])
    for (const [kind, time, end, burst] of [['like', 140, 350, 42], ['favorite', 165, 375, 55]]) {
        const sparks = particlePaths({ kind, particles: 6 }, 0, 26)
        assert.equal(sparks[0].start, burst)
        assert.ok(sparks.every(s => particleStyle(s, time).opacity > 0))
        for (const hold of [0, 16, 85]) {
            const initial = press.sample(hold)
            const plan = iconTrajectory({ kind }, initial, true)
            assert.equal(plan.end, end)
            assert.equal(plan.launchAt, null)
            checkPose(plan.sample(0), initial)
            const first = plan.sample(16)
            assert.ok(first[1] < initial[1] && first[3] > initial[3] && first[4] > initial[4])
            assert.ok(plan.sample(50)[4] > 1)
            checkPose(plan.sample(time), [0, -3.2, 8, 1.29, 1.31])
            checkPose(plan.sample(end), restingPose)
        }
    }
})

test('取消点赞收藏在内收最深处切空心再回弹，评分降分和手势取消保持原节奏', () => {
    const held = iconTrajectory({ kind: 'press' }, restingPose, true).sample(85)
    for (const [kind, end] of [['unlike', 220], ['unfavorite', 250]]) {
        const plan = iconTrajectory({ kind }, held, true)
        assert.equal(plan.end, end)
        assert.ok(plan.launchAt > 55 && plan.launchAt <= 71)
        checkPose(plan.sample(plan.launchAt), [0, 1.5, -9, .73, .71])
        assert.ok(plan.sample(end * .66)[4] > 1)
        checkPose(plan.sample(end), restingPose)
    }
    const times = { fold: 300, settle: 245, release: 145 }
    for (const [kind, end] of Object.entries(times)) {
        const plan = iconTrajectory({ kind }, held, true)
        assert.equal(plan.end, end)
        assert.equal(plan.launchAt, null)
        checkPose(plan.sample(0), held)
        checkPose(plan.sample(end), restingPose)
    }
})

test('不同星级按指定数量向外发射，起点跟随接力延迟，结束时透明', () => {
    for (const particles of [0, 2, 4, 6]) {
        const paths = particlePaths({ kind: 'pop', particles }, 280, 34)
        assert.equal(paths.length, particles)
        if (particles === 0) continue
        assert.equal(paths[0].start, 402)
        assert.ok(paths[0].x < 0 && paths[1].x > 0)
        for (const path of paths) {
            assert.equal(particleStyle(path, path.start).opacity, 0)
            assert.equal(particleStyle(path, path.start + 120).opacity, 1)
            assert.equal(particleStyle(path, path.start + path.duration + 1).opacity, 0)
        }
    }
})

test('点赞与收藏的粒子避开整列文字，纯图标与评分沿用原轨迹', () => {
    const angles = paths => paths.map(p => Math.round(Math.atan2(p.y, p.x) * 180 / Math.PI))
    for (const size of [20, 26, 34, 56]) {
        for (const kind of ['like', 'favorite']) {
            const motion = { kind, particles: 6 }
            const plain = particlePaths(motion, 0, size)
            const labeled = particlePaths(motion, 0, size, true)
            assert.deepEqual(angles(plain), [-148, -112, -71, -34, 10, 156])
            assert.equal(labeled.length, 6)
            labeled.forEach((path, i) => {
                const { x, y, ...settings } = path
                const { x: oldX, y: oldY, ...original } = plain[i]
                assert.deepEqual(settings, original)
                if (oldX < 0) assert.deepEqual([x, y], [oldX, oldY])
                // 逐帧检查旋转后的整个字形框，包括文案换成多行时的第一列。
                for (let ms = 0; ms < path.duration; ms += 8) {
                    const { transform } = particleStyle(path, path.start + ms)
                    const [dx, , turn, scale] = transform.match(/-?[\d.]+/g).map(Number)
                    const angle = turn * Math.PI / 180
                    const halfWidth = size * scale / 2 * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)))
                    assert.ok(dx + halfWidth <= size / 2 + MIO_GAP_SM)
                }
            })
        }
    }
    const score = { kind: 'pop', particles: 6 }
    const paths = particlePaths(score, 280, 34)
    assert.deepEqual(angles(paths), [-148, -34, -71, -112, 10, 156])
    assert.deepEqual(particlePaths(score, 280, 34, true), paths)
})

// 用可控时钟验证视图接收动作、更换命令和回收旧帧的行为。
async function fixture(t, targets = new Set(['MP-WEIXIN'])) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    let hide, show
    const view = await mount(t, folder + 'icon-motion.uvue', {
        size: 26, reaction: true, icon: 'heart-filled', color: '#FF476F', motion: null
    }, {
        onPageHide(callback) { hide = callback },
        onPageShow(callback) { show = callback }
    }, {}, targets)
    // 每次替换为独立的动作对象，包含连续两次同名命令。
    async function send(motion) {
        view.props.motion = motion
        await nextTick()
    }
    return { ...view, hide, show, send }
}

test('图标视图按本次动作开始时的文字插槽状态选择轨迹，移除文字后恢复', async t => {
    const { props, send, state } = await fixture(t)
    for (const hasLabel of [true, false]) {
        props.hasLabel = hasLabel
        const motion = { kind: 'like', particles: 6 }
        await send(motion)
        t.mock.timers.tick(160)
        const paths = particlePaths(motion, 0, 26, hasLabel)
        assert.deepEqual(state.sparks.value, paths.map(path => particleStyle(path, 160)))
    }
})

test('评分接力在各自弹跳开始的帧只通知一次上色，中途替换不再通知旧动作', async t => {
    const { send, events, state } = await fixture(t)
    await send({ id: 1, kind: 'cross', delay: 70 })
    t.mock.timers.tick(64)
    assert.deepEqual(events, [])
    assert.equal(state.transform.value, 'none')
    t.mock.timers.tick(16)
    assert.deepEqual(events, [['launch', 1]])
    assert.notEqual(state.transform.value, 'none')
    t.mock.timers.tick(80)
    await send({ id: 2, kind: 'pop', delay: 280 })
    t.mock.timers.tick(150)
    await send({ id: 3, kind: 'pop', delay: 140 })
    t.mock.timers.tick(160)
    t.mock.timers.tick(600)
    assert.deepEqual(events, [['launch', 1], ['launch', 3]])
})

test('评分关闭粒子时，第四颗星在 210ms 整的帧点亮', async t => {
    const { send, events, props } = await fixture(t)
    Object.assign(props, { reaction: false, icon: 'star-filled' })
    await send({ id: 4, kind: 'pop', delay: 210, particles: 0 })
    t.mock.timers.tick(210)
    assert.deepEqual(events, [['launch', 4]])
})

test('微信帧间改分整组替换时，新接力从本轮开始计时', async t => {
    const targets = new Set(['MP-WEIXIN'])
    const first = await fixture(t, targets)
    const last = await mount(t, folder + 'icon-motion.uvue', {
        size: 26, icon: 'star-filled', color: '#faad14', motion: null
    }, { onPageHide() {}, onPageShow() {} }, {}, targets)
    Object.assign(first.props, { reaction: false, icon: 'star-filled', motion: { kind: 'settle' } })
    last.props.motion = { kind: 'fold' }
    await nextTick()
    t.mock.timers.tick(10)
    first.props.motion = { kind: 'cross' }
    last.props.motion = { id: 2, kind: 'pop', delay: 70 }
    await nextTick()
    // 推进到原来的第 5 帧，新一轮到此只刷新了 4 帧。
    for (let ms = 0; ms < 70; ms++) t.mock.timers.tick(1)
    assert.deepEqual(last.events, [])
    t.mock.timers.tick(10)
    assert.deepEqual(last.events, [['launch', 2]])
})

test('评分接力期间改分仅保留新的粒子，等待时重设尺寸会取消本次弹跳', async t => {
    const { state, props, send } = await fixture(t)
    Object.assign(props, { reaction: false, size: 34, icon: 'star-filled' })
    await nextTick()
    for (const particles of [2, 4, 6]) {
        await send({ kind: 'pop', delay: 140, particles })
        assert.equal(state.sparks.value.length, particles)
        t.mock.timers.tick(250)
        assert.ok(state.sparks.value.every(spark => spark.opacity === 0))
        t.mock.timers.tick(120)
        assert.ok(state.sparks.value.every(spark => spark.opacity > 0))
    }
    await send({ kind: 'pop', delay: 280, particles: 6 })
    props.size = 28
    await nextTick()
    t.mock.timers.tick(520)
    assert.equal(state.transform.value, 'none')
    assert.equal(state.sparks.value.length, 0)
})

test('同名命令可以反复触发，改色不影响起播时刻，页面隐藏和清空均复位', async t => {
    const { state, props, send, hide, show } = await fixture(t)
    for (const kind of ['like', 'like', 'favorite']) {
        await send({ kind, particles: 6 })
        t.mock.timers.tick(150)
        assert.equal(state.sparks.value.length, 6)
        assert.ok(state.sparks.value[0].opacity > 0)
        const pose = state.transform.value
        assert.notEqual(pose, 'none')
        props.color = '#ABC'
        await nextTick()
        assert.equal(state.transform.value, pose)
        t.mock.timers.tick(500)
        assert.equal(state.sparks.value.length, 0)
        assert.equal(state.transform.value, 'none')
    }
    await send({ kind: 'like', particles: 6 })
    t.mock.timers.tick(150)
    hide()
    assert.equal(state.sparks.value.length, 0)
    assert.equal(state.transform.value, 'none')
    await send({ kind: 'favorite', particles: 6 })
    show()
    t.mock.timers.tick(200)
    assert.equal(state.sparks.value.length, 0)
    await send({ kind: 'press' })
    t.mock.timers.tick(80)
    assert.notEqual(state.transform.value, 'none')
    await send(null)
    assert.equal(state.transform.value, 'none')
})

function frameRequests(t) {
    const frames = []
    const cancelled = []
    for (const [name, fn] of Object.entries({
        requestAnimationFrame: cb => frames.push(cb),
        cancelAnimationFrame: id => cancelled.push(id)
    })) {
        const old = Object.getOwnPropertyDescriptor(globalThis, name)
        globalThis[name] = fn
        t.after(() => {
            if (old) Object.defineProperty(globalThis, name, old)
            else delete globalThis[name]
        })
    }
    return { frames, cancelled }
}

test('Rate 和 Reaction 共用页面显隐和帧请求，卸载评分保留点赞，离页立即停播', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const { frames, cancelled } = frameRequests(t)
    const hides = [], shows = []
    const hooks = { onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) } }
    const Icon = await loadComponent(mioSource(folder + 'icon-motion.uvue'), hooks)
    const children = { IconMotionView: { ...Icon, render: () => null } }
    const Rate = await view('mio-rate/mio-rate', hooks, children)
    const Reaction = await view('mio-reaction/mio-reaction', hooks, children)
    let rate, reaction
    const Score = { ...Rate, setup(props, ctx) { return rate = Rate.setup(props, ctx) } }
    const Button = { ...Reaction, setup(props, ctx) { return reaction = Reaction.setup(props, ctx) } }
    const visible = ref(true)
    mountConfigTree(t, () => h('view', [
        visible.value && h(Score, { swipeable: false, haptic: false }),
        h(Button, { haptic: false })
    ]))
    function tap(component, value) {
        const point = { identifier: 1, clientX: 198, clientY: 20, screenX: 198, screenY: 20 }
        component.touchStart({ touches: [point], changedTouches: [point] }, value)
        component.touchEnd({ touches: [], changedTouches: [point] }, false)
    }
    tap(rate, 5)
    tap(reaction)
    await nextTick()
    assert.equal(frames.length, 1)
    t.mock.timers.tick(70)
    frames[0]()
    assert.equal(rate.displayScore.value, 2)
    visible.value = false
    await nextTick()
    assert.deepEqual(cancelled, [])
    visible.value = true
    await nextTick()
    tap(rate, 5)
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [1, 1])
    hides[0]()
    assert.equal(rate.displayScore.value, 5)
    assert.equal(reaction.motion.value, null)
    assert.deepEqual(cancelled, [2])
    shows[0]()
    await nextTick()
    assert.equal(frames.length, 2)
})

test('显示帧已排队时连点或卸载，迟到的旧回调不会再写入图标和粒子', async t => {
    const { state, send, unmount } = await fixture(t, new Set(['WEB']))
    const { frames, cancelled } = frameRequests(t)
    await send({ kind: 'like', particles: 6 })
    t.mock.timers.tick(140)
    frames[0]()
    const peak = state.transform.value
    assert.ok(state.sparks.value[0].opacity > 0)
    await send({ kind: 'unlike' })
    assert.equal(state.sparks.value.length, 0)
    t.mock.timers.tick(30)
    frames[1]()
    assert.equal(state.transform.value, peak)
    unmount()
    t.mock.timers.tick(500)
    frames[2]()
    assert.equal(state.transform.value, peak)
    assert.deepEqual(cancelled, [2, 3])
    assert.equal(frames.length, 3)
})
