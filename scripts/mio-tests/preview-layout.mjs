import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { placePreview } = await import(mioSource('components/mio-popover/core/preview-layout.ts'))
const { previewTransform } = await import(mioSource('components/mio-popover/core/preview-presentation.ts'))
const { MIO_GAP_SM, MIO_ROW_HEIGHT } = await import(mioSource('utils/mio/tokens.ts'))

// 创建固定层内的逻辑像素矩形。
function box(left, top, width, height) {
    return { left, top, width, height }
}

// 允许浮点缩放造成的尾数误差。
function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' ≈ ' + expected)
}

// 检查卡片等比缩放、两块均在安全区、菜单从卡片下方展开并保持间距。
function check(area, anchor, content, scale = 1.03, reserveSubmenu = false) {
    const menu = placePreview(area, anchor, content, reserveSubmenu, scale)
    assert.ok(menu)
    const card = menu.preview
    for (const rect of [card, menu]) {
        assert.ok(rect.width > 0 && rect.height > 0)
        assert.ok(rect.left >= area.left - 1e-6 && rect.top >= area.top - 1e-6)
        assert.ok(rect.left + rect.width <= area.left + area.width + 1e-6)
        assert.ok(rect.top + rect.height <= area.top + area.height + 1e-6)
    }
    near(card.width / anchor.width, card.height / anchor.height)
    assert.ok(card.width / anchor.width <= scale + 1e-6)
    near(menu.width, Math.min(content.width, area.width))
    assert.equal(menu.scrollable, content.height - menu.height > 0.5)
    near(menu.originX, Math.max(0, Math.min(menu.width, card.left + card.width / 2 - menu.left)))
    near(menu.originY, 0)
    near(menu.top - card.top - card.height, Math.min(MIO_GAP_SM, area.height / 3))
    return menu
}

test('原卡与副本首帧重合，松开按压缩放不改变中心，贴边和屏底卡片只按目标中心移动', () => {
    const area = box(8, 8, 374, 720)
    for (const source of [box(16, 84, 168, 161), box(209.5, 84.5, 165, 160), box(5, 630, 175, 183), box(8, 8, 440, 720)]) {
        const plan = { ...placePreview(area, source, box(0, 0, 190, 156)), source }
        const target = plan.preview
        for (const lift of [0, 0.1, 0.5, 0.95, 1]) {
            for (const press of [1 - lift, 0]) {
                const { copy } = previewTransform(plan, { lift, press, mask: 0 }, 0.965)
                const [, x, y, scale] = copy.match(/^translate\((.+)px, (.+)px\) scale\((.+)\)$/).map(Number)
                const cx = target.left + x + source.width / 2
                const cy = target.top + y + source.height / 2
                near(cx, (source.left + source.width / 2) * (1 - lift) + (target.left + target.width / 2) * lift)
                near(cy, (source.top + source.height / 2) * (1 - lift) + (target.top + target.height / 2) * lift)
                if (lift === 0) {
                    near(scale, press === 1 ? 0.965 : 1)
                    near(cx - source.width * scale / 2, source.left + source.width * (1 - scale) / 2)
                    near(cy - source.height * scale / 2, source.top + source.height * (1 - scale) / 2)
                }
                if (lift === 1) {
                    near(cx - source.width * scale / 2, target.left)
                    near(cy - source.height * scale / 2, target.top)
                }
            }
        }
    }
})

test('长按小卡轻微放大，菜单贴左、居中或贴右，屏底卡片向上让位', () => {
    const area = box(8, 40, 374, 720)
    const content = box(0, 0, 208, 156)
    for (const [x, y] of [[20, 282], [135, 282], [250, 648]]) {
        const menu = check(area, box(x, y, 120, 96), content)
        assert.equal(menu.scrollable, false)
        const card = menu.preview
        near(card.width, 120 * 1.03)
        near(card.left + card.width / 2, x + 60)
        if (y === 648) near(menu.top + menu.height, area.top + area.height)
        else near(card.top + card.height / 2, y + 48)
        if (x === 20) near(menu.left, card.left)
        if (x === 135) near(menu.left + menu.width / 2, x + 60)
        if (x === 250) near(menu.left + menu.width, card.left + card.width)
    }
})

