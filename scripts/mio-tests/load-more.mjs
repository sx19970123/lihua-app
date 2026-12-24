import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { descriptor } = parse(preprocess(mioSource('components/mio-load-more/mio-load-more.uvue')))
const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })

// 同一实例切换状态，保留实际模板绑定的点击处理器和插槽回调。
async function footer(t, slots = {}) {
    const host = await mount(t, 'load-more', {}, {}, slots)
    let action
    async function draw(changes = {}) {
        Object.assign(host.props, changes)
        await nextTick()
        const context = proxyRefs({ ...host.state, ...host.state.props, $slots: slots })
        return renderToString(h(() => {
            const tree = render(context, [])
            action = tree.children.flatMap(node => node.children ?? []).find(node => node.props?.onClick)?.props
            return tree
        }))
    }
    return { draw, action: () => action, events: host.events }
}

test('LoadMore 四态保留中性色和原字号，仅加载时挂载指示器，加载和完成时没有操作入口', async t => {
    const { draw, action, events } = await footer(t)
    for (const [status, label] of [[undefined, '加载更多'], ['loading', '加载中'], ['error', '加载失败，点击重试'], ['complete', '没有更多了']]) {
        const html = await draw({ status })
        assert.ok(html.includes(label))
        assert.match(html, /mio-t-sm mio-c-secondary/)
        assert.equal(html.includes('<mio-loading'), status === 'loading')
        if (status === undefined || status === 'error') action().onClick()
        else assert.equal(action(), undefined)
    }
    assert.deepEqual(events, [['load-more'], ['retry']])
})

test('LoadMore 空白文案收起提示和触区，加载时只保留图标，撤销后恢复', async t => {
    const { draw, action } = await footer(t)
    for (const status of ['idle', 'error', 'complete', 'loading']) {
        const key = status + 'Text'
        const original = await draw({ status })
        for (const value of ['', '  \n ']) {
            const html = await draw({ [key]: value })
            assert.doesNotMatch(html, /<text|mio-load-more-loading-text/)
            assert.equal(html.includes('mio-load-more-content'), status === 'loading')
            assert.equal(html.includes('<mio-loading'), status === 'loading')
            assert.equal(action(), undefined)
        }
        assert.equal(await draw({ [key]: undefined }), original)
    }
})

test('LoadMore 允许插槽覆盖空文案，进入加载中后保留的加载和重试回调均无效', async t => {
    let load, retry
    const { draw, events } = await footer(t, {
        idle: props => { load = props.loadMore; return [h('text', '下一页')] },
        error: props => { retry = props.retry; return [h('text', '重试')] },
        loading: () => [h('text', '正在读取')],
        complete: () => [h('text', '到达末页')]
    })
    assert.match(await draw({ idleText: '' }), /下一页/)
    load()
    assert.match(await draw({ status: 'error', errorText: '' }), /重试/)
    retry()
    const loading = await draw({ status: 'loading' })
    assert.match(loading, /正在读取/)
    assert.doesNotMatch(loading, /<mio-loading/)
    load()
    retry()
    assert.match(await draw({ status: 'complete', completeText: '' }), /到达末页/)
    load()
    retry()
    assert.deepEqual(events, [['load-more'], ['retry']])
})

test('LoadMore 仅按下操作时压淡，滑动、取消和切换状态均复原', async t => {
    const { draw, action, events } = await footer(t)
    const touch = y => {
        const point = { identifier: 1, clientX: 0, clientY: y }
        return { touches: [point], changedTouches: [point] }
    }
    const idle = await draw()
    const first = action()
    first.onTouchstart(touch(0))
    assert.match(await draw(), /mio-pressed-text/)
    first.onTouchmove(touch(16))
    assert.equal(await draw(), idle)
    first.onTouchend(touch(16))
    first.onTouchstart(touch(0))
    first.onTouchcancel(touch(0))
    assert.equal(await draw(), idle)
    first.onTouchstart(touch(0))
    await draw({ idleText: ' ' })
    assert.equal(await draw({ idleText: undefined }), idle)
    action().onTouchstart(touch(0))
    await draw({ status: 'loading' })
    first.onClick()
    assert.doesNotMatch(await draw({ status: 'error' }), /mio-pressed-text/)
    const error = action()
    error.onTouchstart(touch(0))
    assert.match(await draw(), /mio-pressed-text/)
    await draw({ status: 'loading' })
    error.onClick()
    assert.deepEqual(events, [])
})
