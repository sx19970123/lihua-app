import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, shallowRef } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { registerIconFamily } = await import(mioSource('components/mio-icon/index.ts'))
const { descriptor } = parse(preprocess(mioSource('components/mio-empty/mio-empty.uvue')))
const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })

// 同一个实例持续使用真实模板，检验图形、文案和操作区的显隐与顺序。
async function empty(t, props = {}, slots = {}) {
    const host = await mount(t, 'empty', props, {}, slots)
    const context = proxyRefs({ ...host.state, $slots: host.state.slots })
    let tree
    return {
        ...host,
        async draw(changes = {}) {
            Object.assign(host.props, changes)
            await nextTick()
            return renderToString(h(() => {
                tree = render(context, [])
                return tree
            }))
        },
        // 保存实际绑定的处理函数，允许换源以后再送达旧帧的事件。
        imageEvents() {
            const queue = [tree]
            for (const node of queue) {
                if (node.type === 'image') return node.props
                if (Array.isArray(node.children)) queue.push(...node.children)
            }
            assert.fail('当前未渲染 image')
        }
    }
}

test('Empty 默认使用收件盒，切换小号与纯文字时同步更新图形和间距', async t => {
    const { draw } = await empty(t)
    const initial = await draw()
    assert.match(initial, /<mio-icon name="inbox" size="48"/)
    assert.match(initial, /暂无数据/)
    assert.doesNotMatch(initial, /mio-empty-actions|<image/)
    const small = await draw({ icon: 'search', text: '没有匹配项', size: 'small' })
    assert.match(small, /name="search" size="32"/)
    assert.match(small, /mio-t-sm.*没有匹配项/)
    const text = await draw({ icon: '' })
    assert.match(text, /没有匹配项/)
    assert.doesNotMatch(text, /mio-empty-figure|mio-empty-gap|mio-icon/)
})

test('Empty 未知图标不占位，图标库注册或更新时同步调整图形和操作间距', async t => {
    const { draw } = await empty(t, { icon: 'empty-test:star' }, { default: () => h('button', '重试') })
    const missing = await draw()
    assert.doesNotMatch(missing, /mio-empty-figure|mio-empty-gap|mio-icon/)
    assert.match(missing, /暂无数据.*mio-empty-actions-gap.*重试/)
    const actionsOnly = await draw({ text: '' })
    assert.doesNotMatch(actionsOnly, /mio-empty-figure|mio-empty-actions-gap/)
    registerIconFamily('empty-test', { fontFamily: 'Test', glyphs: { star: '★' } })
    assert.match(await draw(), /name="empty-test:star".*mio-empty-actions-gap.*重试/)
    registerIconFamily('empty-test', { fontFamily: 'Test', glyphs: {} })
    assert.equal(await draw(), actionsOnly)
})

test('Empty 自定义图片优先，加载失败回退到当前图标，更换地址后可以重试', async t => {
    const { draw, imageEvents } = await empty(t, { icon: 'warning', image: '/a.png' })
    assert.match(await draw(), /<image src="\/a.png" mode="aspectFit"/)
    imageEvents().onError(new Event('error'))
    const fallback = await draw()
    assert.match(fallback, /name="warning"/)
    assert.doesNotMatch(fallback, /<image/)
    assert.doesNotMatch(await draw({ icon: '' }), /mio-empty-figure/)
    assert.match(await draw({ image: '/b.png', icon: 'missing:star' }), /src="\/b.png"/)
    imageEvents().onError(new Event('error'))
    assert.doesNotMatch(await draw(), /mio-empty-figure/)
    assert.match(await draw({ image: '/a.png' }), /src="\/a.png"/)
    assert.match(await draw({ image: '  ', icon: 'star' }), /name="star"/)
})

test('Empty 图形插槽覆盖图片和图标，默认插槽排在文字之后', async t => {
    const { draw } = await empty(t, { image: '/a.png' }, {
        image: () => h('view', '自定义图形'),
        default: () => h('button', '重试')
    })
    const html = await draw()
    assert.match(html, /自定义图形.*暂无数据.*<button>重试/)
    assert.doesNotMatch(html, /<image|mio-icon/)
    const hidden = await draw({ text: '' })
    assert.doesNotMatch(hidden, /mio-empty-text|mio-empty-gap/)
    assert.match(hidden, /自定义图形.*mio-empty-actions-gap.*重试/)
})

