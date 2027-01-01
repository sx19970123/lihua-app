import assert from 'node:assert/strict'
import { listView } from './list-view.mjs'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, reactive } from 'vue'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
const finger = { identifier: 1, screenX: 104, screenY: 226 }
const touch = { touches: [finger], changedTouches: [finger] }
const lift = { touches: [], changedTouches: [finger] }

// 真实 Trigger、控制器和菜单宿主之间只替换 UTS 边界。原生事件允许迟到和重复。
async function fixture(t, menuOptions, overrides = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const controller = usePopover()
    const bindings = new Map(), presses = [], updates = [], ends = [], dismissed = [], fallback = []
    let hide
    async function trigger(value) {
        let suspend, resume
        const card = await mount(t, 'popover-trigger', { popover: controller, value }, {
            onPageHide(fn) { suspend = fn }, onPageShow(fn) { resume = fn }
        })
        card.state.anchor.value = { getBoundingClientRectAsync: async () => ({ left: 10, top: 120, width: 180, height: 140 }) }
        await nextTick()
        return { ...card, suspend, resume }
    }
    const first = await trigger({ id: 1 })
    const context = await mount(t, 'context-menu', { controller, useNative: true, menuOptions }, {
        onPageHide(fn) { hide = fn }, onPageShow() {},
        attachContextMenu(id, element, action) { bindings.set(id, { element, action }); return true },
        prepareContextMenu(id, token, json) {
            const { action } = bindings.get(id)
            presses.push({ id, token, data: JSON.parse(json), send: (name, path = []) => action(token, name, JSON.stringify(path)) })
            return true
        },
        updateContextMenu(id, token, json) { updates.push({ id, token, data: JSON.parse(json) }); return true },
        endContextMenuPress(id, token) { ends.push([id, token]) },
        dismissContextMenu(id, token) { dismissed.push([id, token]) },
        detachContextMenu(id) { bindings.delete(id) },
        ...overrides
    }, { preview() {} })
    context.state.panel.attach({
        open(request) { fallback.push(request); request.onPreview('open'); return true },
        cancel(request) { request.onPreview('release') },
        close() { fallback.at(-1)?.onPreview('release') }
    })
    await nextTick()
    return { ...context, controller, trigger, first, hide, bindings, presses, updates, ends, dismissed, fallback }
}

test('iOS 两张卡片按需共用菜单，普通轻点不发 open；系统接管触点后不重复弹层和点击', async t => {
    const calls = []
    const title = { key: 'pick', label: '选中' }
    const { first, trigger, bindings, presses, ends, events, fallback, unmount } = await fixture(t, item => {
        calls.push(item.id)
        return [title]
    })
    const second = await trigger({ id: 2 })
    assert.equal(bindings.size, 2)
    assert.deepEqual(calls, [])
    first.state.onTouchStart(touch)
    first.state.onTouchEnd(lift)
    presses[0].send('close')
    first.state.onClick()
    assert.deepEqual(first.events, [['click', first.props.value]])
    assert.deepEqual(events, [])
    second.state.onTouchStart(touch)
    const press = presses[1]
    assert.notEqual(press.id, presses[0].id)
    assert.equal(bindings.get(press.id).element, second.state.anchor.value)
    assert.equal(press.data.button, undefined)
    assert.deepEqual(calls, [1, 2])
    second.state.onTouchCancel(lift)
    assert.deepEqual(ends[1], [press.id, press.token])
    press.send('open')
    press.send('open')
    second.state.onClick()
    t.mock.timers.tick(800)
    await flush()
    assert.equal(fallback.length, 0)
    assert.equal(second.state.hidden.value, false)
    assert.equal(second.state.contentStyle.value.transform, 'scale(1)')
    assert.deepEqual(second.events, [])
    for (const p of [presses[0], press]) {
        p.send('select', ['pick'])
        p.send('preview-click')
        p.send('close')
        p.send('close')
    }
    const value = second.props.value
    assert.deepEqual(events, [['open', value], ['select', value, title], ['close', value]])
    unmount()
    await nextTick()
    assert.equal(bindings.size, 0)
})