test('横屏有侧向空间时仍在下方展示，超高卡片等比缩小并为菜单留出操作区', () => {
    const area = box(8, 8, 740, 352)
    const content = box(0, 0, 210, 208)
    for (const x of [40, 520]) {
        const menu = check(area, box(x, 100, 172, 160), content)
        near(menu.preview.left + menu.preview.width / 2, x + 86)
        near(menu.top + menu.height, area.top + area.height)
        assert.ok(menu.scrollable)
    }
    const moved = check(area, box(156, 40, 500, 400), content)
    near(moved.preview.top, area.top)
    near(moved.preview.left + moved.preview.width / 2, 406)
    near(moved.height, Math.min(3 * MIO_ROW_HEIGHT, (area.height - MIO_GAP_SM) / 2))
})

test('靠近屏底时完整展示放得下的菜单，超长菜单保留三行并滚动', () => {
    const area = box(8, 40, 374, 720)
    const card = box(220, 705, 154, 180)
    const short = check(area, card, box(0, 0, 210, 5 * MIO_ROW_HEIGHT))
    assert.equal(short.scrollable, false)
    near(short.top + short.height, area.top + area.height)
    const long = check(area, card, box(0, 0, 210, 1200))
    assert.ok(long.scrollable)
    near(long.height, 3 * MIO_ROW_HEIGHT)
    near(long.top + long.height, area.top + area.height)
})

test('短菜单只移动缺少的距离，长菜单避免将卡片推至屏顶', () => {
    const area = box(8, 8, 374, 480)
    const card = box(16, 174, 344, 136)
    const short = check(area, card, box(0, 0, 208, 208))
    assert.equal(short.scrollable, false)
    near(short.top + short.height, area.top + area.height)
    const long = check(area, card, box(0, 0, 208, 1200))
    assert.equal(long.scrollable, true)
    assert.ok(long.height >= 3 * MIO_ROW_HEIGHT)
    near(card.top + card.height / 2 - long.preview.top - long.preview.height / 2, MIO_ROW_HEIGHT)
})

test('部分可见的超大卡片回到安全区，完全屏外或无效量测取消打开', () => {
    const area = box(24, 50, 320, 430)
    const content = box(0, 0, 500, 1100)
    const menu = check(area, box(-70, -560, 440, 1040), content)
    assert.ok(menu.preview.height < 430 && menu.scrollable)
    for (const anchor of [box(10, 10, 14, 40), box(24, 480, 80, 80), box(30, 80, 0, 1), box(40, NaN, 60, 60)]) {
        assert.equal(placePreview(area, anchor, content), null)
    }
    assert.equal(placePreview(area, area, box(0, 0, 20, Infinity)), null)
    assert.equal(placePreview(box(0, 0, 0, 80), area, content), null)
})

test('多种安全区和宽高比下，长按预览与菜单均不越界、不重叠', () => {
    for (const [w, h] of [[110, 84], [320, 512], [756, 325], [990, 750]]) {
        const area = box(32, 64, w, h)
        for (const ratio of [0.1, 0.65, 1, 1.8]) {
            for (const x of [0, 0.5, 0.97]) {
                for (const y of [0, 0.5, 0.97]) {
                    const anchor = box(area.left + w * x, area.top + h * y, w * ratio, h * ratio)
                    for (const count of [1, 3, 25]) {
                        const content = box(0, 0, 208, count * MIO_ROW_HEIGHT)
                        check(area, anchor, content)
                        check(area, anchor, content, 1.14)
                        check(area, anchor, content, 1.14, true)
                    }
                }
            }
        }
    }
})
