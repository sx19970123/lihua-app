import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { getCurrentInstance, h, nextTick, reactive, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { common, element, file } from './text-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { cssGradient } = await import(mioSource('shared/mio/motion/platform/shared/gradient-css.ts'))
const marquee = { ...common, text: '甲\r\n乙', speed: 30, gap: 24, staticEllipsis: true, colorStyle: 'color:#123456;' }

// 用实际的 Motion 时间线和渐变渲染器，模拟宿主尺寸、页面切换与帧时间。
async function line(t, part, { platform = 'WEB', input = {}, supported = true } = {}) {
    const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
    const { clock, frames, advance } = frameClock()
    const page = {}, jobs = [], theme = reactive({ isDark: false })
    const rolling = part === 'marquee'
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const app = await mount(t, file(part), { ...(rolling ? marquee : common), ...input }, {
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn },
        onResize(fn) { page.resize = fn },
        useMioTheme: () => theme,
        createMotion() {
            const backend = supported ? { path: 'web', attachGradient: cssGradient('web', () => true) } : undefined
            const fx = createMotionEngine({ driver: 'script' }, backend, clock)
            const key = rolling ? 'fromTo' : 'keyframes'
            const start = fx[key]
            fx[key] = (...args) => {
                const job = start(...args)
                jobs.push(job)
                return job
            }
            return fx
        }
    }, {}, targets)
    const node = element(100)
    const view = element(100)
    const sample = element(rolling ? 180 : 80)
    app.state.viewport.value = view
    app.state.sample.value = sample
    if (rolling) app.state.track.value = node
    else app.state.label.value = node
    await flush()
    return { ...app, view, sample, node, page, jobs, frames, advance, theme,
        async tick(ms) { t.mock.timers.tick(ms); await flush() } }
}

test('Text 跑马灯延时后按行宽与间距匀速循环，装饰和颜色保留，停播回零', async t => {
    const { state, props, tick, advance, jobs, frames, node, unmount } = await line(t, 'marquee')
    assert.equal(state.content.value, '甲 乙')
    assert.equal(state.measuring.value, false)
    assert.match(state.firstTextClass.value, /mio-text-ellipsis/)
    assert.equal(state.distance.value, 204)
    await tick(349)
    assert.equal(jobs.length, 0)
    await tick(1)
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].duration, 6800)
    assert.match(state.textClass.value, /mio-t-sm mio-text-underline/)
    assert.doesNotMatch(state.firstTextClass.value, /ellipsis|center/)
    assert.equal(state.copyStyle.value, 'width:180px;color:#123456;')
    advance(1000)
    assert.match(node.values.transform, /translate\(-30px/)
    advance(6800)
    assert.match(node.values.transform, /translate\(-30px/)
    props.active = false
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(state.scrolling.value, false)
    assert.match(node.values.transform, /translate\(0px/)
    props.active = true
    await flush()
    unmount()
    await tick(500)
    assert.equal(jobs.length, 1)
})

test('Text 窗口仍超宽时沿用原动画，短文不启动，隐藏后同宽恢复，参数切换替换旧任务', async t => {
    const { state, view, props, page, jobs, tick, advance, frames, unmount } = await line(t, 'marquee')
    await tick(350)
    advance(600)
    props.windowClass = 'tint'
    props.colorStyle = 'color:#222;'
    props.windowStyle = { width: '90%' }
    view.offsetWidth = 90
    await flush()
    await tick(500)
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].time, 600)
    view.offsetWidth = 0
    await page.resize()
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(state.scrolling.value, false)
    view.offsetWidth = 90
    await page.resize()
    await flush()
    await tick(350)
    assert.equal(jobs.length, 2)
    props.speed = 60
    props.gap = 0
    await flush()
    await tick(350)
    assert.equal(jobs[1].state, 'cancelled')
    assert.equal(jobs[2].duration, 3000)
    view.offsetWidth = 180
    await page.resize()
    await flush()
    assert.equal(frames.size, 0)
    assert.match(state.firstTextClass.value, /mio-text-center/)
    unmount()
})