test('iOS 确认长按前主动取消，松手不补发原卡点击，下一次轻点仍有效', async t => {
    const { first, controller, presses, dismissed, events } = await fixture(t, [{ key: 1, label: '收藏' }])
    first.state.onTouchStart(touch)
    controller.close()
    controller.close()
    const press = presses[0]
    assert.deepEqual(dismissed, [[press.id, press.token]])
    press.send('open')
    press.send('close')
    first.state.onTouchEnd(lift)
    first.state.onClick()
    assert.deepEqual(first.events, [])
    assert.deepEqual(events, [])
    first.state.onTouchStart(touch)
    first.state.onTouchEnd(lift)
    presses[1].send('close')
    first.state.onClick()
    assert.deepEqual(first.events, [['click', first.props.value]])
})

for (const [reason, replacement] of [
    ['选项清空', []],
    ['改成自绘加载行', [{ key: 'wait', loading: true, label: '同步中' }]]
]) {
    test('iOS ' + reason + '与系统回调同一轮到达，放弃失效的展示和预览点击', async t => {
        const options = reactive([{ key: 1, label: '收藏' }])
        const { first, presses, events, dismissed } = await fixture(t, options)
        for (const visible of [false, true]) {
            first.state.onTouchStart(touch)
            const press = presses.at(-1)
            if (visible) press.send('open')
            const [option] = options.splice(0, 1, ...replacement)
            press.send(visible ? 'preview-click' : 'open')
            press.send('select', [1])
            await nextTick()
            assert.deepEqual(dismissed.at(-1), [press.id, press.token])
            press.send('close')
            first.state.onTouchEnd(lift)
            first.state.onClick()
            options.splice(0, options.length, option)
            await nextTick()
        }
        assert.deepEqual(first.events, [])
        assert.deepEqual(events, [['open', first.props.value], ['close', first.props.value]])
    })
}

// 同一个控制器同时挂载普通卡片和整行，列表页只传数据和业务事件。
async function listRows(t, controller) {
    const List = await listView()
    const Trigger = await view('mio-popover-trigger/mio-popover-trigger', { onPageHide() {}, onPageShow() {} })
    const Row = await view('mio-list-item/mio-list-item')
    const items = reactive([{ title: '第一行' }, { title: '第二行' }])
    const clicks = []
    const { find } = await mountMotionView(t, () => ({
        render: () => h(List, {}, {
            default: () => items.map(item => h(Trigger, {
                key: item.title, popover: controller, value: item, rootStyle: item.style, onClick: value => clicks.push(value)
            }, { default: () => h(Row, { title: item.title, disabled: item.disabled }) }))
        })
    }))
    await nextTick()
    const rows = find('mio-cell-group').children.filter(node => node.class?.includes('mio-popover-trigger'))
    const surfaces = rows.map(node => find('mio-popover-trigger-content', node))
    const active = () => surfaces.map(node => node.class.includes('mio-trigger-native-row'))
    return { rows, surfaces, items, clicks, active, find }
}

test('iOS 整行仅将内容交给系统，退场后恢复透明，换行时忽略旧 close', async t => {
    const options = reactive([{ key: 'pick', label: '收藏' }])
    const { controller, presses, updates, bindings, hide } = await fixture(t, options)
    const { rows, surfaces, active, find } = await listRows(t, controller)
    assert.deepEqual(active(), [false, false])
    assert.equal(find('mio-trigger-line', rows[1]), null)
    assert.equal(find('mio-cell-track').parent, find('mio-cell-group'))
    assert.equal(find('mio-row-line', surfaces[1]), null)
    rows[1].onTouchstart(touch)
    const press = presses[0]
    assert.equal(bindings.get(press.id).element, surfaces[1])
    assert.equal(press.data.previewRow, true)
    assert.equal(press.data.previewRadius, undefined)
    press.send('open')
    rows[1].onTouchcancel(lift)
    options[0].checked = true
    await nextTick()
    assert.equal(updates[0].data.previewRow, true)
    assert.deepEqual(active(), [false, true])
    press.send('ending')
    await nextTick()
    assert.deepEqual(active(), [false, true])
    rows[0].onTouchstart(touch)
    press.send('close')
    await nextTick()
    assert.deepEqual(active(), [true, false])
    hide()
    await nextTick()
    assert.deepEqual(active(), [false, false])
})

