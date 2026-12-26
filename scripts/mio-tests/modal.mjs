import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, ref, watch } from 'vue'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const { Modal } = await import(mioSource('components/mio-modal/modal.ts'))
const { transitionDurations } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const duration = transitionDurations.modal

// 用固定层的内距还原屏幕坐标，模拟跨页时共享尺寸仍是首次读数。
async function modalLayout(t, target, page) {
    const events = ref(0)
    let win = { screenHeight: 844, windowHeight: 753 }
    const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
    const { state } = await mount(t, 'modal', { visible: true }, {
        uni: { getWindowInfo: () => win }, WIDE_MIN: 600,
        useFormFactor: () => ({ width: ref(390), height: ref(win.windowHeight), events }),
        getCurrentInstance: () => ({ proxy: { $page: page } }),
        useBackManager() {}, useMioTheme: () => ({ isDark: false })
    }, {}, targets)
    return (info, origin, height, expectedCenter, maxHeight) => {
        win = info
        events.value++
        const style = state.layerStyle.value
        const top = Number(style.match(/padding-top:([\d.]+)px/)[1])
        const bottom = Number(style.match(/padding-bottom:([\d.]+)px/)[1])
        assert.equal(origin + (height + top - bottom) / 2, expectedCenter)
        assert.equal(height - top - bottom, maxHeight)
        assert.ok(state.panelStyle.value.includes('max-height:' + maxHeight + 'px'))
    }
}

test('微信 Modal 在原生导航、自定义导航和底栏切换后都对齐屏幕中点', async t => {
    const check = await modalLayout(t, 'MP-WEIXIN')
    const win = { screenHeight: 844, windowTop: 0, safeAreaInsets: { top: 47, bottom: 34 } }
    check({ ...win, screenTop: 91, windowHeight: 753 }, 91, 753, 422, 614)
    check({ ...win, screenTop: 91, windowHeight: 670 }, 91, 670, 422, 614)
    check({ ...win, screenTop: 0, windowHeight: 761 }, 0, 761, 422, 630)
    check({ ...win, screenTop: 0, windowHeight: 844 }, 0, 844, 422, 702)
})

test('微信未提供窗口起点时按窗口居中，不把底栏高度算成顶部偏移', async t => {
    const check = await modalLayout(t, 'MP-WEIXIN')
    check({ screenHeight: 844, windowTop: 0, windowHeight: 670 }, 0, 670, 335, 622)
})

test('Web Modal 以浏览器视口为中心，保留上下栏和正文可用高度', async t => {
    const check = await modalLayout(t, 'WEB')
    check({ screenHeight: 1080, windowHeight: 331, windowTop: 44 }, 0, 375, 187.5, 239)
    check({ screenHeight: 1080, windowHeight: 576, windowTop: 44, windowBottom: 48 }, 0, 668, 334, 524)
    check({ screenHeight: 320, windowHeight: 276, windowTop: 44 }, 0, 320, 160, 224)
})

for (const target of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
    test(target + ' Modal 沿用 pageBody 的坐标换算屏幕中点', async t => {
        const page = { pageBody: { top: 91, height: 753 }, safeAreaInsets: { bottom: 34 } }
        const check = await modalLayout(t, target, page)
        check({ screenHeight: 844, windowTop: 0, windowHeight: 844 }, 91, 753, 422, 614)
    })
}

test('原版过渡对照，入场起播时已通知 enter，提前关闭不再补发 enter', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { props, state, events } = await mount(t, 'transition', { show: true })
    await nextTick()
    assert.equal(state.rendered.value, true)
    assert.deepEqual(events, [])
    props.show = false
    await nextTick()
    t.mock.timers.tick(500)
    assert.deepEqual(events, [['after-leave']])
    props.show = true
    await nextTick()
    await nextTick()
    t.mock.timers.tick(32)
    assert.deepEqual(events, [['after-leave'], ['enter']])
    t.mock.timers.tick(duration.enter)
    assert.equal(events.length, 2)
})