test('Text 短代码按内容宽度对齐，变长后两份文案共用实测宽度，停播恢复', async t => {
    const { state, props, sample, tick, jobs, frames } = await line(t, 'marquee', {
        input: { compact: true, text: 'MIO-2607', fontClass: 'mio-t-base mio-text-code' }
    })
    sample.offsetWidth = 80
    props.text = 'MIO-26'
    await flush()
    await tick(400)
    assert.equal(state.placement.value, 'mio-text-track-center')
    assert.match(state.firstTextClass.value, /mio-text-compact/)
    props.alignClass = 'mio-text-end'
    await flush()
    assert.equal(state.placement.value, 'mio-text-track-end')
    assert.equal(jobs.length, 0)
    sample.offsetWidth = 204
    props.text = 'MIO-2607-0123456789-TEST'
    await flush()
    await tick(350)
    assert.equal(jobs.length, 1)
    assert.match(state.copyStyle.value, /width:204px/)
    assert.equal(state.distance.value, 228)
    assert.match(state.textClass.value, /mio-text-code/)
    assert.doesNotMatch(state.firstTextClass.value, /compact|mio-text-end/)
    props.active = false
    await flush()
    assert.match(state.firstTextClass.value, /mio-text-compact/)
    assert.equal(frames.size, 0)
})

test('Text 尺寸观察只响应实际变化，改装饰或底色不重复测字和起播', async t => {
    const previous = globalThis.UniResizeObserver
    let resize, active = 0, reads = 0
    globalThis.UniResizeObserver = class {
        constructor(check) { resize = check }
        observe() { active++ }
        disconnect() { active-- }
    }
    t.after(() => { globalThis.UniResizeObserver = previous })
    const { props, view, sample, state, jobs, tick, unmount } = await line(t, 'marquee')
    Object.defineProperty(sample, 'offsetWidth', { get() { reads++; return 180 } })
    resize()
    await tick(300)
    props.decorationClass = 'mio-text-line-through'
    props.windowStyle = { backgroundColor: '#eee' }
    await flush()
    await tick(50)
    assert.equal(active, 1)
    assert.equal(reads, 0)
    assert.match(state.textClass.value, /mio-text-line-through/)
    assert.equal(jobs.length, 1)
    view.offsetWidth = 190
    resize()
    await flush()
    assert.equal(state.scrolling.value, false)
    assert.equal(reads, 0)
    props.fontClass = 'mio-t-lg'
    await flush()
    assert.ok(reads > 0)
    props.active = false
    await flush()
    assert.equal(active, 0)
    props.active = true
    await flush()
    assert.equal(active, 1)
    unmount()
    assert.equal(active, 0)
})

test('Text 微信只改窗口或复制入口时复用行宽，更新字形才重新量字', async t => {
    const { props, view, sample, state, tick, page } = await line(t, 'marquee', { platform: 'MP-WEIXIN' })
    const read = t.mock.method(sample, 'getBoundingClientRectAsync')
    view.offsetWidth = 200
    props.windowStyle = { width: '200px' }
    await flush()
    await tick(400)
    assert.equal(state.scrolling.value, false)
    view.offsetWidth = 156
    props.copyable = true
    await flush()
    await tick(350)
    assert.equal(state.scrolling.value, true)
    await page.resize()
    await flush()
    assert.equal(read.mock.callCount(), 0)
    props.fontClass = 'mio-t-2xs'
    sample.offsetWidth = 120
    await flush()
    assert.equal(read.mock.callCount(), 1)
    assert.equal(state.scrolling.value, false)
})

test('Text 微信异步量测乱序时只保留新文案，改速和间距容错，页面隐藏暂停再续播', async t => {
    const { props, state, view, page, tick, jobs, advance, frames, unmount } =
        await line(t, 'marquee', { platform: 'MP-WEIXIN', input: { gap: NaN, speed: -1 } })
    const read = view.getBoundingClientRectAsync
    let resolve
    view.getBoundingClientRectAsync = () => new Promise(done => { resolve = done })
    page.resize()
    await flush()
    view.getBoundingClientRectAsync = read
    props.text = '替换原文'
    await flush()
    resolve({ width: 590 })
    await flush()
    await tick(350)
    assert.equal(state.content.value, '替换原文')
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].duration, 6800)
    advance(700)
    page.hide()
    await flush()
    advance(500)
    assert.equal(jobs[0].state, 'paused')
    assert.equal(jobs[0].time, 700)
    page.show()
    await flush()
    advance(100)
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].time, 800)
    unmount()
    assert.equal(frames.size, 0)
})