test('iOS 未指定圆角时，Vapor 的空样式和外壳默认 0px 不覆盖整行和卡片的轮廓', async t => {
    const { controller, first, presses } = await fixture(t, [{ key: 'pick', label: '收藏' }])
    const { rows, items } = await listRows(t, controller)
    let reads = 0
    const getPropertyValue = () => { reads++; return '0px' }
    first.state.anchor.value.style = { getPropertyValue }
    rows[1].style.getPropertyValue = getPropertyValue
    // 完整 App 编译出的 StyleValue 包含 Boolean，未传 root-style 时实测为 false。
    for (const [style, expected] of [
        [false, undefined], [{}, undefined], [[false, { opacity: 0.8 }], undefined],
        ['border-radius: 0px', 0], [{ borderRadius: '12px' }, 12], [undefined, undefined]
    ]) {
        first.props.rootStyle = style
        items[1].style = style
        await nextTick()
        rows[1].onTouchstart(touch)
        const row = presses.at(-1)
        assert.equal(row.data.previewRow, true)
        assert.equal(row.data.previewRadius, expected)
        rows[1].onTouchend(lift)
        row.send('close')
        first.state.onTouchStart(touch)
        const card = presses.at(-1)
        assert.equal(card.data.previewRow, undefined)
        assert.equal(card.data.previewRadius, expected ?? 20)
        first.state.onTouchEnd(lift)
        card.send('close')
    }
    assert.equal(reads, 0)
})

test('iOS 整行尊重显式直角、轻点、禁用和移除，普通卡片不继承行轮廓', async t => {
    const { controller, presses, bindings, first } = await fixture(t, [{ key: 'pick', label: '收藏' }])
    const { rows, items, active, clicks } = await listRows(t, controller)
    items[0].style = { borderRadius: 0 }
    items[1].disabled = true
    await nextTick()
    assert.equal(bindings.size, 2)
    rows[1].onTouchstart(touch)
    rows[1].onTouchend(lift)
    rows[1].onClick({ stopPropagation() {} })
    assert.deepEqual(clicks, [])
    assert.equal(presses.length, 0)
    rows[0].onTouchstart(touch)
    assert.equal(presses[0].data.previewRadius, 0)
    rows[0].onTouchend(lift)
    presses[0].send('close')
    rows[0].onClick({ stopPropagation() {} })
    assert.deepEqual(clicks, [items[0]])
    await nextTick()
    assert.deepEqual(active(), [false, false])
    rows[0].onTouchstart(touch)
    presses[1].send('open')
    items.shift()
    await nextTick()
    assert.equal(bindings.size, 1)
    first.state.onTouchStart(touch)
    assert.equal(presses[2].data.previewRow, undefined)
    presses[2].send('close')
})

test('iOS 原生准备失败时原行仍由自绘接管，不残留原生胶囊底色', async t => {
    const { controller, fallback } = await fixture(t, [{ key: 'pick', label: '收藏' }], { prepareContextMenu: () => false })
    const { rows, active } = await listRows(t, controller)
    rows[0].getBoundingClientRectAsync = async () => ({ left: 16, top: 120, width: 300, height: 52 })
    rows[0].onTouchstart(touch)
    await nextTick()
    assert.deepEqual(active(), [false, false])
    t.mock.timers.tick(600)
    await flush()
    assert.equal(fallback.length, 1)
    assert.equal(fallback[0].previewRow, true)
    assert.deepEqual(active(), [false, false])
})