test('Empty 单独使用操作插槽不留空隙，移除根样式后还原', async t => {
    const { draw } = await empty(t, { icon: '', text: '' }, { default: () => h('button', '新建') })
    const initial = await draw()
    assert.doesNotMatch(initial, /mio-empty-figure|mio-empty-text|mio-empty-actions-gap/)
    assert.match(initial, /<button>新建/)
    const styled = await draw({ rootClass: 'test-tint', rootStyle: ['width: 72%', { opacity: 0.6 }] })
    assert.match(styled, /^<view class="mio-empty test-tint" style="width:72%;opacity:0.6;"/)
    assert.equal(await draw({ rootClass: undefined, rootStyle: undefined }), initial)
})

test('Empty 换源、同地址重试及卸载后忽略旧图片的回调，回退图标保留图片高度', async t => {
    const { draw, imageEvents, state, unmount } = await empty(t, { image: '/a.png', size: 'small' })
    await draw()
    const a = imageEvents()
    await draw({ image: '/b.png' })
    const b = imageEvents()
    a.onError({})
    assert.match(await draw(), /src="\/b.png"/)
    await draw({ image: '/a.png' })
    const again = imageEvents()
    a.onError({})
    b.onError({})
    assert.match(await draw(), /src="\/a.png"/)
    again.onError({})
    const fallback = await draw({ icon: 'warning' })
    assert.match(fallback, /mio-empty-image-small.*name="warning" size="32"/)
    assert.doesNotMatch(fallback, /<image/)
    assert.doesNotMatch(await draw({ icon: '' }), /mio-empty-figure|mio-empty-gap/)
    await draw({ image: '/c.png' })
    const loaded = imageEvents()
    loaded.onLoad({})
    loaded.onError({})
    assert.match(await draw(), /src="\/c.png"/)
    await draw({ image: '/d.png' })
    const stale = imageEvents()
    unmount()
    stale.onLoad({})
    stale.onError({})
    assert.equal(state.image.value, null)
})

test('Empty 单文案保持原字号，补充说明才强调主句，空白区域和相邻间距同时撤销', async t => {
    const { draw } = await empty(t, { text: '暂无收藏' }, { default: () => h('button', '新建') })
    const plain = await draw()
    assert.match(plain, /mio-c-secondary.*暂无收藏/)
    assert.doesNotMatch(plain, /mio-empty-title|mio-empty-description/)
    const detailed = await draw({ description: '点击星标即可收藏' })
    assert.match(detailed, /mio-empty-title.*暂无收藏.*mio-empty-description-gap.*点击星标即可收藏.*mio-empty-actions-gap.*新建/)
    assert.match(detailed, /mio-t-sm[^>]*>点击星标即可收藏/)
    assert.equal(await draw({ description: '  ' }), plain)
    const detail = await draw({ text: '  ', description: '独立说明' })
    assert.match(detail, /mio-empty-gap.*独立说明.*mio-empty-actions-gap/)
    assert.doesNotMatch(detail, /mio-empty-title|mio-empty-description-gap/)
    const alone = await draw({ icon: '', description: ' \n ' })
    assert.doesNotMatch(alone, /mio-empty-text|mio-empty-figure|mio-empty-actions-gap/)
})

test('Empty 四个插槽按图、主句、说明和操作的顺序显示，覆盖属性时不加载图片', async t => {
    const { draw } = await empty(t, { image: '/a.png', text: '旧文字', description: '旧说明' }, {
        image: () => h('view', '插图'),
        text: () => h('text', '标题内容'),
        description: () => h('text', '辅助内容'),
        default: () => [h('button', '重试'), h('button', '返回')]
    })
    const html = await draw()
    assert.match(html, /插图.*标题内容.*辅助内容.*重试.*返回/)
    assert.doesNotMatch(html, /旧文字|旧说明|<image|mio-icon/)
})

