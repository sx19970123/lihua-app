import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { reactive } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { common, element, file } from './text-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { cssGradient } = await import(mioSource('shared/mio/motion/platform/shared/gradient-css.ts'))

// 保留组件、渐变和 Motion 的真实运行逻辑。只用可控的时间和布局读数代替设备。
async function switching(t, input = {}, platform = 'WEB', supported = true) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
    const { clock, frames, advance } = frameClock()
    const page = {}, stats = { engines: 0, reads: 0, entries: 0 }
    const theme = reactive({ isDark: false })
    const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
    const app = await mount(t, file('switch'), {
        ...common, text: 'A', size: 'sm', transition: 'reveal', single: false, shimmer: false, ...input
    }, {
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn },
        onResize(fn) { page.resize = fn },
        useMioTheme: () => theme,
        createMotion() {
            stats.engines++
            const backend = supported ? { path: 'web', attachGradient: cssGradient('web', () => true) } : undefined
            const fx = createMotionEngine({ driver: 'script' }, backend, clock)
            const timeline = fx.timeline
            fx.timeline = options => {
                stats.entries++
                return timeline(options)
            }
            return fx
        }
    }, {}, targets)
    const { state, props } = app
    const hosts = [element(160), element(160)]
    const labels = [element(68), element(102)]
    for (const node of labels) {
        const width = node.offsetWidth
        Object.defineProperty(node, 'offsetWidth', { get() { stats.reads++; return width } })
    }
    state.hosts.value = hosts
    state.labels.value = labels
    state.viewport.value = element(160)
    if (platform === 'APP-HARMONY') state.surfaces.value = [element(68), element(102)]
    await flush()
    return {
        ...app, page, theme, frames, stats, hosts, labels,
        texts: () => state.texts.value.filter(Boolean),
        async change(text) { props.text = text; await flush() },
        async tick(ms) { t.mock.timers.tick(ms); advance(ms); await flush() }
    }
}

test('Text 初次展示、同文和改样式不播放，纯淡入淡出不量测且复用 Motion', async t => {
    const { props, change, tick, texts, hosts, stats, frames } = await switching(t, { transition: 'fade' })
    props.alignClass = 'mio-text-end'
    props.decorationClass = ''
    await change('A')
    assert.deepEqual(stats, { engines: 0, reads: 0, entries: 0 })
    await change('B')
    assert.deepEqual(texts(), ['A', 'B'])
    await tick(100)
    assert.ok(+hosts[0].values.opacity > 0 && +hosts[0].values.opacity < 1)
    assert.equal(+hosts[1].values.opacity, .5)
    await tick(100)
    assert.deepEqual(texts(), ['B'])
    assert.equal(frames.size, 0)
    await change('C')
    await tick(250)
    assert.deepEqual(texts(), ['C'])
    assert.deepEqual(stats, { engines: 1, reads: 0, entries: 2 })
})

test('Text 换文用 CSS 语义色，叠加扫光时按主题切换真实字色且只保留一条光带', async t => {
    const { lightPalette, darkPalette } = await import(mioSource('utils/mio/components/color.ts'))
    const { props, state, theme, frames, unmount } = await switching(t, { color: 'warning' })
    assert.equal(state.inkStyle.value.color, 'var(--mio-warning-text)')
    props.shimmer = true
    await flush()
    assert.equal(state.inkStyle.value.color, lightPalette.warningText)
    assert.equal(frames.size, 1)
    theme.isDark = true
    await flush()
    assert.equal(state.inkStyle.value.color, darkPalette.warningText)
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(frames.size, 0)
})

test('Text 渐显途中换文冻结已经出现的字和光带，只淡出已显示的部分', async t => {
    const { change, tick, labels, hosts, texts, frames, unmount } = await switching(t, { shimmer: true })
    await change('B')
    await tick(290)
    const paint = labels[1].values
    const mask = paint['mask-position'], light = paint['background-position']
    assert.ok(mask && light)
    assert.deepEqual(texts(), ['B'])
    await change('C')
    await tick(90)
    assert.equal(paint['mask-position'], mask)
    assert.equal(paint['background-position'], light)
    assert.ok(+hosts[1].values.opacity > 0 && +hosts[1].values.opacity < 1)
    assert.ok(labels[0].values['mask-image'])
    await tick(140)
    assert.deepEqual(texts(), ['C'])
    assert.equal(paint['mask-position'], undefined)
    assert.equal(paint['background-position'], undefined)
    await tick(700)
    assert.equal(labels[0].values['mask-image'], undefined)
    assert.ok(labels[0].values['background-image'])
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(frames.size, 0)
})