test('iOS 预览按触发器本次圆角裁剪，菜单更新和换卡不串用轮廓', async t => {
    const items = reactive([{ key: 'pick', label: '收藏' }])
    const { first, trigger, presses, updates, bindings, fallback } = await fixture(t, items)
    const second = await trigger({ id: 2 })
    let reads = 0
    second.props.rootClass = 'card'
    second.state.anchor.value.style = {
        getPropertyValue(key) { reads++; return key === 'border-top-left-radius' ? '12.5px' : '' }
    }
    first.props.rootStyle = { borderRadius: '20px', overflow: 'hidden' }
    await nextTick()
    assert.equal(reads, 0)
    first.state.onTouchStart(touch)
    assert.equal(presses[0].data.previewRadius, 20)
    presses[0].send('open')
    first.state.onTouchCancel(lift)
    items[0].checked = true
    await nextTick()
    assert.equal(updates[0].data.previewRadius, 20)
    presses[0].send('close')
    for (const [card, style, radius] of [
        [second, undefined, 12.5], [first, { 'border-radius': 8 }, 8],
        [first, { borderRadius: '50%' }, undefined], [first, undefined, 20]
    ]) {
        card.props.rootStyle = style
        await nextTick()
        card.state.onTouchStart(touch)
        const press = presses.at(-1)
        assert.equal(press.data.previewRadius, radius)
        card.state.onTouchEnd(lift)
        press.send('close')
    }
    assert.ok(reads > 0)
    assert.equal(bindings.size, 2)
    assert.equal(presses.length, 5)
    assert.equal(fallback.length, 0)
})

test('iOS 整层加载、异步子菜单、连续选择复用一份配置，旧选项失效，关闭完成前保留当前模式', async t => {
    const list = reactive([{ key: 'loading', loading: true }])
    const { first, events, presses, updates, dismissed, props, controller, bindings } = await fixture(t, () => list)
    first.state.onTouchStart(touch)
    const press = presses[0]
    assert.deepEqual(press.data.levels['[]'], [])
    press.send('open')
    first.state.onTouchEnd(lift)
    const value = first.props.value
    list.splice(0, 1, { key: 'a', label: '选集', children: [{ key: 'loading', loading: true }] })
    await nextTick()
    assert.deepEqual(updates[0].data.levels['["a"]'], [])
    press.send('expand', ['a'])
    list[0].children = [{ key: 1, label: '第一集', closeOnSelect: false }]
    await nextTick()
    press.send('select', ['a', '1'])
    press.send('select', ['a', 1])
    list[0].children[0].checked = true
    await nextTick()
    assert.equal(updates.at(-1).data.levels['["a"]'][0].items[0].checked, true)
    press.send('select', ['a', 1])
    list[0].disabled = true
    await nextTick()
    press.send('select', ['a', 1])
    props.useNative = false
    await nextTick()
    assert.equal(bindings.size, 1)
    assert.equal(presses.length, 1)
    assert.deepEqual(events.map(e => e[0]), ['open', 'expand', 'select', 'select'])
    assert.ok(events.every(e => e[1] === value))
    controller.close()
    controller.close()
    assert.deepEqual(dismissed, [[press.id, press.token]])
    press.send('close')
    await nextTick()
    assert.deepEqual(events.at(-1), ['close', value])
    assert.equal(bindings.size, 0)
})

test('iOS 同一卡片连续长按隔离迟到事件，点击预览只提交一次，离开页面及时释放', async t => {
    const { first, events, presses, hide, dismissed } = await fixture(t, [{ key: 1, label: '更多' }])
    for (let i = 0; i < 2; i++) {
        first.state.onTouchStart(touch)
        presses[i].send('open')
        first.state.onTouchEnd(lift)
        presses[0].send('preview-click')
        presses[0].send('preview-click')
        presses[0].send('close')
    }
    assert.notEqual(presses[0].token, presses[1].token)
    hide()
    presses[1].send('select', [1])
    presses[1].send('close')
    assert.equal(dismissed.length, 1)
    assert.deepEqual(events.map(e => e[0]), ['open', 'preview-click', 'close', 'open', 'close'])
})