test('原版过渡对照，省略进退场时立即开放交互并卸载，初始隐藏没有事件', async t => {
    const { props, state, events } = await mount(t, 'transition', { enter: false, leave: false })
    assert.deepEqual(events, [])
    props.show = true
    await nextTick()
    assert.deepEqual(events, [['enter']])
    props.show = false
    await nextTick()
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events, [['enter'], ['after-leave']])
})

for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'MP-WEIXIN']) {
    test(target + ' 原版过渡对照，退场保留至末帧，中途重开取消上次关闭通知', async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] })
        const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
        const { props, state, events } = await mount(t, 'transition', { show: true, name: 'modal' }, {}, {}, targets)
        await nextTick()
        t.mock.timers.tick(1000)
        const closeToLastFrame = async () => {
            props.show = false
            await nextTick()
            t.mock.timers.tick(duration.leave - 1)
            assert.equal(state.rendered.value, true)
        }
        await closeToLastFrame()
        props.show = true
        await nextTick()
        t.mock.timers.tick(1)
        assert.equal(state.rendered.value, true)
        assert.deepEqual(events, [['enter'], ['enter']])
        await closeToLastFrame()
        t.mock.timers.tick(1)
        assert.equal(state.rendered.value, false)
        assert.deepEqual(events, [['enter'], ['enter'], ['after-leave']])
    })
}

function hostPage(t) {
    const page = {}
    const previous = globalThis.getCurrentPages
    globalThis.getCurrentPages = () => [page]
    t.after(() => {
        if (previous == null) delete globalThis.getCurrentPages
        else globalThis.getCurrentPages = previous
    })
    return { getCurrentInstance: () => ({ proxy: { $page: page } }) }
}

async function mountHost(t, source = 'components/mio-modal/modal-host.uvue') {
    const { state } = await mount(t, source, {}, hostPage(t))
    return state
}

for (const [name, source] of [['正式版'], ['原版对照', 'laboratory/motion/legacy-modal-host.uvue']]) {
    test(name + ' 静态弹窗只在当前退场结束后出队，重复 closed 不结算下一条', async t => {
        const host = await mountHost(t, source)
        const first = Modal.show({ title: 'A' })
        const second = Modal.show({ title: 'B' })
        await nextTick()
        await host.confirm()
        await nextTick()
        assert.equal(host.visible.value, false)
        assert.equal(host.current.value.options.title, 'A')
        host.finish()
        assert.deepEqual(await first, { action: 'confirm' })
        host.finish()
        assert.equal(host.visible.value, true)
        assert.equal(host.current.value.options.title, 'B')
        Modal.hide()
        host.finish()
        assert.deepEqual(await second, { action: 'cancel' })
        assert.equal(host.current.value, null)
    })
}

// 同一棵 Vue 树执行宿主、弹窗和过渡模板，避免手动调用 finish 掩盖漏接的事件。
async function mountStaticModal(t) {
    return mountMotionView(t, async transition => {
        const modal = await view('mio-modal/mio-modal', {
            uni: { getWindowInfo: () => ({ screenHeight: 844 }) },
            WIDE_MIN: 600, useFormFactor: () => ({ width: ref(390), height: ref(844), events: ref(0) }),
            useBackManager() {}, useMioTheme: () => ({ isDark: false })
        }, { 'mio-motion-transition': transition })
        return view('mio-modal/modal-host', hostPage(t), { 'mio-modal': modal })
    })
}