test('Text 测量节点晚挂载时补测一次，停播期间取消等待，下次播放重新量宽', async t => {
    const { state, page, props, tick, jobs, sample } = await line(t, 'marquee', { platform: 'MP-WEIXIN' })
    state.sample.value = null
    props.text = '文字更新'
    await flush()
    assert.equal(state.measuring.value, true)
    state.sample.value = sample
    await tick(32)
    assert.equal(state.measuring.value, false)
    page.hide()
    await tick(400)
    assert.equal(jobs.length, 0)
    page.show()
    await flush()
    await tick(350)
    assert.equal(jobs.length, 1)
    state.sample.value = null
    props.text = '再更新'
    await flush()
    assert.equal(state.measuring.value, true)
    props.active = false
    await flush()
    await tick(400)
    assert.equal(state.measuring.value, false)
    assert.equal(jobs.length, 1)
})

test('Text 扫光只裁切字形，换主题重绘，切后台暂停，停播、超宽和卸载都恢复原样', async t => {
    const { state, theme, node, advance, page, jobs, props, view, frames, unmount } = await line(t, 'shimmer')
    const values = node.values
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].duration, 1800)
    assert.equal(values['background-clip'], 'text')
    assert.equal(values['-webkit-text-fill-color'], 'transparent')
    const initial = { ...values }
    advance(700)
    assert.notEqual(values['background-position'], initial['background-position'])
    page.hide()
    await flush()
    const paused = values['background-position']
    advance(4000)
    assert.equal(values['background-position'], paused)
    page.show()
    await flush()
    assert.equal(jobs.length, 1)
    theme.isDark = true
    await flush()
    assert.notEqual(values['background-image'], initial['background-image'])
    assert.equal(frames.size, 1)
    view.offsetWidth = 40
    await page.resize()
    await flush()
    assert.equal(state.fits.value, false)
    assert.deepEqual(values, {})
    view.offsetWidth = 100
    await page.resize()
    await flush()
    assert.equal(frames.size, 1)
    props.active = false
    await flush()
    assert.deepEqual(values, {})
    props.active = true
    props.color = '#123456'
    await flush()
    assert.match(values['background-image'], /#123456|18, ?52, ?86/)
    unmount()
    assert.equal(frames.size, 0)
    assert.deepEqual(values, {})
})

test('Text 扫光立即开始，扫过 1800ms 后静止 1000ms，再按原速循环', async t => {
    const { node, advance, jobs, props, frames } = await line(t, 'shimmer', { input: { interval: 1000 } })
    const position = () => node.values['background-position']
    const start = position()
    assert.equal(jobs[0].duration, 2800)
    advance(900)
    const middle = position()
    assert.notEqual(middle, start)
    advance(901)
    assert.equal(position(), start)
    advance(998)
    assert.equal(position(), start)
    advance(901)
    assert.equal(position(), middle)
    props.interval = 0
    await flush()
    assert.equal(jobs.at(-1).duration, 1800)
    assert.equal(frames.size, 1)
})

test('Text Web 同页反复挂卸只注册一套页面回调，切回后台标签页时能独立恢复', async t => {
    const web = new Set(['WEB'])
    const { usePageHidden } = await import(mioSource('shared/mio/page-hidden.ts', web))
    const originalPages = globalThis.getCurrentPages, originalDocument = globalThis.document
    const page = {}, shown = ref(false)
    const tab = Object.assign(new EventTarget(), { hidden: true })
    globalThis.getCurrentPages = () => [page]
    globalThis.document = tab
    t.after(() => {
        if (originalPages) globalThis.getCurrentPages = originalPages
        else delete globalThis.getCurrentPages
        if (originalDocument) globalThis.document = originalDocument
        else delete globalThis.document
    })
    const callbacks = {}
    const hook = name => (fn, target) => {
        assert.equal(target, page.vm.$)
        assert.equal(callbacks[name], undefined)
        callbacks[name] = fn
        if (name === 'show') fn()
    }
    const hooks = { onPageHide: hook('hide'), onPageShow: hook('show'), onResize: hook('resize') }
    let starts = 0, hidden
    const shimmer = configNode(await loadComponent(mioSource(file('shimmer'), web), {
        ...hooks, useMioTheme: () => ({ isDark: false }),
        createMotion: () => ({
            gradient: () => ({ active: true }), dispose() {},
            keyframes() { starts++; return { state: 'running', pause() {} } }
        })
    }, web), common)
    const parent = {
        setup() {
            const instance = getCurrentInstance()
            instance.appContext.config.globalProperties.$page = page
            page.vm = instance.root.proxy
            hidden = usePageHidden(hooks.onPageHide, hooks.onPageShow)
            return () => shown.value ? shimmer.render() : null
        }
    }
    mountConfigTree(t, () => h(parent))
    for (let i = 0; i < 30; i++) {
        shown.value = true
        await nextTick()
        shown.value = false
        await nextTick()
    }
    shown.value = true
    await nextTick()
    const { viewport, sample, label, fits } = shimmer.state
    viewport.value = element(100)
    sample.value = label.value = element(80)
    await flush()
    assert.equal(hidden.value, true)
    assert.equal(starts, 0)
    tab.hidden = false
    tab.dispatchEvent(new Event('visibilitychange'))
    await flush()
    assert.equal(starts, 1)
    assert.equal(hidden.value, true, '共享页面状态仍等待页面显示事件')
    callbacks.show()
    assert.equal(hidden.value, false)
    viewport.value.offsetWidth = 40
    callbacks.resize()
    await flush()
    assert.equal(fits.value, false)
    assert.equal(starts, 1)
})