test('iOS 退场只接收已展示菜单的最后一次提交，迟到的展示和展开不会启动加载', async t => {
    const options = reactive([{ key: 'progress', label: '进度', children: [{ key: 1, label: '第一集' }] }])
    const { first, presses, events } = await fixture(t, options)
    for (const action of ['unopened', 'select', 'preview-click']) {
        first.state.onTouchStart(touch)
        const press = presses.at(-1)
        if (action !== 'unopened') press.send('open')
        first.state.onTouchEnd(lift)
        press.send('ending')
        press.send('open')
        press.send('expand', ['progress'])
        // 系统退场后仍可能确认选择，已移除的旧项必须失效。
        options[0].children = [{ key: 2, label: '第二集' }]
        await nextTick()
        press.send('select', ['progress', 1])
        if (action === 'select') press.send('select', ['progress', 2])
        press.send('preview-click')
        press.send('close')
        options[0].children = [{ key: 1, label: '第一集' }]
        await nextTick()
    }
    assert.deepEqual(events.map(e => e[0]), ['open', 'select', 'close', 'open', 'preview-click', 'close'])
    assert.equal(events[1][2].key, 2)
})

test('iOS 主动关闭、系统退场或已提交后停止构建快照，连续勾选和下次打开仍用最新数据', async t => {
    const source = reactive({ label: '收藏', revision: 0 })
    let reads = 0, builds = 0
    const options = [
        { key: 'keep', get label() { reads++; return source.label }, closeOnSelect: false },
        { key: 'done', label: '完成' }
    ]
    const { first, controller, presses, updates } = await fixture(t, () => {
        builds++
        return [...options, { key: 'version', label: '版本 ' + source.revision }]
    })
    for (const exit of ['close', 'ending', 'select', 'preview-click']) {
        first.state.onTouchStart(touch)
        const press = presses.at(-1)
        assert.equal(press.data.levels['[]'][0].items[0].label, source.label)
        press.send('open')
        first.state.onTouchEnd(lift)
        press.send('select', ['keep'])
        source.label = '取消收藏'
        await nextTick()
        assert.equal(updates.at(-1).data.levels['[]'][0].items[0].label, source.label)
        const before = reads, count = updates.length, generated = builds
        if (exit === 'close') controller.close()
        else press.send(exit, ['done'])
        for (let i = 1; i <= 3; i++) {
            source.label = '收藏 ' + i
            source.revision++
            await nextTick()
        }
        assert.equal(builds, generated, exit)
        assert.equal(reads, before, exit)
        assert.equal(updates.length, count, exit)
        press.send('close')
        await nextTick()
    }
})

for (const same of [true, false]) {
    test('iOS 退场未完成就长按' + (same ? '同一张' : '另一张') + '卡片，迟到的关闭不启动自绘或打断新预览', async t => {
        const { first, trigger, events, presses, fallback, bindings } = await fixture(t, value => [
            { key: 'pick', label: '选择' + value.id }
        ])
        const second = same ? first : await trigger({ id: 2 })
        const a = first.props.value, b = second.props.value
        first.state.onTouchStart(touch)
        const old = presses[0]
        old.send('open')
        // 一种情况系统取消了原卡的触摸，另一种情况只收到了退场通知。
        if (same) first.state.onTouchCancel(lift)
        old.send('ending')
        old.send('select', ['pick'])
        assert.deepEqual(events.map(e => e[0]), ['open', 'select'])
        second.state.onTouchStart(touch)
        assert.equal(presses.length, 2)
        assert.equal(presses[1].data.levels['[]'][0].items[0].label, '选择' + b.id)
        t.mock.timers.tick(90)
        old.send('close')
        t.mock.timers.tick(500)
        await flush()
        assert.equal(fallback.length, 0)
        assert.equal(bindings.size, same ? 1 : 2)
        presses[1].send('open')
        old.send('ending')
        old.send('preview-click')
        old.send('close')
        second.state.onTouchEnd(lift)
        presses[1].send('preview-click')
        presses[1].send('close')
        assert.deepEqual(events.map(([name, card]) => [name, card]), [
            ['open', a], ['select', a], ['close', a], ['open', b], ['preview-click', b], ['close', b]
        ])
    })
}

