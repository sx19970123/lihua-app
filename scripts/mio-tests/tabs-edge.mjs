import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { mioSource } from './runtime.mjs'

// 读取两端从窗口边缘向内的色标，距离用逻辑像素表示。
function readEdges(style) {
    const [webkit, standard] = style.split(';')
    assert.equal(webkit, '-webkit-' + standard)
    assert.match(standard, /^mask-image:linear-gradient\(to right,/)
    const left = [], right = []
    for (const [, alpha, reverse, px] of standard.matchAll(/rgba\(0,0,0,([\d.]+)\) (calc\(100% - )?([\d.]+)px/g)) {
        const stop = [Number(px), Number(alpha)]
        if (reverse) right.unshift(stop)
        else left.push(stop)
    }
    return { left, right }
}

for (const target of ['WEB', 'MP-WEIXIN']) {
    const { createTabsEdge } = await import(mioSource('components/mio-tabs/core/tabs-edge.ts', new Set([target])))

    test('Tabs ' + target + ' 模糊范围跟随渐隐，回退与关闭不保留模糊宽度', () => {
        const fade = ref('blur')
        const scroll = ref(0)
        const mask = createTabsEdge(fade, ref(null), ref(null), ref(200), ref(300), scroll)
        for (const [x, left, right] of [[0, 0, 20], [8, 8, 20], [75, 20, 20], [93, 20, 7], [100, 20, 0]]) {
            scroll.value = x
            const enhanced = mask.value
            fade.value = true
            const normal = mask.value
            assert.ok(!normal.includes('--mio-tabs-'))
            const extra = '--mio-tabs-left:' + left + 'px;--mio-tabs-right:' + right + 'px;'
            assert.equal(enhanced, target === 'WEB' ? normal + extra : normal)
            fade.value = 'blur'
        }
        fade.value = false
        assert.equal(mask.value, '')
    })

    test('Tabs ' + target + ' 渐隐只跟随有溢出的一侧，首尾、窄屏和开关可恢复', () => {
        const fade = ref(true)
        const width = ref(200), total = ref(300), scroll = ref(0)
        const mask = createTabsEdge(fade, ref(null), ref(null), width, total, scroll)
        const ramp = [[0, 0], [4, 0], [8, 0.15625], [12, 0.5], [16, 0.84375], [20, 1]]
        assert.deepEqual(readEdges(mask.value), { left: [], right: ramp })
        scroll.value = 8
        assert.deepEqual(readEdges(mask.value).left[1], [1.6, 0])
        assert.deepEqual(readEdges(mask.value).left.at(-1), [8, 1])
        scroll.value = 50
        assert.deepEqual(readEdges(mask.value), { left: ramp, right: ramp })
        fade.value = false
        assert.equal(mask.value, '')
        fade.value = true
        scroll.value = 100
        assert.deepEqual(readEdges(mask.value), { left: ramp, right: [] })
        width.value = 300
        assert.equal(mask.value, '')
        width.value = 24
        const { left, right } = readEdges(mask.value)
        assert.deepEqual(left[1], [2.4, 0])
        assert.deepEqual(left.at(-1), [12, 1])
        assert.deepEqual(right, left)
        total.value = 26
        scroll.value = 1
        assert.deepEqual(readEdges(mask.value).right[1], [0.2, 0])
        scroll.value = 2
        assert.deepEqual(readEdges(mask.value).right, [])
    })
}

test('Tabs 仅在 Web 同时支持蒙版和模糊时启用增强', async t => {
    const supports = async (...targets) => {
        const api = await import(mioSource('components/mio-tabs/types.ts', new Set(targets)))
        return api.supportsTabsEdgeBlur()
    }
    const original = Object.getOwnPropertyDescriptor(globalThis, 'CSS')
    t.after(() => {
        if (original) Object.defineProperty(globalThis, 'CSS', original)
        else delete globalThis.CSS
    })
    const features = new Set()
    globalThis.CSS = { supports: name => features.has(name) }
    features.add('backdrop-filter')
    assert.equal(await supports('WEB'), false)
    features.add('mask-image')
    assert.equal(await supports('WEB'), true)
    features.delete('backdrop-filter')
    assert.equal(await supports('WEB'), false)
    features.add('-webkit-backdrop-filter')
    assert.equal(await supports('WEB'), true)
    for (const target of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN']) {
        assert.equal(await supports(target), false)
    }
})