test('正式静态 Modal 默认独立驱动遮罩，确认和点击遮罩都等 Motion 退场完成才结算', async t => {
    const { find, frames, advance } = await mountStaticModal(t)
    const pending = Promise.withResolvers()
    const results = []
    Modal.show({ showCancel: false, confirmText: '保存', onConfirm: () => pending.promise })
        .then(result => results.push(result.action))
    Modal.show({ showCancel: false, confirmText: '完成', closeOnOverlay: true })
        .then(result => results.push(result.action))
    await flush()
    assert.equal(frames.size, 1)
    assert.equal(find('mio-mask').parent.flatten, false)
    assert.ok(Object.hasOwn(find('mio-mask'), 'contained'))
    assert.equal(find('mio-mask').visible, true)
    assert.equal(find('mio-mask').duration, duration.enter)
    find('mio-button').onClick()
    await nextTick()
    assert.equal(find('mio-button').loading, true)
    await advance(duration.enter)
    pending.resolve(true)
    await flush()
    assert.equal(find('mio-mask').visible, false)
    assert.equal(find('mio-mask').duration, duration.leave)
    await advance(duration.leave - 1)
    assert.equal(find('mio-button').text, '保存')
    assert.equal(find('mio-button').loading, true)
    assert.deepEqual(results, [])

    await advance(1)
    assert.deepEqual(results, ['confirm'])
    assert.equal(find('mio-button').text, '完成')
    assert.equal(find('mio-mask').visible, true)
    find('mio-mask').onClick()
    await nextTick()
    await advance(duration.leave - 1)
    assert.deepEqual(results, ['confirm'])
    await advance(1)
    assert.deepEqual(results, ['confirm', 'cancel'])
    assert.equal(frames.size, 0)
})

test('静态弹窗无回调或同步确认时不闪现加载帧', async t => {
    const host = await mountHost(t)
    const frames = []
    const onConfirm = t.mock.fn(() => true)
    t.after(watch(host.loading, value => frames.push(value)))
    for (const options of [{}, { onConfirm }]) {
        const result = Modal.show(options)
        await nextTick()
        await host.confirm()
        await nextTick()
        assert.deepEqual(frames, [])
        assert.equal(host.visible.value, false)
        host.finish()
        assert.deepEqual(await result, { action: 'confirm' })
    }
    assert.equal(onConfirm.mock.callCount(), 1)
})

test('二次确认真实模板保留原面板和加载状态，子层退场后才关闭父层并停止帧订阅', async t => {
    const { find, frames, advance } = await mountStaticModal(t)
    const result = Modal.show({
        title: '外层', confirmText: '提交', showCancel: false,
        async onConfirm() {
            const answer = await Modal.show({ title: '二次确认', confirmText: '继续', showCancel: false })
            return answer.action === 'confirm'
        }
    })
    await flush()
    await advance(duration.enter)
    const outer = find('mio-modal-layer')
    const submit = find('mio-button', outer)
    const layers = () => outer.parent.children.filter(node => node.class?.split(' ').includes('mio-modal-layer'))
    submit.onClick()
    submit.onClick()
    await flush()
    await advance(duration.enter)
    assert.equal(layers().length, 2)
    assert.equal(layers()[0], outer)
    assert.equal(submit.loading, true)
    const child = find('mio-button', layers()[1])
    assert.equal(child.text, '继续')
    child.onClick()
    await flush()
    await advance(duration.leave - 1)
    assert.equal(layers().length, 2)
    await advance(1)
    assert.equal(layers().length, 1)
    assert.equal(find('mio-mask', outer).visible, false)
    await advance(duration.leave)
    assert.deepEqual(await result, { action: 'confirm' })
    assert.equal(find('mio-modal-layer'), null)
    assert.equal(frames.size, 0)
})

test('确认抛错或异步拒绝后可重试，只有成功操作结算一次', async t => {
    const host = await mountHost(t)
    const log = t.mock.method(console, 'error', () => {})
    const failure = new Error('验证失败')
    let attempts = 0
    const result = Modal.show({ onConfirm() {
        if (++attempts === 1) throw failure
        if (attempts === 2) return Promise.reject(failure)
        return true
    } })
    await nextTick()
    for (let index = 0; index < 2; index++) {
        await host.confirm()
        assert.equal(host.loading.value, false)
        assert.equal(host.visible.value, true)
    }
    assert.equal(log.mock.callCount(), 2)
    await host.confirm()
    await host.confirm()
    host.finish()
    assert.deepEqual(await result, { action: 'confirm' })
    assert.equal(attempts, 3)
})