test('iOS 轻点或系统接管后 close 尚在排队，下一次单指按压继续使用原生', async t => {
    const { first, presses, events, fallback } = await fixture(t, [{ key: 1, label: '操作' }])
    first.state.onTouchStart(touch)
    first.state.onTouchEnd(lift)
    first.state.onTouchStart(touch)
    presses[0].send('close')
    presses[1].send('open')
    first.state.onTouchCancel(lift)
    first.state.onTouchStart(touch)
    presses[1].send('close')
    t.mock.timers.tick(500)
    await flush()
    assert.equal(presses.length, 3)
    assert.equal(fallback.length, 0)
    presses[2].send('open')
    presses[2].send('close')
    assert.deepEqual(events.map(e => e[0]), ['open', 'close', 'open', 'close'])
})

test('iOS 卡片换数据、禁用和卸载都释放旧关联，不把操作投递给新卡片', async t => {
    const { first, events, presses, bindings } = await fixture(t, [{ key: 1, label: '更多' }])
    const value = first.props.value
    first.state.onTouchStart(touch)
    presses[0].send('open')
    first.props.value = { id: 99 }
    await nextTick()
    presses[0].send('select', [1])
    assert.equal(bindings.size, 1)
    assert.deepEqual(events, [['open', value], ['close', value]])
    first.props.disabled = true
    await nextTick()
    assert.equal(bindings.size, 0)
    first.state.onTouchStart(touch)
    first.state.onTouchEnd(lift)
    first.state.onClick()
    assert.deepEqual(first.events, [['click', first.props.value]])
    first.props.disabled = false
    await nextTick()
    first.unmount()
    assert.equal(bindings.size, 0)
})

test('自绘长按从原尺寸放大，提前松手可轻点，滑动取消，按满 500 毫秒才交接预览', async t => {
    const { first, props, events, presses, fallback } = await fixture(t, [{ key: 1, label: '更多' }])
    const { state } = first
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    props.useNative = false
    await nextTick()
    const moved = { ...finger, screenX: finger.screenX + 10 }
    for (const scroll of [false, true]) {
        state.onTouchStart(touch)
        t.mock.timers.tick(99)
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
        t.mock.timers.tick(1)
        assert.equal(state.lifting.value, true)
        t.mock.timers.tick(399)
        assert.ok(Math.abs(state.motion.scale() - 1.07) < 0.00001)
        await flush()
        if (scroll) state.onTouchMove({ touches: [moved], changedTouches: [moved] })
        state.onTouchEnd(lift)
        state.onClick()
        t.mock.timers.tick(200)
        await flush()
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
    }
    assert.deepEqual(first.events, [['click', first.props.value]])
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    state.onTouchStart(touch)
    t.mock.timers.tick(100)
    t.mock.timers.tick(400)
    await flush()
    assert.equal(presses.length, 0)
    assert.equal(fallback.length, 1)
    assert.equal(fallback[0].scale, 1.07)
    assert.equal(fallback[0].previewScale, 1.14)
    assert.deepEqual(pulses, ['light'])
})

