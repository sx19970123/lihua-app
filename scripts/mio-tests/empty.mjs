import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'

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
        // 触发当前图片在模板中绑定的加载失败事件。
        imageError() {
            const queue = [tree]
            for (const node of queue) {
                if (node.type === 'image') return node.props.onError(new Event('error'))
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
    const { draw, imageError } = await empty(t, { icon: 'warning', image: '/a.png' })
    assert.match(await draw(), /<image src="\/a.png" mode="aspectFit"/)
    imageError()
    const fallback = await draw()
    assert.match(fallback, /name="warning"/)
    assert.doesNotMatch(fallback, /<image/)
    assert.doesNotMatch(await draw({ icon: '' }), /mio-empty-figure/)
    assert.match(await draw({ image: '/b.png', icon: 'missing:star' }), /src="\/b.png"/)
    imageError()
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