test('静态弹窗异步确认期间拦截重复操作，返回 false 后保留弹窗', async t => {
    const host = await mountHost(t)
    const pending = Promise.withResolvers()
    const onConfirm = t.mock.fn(() => pending.promise)
    const result = Modal.show({ onConfirm })
    await nextTick()
    const confirming = host.confirm()
    host.confirm()
    Modal.hide()
    assert.equal(onConfirm.mock.callCount(), 1)
    assert.equal(host.loading.value, true)
    assert.equal(host.visible.value, true)
    pending.resolve(false)
    await confirming
    assert.equal(host.loading.value, false)
    assert.equal(host.visible.value, true)
    Modal.hide()
    host.finish()
    assert.deepEqual(await result, { action: 'cancel' })
})

test('确认中等待二次确认，子项取消后外层可重试，先前的请求仍按顺序出队', async t => {
    const host = await mountHost(t)
    const answers = []
    const outer = Modal.show({
        title: '外层',
        async onConfirm() {
            await nextTick()
            const result = await Modal.show({ title: '二次确认' })
            answers.push(result.action)
            return result.action === 'confirm'
        }
    })
    const next = Modal.show({ title: '下一条' })
    await nextTick()
    const retry = host.confirm()
    await flush()
    assert.equal(host.current.value.options.title, '二次确认')
    assert.equal(host.loading.value, false)
    Modal.hide()
    assert.deepEqual(answers, [])
    host.finish()
    await retry
    assert.deepEqual(answers, ['cancel'])
    assert.equal(host.current.value.options.title, '外层')
    assert.equal(host.visible.value, true)
    assert.equal(host.loading.value, false)

    const success = host.confirm()
    await flush()
    const child = host.current.value
    await host.confirm()
    host.finish()
    await success
    assert.equal(host.current.value.options.title, '外层')
    assert.equal(host.visible.value, false)
    host.finish(child)
    assert.equal(host.current.value.options.title, '外层')
    host.finish()
    assert.deepEqual(await outer, { action: 'confirm' })
    assert.deepEqual(answers, ['cancel', 'confirm'])
    assert.equal(host.current.value.options.title, '下一条')
    Modal.hide()
    host.finish()
    assert.deepEqual(await next, { action: 'cancel' })
})

test('同层的二次确认依次展示，父层提前成功也等待子层退场', async t => {
    const host = await mountHost(t)
    const children = []
    const result = Modal.show({ title: '外', onConfirm() {
        children.push(Modal.show({ title: '甲' }), Modal.show({ title: '乙' }))
        return true
    } })
    await nextTick()
    await host.confirm()
    await nextTick()
    assert.equal(host.current.value.options.title, '甲')
    Modal.hide()
    host.finish()
    assert.equal(host.current.value.options.title, '乙')
    await nextTick()
    await host.confirm()
    host.finish()
    await nextTick()
    assert.equal(host.current.value.options.title, '外')
    assert.equal(host.visible.value, false)
    host.finish()
    assert.deepEqual(await Promise.all(children), [{ action: 'cancel' }, { action: 'confirm' }])
    assert.deepEqual(await result, { action: 'confirm' })
})

test('多层确认时卸载一次取消所有层和等候请求，迟到的回调不影响新宿主', async t => {
    const page = hostPage(t)
    const { state: host, unmount } = await mount(t, 'components/mio-modal/modal-host.uvue', {}, page)
    const wait = Promise.withResolvers()
    const results = []
    results.push(Modal.show({ title: '外', async onConfirm() {
        const nested = Modal.show({ title: '内', onConfirm: () => wait.promise })
        results.push(nested, Modal.show({ title: '内等候' }))
        await nested
    } }), Modal.show({ title: '外等候' }))
    await nextTick()
    const first = host.confirm()
    await nextTick()
    assert.equal(host.current.value.options.title, '内')
    const second = host.confirm()
    unmount()
    assert.deepEqual(await Promise.all(results), Array(4).fill({ action: 'cancel' }))
    const { state: replacement } = await mount(t, 'components/mio-modal/modal-host.uvue', {}, page)
    const active = Modal.show({ title: '新' })
    await nextTick()
    wait.resolve(true)
    await Promise.all([first, second])
    assert.equal(replacement.current.value.options.title, '新')
    assert.equal(replacement.visible.value, true)
    Modal.hide()
    replacement.finish()
    assert.deepEqual(await active, { action: 'cancel' })
})