test('Empty 局部、应用与实例尺寸逐层撤销，旧 default 和 large 保留中档布局', async t => {
    const Empty = await loadComponent(mioSource('components/mio-empty/mio-empty.uvue'), {})
    const local = shallowRef(), app = shallowRef()
    const a = configNode(Empty), b = configNode(Empty)
    mountConfigTree(t, () => [h(Provider, { config: local.value }, a.render), b.render()], app)
    async function sizes(child, sibling) {
        await nextTick()
        assert.deepEqual([a.state.iconSize.value, b.state.iconSize.value], [child, sibling])
    }
    await sizes(48, 48)
    app.value = { size: 'medium', empty: { size: 'small' } }
    await sizes(32, 32)
    local.value = { size: 'large' }
    await sizes(48, 32)
    local.value = { empty: { size: 'medium', platform: { 'app-ios': { size: 'small' } } } }
    await sizes(32, 32)
    for (const size of ['default', 'medium', 'large']) {
        a.props.size = size
        await sizes(48, 32)
    }
    delete a.props.size
    await sizes(32, 32)
    local.value = undefined
    app.value = undefined
    await sizes(48, 48)
})

test('Empty 内置内容不观察布局，自定义区域共用一个观察器，空槽、换节点及卸载时清除旧状态', async t => {
    const original = globalThis.UniResizeObserver
    t.after(() => {
        if (original === undefined) delete globalThis.UniResizeObserver
        else globalThis.UniResizeObserver = original
    })
    const observers = []
    globalThis.UniResizeObserver = class {
        nodes = []
        constructor(fn) {
            this.notify = (target, height, width = 220) => fn([{ target, contentRect: { width, height } }])
            observers.push(this)
        }
        observe(node) { this.nodes.push(node) }
        disconnect() { this.nodes = [] }
    }
    const plain = await empty(t)
    await plain.draw({ description: '辅助说明' })
    assert.equal(observers.length, 0)

    const slot = () => h('view')
    const { state, draw, unmount } = await empty(t, {}, { image: slot, description: slot, default: slot })
    const image = {}, description = {}, actions = {}
    state.imageEl.value = image
    state.descriptionEl.value = description
    state.actionsEl.value = actions
    const full = await draw()
    assert.equal(observers.length, 1)
    const first = observers[0]
    assert.deepEqual(first.nodes, [image, description, actions])
    assert.match(full, /mio-empty-gap.*mio-empty-title.*mio-empty-description-gap.*mio-empty-actions-gap/)
    first.notify(description, 0, 0)
    assert.equal(await draw(), full)
    for (const node of first.nodes) first.notify(node, 0)
    const plainText = await draw()
    assert.doesNotMatch(plainText, /mio-empty-(?:title|gap|description-gap|actions-gap)/)
    assert.match(plainText, /mio-c-secondary.*暂无数据/)
    for (const node of first.nodes) first.notify(node, 20)
    assert.equal(await draw(), full)
    state.imageEl.value = {}
    await nextTick()
    assert.equal(first.nodes.length, 0)
    first.notify(description, 0)
    assert.equal(await draw(), full)
    unmount()
    const last = observers.at(-1)
    assert.equal(last.nodes.length, 0)
    last.notify(description, 0)
    assert.equal(state.hasDescription.value, true)
})

test('Empty 微信空槽按更新批次核对高度，滞后和卸载后的测量不能改回标题', async t => {
    const reads = []
    const { state, props, unmount } = await mount(t, 'empty', { text: '初始' }, {}, {
        description: () => h('view')
    }, new Set(['MP-WEIXIN']))
    state.descriptionEl.value = { getBoundingClientRectAsync() {
        const pending = Promise.withResolvers()
        reads.push(pending)
        return pending.promise
    } }
    const settle = () => new Promise(resolve => setImmediate(resolve))
    await nextTick()
    props.text = '更新'
    await nextTick()
    assert.equal(reads.length, 2)
    reads[1].resolve({ width: 240, height: 0 })
    await settle()
    assert.equal(state.hasDescription.value, false)
    reads[0].resolve({ width: 240, height: 17 })
    await settle()
    assert.equal(state.hasDescription.value, false)
    props.text = '移除'
    await nextTick()
    unmount()
    reads[2].resolve({ width: 240, height: 17 })
    await settle()
    assert.equal(state.hasDescription.value, false)
})