for (const [name, overrides] of [
    ['低版本', { isIOSAtLeast: () => false }],
    ['原生绑定失败', { attachContextMenu: () => false }],
    ['基座不可用', { prepareContextMenu() { throw Error('native unavailable') } }],
    ['原生字体不可用', { prepareContextMenu: () => false }],
    ['自定义加载文字', {}]
]) {
    test('iOS ' + name + '时同一触点仍可打开自绘预览', async t => {
        const label = name === '自定义加载文字' ? { loading: true } : {}
        const { first, events, presses, fallback, controller } = await fixture(t, [{ key: 1, label: '加载中', ...label }], overrides)
        first.state.onTouchStart(touch)
        t.mock.timers.tick(100)
        t.mock.timers.tick(399)
        await flush()
        assert.ok(Math.abs(first.state.motion.scale() - 1.07) < 0.00001)
        assert.equal(fallback.length, 0)
        t.mock.timers.tick(1)
        await flush()
        assert.equal(presses.length, 0)
        assert.equal(fallback.length, 1)
        controller.close()
        assert.deepEqual(events.map(e => e[0]), ['open', 'close'])
    })
}

for (const reason of ['离页', '系统收起菜单']) {
    test('iOS 原生按压中' + reason + '未收到松手，复用触点编号的自绘轻点不会误开菜单', async t => {
        const { first, props, presses, fallback, events, hide } = await fixture(t, [{ key: 1, label: '操作' }])
        first.state.onTouchStart(touch)
        assert.equal(presses.length, 1)
        if (reason === '离页') {
            first.suspend()
            hide()
        } else presses[0].send('close')
        // 带自定义文案的加载行要走自绘，但原生绑定仍保留在这张卡上。
        props.menuOptions = [{ key: 'pending', loading: true, label: '读取中' }]
        await nextTick()
        if (reason === '离页') first.resume()
        first.state.onTouchStart(touch)
        first.state.onTouchEnd(lift)
        first.state.onClick()
        presses[0].send('open')
        presses[0].send('close')
        t.mock.timers.tick(800)
        await flush()
        assert.equal(fallback.length, 0)
        assert.deepEqual(first.events, [['click', first.props.value]])
        assert.deepEqual(events, [])
    })
}

test('iOS 轻扫后框架补发点击不误选，抬起第二指不释放首指，末点也参与移动判断', async t => {
    const { first, presses, ends } = await fixture(t, [{ key: 1, label: '操作' }])
    const far = { ...finger, screenY: finger.screenY + 40 }
    const other = { ...finger, identifier: 10 }
    for (const late of [false, true]) {
        const previous = ends.length
        first.state.onTouchStart(touch)
        first.state.onTouchEnd({ touches: [finger], changedTouches: [other] })
        assert.equal(ends.length, previous)
        if (!late) first.state.onTouchMove({ touches: [far], changedTouches: [far] })
        first.state.onTouchEnd(late ? { touches: [], changedTouches: [far] } : lift)
        presses.at(-1).send('close')
        first.state.onClick()
        assert.equal(ends.length, previous + 1)
    }
    assert.deepEqual(first.events, [])
})

test('iOS 首次取不到触发视图时补试一次，迟到的绑定不创建第二个菜单', async t => {
    let attempts = 0
    const { first, presses, fallback } = await fixture(t, [{ key: 1, label: '操作' }], {
        attachContextMenu() { attempts++; return attempts > 1 },
        prepareContextMenu(id, token) { presses.push({ id, token }); return true }
    })
    await nextTick()
    first.state.onTouchStart(touch)
    t.mock.timers.tick(500)
    await flush()
    assert.equal(attempts, 2)
    assert.equal(presses.length, 1)
    assert.equal(fallback.length, 0)
})

test('iOS 首次展示同一轮更新成不支持的配置也能结束等待，下次按压直接回退', async t => {
    const options = reactive([{ key: 'loading', loading: true }])
    const { first, events, presses, dismissed, fallback } = await fixture(t, () => options)
    first.state.onTouchStart(touch)
    presses[0].send('open')
    first.state.onTouchEnd(lift)
    options[0].label = '正在加载'
    await nextTick()
    assert.equal(dismissed.length, 1)
    presses[0].send('close')
    first.state.onTouchStart(touch)
    t.mock.timers.tick(500)
    await flush()
    assert.equal(presses.length, 1)
    assert.equal(fallback.length, 1)
    assert.deepEqual(events.map(e => e[0]), ['open', 'close', 'open'])
})

