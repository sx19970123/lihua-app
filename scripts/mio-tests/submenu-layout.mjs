import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { layoutMenu, menuHeight } = await import(mioSource('components/mio-menu/core/layout.ts'))
const { placePopover } = await import(mioSource('components/mio-popover/core/popover-layout.ts'))
const { placePreview } = await import(mioSource('components/mio-popover/core/preview-layout.ts'))
const { placeSubmenu } = await import(mioSource('components/mio-popover/core/submenu-layout.ts'))
const { MIO_ROW_HEIGHT: row } = await import(mioSource('utils/mio/tokens.ts'))

// 构造同一固定层内的逻辑像素矩形。
function box(left, top, width, height) {
    return { left, top, width, height }
}

const area = box(8, 8, 374, 640)
const bottom = area.top + area.height

test('子菜单围绕展开项中心展开，左中右各级均与根菜单对齐', () => {
    for (const [x, left] of [[8, 8], [173, 99], [338, 190]]) {
        const root = placePopover(area, box(x, 16, 44, 44), box(0, 0, 192, 4 * row))
        const rowTop = root.top + 2 * row - 13.75
        const child = placeSubmenu(area, root, rowTop, 3 * row)
        assert.deepEqual(child, {
            ...box(left, rowTop, root.width, 3 * row),
            originX: root.width / 2, originY: row / 2, scrollable: false
        })
        const next = placeSubmenu(area, root, child.top + row, 2 * row)
        assert.equal(next.width, child.width)
        assert.equal(next.left, child.left)
        assert.equal(next.originX, child.width / 2)
        assert.equal(next.top, child.top + row)
    }
})

test('下方不够时向上覆盖，超长列表限制在按钮同侧，半像素内不开滚动', () => {
    const root = placePopover(area, box(160, 340, 44, 40), box(0, 0, 192, 5 * row))
    const rowTop = root.top + 4 * row
    const child = placeSubmenu(area, root, rowTop, 3 * row)
    assert.equal(child.top, bottom - 3 * row)
    assert.equal(child.originY, 2.5 * row)
    assert.equal(child.scrollable, false)
    for (const overflow of [0.5, 0.51, 30 * row]) {
        const long = placeSubmenu(area, root, child.top + row, bottom - root.top + overflow)
        assert.equal(long.top, root.top)
        assert.equal(long.top + long.height, bottom)
        assert.equal(long.scrollable, overflow > 0.5)
    }
})

test('向上弹出时避让按钮和顶部阴影，侧向贴边时保留与按钮的间距', () => {
    const root = placePopover(area, box(180, 530, 44, 44), box(0, 0, 192, 3 * row))
    const child = placeSubmenu(area, root, root.top + 2 * row, 30 * row)
    assert.equal(child.top, area.top + 16)
    assert.equal(child.top + child.height, root.top + root.height)
    for (const [x, left] of [[138, 190], [208, 8]]) {
        const side = placePopover(area, box(x, 300, 44, 44), box(0, 0, 192, 7 * row))
        const menu = placeSubmenu(area, side, side.top + row, 20 * row)
        assert.equal(menu.left, left)
        assert.equal(menu.width, side.width)
        assert.equal(menu.top, area.top + 16)
        assert.equal(menu.top + menu.height, bottom)
    }
})

test('按钮下方只够一行时，普通项仍朝下，分支朝上给返回行留位且不遮按钮', () => {
    const content = box(0, 0, 192, row)
    for (const room of [row, 90, 2 * row - 0.5, 2 * row]) {
        const anchor = box(160, bottom - room - 8 - 44, 42, 44)
        const plain = placePopover(area, anchor, content)
        const root = placePopover(area, anchor, content, true)
        const child = placeSubmenu(area, root, root.top, 12 * row)
        assert.equal(plain.top, anchor.top + anchor.height + 8)
        assert.equal(root.height, row)
        if (room < 2 * row) {
            assert.equal(root.top + row, anchor.top - 8)
            assert.equal(child.top + child.height, anchor.top - 8)
        } else {
            assert.equal(root.top, plain.top)
            assert.equal(child.top, root.top)
        }
    }
})

test('屏底短菜单仅在存在分支时为子菜单预留四行，首层高度不变，切换不移动卡片', () => {
    const source = box(16, 555, 160, 150)
    const content = box(0, 0, 192, row)
    const plain = placePreview(area, source, content)
    assert.deepEqual(plain, placePreview(area, source, content, false))
    assert.equal(plain.top, bottom - row)
    const root = placePreview(area, source, content, true)
    assert.equal(root.top, bottom - 4 * row)
    assert.equal(root.height, row)
    assert.equal(root.scrollable, false)
    const saved = structuredClone(root)
    const child = placeSubmenu(area, root, root.top, 3 * row)
    const next = placeSubmenu(area, root, child.top + row, 30 * row)
    assert.equal(next.left, root.left)
    assert.equal(next.width, root.width)
    assert.equal(child.top, root.top)
    assert.equal(next.top, root.top)
    assert.equal(next.height, 4 * row)
    assert.equal(next.scrollable, true)
    assert.deepEqual(root, saved)
})

test('横屏下小卡片有空间时保留四行，超高卡片与子菜单共享屏幕且不重叠', () => {
    const wide = box(32, 10, 680, 350)
    for (const [h, expected] of [[100, 4 * row], [500, 171]]) {
        const root = placePreview(wide, box(48, 260, 160, h), box(0, 0, 192, row), true)
        const child = placeSubmenu(wide, root, root.top, 12 * row)
        assert.equal(child.height, expected)
        assert.equal(child.top, root.preview.top + root.preview.height + 8)
        assert.ok(root.preview.top >= wide.top)
        assert.equal(child.top + child.height, wide.top + wide.height)
    }
})

test('窄窗内子菜单不越界，常规弹出层空间受限时优先保留返回行和一个操作项', () => {
    for (const height of [80, 116, 180, 220]) {
        const small = box(16, 40, 185, height)
        const root = placePopover(small, box(60, 52, 80, height - 24), box(0, 0, 192, row))
        const child = placeSubmenu(small, root, root.top, 12 * row)
        assert.equal(child.width, small.width)
        assert.equal(child.left, small.left)
        assert.ok(child.top >= small.top)
        assert.ok(child.top + child.height <= small.top + small.height)
        assert.ok(child.height >= Math.min(2 * row, height))
        assert.ok(child.scrollable)
    }
})

test('子菜单测高与实际混排一致，纵排只计行数，不读取选项内容', () => {
    const icons = Array.from({ length: 7 }, (_, key) => ({ key, icon: 'star' }))
    const captions = icons.map(item => ({ ...item, key: 'c' + item.key, label: item.key === 6 ? '收藏' : '' }))
    const options = [
        { key: 'a', label: '排序', children: [{ key: 'b', label: '时间' }] },
        { direction: 'horizontal', options: icons },
        { options: [{ key: 'v', label: '分享' }] },
        { direction: 'horizontal', options: [] },
        { direction: 'horizontal', options: captions }
    ]
    for (const width of [0, 40, 87.99, 88, 127.99, 128, 176, 191.99, 192, 256, 512]) {
        assert.equal(menuHeight(options, width), layoutMenu(options, width).height)
    }
    const leaf = { get key() { assert.fail('测高不需要构造行键') }, label: '仅测高' }
    assert.equal(menuHeight([leaf, { options: [leaf] }], 192), 2 * row)
})