test('Text 延时内复用透明层，已经重叠时保留两层并在退场后只接最新值', async t => {
    const { change, tick, texts, labels, frames, stats } = await switching(t)
    await change('B')
    await tick(35)
    await change('C')
    assert.deepEqual(texts(), ['A', 'C'])
    await tick(130)
    const mask = labels[1].values['mask-position']
    assert.ok(mask)
    await change('D')
    await tick(20)
    await change('E')
    assert.deepEqual(texts(), ['A', 'C'])
    assert.equal(labels[1].values['mask-position'], mask)
    await tick(15)
    assert.deepEqual(texts(), ['E', 'C'])
    await tick(720)
    assert.deepEqual(texts(), ['E'])
    assert.equal(stats.entries, 3)
    assert.equal(frames.size, 0)
})

test('Text 两层仍可见时撤回最新请求，继续当前显现，不重播或丢字', async t => {
    const { change, tick, texts, frames, stats } = await switching(t)
    await change('B')
    await tick(105)
    await change('C')
    await tick(55)
    await change('B')
    await tick(650)
    assert.deepEqual(texts(), ['B'])
    assert.equal(stats.entries, 1)
    assert.equal(frames.size, 0)
})

test('Text 高频更新直接显示最新文案，期间不量宽不起播，安静后只对下一次换文播放', async t => {
    const { change, tick, texts, frames, stats, unmount } = await switching(t)
    for (let i = 1; i <= 4; i++) {
        await change(String(i))
        await tick(32)
    }
    const old = { ...stats }
    for (let i = 5; i <= 32; i++) {
        await change(String(i))
        assert.deepEqual(texts(), [String(i)])
        assert.equal(frames.size, 0)
        await tick(32)
    }
    await tick(230)
    assert.deepEqual(stats, old)
    await change('完成')
    assert.equal(stats.entries, old.entries + 1)
    await tick(720)
    assert.deepEqual(texts(), ['完成'])
    for (let i = 1; i <= 4; i++) await change(String(i))
    unmount()
    await tick(480)
    assert.equal(frames.size, 0)
})

test('Text 空值只播单侧，清空时保留原文占位，停播和后台立即显示最新值', async t => {
    const { props, page, change, tick, state, texts, hosts, frames, stats } = await switching(t, { text: '' })
    await change('A')
    await tick(90)
    assert.deepEqual(texts(), ['A'])
    assert.ok(+hosts[0].values.opacity > 0)
    await tick(550)
    await change('')
    assert.equal(state.flow.value, 0)
    await tick(200)
    assert.deepEqual(texts(), [])
    await change('B')
    await tick(130)
    props.active = false
    await change('C')
    assert.deepEqual(texts(), ['C'])
    assert.equal(+hosts[state.current.value].values.opacity, 1)
    assert.equal(frames.size, 0)
    props.active = true
    await flush()
    await change('D')
    await tick(140)
    page.hide()
    await flush()
    assert.equal(frames.size, 0)
    assert.deepEqual(texts(), ['D'])
    const previous = { ...stats }
    await change('E')
    page.show()
    await tick(1000)
    assert.deepEqual(texts(), ['E'])
    assert.deepEqual(stats, previous)
})

test('Text 自然换行与显式换行都只淡入，宽度恢复后只恢复单行扫光', async t => {
    const { change, tick, page, frames, labels, stats, texts } = await switching(t, { shimmer: true })
    labels[1].offsetHeight = 34
    await change('这是一段超过一行的长文。')
    assert.equal(labels[1].values['mask-image'], undefined)
    await tick(220)
    assert.equal(frames.size, 0)
    labels[1].offsetHeight = 17
    await page.resize()
    await flush()
    assert.equal(frames.size, 1)
    const reads = stats.reads
    await change('第一行\n第二行')
    await tick(220)
    assert.equal(stats.reads, reads)
    assert.deepEqual(texts(), ['第一行\n第二行'])
    assert.equal(frames.size, 0)
})