test('空数组和空组只轻震三次并回落，轻点和后续有操作的长按仍可用', async t => {
    const { first, props, fallback, events, presses } = await fixture(t, [])
    const { state } = first
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push([type, Date.now()]))
    const read = t.mock.method(state.anchor.value, 'getBoundingClientRectAsync')
    state.onTouchStart(touch)
    state.onTouchEnd(lift)
    state.onClick()
    for (const source of [[], () => [{ options: [] }]]) {
        props.menuOptions = source
        await nextTick()
        const start = Date.now()
        state.onTouchStart(touch)
        t.mock.timers.tick(100)
        assert.equal(state.lifting.value, true)
        t.mock.timers.tick(399)
        assert.equal(pulses.length, 0)
        t.mock.timers.tick(1)
        state.onTouchEnd(lift)
        state.onClick()
        t.mock.timers.tick(60)
        t.mock.timers.tick(60)
        assert.deepEqual(pulses.splice(0), [500, 560, 620].map(ms => ['light', start + ms]))
        t.mock.timers.tick(160)
        assert.equal(state.lifting.value, false)
        props.useNative = false
    }
    assert.deepEqual(first.events, [['click', first.props.value]])
    assert.equal(presses.length, 0)
    assert.equal(read.mock.callCount(), 0)
    assert.deepEqual(events, [])
    props.menuOptions = [{ key: 'pending', loading: true }]
    await nextTick()
    state.onTouchStart(touch)
    t.mock.timers.tick(500)
    await flush()
    assert.equal(fallback.length, 1)
    assert.equal(pulses.length, 1)
})

test('空菜单反馈遵循触感开关，离页取消后续轻震', async t => {
    const { first, events } = await fixture(t, [])
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    for (const haptic of [false, true]) {
        first.props.haptic = haptic
        await nextTick()
        first.state.onTouchStart(touch)
        t.mock.timers.tick(500)
        if (haptic) first.suspend()
        t.mock.timers.tick(500)
        first.state.onTouchEnd(lift)
        first.state.onClick()
        assert.equal(vibrate.mock.callCount(), haptic ? 1 : 0)
    }
    assert.deepEqual(first.events, [])
    assert.deepEqual(events, [])
})

test('自绘选项清空时忽略同一轮到达的展示和预览点击，只为已展示的卡片发送关闭', async t => {
    const options = reactive([{ key: 1, label: '收藏' }])
    const { controller, state, props, first, fallback, events } = await fixture(t, options)
    props.useNative = false
    await nextTick()
    // 延迟浮层的展示回调，让选项变化先到，关闭监听仍在等待下一轮更新。
    t.mock.method(state.panel, 'open', request => { fallback.push(request); return true })
    const value = first.props.value
    for (const visible of [false, true]) {
        assert.equal(controller.open({ value }), true)
        const request = fallback.at(-1)
        if (visible) request.onPreview('open')
        const option = options.pop()
        request.onPreview(visible ? 'click' : 'open')
        await nextTick()
        options.push(option)
        await nextTick()
    }
    assert.deepEqual(events, [['open', value], ['close', value]])
})

test('自绘关闭回调里立即换卡并再次清空，新预览也要释放', async t => {
    const lists = reactive([[{ key: 1, label: '收藏' }], [{ key: 2, label: '提醒' }]])
    const { controller, state, events } = await fixture(t, index => lists[index])
    const close = state.panel.close
    t.mock.method(state.panel, 'close', () => {
        close()
        if (events.length !== 2) return
        assert.equal(controller.open({ value: 1 }), true)
        lists[1].splice(0)
    })
    assert.equal(controller.open({ value: 0 }), true)
    await nextTick()
    lists[0].splice(0)
    await nextTick()
    assert.deepEqual(events, [['open', 0], ['close', 0], ['open', 1], ['close', 1]])
})