test('Text Web 后台标签页首次挂载，切回可恢复扫光，页面被覆盖时保持暂停', async t => {
    const original = globalThis.document
    const tab = Object.assign(new EventTarget(), { hidden: true })
    globalThis.document = tab
    t.after(() => {
        if (original) globalThis.document = original
        else delete globalThis.document
    })
    const { page, jobs, frames, unmount } = await line(t, 'shimmer')
    assert.equal(jobs.length, 0)
    async function setHidden(hidden) {
        tab.hidden = hidden
        tab.dispatchEvent(new Event('visibilitychange'))
        await flush()
    }
    await setHidden(false)
    assert.equal(jobs.length, 1)
    await setHidden(true)
    assert.equal(jobs[0].state, 'paused')
    page.hide()
    await setHidden(false)
    assert.equal(frames.size, 0)
    page.show()
    await flush()
    assert.equal(jobs[0].state, 'running')
    assert.equal(jobs.length, 1)
    unmount()
    assert.equal(frames.size, 0)
})

test('Text iOS 浮层内首报全零时复测并播放独立扫光，停播后释放量测', async t => {
    const original = globalThis.uni
    let report, closed = 0, reads = 0
    globalThis.uni = {
        ...original,
        getWindowInfo: () => ({ windowWidth: 390, windowHeight: 753 }),
        createIntersectionObserver: () => ({
            relativeToViewport() { return this },
            observe(selector, notify) { assert.equal(selector, '.mio-text-window'); report = notify },
            disconnect() { closed++ }
        })
    }
    t.after(() => { globalThis.uni = original })
    const { view, node, tick, frames, props, jobs, advance } = await line(t, 'shimmer', { platform: 'APP-IOS' })
    view.getBoundingClientRectAsync = async () => {
        reads++
        return { top: 462, left: 51, width: 288, height: 17 }
    }
    assert.equal(jobs.length, 0)
    report({ intersectionRatio: 0, boundingClientRect: { width: 0, height: 0 } })
    await flush()
    assert.equal(closed, 1)
    assert.equal(reads, 1)
    assert.equal(jobs.length, 1)
    const position = node.values['background-position']
    advance(170)
    assert.notEqual(node.values['background-position'], position)
    props.active = false
    await flush()
    await tick(1000)
    assert.equal(frames.size, 0)
    assert.equal(reads, 1)
})

test('Text iOS 扫光切后台并停播时保留字形布局，超宽停播后仍可恢复', async t => {
    const { state, props, page, jobs, view, frames } = await line(t, 'shimmer', { platform: 'APP-IOS' })
    const layout = () => [state.placement.value, ...state.textClass.value]
    const initial = layout()
    assert.equal(jobs.length, 1)
    page.hide()
    props.active = false
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(state.fits.value, false)
    assert.deepEqual(layout(), initial)
    page.show()
    props.active = true
    await flush()
    assert.deepEqual(layout(), initial)
    assert.equal(frames.size, 1)
    view.offsetWidth = 40
    await page.resize()
    await flush()
    assert.equal(frames.size, 0)
    assert.deepEqual(layout(), initial)
    props.alignClass = 'mio-text-end'
    await flush()
    assert.notEqual(state.placement.value, initial[0])
    view.offsetWidth = 100
    await page.resize()
    await flush()
    assert.equal(frames.size, 1)
})