test('Text 复用已淡出的空层，停止播放后再写入仍然可见', async t => {
    const { change, tick, props, state, hosts, texts, frames } = await switching(t)
    await change('B')
    await tick(760)
    await change('')
    await tick(300)
    props.active = false
    await flush()
    await change('C')
    assert.deepEqual(texts(), ['C'])
    assert.equal(Number(hosts[state.current.value].values.opacity ?? 1), 1)
    assert.equal(frames.size, 0)
})

test('Text 平台没有渐变与遮罩能力时正常淡入，不留下循环任务', async t => {
    const { change, tick, hosts, labels, texts, frames } = await switching(t, { shimmer: true }, 'WEB', false)
    await change('目标')
    await tick(100)
    assert.equal(+hosts[1].values.opacity, .5)
    assert.equal(labels[1].values['mask-image'], undefined)
    await tick(120)
    assert.deepEqual(texts(), ['目标'])
    assert.equal(frames.size, 0)
})

test('Text 小程序慢量测不会让旧文消失后整段空白，迟到结果不补播', async t => {
    const { change, tick, labels, hosts, texts, frames, stats } = await switching(t, {}, 'MP-WEIXIN')
    let done
    labels[1].getBoundingClientRectAsync = () => new Promise(resolve => { done = resolve })
    await change('B')
    await tick(100)
    await tick(110)
    assert.deepEqual(texts(), ['B'])
    assert.ok(+hosts[1].values.opacity > 0)
    assert.equal(labels[1].values['mask-image'], undefined)
    await tick(120)
    assert.equal(frames.size, 0)
    await change('C')
    done({ left: 0, top: 0, width: 100, height: 17 })
    await tick(710)
    assert.deepEqual(texts(), ['C'])
    assert.equal(stats.entries, 2)
    assert.equal(frames.size, 0)
})

test('Text Web 屏外连续换文不量宽、不启动动画，返回和反复切换页面仅保留一条扫光', async t => {
    const globals = { IntersectionObserver: globalThis.IntersectionObserver, Element: globalThis.Element }
    let notify, subscriptions = 0
    globalThis.Element = Object
    globalThis.IntersectionObserver = class {
        constructor(callback) { notify = flag => callback([{ isIntersecting: flag }]) }
        observe() { subscriptions++ }
        disconnect() { subscriptions-- }
    }
    t.after(() => Object.assign(globalThis, globals))
    const { change, texts, stats, frames, page, unmount } = await switching(t, { shimmer: true })
    assert.equal(subscriptions, 1)
    notify(false)
    for (let i = 0; i < 10; i++) await change(String(i))
    assert.deepEqual(stats, { engines: 0, reads: 0, entries: 0 })
    notify(true)
    await flush()
    assert.equal(frames.size, 1)
    assert.deepEqual(texts(), ['9'])
    for (let i = 0; i < 4; i++) {
        page.hide()
        await flush()
        assert.equal(frames.size, 0)
        assert.equal(subscriptions, 0)
        page.show()
        await flush()
        assert.equal(subscriptions, 1)
        notify(true)
        await flush()
        assert.equal(frames.size, 1)
    }
    assert.equal(stats.entries, 0)
    unmount()
    assert.equal(subscriptions, 0)
    assert.equal(frames.size, 0)
})

test('Text 高频输入后只恢复一条扫光，切换主题或关闭活动状态不复播入场', async t => {
    const { change, tick, props, theme, stats, labels, state, frames, unmount } = await switching(t, { shimmer: true })
    for (let i = 0; i < 16; i++) {
        await change(String(i))
        await tick(40)
    }
    assert.equal(frames.size, 0)
    const { entries } = stats
    await tick(199)
    assert.equal(frames.size, 0)
    await tick(1)
    assert.equal(frames.size, 1)
    const paint = labels[state.current.value].values
    const before = paint['background-image']
    theme.isDark = true
    await flush()
    assert.notEqual(paint['background-image'], before)
    assert.equal(frames.size, 1)
    props.active = false
    await flush()
    assert.equal(frames.size, 0)
    props.active = true
    await flush()
    assert.equal(stats.entries, entries)
    for (let i = 0; i < 4; i++) await change(String(i))
    unmount()
    await tick(300)
    assert.equal(frames.size, 0)
})

test('iOS 浮层内首报全零时复测可见文字，揭示与扫光不中断，停播后释放量测', async t => {
    const original = globalThis.uni
    let report, closed = 0, reads = 0
    globalThis.uni = {
        ...original,
        getWindowInfo: () => ({ windowWidth: 390, windowHeight: 753 }),
        createIntersectionObserver: () => ({
            relativeToViewport() { return this },
            observe(selector, notify) { assert.equal(selector, '.mio-text-switch'); report = notify },
            disconnect() { closed++ }
        })
    }
    t.after(() => { globalThis.uni = original })
    const { state, change, labels, tick, frames, props } = await switching(t, { text: '', shimmer: true }, 'APP-IOS')
    state.viewport.value.getBoundingClientRectAsync = async () => {
        reads++
        return { top: 462, left: 51, width: 288, height: 17 }
    }
    await change('向右拖动完成验证')
    report({ intersectionRatio: 0, boundingClientRect: { width: 0, height: 0 } })
    await tick(190)
    assert.equal(closed, 1)
    assert.equal(reads, 1)
    const label = labels[0].values
    const mask = label['mask-position'], light = label['background-position']
    assert.ok(mask && light)
    await tick(170)
    assert.notEqual(label['mask-position'], mask)
    assert.notEqual(label['background-position'], light)
    await tick(500)
    assert.equal(label['mask-position'], undefined)
    assert.ok(label['background-position'])
    props.active = false
    await flush()
    const stopped = reads
    await tick(1000)
    assert.equal(frames.size, 0)
    assert.equal(reads, stopped)
})

for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
    test('Text ' + platform + ' 挂载无任务，渐显只在当前绘制层上运行，结束后还原', async t => {
        const { change, tick, state, labels, frames, texts } = await switching(t, {}, platform)
        assert.equal(frames.size, 0)
        await change('B')
        await tick(240)
        const surface = platform === 'APP-HARMONY' ? state.surfaces.value[1] : labels[1]
        assert.ok(surface.values['mask-position'])
        await tick(500)
        assert.equal(surface.values['mask-position'], undefined)
        assert.equal(labels[1].values['background-image'], undefined)
        assert.deepEqual(texts(), ['B'])
        assert.equal(frames.size, 0)
    })
}

test('Text 换文遵守公共与组件的必要动效偏好，每次入场取当前刷新率', async t => {
    const { frames, clock } = frameClock()
    const rates = []
    const component = await loadComponent(mioSource(file('switch')), {
        onPageShow() {}, onPageHide() {}, onResize() {},
        useMioTheme: () => ({ isDark: false }),
        createMotion() {
            const fx = createMotionEngine({}, undefined, clock)
            const timeline = fx.timeline
            fx.timeline = options => {
                rates.push(options.frameRate)
                return timeline(options)
            }
            return fx
        }
    })
    const prefs = reactive({ motion: 'essential', text: { frameRate: 'system' } })
    const node = configNode(component, { ...common, size: 'sm', transition: 'fade', single: false, shimmer: false })
    mountConfigTree(t, node.render, prefs)
    node.state.viewport.value = element(160)
    node.state.hosts.value = [element(160), element(160)]
    node.state.labels.value = [element(90), element(90)]
    node.props.text = 'A'
    await flush()
    assert.deepEqual(rates, [])
    prefs.text.motion = 'full'
    await flush()
    node.props.text = 'B'
    await flush()
    assert.deepEqual(rates, ['system'])
    delete prefs.text.motion
    await flush()
    assert.deepEqual(node.state.texts.value.filter(Boolean), ['B'])
    assert.equal(frames.size, 0)
    prefs.motion = 'full'
    prefs.text.frameRate = 'maximum'
    await flush()
    node.props.text = 'C'
    await flush()
    assert.deepEqual(rates, ['system', 'maximum'])
    prefs.text.motion = 'essential'
    await flush()
    assert.equal(frames.size, 0)
})