test('Text 扫光同色、空白或无法绘制时不量测也不循环，换主题后可恢复', async t => {
    const { state, props, theme, jobs, frames, node } = await line(t, 'shimmer', { input: { color: '#B5B9BD' } })
    assert.equal(state.lineWidth.value, 0)
    assert.equal(jobs.length, 0)
    theme.isDark = true
    await flush()
    assert.equal(jobs.length, 1)
    props.decorationClass = 'mio-text-line-through'
    await flush()
    assert.equal(jobs.length, 1)
    assert.ok(state.textClass.value.includes(props.decorationClass))
    for (const color of ['#FFF', '#ffffff', 'var(--mio-primary-text)']) {
        props.color = color
        await flush()
        assert.equal(state.lineWidth.value, 0)
        assert.equal(state.inkStyle.value.color, color)
        assert.equal(frames.size, 0)
        assert.deepEqual(node.values, {})
    }
    props.color = '#123'
    props.text = '   '
    await flush()
    assert.equal(state.lineWidth.value, 0)
    props.text = '加载中'
    await flush()
    assert.equal(jobs.length, 2)
})

test('Text 文字层不可用或颜色无法转换时保留可读原文', async t => {
    const { state, node, jobs, props, frames } = await line(t, 'shimmer', { supported: false })
    assert.equal(jobs.length, 0)
    assert.deepEqual(node.values, {})
    props.color = 'var(--mio-primary-text)'
    await flush()
    assert.equal(state.fits.value, false)
    assert.equal(state.inkStyle.value.color, props.color)
    assert.equal(frames.size, 0)
})

test('Text 鸿蒙等待绘制宿主和布局，过期读数不能在停播后再挂载', async t => {
    const { state, node, props, jobs, frames } = await line(t, 'shimmer', { platform: 'APP-HARMONY' })
    assert.equal(jobs.length, 0)
    const read = node.getBoundingClientRectAsync
    let resolve
    node.getBoundingClientRectAsync = () => new Promise(done => { resolve = done })
    state.surface.value = element(80)
    await flush()
    props.active = false
    await flush()
    resolve({ left: 0, top: 0, width: 80, height: 17 })
    await flush()
    assert.equal(jobs.length, 0)
    node.getBoundingClientRectAsync = read
    props.active = true
    await flush()
    assert.equal(frames.size, 1)
})

test('Text 继承组件和公共动效偏好，局部覆盖与撤销互不干扰，刷新率在起播时读取', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { clock } = frameClock()
    const starts = []
    const Component = await loadComponent(mioSource(file('marquee')), {
        onPageHide() {}, onPageShow() {}, onResize() {},
        createMotion() {
            const fx = createMotionEngine({}, undefined, clock)
            const play = fx.fromTo
            fx.fromTo = (node, from, to) => {
                starts.push(to.frameRate)
                return play(node, from, to)
            }
            return fx
        }
    })
    const app = reactive({ motion: 'full', text: { motion: 'essential', frameRate: 'maximum' } })
    const local = ref({ motion: 'full', text: { frameRate: 'system' } })
    const main = configNode(Component, { ...marquee })
    const sibling = configNode(Component, { ...marquee })
    mountConfigTree(t, () => h('view', [h(Provider, { config: local.value }, main.render), sibling.render()]), app)
    for (const { state } of [main, sibling]) {
        state.track.value = element(100)
        state.viewport.value = element(100)
        state.sample.value = element(180)
    }
    async function update() {
        await flush()
        t.mock.timers.tick(400)
        await flush()
        return [main, sibling].map(c => c.state.scrolling.value)
    }
    assert.deepEqual(await update(), [true, false])
    assert.deepEqual(starts, ['system'])
    local.value.text.motion = 'essential'
    assert.deepEqual(await update(), [false, false])
    local.value = undefined
    assert.deepEqual(await update(), [false, false])
    delete app.text.motion
    assert.deepEqual(await update(), [true, true])
    assert.deepEqual(starts, ['system', 'maximum', 'maximum'])
    main.props.active = false
    app.text.frameRate = 'system'
    assert.deepEqual(await update(), [false, true])
    assert.equal(starts.length, 3)
    main.props.active = true
    assert.deepEqual(await update(), [true, true])
    assert.equal(starts.at(-1), 'system')
    app.motion = 'essential'
    assert.deepEqual(await update(), [false, false])
})
