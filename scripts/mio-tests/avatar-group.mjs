import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, h, nextTick, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { frameClock } from './motion-view.mjs'
import { mioSource, mount, preprocess } from './runtime.mjs'

const group = file => import(mioSource('components/mio-avatar-group/' + file + '.ts'))
const { layoutGroup, membersOf, focusAt, focusStretch, hitCell } = await group('core/layout')
const { planFold, foldFrame, foldPose } = await group('core/fold')
const { planMoves } = await group('core/reflow')
const { createAvatarGroupContext } = await group('avatar-group-context')
const { createAvatarGroupMotion } = await group('core/motion')
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))

const people = Array.from({ length: 20 }, (_, i) => ({ key: i, label: '昵称' + i, text: String(i) }))
const options = { size: 64, width: 264, gap: -16, grid: false, leftTop: false, expanded: false, focus: false }
const layout = (n, extra = {}) => layoutGroup(membersOf(people.slice(0, n)), { ...options, ...extra })
const close = (a, b) => assert.ok(Math.abs(a - b) < .001, a + ' ≠ ' + b)

test('AvatarGroup 保留原索引、区分数字键和字符串键，过滤无效键和重复键', () => {
    const invalid = []
    const members = membersOf([{ key: 0, text: '长名字' }, { key: '0', label: '  昵称  ' },
        { key: 0 }, { key: '  ' }, { key: Infinity }, {}, { key: 'more' }], i => invalid.push(i))
    assert.deepEqual(invalid, [2, 3, 4, 5])
    assert.deepEqual(members.map(x => [x.id, x.index, x.label]), [['n:0', 0, '长名字'], ['s:0', 1, '昵称'], ['s:more', 6, '']])
})

test('AvatarGroup 空组、单人、计数阈值与仅剩一格的窄屏', () => {
    assert.equal(layout(0).height, 0)
    assert.equal(layout(5, { width: 0 }).cells.length, 0)
    assert.equal(layout(1).pitch, 0)
    assert.equal(focusAt(layout(1), 500), 0)
    for (const [n, count] of [[1, 0], [5, 0], [6, 2], [12, 8]]) {
        assert.equal(layout(n, { limit: 5 }).count, count)
    }
    const one = layout(12, { limit: 1, focus: true })
    assert.equal(one.count, 12)
    assert.equal(one.focus, false)
    assert.equal(hitCell(one, 132, 20).id, 'more')
    assert.equal(layout(1, { width: 19, focus: true }).diameter, 19)
    assert.equal(layout(2, { limit: NaN }).count, 0)
    assert.equal(layout(5, { limit: 2.9 }).count, 4)
})

test('AvatarGroup 8064 组堆叠输入均保持成员守恒、中心对齐和最小间距', () => {
    let checked = 0
    for (const width of [220, 264, 319, 343]) for (const size of [48, 64, 80, 96])
        for (const focus of [false, true]) for (const limit of [1, 5, Infinity])
            for (const gap of [-99, -size / 4, 0, 8]) for (let n = 0; n <= 20; n++) {
                const l = layout(n, { width, size, focus, limit, gap })
                const cells = l.cells
                assert.equal(cells.filter(c => c.member).length + l.count, n)
                assert.ok(cells.length <= limit)
                if (cells.length > 1) assert.ok(l.pitch >= Math.max(size / 2, 28))
                if (n) {
                    close(cells[0].x + cells.at(-1).x + size, width)
                    assert.ok(cells[0].x >= 0)
                }
                checked++
            }
    assert.equal(checked, 8064)
})

test('AvatarGroup 按静止层级命中，反转层级保持顺序，空隙不响应', () => {
    const normal = layout(7, { size: 48, gap: -12, focus: true })
    const left = layout(7, { size: 48, gap: -12, focus: true, leftTop: true })
    close(left.pitch, 36)
    close(left.cells[0].x, 0)
    assert.deepEqual(left.cells.map(c => c.id), normal.cells.map(c => c.id))
    assert.equal(left.cells[0].layer, 7)
    assert.equal(focusAt(left, -20), 0)
    assert.equal(focusAt(left, 400), 6)
    close(focusAt(left, 132), 3)
    assert.equal(hitCell(left, 132, 1), null)
    assert.equal(hitCell(left, 132, left.cells[0].y + 4).member.key, 3)
    const y = normal.cells[0].y + 24
    assert.equal(hitCell(normal, 38, y).member.key, 1)
    assert.equal(hitCell(left, 46, y).member.key, 0)
    assert.equal(hitCell(normal, NaN, y), null)
    assert.equal(hitCell(left, 46, NaN), null)
    for (const leftTop of [false, true]) {
        const row = layout(12, { size: 48, gap: -12, focus: true, leftTop })
        assert.equal(hitCell(row, row.cells.at(-1).x + 2, y).id, 'more')
    }
    assert.equal(hitCell(layout(2, { gap: 12 }), 132, 34), null)
})

test('AvatarGroup 外拉幅度随行程增加，以最后一名可见成员为端点，单人和非聚焦布局不拉伸', () => {
    const opts = { size: 48, gap: -12, width: 375, focus: true }
    const l = layout(7, opts)
    const right = l.cells[6].x + 24
    const limit = 6 * 36 * .1
    close(l.stretchLimit, limit)
    close(focusStretch(l, right, 20), 11 * limit / (limit + 11))
    close(focusStretch(l, right + 12, 20), focusStretch(l, right, 20))
    assert.equal(focusStretch(l, right + 12, -8), 0)
    assert.equal(layout(12, { ...opts, width: 800 }).stretchLimit, 30)
    for (const extra of [{ grid: true }, { expanded: true, showCollapse: true }, { focus: false }, { limit: 2 }]) {
        assert.equal(layout(7, { ...opts, ...extra }).stretchLimit, 0)
    }
    assert.equal(layout(1, opts).stretchLimit, 0)
    const counted = layout(7, { ...opts, limit: 4 })
    assert.ok(focusStretch(counted, counted.cells[2].x + 24, 10) > 0)
    assert.ok(focusStretch(counted, 180, -300) < 0)
})

test('AvatarGroup 网格按宽度调整列数，独立居中末行', () => {
    const grid = layout(7, { grid: true, size: 48, focus: true })
    assert.equal(grid.focus, false)
    assert.equal(grid.cells[4].y - grid.cells[0].y, 56)
    close(grid.cells[5].x + 24, 132)
    const narrow = layout(5, { grid: true, width: 140 })
    assert.ok(narrow.cells[2].y > narrow.cells[1].y)
    assert.equal(narrow.cells[4].x, 38)
    assert.equal(layout(12, { grid: true, limit: 5 }).count, 8)
    assert.equal(layout(12, { grid: true, limit: 5, expanded: true }).cells.length, 12)
})

const foldOptions = { limit: 5, showCollapse: true, autoSize: true }

test('AvatarGroup 自适应只作用于默认可展开组，指定尺寸和间距时给按钮留位', () => {
    const make = props => {
        const ctx = createAvatarGroupContext({ items: people.slice(0, 12), max: 5, ...props })
        ctx.width.value = 264
        return ctx.layout.value
    }
    assert.equal(make({}).diameter, 64)
    assert.equal(make({ expandable: true }).diameter, 39)
    assert.equal(make({ expandable: true, size: 'default' }).diameter, 64)
    const fixed = make({ expandable: true, size: 'small', gap: 8, expanded: true })
    assert.equal(fixed.diameter, 48)
    assert.equal(fixed.pitch, 56)
    assert.equal(fixed.window, 3)
    // 5 个位置需要 272px，264px 只够 3 人和计数按钮。
    assert.equal(fixed.overflow, 9)
    const onlyButton = make({ max: 1, expandable: true })
    const expanded = make({ max: 1, expandable: true, expanded: true })
    const plan = planFold(onlyButton, expanded, 0)
    assert.equal(onlyButton.cells.length, 1)
    assert.equal(onlyButton.count, 12)
    close(foldPose(plan, foldFrame(plan, 0), 0).x, onlyButton.cells[0].x)
    close(foldPose(plan, foldFrame(plan, 1), 0).x, expanded.cells[0].x)
})

test('AvatarGroup 自适应缩小后按实际直径保留折叠触区和两端对称留白', () => {
    for (const width of [195, 264, 319]) {
        const row = layout(6, { ...foldOptions, width })
        assert.equal(row.count, 2)
        close(row.pitch, Math.max(28, row.diameter * .75))
        close(row.cells[0].x, width - row.cells.at(-1).x - row.diameter)
        const opened = layout(6, { ...foldOptions, width, expanded: true })
        close(row.diameter, opened.diameter)
    }
})

test('AvatarGroup 长队铺满卡片内容区，按压和点击模式都按按钮中心裁切', () => {
    for (const width of [264, 319, 345.5, 346, 376, 401.5, 402, 430]) {
        for (const detail of [false, true]) {
            const options = { width, size: 48, gap: -6, limit: 5, showCollapse: true, focus: !detail, detail }
            const open = layout(12, { ...options, expanded: true })
            const button = open.cells.at(-1)
            close(width - button.x - open.diameter, 0)
            close(open.port, button.x + open.diameter / 2)
            close(open.cells[0].x, 0)
            close(open.cells[open.window].x, button.x)
            close(open.cells[11].x - (open.track - open.port), button.x - open.pitch)
            assert.ok(open.pitch >= 56)
            const fold = planFold(layout(12, options), open, 0)
            const end = foldFrame(fold, 1)
            fold.rows.forEach((cell, i) => close(foldPose(fold, end, i).x, cell.x))
        }
    }
})

test('AvatarGroup 头像排满时不重复扣除卡片留白，气泡不参与高度和容量计算', () => {
    const opts = { size: 48, gap: -12 }
    const base = layout(7, opts)
    assert.equal(base.height, 48)
    for (const interaction of [{ focus: true }, { detail: true }]) {
        const row = layout(7, { ...opts, ...interaction })
        assert.equal(row.height, 70)
        assert.deepEqual(row.cells.map(c => c.x), base.cells.map(c => c.x))
        assert.equal(row.cells[0].x, 0)
        assert.equal(row.cells.at(-1).x + row.diameter, row.width)
    }
    const press = layout(7, { ...opts, focus: true })
    assert.ok(focusStretch(press, 24, -40) < 0)
    assert.ok(focusStretch(press, 240, 40) > 0)
})

test('AvatarGroup 指定展开间距时保留原值，能一屏放下时仍整队居中', () => {
    for (const gap of [0, 8, 16]) {
        const options = { width: 376, size: 48, gap, limit: 5, showCollapse: true, expanded: true }
        const long = layout(12, options)
        close(long.pitch, 48 + gap)
        close(long.cells[0].x, 0)
        close(long.cells.at(-1).x + long.diameter, 376)
        close(long.cells[11].x - (long.track - long.port), 376 - 48 - long.pitch)
        const fold = planFold(layout(12, { ...options, expanded: false }), long, 0)
        const frame = foldFrame(fold, 1)
        fold.rows.forEach((cell, i) => close(foldPose(fold, frame, i).x, cell.x))
        const short = layout(4, { ...options, limit: 3 })
        close(short.track, short.port)
        close(short.cells[0].x, short.width - short.cells.at(-1).x - short.diameter)
    }
})

test('AvatarGroup 前排、第五人和按钮共用进度，只有按钮在末段反向一次', () => {
    for (const n of [6, 12]) for (const width of [249, 264, 270, 310, 324, 375, 524, 1024]) {
        const closed = layout(n, { ...foldOptions, width })
        const open = layout(n, { ...foldOptions, width, expanded: true })
        assert.equal(open.diameter, closed.diameter)
        assert.equal(open.overflow, n - 4)
        if (n === 6) assert.equal(open.window, 6)
        assert.equal(open.cells.at(-1).id, closed.cells.at(-1).id)
        assert.ok(open.cells[4].x + open.diameter < open.cells.at(-1).x)
        assert.ok(open.cells.at(-1).x + open.diameter <= width)
        close(open.track - open.port, (n - open.window) * open.pitch)
        const plan = planFold(closed, open, 0)
        assert.equal(plan.duration, 380)
        assert.equal(planFold(open, closed, 0).duration, 270)
        assert.ok(planFold(open, closed, open.track - open.port).duration <= 360)
        assert.equal(plan.rows.length, open.window + 1)
        const poses = t => plan.rows.map((_, i) => foldPose(plan, foldFrame(plan, t), i))
        const start = poses(0)
        close(start[4].x, closed.cells.at(-1).x)
        assert.equal(start[4].opacity, 0)
        assert.ok(poses(.15)[4].opacity > 0)
        let previous = start
        let returning = false
        for (let step = 1; step <= 100; step++) {
            const current = poses(step / 100)
            for (let i = 0; i < 4; i++) {
                const direction = Math.sign(open.cells[i].x - closed.cells[i].x)
                assert.ok((current[i].x - previous[i].x) * direction >= -.0001)
            }
            const dx = current.at(-1).x - previous.at(-1).x
            if (returning) assert.ok(dx <= 0)
            if (dx < 0) returning = true
            assert.equal(current.at(-1).opacity, 1)
            previous = current
        }
        assert.ok(returning)
        close(previous.at(-1).x, open.cells.at(-1).x)
        for (let i = 0; i < open.window; i++) close(previous[i].x, open.cells[i].x)
    }
})

test('AvatarGroup 箭头只让出部分头像时，展开末帧和横滚后收拢首帧均为完整不透明度', () => {
    for (const gap of [0, 8, 16]) {
        const opts = { size: 48, limit: 4, gap, width: 48 + (48 + gap) * 5 + 4, showCollapse: true }
        const closed = layout(12, opts)
        const open = layout(12, { ...opts, expanded: true })
        const forward = planFold(closed, open, 0)
        close(foldPose(forward, foldFrame(forward, 1), 5).opacity, 1)
        assert.ok(foldPose(forward, foldFrame(forward, .975), 5).opacity > .99)
        const backward = planFold(open, closed, open.pitch - 2)
        close(foldPose(backward, foldFrame(backward, 0), 6).opacity, 1)
        const mid = foldFrame(backward, .04)
        const reverse = planFold(closed, open, 0, mid)
        close(foldPose(reverse, foldFrame(reverse, 0), 6).opacity, foldPose(backward, mid, 6).opacity)
    }
})

test('AvatarGroup 滚到队尾再删人，只有成员补偿滚动偏移，按钮从原位接续', () => {
    const opts = { limit: 5, showCollapse: true, expanded: true, size: 48 }
    const before = layout(12, opts)
    const after = layout(8, opts)
    const offset = (before.track - before.port) - (after.track - after.port)
    assert.ok(offset > 0)
    const moves = planMoves(before.cells, after, offset)
    close(moves[0].from.x, before.cells[0].x - offset)
    close(moves.find(m => m.cell.id === 'more').from.x, before.cells.at(-1).x)
})

test('AvatarGroup 横滚时只移动成员，收拢和快速反向继承已显示的位置和箭头', () => {
    const closed = layout(12, foldOptions)
    const open = layout(12, { ...foldOptions, expanded: true })
    for (const offset of [0, 2.5 * open.pitch, open.track - open.port]) {
        const plan = planFold(open, closed, offset)
        const start = foldFrame(plan, 0)
        close(foldPose(plan, start, plan.rows.length - 1).x, open.cells.at(-1).x)
        for (let i = 0; i < plan.rows.length - 1; i++) {
            close(foldPose(plan, start, i).x, open.cells[i].x - offset)
        }
        const partial = foldFrame(plan, .32)
        const reverse = planFold(closed, open, 0, partial)
        const resumed = foldFrame(reverse, 0)
        close(resumed.arrow, partial.arrow)
        reverse.rows.forEach((cell, i) => {
            const old = plan.rows.findIndex(x => x.id === cell.id)
            assert.deepEqual(foldPose(reverse, resumed, i), foldPose(plan, partial, old))
        })
    }
})

test('AvatarGroup 长队收拢只保留首尾和过渡区，非整格滚动及中途折返不换人', () => {
    const members = membersOf(Array.from({ length: 1000 }, (_, i) => ({ key: 'user-' + i })))
    for (const width of [195, 264, 345.5, 375]) for (const gap of [-6, 0, 8]) for (const limit of [1, 5, 10]) {
        const opts = { ...options, width, gap, limit, size: 48, showCollapse: true }
        const closed = layoutGroup(members, opts)
        const opened = layoutGroup(members, { ...opts, expanded: true })
        for (const part of [.5, .873, 1]) {
            const scroll = (opened.track - opened.port) * part
            const plan = planFold(opened, closed, scroll)
            const page = Math.ceil(plan.span)
            assert.ok(plan.rows.length <= Math.max(page, closed.memberCount) + 3 * page + 2)
            const poses = (fold, frame) => new Map(fold.rows.map((cell, i) => [cell.id, foldPose(fold, frame, i)]))
            const start = poses(plan, foldFrame(plan, 0))
            for (const cell of opened.cells) {
                const x = cell.x - (cell.member ? scroll : 0)
                if (x + opened.diameter <= 0 || (cell.member && x >= opened.cells.at(-1).x - .0001)) continue
                close(start.get(cell.id).x, x)
                close(start.get(cell.id).opacity, 1)
            }
            for (const t of [.08, .35, .7]) {
                const frame = foldFrame(plan, t)
                const previous = poses(plan, frame)
                const back = planFold(closed, opened, 0, frame)
                const resumed = poses(back, foldFrame(back, 0))
                for (const [id, pose] of previous) {
                    if (pose.opacity > 0 && pose.x + opened.diameter > 0) assert.deepEqual(resumed.get(id), pose)
                }
            }
            const end = poses(plan, foldFrame(plan, 1))
            for (const cell of closed.cells) close(end.get(cell.id).x, cell.x)
        }
    }
})

// iOS Vapor 的模板引用能通过 getAttribute 读到 id，直接读节点属性会得到 undefined。
function node(id = '') {
    const styles = {}
    return {
        getAttribute: name => name === 'id' ? id : null,
        isConnected: true, styles, style: { setProperty(key, value) { styles[key] = value } }
    }
}

async function setup(t, props = {}, slots = {}, targets) {
    const { clock, advance, frames } = frameClock()
    let hide, show, resize, pageScroll, engines = 0
    const host = await mount(t, 'avatar-group', props, {
        createMotion() { engines++; return createMotionEngine({ driver: 'script' }, undefined, clock) },
        onPageScroll(fn) { pageScroll = fn }, readOverlayArea: () => ({ left: 8, top: 8, width: 375, height: 748 }),
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }, onResize(fn) { resize = fn }
    }, slots, targets)
    const ctx = host.state.ctx
    const panel = { active: null, refreshes: 0, delaysClose: false }
    if (slots.detail) {
        const dispose = host.state.popover.attach({
            openAt(request) { panel.active = request; return true },
            refresh() { panel.refreshes++ },
            close() {
                const current = panel.active
                if (!current) return
                current.onClose()
                if (!panel.delaysClose) { current.onClosed(); panel.active = null }
            }
        })
        t.after(dispose)
    }
    const box = { left: 12, top: 100, width: 264, height: 132 }
    ctx.viewport.value = { getBoundingClientRectAsync: () => Promise.resolve(box) }
    await flush()
    const sync = () => {
        ctx.nodes.value = ctx.rows.value.filter(c => c.member).map(c => node(ctx.nodeId(c)))
        ctx.control.value = ctx.rows.value.some(c => !c.member) ? node() : null
    }
    sync()
    return { ...host, ctx, panel, box, sync, hide, show, resize, pageScroll, advance, frames, engines: () => engines }
}

test('AvatarGroup 直接子项的间距与显式零值、切换到空 items、两个实例互相隔离', async t => {
    const a = await setup(t, { size: 'small', avatarProps: { radius: 0, borderWidth: 0 } }, { default() {} })
    const b = await setup(t, { items: people.slice(0, 4) })
    assert.equal(a.ctx.dataMode.value, false)
    assert.equal(a.ctx.defaults.halfGap.value, -6)
    assert.equal(a.ctx.defaults.radius.value, 0)
    assert.equal(a.ctx.defaults.borderWidth.value, 0)
    assert.equal(b.ctx.defaults.borderWidth.value, 2)
    assert.equal(b.ctx.layout.value.diameter, 64)
    a.props.items = []
    await flush()
    assert.equal(a.ctx.dataMode.value, true)
    assert.equal(a.ctx.defaults.halfGap.value, 0)
    assert.equal(a.ctx.height.value, 0)
    assert.equal(a.engines() + b.engines(), 0)
})

test('AvatarGroup 受控点击只请求一次，拒绝回写保持折叠，外部展开不反发', async t => {
    const { state, events, props, ctx } = await setup(t, { items: people.slice(0, 12), max: 5, expandable: true, expanded: false })
    state.click(ctx.rows.value[2])
    state.click(ctx.rows.value[4])
    assert.deepEqual(events.map(e => e[0]), ['click-item', 'click-overflow', 'update:expanded'])
    assert.deepEqual(events[0][1], { item: props.items[2], key: 2, index: 2 })
    assert.deepEqual(events[1][1], { total: 12, count: 8 })
    assert.equal(events[2][1], true)
    assert.equal(ctx.layout.value.expanded, false)
    props.expanded = true
    await flush()
    assert.equal(ctx.rows.value.length, 13)
    state.click(ctx.rows.value.at(-1))
    assert.deepEqual(events.at(-1), ['update:expanded', false])
    assert.equal(ctx.layout.value.expanded, true)
    props.expanded = false
    await flush()
    assert.equal(ctx.rows.value.length, 5)
    assert.equal(events.length, 4)
})

test('AvatarGroup 非受控展开带收拢入口，默认只发溢出事件', async t => {
    const { state, events, props, ctx } = await setup(t, { items: people, max: 1 })
    state.click(ctx.rows.value[0])
    assert.deepEqual(events, [['click-overflow', { count: 20, total: 20 }]])
    props.expandable = true
    await nextTick()
    state.click(ctx.rows.value[0])
    await flush()
    assert.equal(ctx.rows.value.at(-1).id, 'more')
    assert.equal(ctx.layout.value.expanded, true)
    state.click(ctx.rows.value.at(-1))
    await flush()
    assert.equal(ctx.rows.value[0].id, 'more')
    assert.deepEqual(events.slice(-2), [['update:expanded', true], ['update:expanded', false]])
})

test('AvatarGroup 非受控组删至无需计数时回到紧凑态，清空再加人不沿用旧展开', async t => {
    for (const mode of ['stack', 'grid']) {
        const { state, ctx, props, events, advance } = await setup(t, {
            items: people.slice(0, 6), max: 5, size: 64, expandable: true, mode
        })
        const expand = async () => {
            state.click(ctx.layout.value.cells.at(-1))
            await flush()
            advance(500)
            assert.equal(ctx.layout.value.expanded, true)
        }
        await expand()
        props.items.pop()
        await flush()
        advance(500)
        assert.equal(ctx.layout.value.expanded, false)
        assert.equal(ctx.layout.value.memberCount, 5)
        assert.equal(state.nativeScroll.value, false)
        assert.equal(state.buttonCell.value, undefined)
        assert.deepEqual(events.map(([name]) => name), ['click-overflow', 'update:expanded'])
        props.items.push(people[5])
        await flush()
        advance(500)
        assert.equal(state.counterText.value, '+2')
        await expand()
        props.items = []
        await flush()
        props.items = people.slice(0, 8)
        await flush()
        assert.equal(ctx.layout.value.expanded, false)
        assert.equal(ctx.layout.value.count, 4)
    }
    const fixed = await setup(t, { items: people.slice(0, 6), max: 5, size: 64, expandable: true, expanded: true })
    fixed.props.items.pop()
    await flush()
    assert.equal(fixed.ctx.layout.value.expanded, true)
    assert.equal(fixed.ctx.layout.value.track, 352)
    assert.deepEqual(fixed.events, [])
})

test('AvatarGroup 非受控组暂时不可见时保留展开，变宽或放开上限时才清除展开记忆', async t => {
    const { state, props, ctx, box, events } = await setup(t, {
        items: people.slice(0, 8), size: 48, gap: 0, expandable: true
    })
    const resizeTo = async width => {
        box.width = width
        await state.refresh()
        await flush()
    }
    state.click(ctx.layout.value.cells.at(-1))
    await flush()
    assert.equal(ctx.layout.value.expanded, true)
    await resizeTo(0)
    await resizeTo(264)
    assert.equal(ctx.layout.value.expanded, true)
    await resizeTo(384)
    assert.equal(ctx.layout.value.expanded, false)
    props.max = 4
    await flush()
    assert.equal(state.counterText.value, '+5')
    state.click(ctx.layout.value.cells.at(-1))
    await flush()
    assert.equal(ctx.layout.value.expanded, true)
    props.max = undefined
    await flush()
    assert.equal(ctx.layout.value.expanded, false)
    await resizeTo(264)
    assert.equal(ctx.layout.value.count, 4)
    assert.deepEqual(events.filter(([name]) => name === 'update:expanded'),
        [['update:expanded', true], ['update:expanded', true]])
})

const previewProps = { items: people.slice(0, 7), size: 'small', focusOnPress: true }
const groupFile = mioSource('components/mio-avatar-group/mio-avatar-group.uvue')
const web = new Set(['WEB'])

// 计数头像通过默认作用域插槽提供颜色，不能把 mio-avatar 当成普通元素编译。
function groupView(descriptor, state) {
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: tag => tag !== 'mio-avatar' })
    const context = proxyRefs({ ...state, $slots: state.slots })
    const components = { 'mio-avatar': (props, { slots }) => h('mio-avatar', props, slots.default?.({ color: '#505457' })) }
    return async () => {
        let tree
        const html = await renderToString(h({ components, render() {
            tree = render(context, [])
            return tree
        } }))
        return { tree, html }
    }
}

test('AvatarGroup 五端都保留触摸和点击，App 不下发 Web 属性，微信保留成员标签', async t => {
    const platforms = ['APP-ANDROID', 'APP-IOS', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']
    for (const platform of platforms) {
        const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
        const { descriptor, errors } = parse(preprocess(groupFile, targets))
        assert.deepEqual(errors, [], platform)
        const { state, props } = await setup(t, { ...previewProps, max: 4, expandable: true }, {}, targets)
        const draw = groupView(descriptor, state)
        const { tree } = await draw()
        function find(node, ref) {
            if (node.props?.ref === ref || node.props?.class === ref) return node.props
            if (Array.isArray(node.children)) {
                for (const child of node.children) {
                    const result = find(child, ref)
                    if (result) return result
                }
            }
        }
        const viewport = find(tree, 'viewport')
        const cell = find(tree, 'nodes')
        const control = find(tree, 'control')
        const idle = find(tree, 'mio-avatar-group-scroll')
        assert.equal(idle.direction, 'none', platform)
        // Android 需要在开启横滚时重新写入 false，不能把开关固定成初始值。
        assert.equal(idle['show-scrollbar'], platform === 'APP-ANDROID', platform)
        for (const event of ['onTouchstart', 'onTouchend', 'onTouchcancel']) {
            assert.equal(typeof viewport[event], 'function', platform + ' ' + event)
        }
        if (platform === 'MP-WEIXIN') {
            assert.equal(typeof find(tree, 'mio-avatar-group-track').onTouchmove, 'function')
            assert.equal(typeof control.onTouchmove, 'function')
        } else assert.equal(typeof viewport.onTouchmove, 'function', platform)
        assert.equal(typeof cell.onClick, 'function', platform)
        assert.equal(typeof control.onClick, 'function', platform)
        assert.equal(typeof control.onTouchstart, 'function', platform)
        assert.equal('onMousedown' in control, platform === 'WEB', platform)
        assert.equal(control['aria-label'], targets.has('APP') ? undefined : '+4', platform)
        assert.equal(control['aria-expanded'], platform === 'WEB' ? false : undefined, platform)
        const webOnly = ['tabindex', 'role', 'onKeydown']
        const slider = ['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'onFocusout', 'onMousedown']
        for (const key of [...webOnly, ...slider]) assert.equal(key in viewport, platform === 'WEB', platform + ' ' + key)
        for (const key of webOnly) assert.equal(key in cell, platform === 'WEB', platform + ' ' + key)
        for (const key of ['aria-label', 'aria-hidden']) assert.equal(key in cell, !targets.has('APP'), platform + ' ' + key)
        props.expanded = true
        await flush()
        const { tree: opened } = await draw()
        assert.ok(find(opened, 'arrow'), platform)
        assert.equal(find(opened, 'mio-avatar-group-shadow').style.opacity, 1, platform)
        const scroller = find(opened, 'mio-avatar-group-scroll')
        assert.equal(scroller.direction, 'horizontal')
        assert.equal(scroller['show-scrollbar'], false, platform)
        assert.equal(scroller.bounces, true)
        assert.equal(scroller['android-overscroll'], platform === 'APP-ANDROID' ? true : undefined)
        assert.equal(scroller.enhanced, platform === 'MP-WEIXIN' ? true : undefined)
        assert.equal('scroll-left' in scroller, platform === 'WEB')
        const trigger = find(opened, 'control')
        assert.equal(trigger['aria-label'], targets.has('APP') ? undefined : '收拢', platform)
        assert.equal(trigger['aria-expanded'], platform === 'WEB' ? true : undefined, platform)
        assert.equal(find(tree, 'mio-avatar-group-clip').style.width, state.layout.value.width + 'px')
        const clip = find(opened, 'mio-avatar-group-clip')
        assert.equal(clip.flatten, false)
        const arrow = trigger.style
        const limit = parseFloat(clip.style.width)
        close(limit, parseFloat(arrow.left) + parseFloat(arrow.width) / 2)
        close(state.layout.value.width - limit - parseFloat(arrow.width) / 2, 0)
        const tail = find(opened, 'mio-avatar-group-tail')
        assert.equal(tail['aria-hidden'], targets.has('APP') ? undefined : true)
        assert.equal(tail.tabindex, platform === 'WEB' ? -1 : undefined)
        state.onScroll({ detail: { scrollLeft: state.layout.value.track - state.layout.value.port } })
        const { tree: last } = await draw()
        assert.equal(find(last, 'control')['aria-hidden'], targets.has('APP') ? undefined : true)
        assert.equal(find(last, 'mio-avatar-group-tail')['aria-hidden'], targets.has('APP') ? undefined : false)
        assert.equal(find(last, 'mio-avatar-group-tail').tabindex, platform === 'WEB' ? 0 : undefined)
        assert.equal(find(last, 'control').tabindex, platform === 'WEB' ? -1 : undefined)
    }
})

function touch(x, y, identifier = -5) {
    const point = { identifier, clientX: x, clientY: y }
    return { touches: [point], changedTouches: [point], preventDefault() { this.prevented = true } }
}

test('AvatarGroup 点按昵称显示期间隐藏的计数区只结束预览，下一次点可见计数才展开', async t => {
    for (const marked of [false, true]) {
        const { state, ctx, box, events, advance } = await setup(t, {
            items: people.slice(0, 12), max: 4, size: 48, gap: 8, expandable: true, previewTrigger: 'click'
        })
        const first = ctx.rows.value[0], more = ctx.rows.value.at(-1)
        const tap = async cell => {
            const point = touch(box.left + cell.x + 24, box.top + cell.y + 24)
            if (marked) state.markCell(cell)
            state.touchStart(point)
            await flush()
            state.touchEnd(point, false)
            state.click(cell)
            advance(1000)
        }
        await tap(first)
        assert.ok(state.counterHidden.value)
        close(Number(ctx.control.value.styles.opacity), 0)
        await tap(more)
        assert.equal(ctx.focused.value, null)
        assert.equal(ctx.layout.value.expanded, false)
        assert.deepEqual(events.map(([e]) => e), ['focus-change', 'click-item', 'focus-change'])
        await tap(more)
        assert.deepEqual(events.slice(3), [['click-overflow', { count: 9, total: 12 }], ['update:expanded', true]])
    }
})

test('AvatarGroup 缩短名单后点到正在退场的计数项，不提交点击也不留下等待中的手势', async t => {
    const { state, ctx, props, events, box, advance, frames } = await setup(t, {
        ...previewProps, expandable: true, max: 5
    }, {}, web)
    props.items = people.slice(0, 4)
    await flush()
    const leaving = state.buttonCell.value
    assert.equal(leaving.id, 'more')
    assert.equal(ctx.layout.value.overflow, 0)
    const point = touch(box.left + leaving.x + 24, box.top + leaving.y + 24)
    state.markCell(leaving)
    state.touchStart(point)
    state.touchEnd(point, false)
    state.click(leaving)
    advance(600)
    await flush()
    assert.equal(state.tracking.value, false)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
    state.click(ctx.rows.value[0])
    assert.deepEqual(events.map(([name, member]) => [name, member.key]), [['click-item', 0]])
})

test('AvatarGroup 以松手时长判断轻点，量测慢、失败或取消不吞已命中的点击也不重复提交', async t => {
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', web))
    let now = 0
    t.mock.method(clock, 'now', () => now)
    for (const kind of ['slow', 'failed', 'fallback', 'cancel', 'hold', 'move']) {
        const { state, ctx, events, panel, box } = await setup(t, { ...previewProps }, { detail() {} }, web)
        const cell = ctx.rows.value[1]
        const point = touch(box.left + cell.x + 24, box.top + cell.y + 24)
        let resolve
        ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(done => { resolve = done })
        if (kind !== 'fallback') state.markCell(cell)
        state.touchStart(point)
        if (kind === 'move') state.touchMove(touch(200, point.touches[0].clientY))
        now += kind === 'hold' ? 800 : 75
        state.touchEnd(point, kind === 'cancel')
        if (!point.prevented) state.click(cell)
        const clicked = ['slow', 'failed', 'fallback'].includes(kind)
        if (kind !== 'fallback') assert.equal(events.length, Number(clicked), kind)
        now += 480
        resolve(kind === 'failed' ? null : box)
        await flush()
        assert.deepEqual(events.map(([name]) => name), clicked ? ['click-item'] : [], kind)
        assert.equal(panel.active?.value.key, clicked ? 1 : undefined)
    }
})

test('AvatarGroup 初次排版可只读宽度，无效视口不按坐标选人、展开或提供名片锚点', async t => {
    const { state, ctx, box, panel, events } = await setup(t, {
        ...previewProps, max: 4, expandable: true
    }, { detail() {} })
    let bounds = { ...box, height: 0, width: 300 }
    ctx.viewport.value.getBoundingClientRectAsync = async () => bounds
    await state.refresh()
    await flush()
    assert.equal(ctx.width.value, 300)
    const first = ctx.rows.value[0]
    const point = touch(box.left + first.x + 12, box.top + first.y + 12)
    const invalid = [{ left: NaN }, { top: NaN }, { width: Infinity }, { height: 0 }]
    for (const bad of invalid) {
        bounds = { ...box, width: 300, ...bad }
        state.touchStart(point)
        await flush()
        state.touchEnd(point, false)
    }
    assert.deepEqual(events, [])
    state.markCell(first)
    state.touchStart(point)
    state.touchEnd(point, false)
    assert.deepEqual(events.map(([name, value]) => [name, value.key]), [['click-item', 0]])
    for (const bad of invalid) {
        bounds = { ...box, width: 300, ...bad }
        assert.equal(await panel.active.readRect(), null)
    }
    bounds = { ...box, width: 300 }
    assert.ok(Number.isFinite((await panel.active.readRect()).left))
})

test('AvatarGroup 展开按住看昵称，长按松手后补发的点击不触发成员操作', async t => {
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', web))
    let now = 0
    t.mock.method(clock, 'now', () => now)
    const { state, ctx, events } = await setup(t, { ...previewProps, expanded: true }, {}, web)
    for (const time of [800, 80]) {
        const cell = ctx.rows.value[1]
        state.markCell(cell)
        state.touchStart(touch(90, 146))
        now += time
        state.touchEnd(touch(90, 146), false)
        state.click(cell)
    }
    assert.deepEqual(events.map(([e]) => e), ['focus-change', 'focus-change', 'focus-change', 'focus-change', 'click-item'])
})

test('AvatarGroup 原生横滚只更新位置和投影，抵达队尾后才由轨道内按钮接管', async t => {
    const { ctx, state, events, hide } = await setup(t, {
        items: people.slice(0, 12), max: 5, expanded: true, expandable: true, avatarProps: { shape: 'rounded' }
    }, {}, web)
    const l = ctx.layout.value, end = l.track - l.port
    const track = state.trackStyle.value, fixed = state.buttonStyle.value
    const scroll = left => state.onScroll({ detail: { scrollLeft: left } })
    assert.ok(state.nativeScroll.value && state.hasTail.value && !state.showTail.value)
    assert.equal(state.shadowStyle.value.opacity, 1)
    close(parseFloat(track.width) - parseFloat(state.scrollStyle.value.width), end)
    close(parseFloat(state.tailStyle.value.left) - end, parseFloat(fixed.left))
    close(parseFloat(state.tailStyle.value.top), parseFloat(fixed.top))
    assert.equal(state.shadowStyle.value.borderRadius, Math.round(l.diameter * .28) + 'px')
    assert.equal(track.transform, undefined)
    scroll(-22)
    close(ctx.scrollLeft, 0)
    assert.equal(state.showTail.value, false)
    scroll(end - l.pitch + l.diameter * .8)
    assert.ok(state.shadowStyle.value.opacity > 0 && state.shadowStyle.value.opacity < 1)
    scroll(end - .4)
    assert.equal(state.showTail.value, true)
    assert.equal(state.tailStyle.value.display, 'flex')
    assert.equal(state.buttonStyle.value.display, 'none')
    assert.equal(state.shadowStyle.value.opacity, 0)
    close(parseFloat(state.clipStyle.value.width), l.width)
    scroll(end + 18)
    assert.equal(state.showTail.value, true)
    close(ctx.scrollLeft, end)
    close(state.scroll.overshoot, 18)
    scroll(end - l.pitch)
    assert.equal(state.showTail.value, false)
    assert.equal(state.shadowStyle.value.opacity, 1)
    close(parseFloat(state.clipStyle.value.width), l.port)
    assert.equal(state.trackStyle.value, track)
    assert.deepEqual(state.buttonStyle.value, fixed)
    assert.equal(state.tailStyle.value.display, 'none')
    assert.equal(state.buttonStyle.value.display, 'flex')
    close(state.scrollTarget.value, 0)
    state.touchStart(touch(160, 120))
    const drag = touch(80, 120)
    state.touchMove(drag)
    assert.ok(!drag.prevented)
    close(ctx.scrollLeft, end - l.pitch)
    scroll(end)
    state.touchEnd(drag, false)
    state.click(ctx.rows.value.at(-1))
    assert.deepEqual(events, [])
    hide()
    scroll(20)
    close(ctx.scrollLeft, end)
})

test('AvatarGroup 队尾按钮接续收拢，忽略迟到滚动，重开时复位到队首', async t => {
    const { state, ctx, advance, props, sync } = await setup(t, {
        items: people.slice(0, 12), size: 'small', max: 4, expanded: true, expandable: true
    })
    ctx.arrow.value = node()
    const opened = ctx.layout.value
    const end = opened.track - opened.port
    state.onScroll({ detail: { scrollLeft: end + 12 } })
    assert.equal(state.showTail.value, true)
    props.expanded = false
    await nextTick()
    assert.equal(state.nativeScroll.value, false)
    assert.equal(state.showTail.value, false)
    close(ctx.origins.value.get('more').x, opened.cells.at(-1).x - 12)
    close(ctx.origins.value.get('n:11').x, opened.cells[11].x - end - 12)
    state.onScroll({ detail: { scrollLeft: end } })
    close(ctx.scrollLeft, 0)
    advance(480)
    await flush()
    props.expanded = true
    await nextTick()
    sync()
    await flush()
    advance(480)
    await flush()
    assert.equal(state.nativeScroll.value, true)
    assert.equal(state.showTail.value, false)
    assert.equal(state.shadowStyle.value.opacity, 1)
    close(ctx.scrollLeft, 0)
})

test('AvatarGroup 从长队队尾收回，绑定和样式写入受视口约束，反向及卸载清除离场节点', async t => {
    for (const length of [50, 100, 1000]) {
        const items = Array.from({ length }, (_, key) => ({ key, label: String(key) }))
        const { state, ctx, props, frames, advance, unmount } = await setup(t, {
            items, max: 5, size: 48, expandable: true, expanded: true, stackOrder: length === 50 ? 'left' : 'right'
        })
        const open = ctx.layout.value
        ctx.arrow.value = node()
        ctx.nodes.value.reverse()
        const last = ctx.nodes.value[0]
        let writes = 0
        for (const el of ctx.nodes.value) {
            const write = el.style.setProperty
            el.style.setProperty = (name, value) => { writes++; write(name, value) }
        }
        state.onScroll({ detail: { scrollLeft: open.track - open.port } })
        props.expanded = false
        await flush()
        assert.ok(ctx.folding.value)
        assert.equal(state.memberRows.value.at(-1).member.key, length - 1)
        assert.ok(state.memberRows.value.length <= 14)
        const checkLayers = () => {
            const layers = state.cellStyles.value.map(s => s.zIndex)
            assert.ok(layers.every(z => z < state.buttonStyle.value.zIndex))
            const direction = props.stackOrder === 'left' ? -1 : 1
            assert.ok(layers.slice(1).every((z, i) => (z - layers[i]) * direction > 0))
        }
        checkLayers()
        const tailX = () => state.memberRows.value.at(-1).x + shiftX(last)
        close(tailX(), open.cells.at(-1).x - open.pitch)
        writes = 0
        advance(40)
        assert.ok(writes > 0 && writes < 42)
        const x = tailX()
        props.expanded = true
        await flush()
        close(tailX(), x)
        props.items = props.items.map(m => ({ ...m, label: '更新' + m.key }))
        await flush()
        assert.equal(state.memberRows.value.at(-1).member.label, '更新' + (length - 1))
        checkLayers()
        advance(500)
        assert.equal(state.memberRows.value.length, length)
        close(shiftX(last), 0)
        close(Number(last.styles.opacity), 1)
        assert.equal(ctx.scrollLeft, 0)
        assert.equal(frames.size, 0)
        props.expanded = false
        await flush()
        unmount()
        assert.equal(frames.size, 0)
    }
})

test('AvatarGroup 同屏短队和网格只有一个入口，不模拟橡皮筋，也不拦截外层手势', async t => {
    for (const mode of ['stack', 'grid']) {
        const { state, ctx } = await setup(t, {
            items: people.slice(0, 3), mode, size: 'small', max: 2, expandable: true, expanded: true
        })
        assert.equal(state.hasTail.value, false)
        assert.equal(state.nativeScroll.value, false)
        assert.equal(state.shadowStyle.value.opacity, 0)
        state.touchStart(touch(150, 140))
        const move = touch(30, 140)
        state.touchMove(move)
        assert.ok(!move.prevented)
        state.touchEnd(move, false)
        close(ctx.scrollLeft, 0)
    }
})

test('AvatarGroup Web 鼠标拖动只更新原生横滚目标，松开时释放监听', async t => {
    const previous = globalThis.window
    const listeners = new Map()
    globalThis.window = {
        addEventListener(name, fn) { listeners.set(name, fn) },
        removeEventListener(name) { listeners.delete(name) }
    }
    t.after(() => { globalThis.window = previous })
    const { state, ctx, events, hide } = await setup(t, { items: people.slice(0, 12), max: 5, expandable: true, expanded: true }, {}, web)
    const mouse = clientX => ({ clientX, clientY: 40, button: 0 })
    state.mouseDown(mouse(180))
    listeners.get('mousemove')(mouse(100))
    close(state.scrollTarget.value, 80)
    assert.equal(state.trackStyle.value.transform, undefined)
    state.onScroll({ detail: { scrollLeft: 80 } })
    close(ctx.scrollLeft, 80)
    listeners.get('mouseup')(mouse(100))
    assert.equal(listeners.size, 0)
    state.click(ctx.rows.value[2])
    assert.deepEqual(events, [])
    const end = ctx.layout.value.track - ctx.layout.value.port
    state.onScroll({ detail: { scrollLeft: end } })
    const button = ctx.rows.value.at(-1)
    state.markCell(button)
    state.mouseDown(mouse(240))
    state.focusOut({ relatedTarget: button, currentTarget: { contains: next => next === button } })
    listeners.get('mouseup')(mouse(240))
    state.click(button)
    assert.deepEqual(events, [['update:expanded', false]])
    state.mouseDown(mouse(100))
    state.focusOut({ relatedTarget: null })
    assert.equal(listeners.size, 0)
    hide()
})

test('AvatarGroup 展开态竖滑让位，减少动态效果仍由原生横滚更新位置与阴影', async t => {
    const previous = globalThis.matchMedia
    t.after(() => { globalThis.matchMedia = previous })
    globalThis.matchMedia = () => ({ matches: true })
    const { state, ctx, events } = await setup(t, { items: people.slice(0, 12), max: 5, expanded: true, expandable: true })
    state.touchStart(touch(150, 125))
    const vertical = touch(151, 90)
    state.touchMove(vertical)
    assert.ok(!vertical.prevented)
    state.touchEnd(vertical, false)
    state.click(ctx.rows.value[2])
    assert.deepEqual(events, [])
    state.touchStart(touch(150, 125))
    const drag = touch(-400, 126)
    state.touchMove(drag)
    state.touchEnd(drag, false)
    assert.ok(!drag.prevented)
    close(ctx.scrollLeft, 0)
    state.onScroll({ detail: { scrollLeft: ctx.layout.value.track - ctx.layout.value.port } })
    close(ctx.scrollLeft, ctx.layout.value.track - ctx.layout.value.port)
    close(state.scroll.shadow.value, 0)
})

const shiftX = el => Number(el.styles.transform?.match(/translate\(([^,]+)px,/)?.[1] ?? 0)
const scaleX = el => Number(el.styles.transform?.match(/scale\(([^,]+)/)?.[1] ?? 1)

test('AvatarGroup 系统减少动态效果中途生效，昵称、静态轮廓与名片锚点同步且只共享一次监听', async t => {
    const previous = globalThis.matchMedia
    t.after(() => { globalThis.matchMedia = previous })
    const listeners = new Set()
    const media = {
        matches: false,
        addEventListener(name, action) { listeners.add(action) },
        removeEventListener(name, action) { listeners.delete(action) }
    }
    globalThis.matchMedia = () => media
    const setReduced = async value => {
        media.matches = value
        for (const update of listeners) update()
        await flush()
    }
    const a = await setup(t, { ...previewProps }, {}, web)
    const b = await setup(t, { ...previewProps }, { detail() {} }, web)
    a.ctx.tip.value = node()
    a.state.touchStart(touch(144, 146))
    b.state.click(b.ctx.rows.value[1])
    await flush()
    a.advance(180)
    b.advance(180)
    close(scaleX(a.ctx.nodes.value[3]), 1.34)
    close((await b.panel.active.readRect()).width, 48 * 1.34)
    await setReduced(true)
    a.state.touchMove(touch(216, 146))
    assert.equal(a.ctx.tipMember.value.key, 5)
    assert.equal(a.ctx.focusAnimated.value, false)
    close(scaleX(a.ctx.nodes.value[3]), 1)
    close(parseFloat(a.state.tipStyle.value.left) + a.ctx.tipWidth.value / 2, 216)
    close((await b.panel.active.readRect()).width, 48)
    assert.equal(a.frames.size + b.frames.size, 0)
    await setReduced(false)
    b.advance(200)
    close((await b.panel.active.readRect()).width, 48 * 1.34)
    assert.equal(b.panel.active.value.key, 1)
    assert.equal(listeners.size, 1)
    a.unmount()
    b.unmount()
    assert.equal(listeners.size, 0)
    assert.equal(a.frames.size + b.frames.size, 0)
})

test('AvatarGroup 昵称在卡片外按视口定位，滑动只量一次，页面滚动结束预览', async t => {
    const { state, ctx, advance, box, pageScroll } = await setup(t, { ...previewProps })
    ctx.tip.value = node()
    box.height = ctx.layout.value.height
    let reads = 0
    ctx.viewport.value.getBoundingClientRectAsync = async () => { reads++; return box }
    state.touchStart(touch(144, 146))
    await flush()
    advance(180)
    assert.equal(state.tipStyle.value.top, '64px')
    assert.equal(state.tipStyle.value.left, '12px')
    assert.ok(state.tipStyle.value.zIndex >= 1001)
    const center = shiftX(ctx.tip.value)
    state.touchMove(touch(216, 146))
    assert.ok(shiftX(ctx.tip.value) > center)
    assert.equal(ctx.tipMember.value.key, 5)
    assert.equal(reads, 1)
    pageScroll()
    advance(1000)
    assert.equal(ctx.tipMember.value, null)
    assert.equal(ctx.focused.value, null)
    assert.equal(state.viewportStyle.value.height, '70px')
    assert.equal(state.clipStyle.value.width, '264px')
})

test('AvatarGroup 页面滚动或调整窗口时取消尚在量测的按压和轻点，后续点击正常', async t => {
    for (const expanded of [false, true]) for (const released of [false, true]) {
        const { state, ctx, events, frames, pageScroll, resize, box } = await setup(t, {
            ...previewProps, max: 4, expandable: true, expanded
        })
        const cell = ctx.rows.value[0]
        const point = touch(box.left + cell.x + 20, box.top + cell.y + 20)
        let finish
        ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { finish = resolve })
        state.touchStart(point)
        if (released) state.touchEnd(point, false)
        ctx.viewport.value.getBoundingClientRectAsync = async () => box
        if (released) resize()
        else pageScroll()
        finish(box)
        await flush()
        if (!released) state.touchEnd(point, false)
        if (!released || !expanded) state.click(cell)
        assert.deepEqual(events, [])
        assert.equal(frames.size, 0)
        state.markCell(cell)
        state.touchStart(point)
        state.touchEnd(point, false)
        state.click(cell)
        assert.equal(events.filter(([name]) => name === 'click-item').length, 1)
    }
})

test('AvatarGroup Web 等待命中时监听页面滚动，滚动取消后释放监听并忽略迟到坐标', async t => {
    const previous = globalThis.window
    const previousElement = globalThis.Element
    globalThis.Element ??= class {}
    const listeners = new Set()
    globalThis.window = {
        addEventListener(name, fn) { if (name === 'scroll') listeners.add(fn) },
        removeEventListener(name, fn) { if (name === 'scroll') listeners.delete(fn) }
    }
    t.after(() => { globalThis.window = previous; globalThis.Element = previousElement })
    const { state, ctx, events, box, frames } = await setup(t, { ...previewProps }, {}, web)
    let finish
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { finish = resolve })
    assert.equal(listeners.size, 0)
    state.touchStart(touch(144, 146))
    state.touchEnd(touch(144, 146), false)
    await nextTick()
    assert.equal(listeners.size, 1)
    for (const onScroll of listeners) onScroll({ target: globalThis.window })
    finish(box)
    await flush()
    assert.equal(listeners.size, 0)
    assert.deepEqual(events, [])
    assert.equal(frames.size, 0)
})

test('AvatarGroup 宿主平移后 refresh 复用本次量测和昵称层级，宽度变化才重置聚焦', async t => {
    const { state, ctx, box, advance } = await setup(t, {
        ...previewProps, expanded: true, expandable: true, max: 4, previewTrigger: 'click'
    })
    ctx.tip.value = node()
    state.click(ctx.rows.value[1])
    await flush()
    advance(180)
    const before = state.tipStyle.value
    let reads = 0
    ctx.viewport.value.getBoundingClientRectAsync = async () => { reads++; return box }
    box.top += 54
    box.left += 12
    await state.refresh()
    const moved = state.tipStyle.value
    close(parseFloat(moved.top) - parseFloat(before.top), 54)
    close(parseFloat(moved.left) - parseFloat(before.left), 12)
    assert.equal(moved.zIndex, before.zIndex)
    assert.equal(reads, 1)
    assert.equal(ctx.focused.value.key, 1)
    box.width += 20
    await state.refresh()
    await flush()
    assert.equal(ctx.focused.value, null)
})

test('AvatarGroup 迟到的刷新不能覆盖重新点开的同一昵称，较新的刷新仍能接管定位', async t => {
    const { state, ctx, box } = await setup(t, { ...previewProps, previewTrigger: 'click' })
    const cell = ctx.rows.value[1]
    const moved = { ...box, left: box.left + 20, top: box.top + 75 }
    state.click(cell)
    await flush()
    const first = state.tipStyle.value
    let finish
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { finish = resolve })
    const stale = state.refresh()
    await nextTick()
    state.click(cell)
    ctx.viewport.value.getBoundingClientRectAsync = async () => moved
    state.click(cell)
    await flush()
    const latest = state.tipStyle.value
    close(parseFloat(latest.top) - parseFloat(first.top), 75)
    finish(box)
    await stale
    assert.deepEqual(state.tipStyle.value, latest)

    state.click(cell)
    let open, refresh
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { open = resolve })
    state.click(cell)
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { refresh = resolve })
    const fresh = state.refresh()
    await nextTick()
    open(box)
    await flush()
    assert.equal(state.tipStyle.value.top, first.top)
    refresh(moved)
    await fresh
    assert.equal(state.tipStyle.value.top, latest.top)
    assert.equal(state.tipStyle.value.left, latest.left)
})

test('AvatarGroup 靠近顶部时昵称置于下方，再次按下时忽略旧的量测结果', async t => {
    const { state, ctx, box, advance, resize } = await setup(t, {
        ...previewProps, max: 5, expandable: true, expanded: true
    }, { tip: () => null })
    ctx.tip.value = node()
    const start = index => {
        state.markCell(ctx.rows.value[index])
        state.touchStart(touch(95, 60))
    }
    let stale
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { stale = resolve })
    start(1)
    state.touchEnd(touch(95, 60), false)
    ctx.viewport.value.getBoundingClientRectAsync = async () => ({ ...box, top: 12, height: 70 })
    start(2)
    await flush()
    advance(180)
    assert.equal(state.tipStyle.value.top, '86px')
    assert.equal(state.tipStyle.value.width, '112px')
    stale(box)
    await flush()
    assert.equal(state.tipStyle.value.top, '86px')
    assert.equal(ctx.tipMember.value.key, 2)
    await resize()
    advance(1000)
    assert.equal(ctx.tipMember.value, null)
})

test('AvatarGroup 按住中间成员时，首尾完整贴边，向外拖动时允许回弹', async t => {
    const { state, ctx, advance } = await setup(t, { ...previewProps })
    state.touchStart(touch(144, 146))
    await flush()
    advance(180)
    for (const i of [0, 1, 3, 5, 6]) {
        state.touchMove(touch(36 + i * 36, 146))
        const first = ctx.nodes.value[0], last = ctx.nodes.value[6]
        close(shiftX(first), (scaleX(first) - 1) * 24)
        close(shiftX(last), (1 - scaleX(last)) * 24)
    }
    state.touchMove(touch(312, 146))
    const last = ctx.nodes.value[6]
    assert.ok(shiftX(last) + (scaleX(last) - 1) * 24 > 0)
    close(parseFloat(state.clipStyle.value.left) + parseFloat(state.trackStyle.value.left), 0)
})

test('AvatarGroup 稳定 ID 与成员 key 一致，含特殊字符的字符串不会与数字键或转义结果冲突', () => {
    const ctx = createAvatarGroupContext({})
    const keys = [0, '0', 's:0', '_3a_', ':', '小葵 #1', 'more', 'A-B']
    const ids = membersOf(keys.map(key => ({ key }))).map(ctx.nodeId)
    assert.equal(new Set(ids).size, keys.length)
    assert.ok(ids.every(id => /^[a-zA-Z][\w-]+$/.test(id)))
    assert.deepEqual(membersOf(keys.reverse().map(key => ({ key }))).map(ctx.nodeId), ids.reverse())
})

test('AvatarGroup iOS Vapor 反序 refs、滚到末尾、快速折返和离页后，第五人和同一个计数按钮保持可见', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance, frames } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const closed = layout(12, foldOptions), open = layout(12, { ...foldOptions, expanded: true })
    const members = open.cells.filter(c => c.member).map(c => node(ctx.nodeId(c)))
    const button = ctx.control.value = node()
    const icon = ctx.arrow.value = node()
    const fifth = members[4]
    const change = async (next, prev) => {
        motion.transitionTo(next, prev)
        ctx.nodes.value = members.slice(0, ctx.rows.value.length - 1).reverse()
        await nextTick()
    }
    const buttonX = () => ctx.rows.value.at(-1).x + shiftX(button)
    motion.settle(closed)
    await change(open, closed)
    close(buttonX(), closed.cells.at(-1).x)
    assert.equal(ctx.folding.value, true)
    assert.equal(Number(fifth.styles.opacity), 0)
    advance(125)
    assert.ok(buttonX() > closed.cells.at(-1).x && buttonX() < open.cells.at(-1).x)
    assert.ok(Number(fifth.styles.opacity) > 0)
    assert.ok(shiftX(members[0]) > shiftX(members[3]))
    const halfway = buttonX()
    await change(closed, open)
    close(buttonX(), halfway)
    advance(60)
    const reversing = buttonX()
    await change(open, closed)
    close(buttonX(), reversing)
    advance(600)
    assert.equal(ctx.folding.value, false)
    assert.equal(ctx.rows.value.length, 13)
    assert.equal(Number(fifth.styles.opacity), 1)
    assert.equal(Number(icon.styles.opacity), 1)
    close(shiftX(fifth), 0)
    for (const scroll of [open.track - open.port, open.pitch * 2.5, 0]) {
        ctx.scrollLeft = scroll
        await change(closed, open)
        close(buttonX(), open.cells.at(-1).x)
        close(shiftX(fifth), -scroll)
        advance(550)
        assert.equal(ctx.rows.value.length, 5)
        assert.equal(ctx.rows.value.at(-1).id, 'more')
        assert.equal(Number(button.styles.opacity), 1)
        close(buttonX(), closed.cells.at(-1).x)
        await change(open, closed)
        advance(520)
        assert.equal(Number(fifth.styles.opacity), 1)
        close(shiftX(fifth), 0)
    }
    await change(closed, open)
    advance(150)
    motion.settle(closed)
    assert.equal(ctx.rows.value.length, 5)
    assert.equal(Number(button.styles.opacity), 1)
    assert.equal(frames.size, 0)
    motion.dispose()
})

test('AvatarGroup iOS Vapor 在中间增删成员，按 ID 找到最后挂载的节点并播放中间帧', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance, frames } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const opts = { ...options, size: 48, width: 380 }
    const before = layout(5, opts)
    const after = layoutGroup(membersOf([people[0], people[1], people[6], ...people.slice(2, 5)]), opts)
    const existing = before.cells.map(cell => node(ctx.nodeId(cell)))
    const inserted = node(ctx.nodeId(after.cells[2]))
    ctx.nodes.value = [...existing, inserted]
    motion.settle(before)
    for (const [next, prev] of [[after, before], [before, after]]) {
        motion.transitionTo(next, prev)
        await nextTick()
        advance(120)
        const opacity = Number(inserted.styles.opacity)
        assert.ok(opacity > 0 && opacity < 1)
        assert.ok(existing.every(el => Number(el.styles.opacity) === 1))
        assert.notEqual(shiftX(existing[0]), 0)
        advance(300)
        assert.deepEqual(ctx.rows.value, next.cells)
        assert.equal(frames.size, 0)
    }
    motion.dispose()
})

test('AvatarGroup 缺失、重复或过时节点直接落位，不允许按下标误绑', async () => {
    const closed = layout(12, foldOptions), open = layout(12, { ...foldOptions, expanded: true })
    for (const bad of ['', 'stale', 'duplicate']) {
        const ctx = createAvatarGroupContext({})
        let calls = 0
        const motion = createAvatarGroupMotion(ctx, () => { calls++; return createMotionEngine({ driver: 'script' }) })
        const refs = open.cells.slice(0, open.window).map(c => node(ctx.nodeId(c)))
        refs[4] = node(bad === 'duplicate' ? ctx.nodeId(open.cells[0]) : bad)
        ctx.nodes.value = refs
        ctx.control.value = node()
        ctx.arrow.value = node()
        motion.settle(closed)
        motion.transitionTo(open, closed)
        await nextTick()
        assert.equal(ctx.folding.value, false)
        assert.equal(ctx.rows.value.length, 13)
        assert.equal(calls, 0)
        assert.ok(refs.every(ref => ref.styles.opacity === undefined))
        motion.dispose()
    }
})

test('AvatarGroup 左右外拉时远端跟动四分之一，间距等量拉伸，昵称跟随近端且折返无残留', async t => {
    const { state, ctx, events, advance, frames } = await setup(t, { ...previewProps, gap: -18 })
    ctx.tip.value = node()
    const move = x => state.touchMove(touch(x, 146))
    const positions = () => ctx.nodes.value.map(shiftX)
    state.touchStart(touch(144, 146))
    await flush()
    advance(200)
    const center = positions()
    for (const side of [1, -1]) {
        const end = 144 + side * 90
        move(end)
        const base = positions()
        const tip = shiftX(ctx.tip.value)
        const index = side > 0 ? 6 : 0
        move(end + side * 20)
        const first = (positions()[index] - base[index]) * side
        move(end + side * 40)
        const offsets = positions().map((x, i) => (x - base[i]) * side)
        const pull = offsets[index]
        assert.ok(pull > first && first > 0 && pull < 2 * first)
        const far = offsets[6 - index]
        close(far, pull / 4)
        offsets.forEach((x, i) => close(x, far + (pull - far) * (side > 0 ? i : 6 - i) / 6))
        close(shiftX(ctx.tip.value) - tip, side * pull)
        assert.equal(ctx.focused.value.key, index)
        assert.match(ctx.nodes.value[index].styles.transform, /scale\(1\.34/)
        move(end + side * 10000)
        assert.ok(Math.abs(positions()[index]) <= ctx.layout.value.stretchLimit)
        move(end)
        assert.deepEqual(positions(), base)
        move(144)
        assert.deepEqual(positions(), center)
    }
    state.touchEnd(touch(144, 146), false)
    advance(500)
    assert.deepEqual(events.map(([, event]) => event?.key ?? null), [3, 6, 3, 0, 3, null])
    assert.equal(frames.size, 0)
})

test('AvatarGroup 按住外半侧不跳位，松手后在同一端重抓、取消和离页均可归位', async t => {
    const { state, ctx, events, advance, frames, hide } = await setup(t, { ...previewProps, gap: -18 })
    const last = ctx.nodes.value[6]
    const down = async () => { state.touchStart(touch(249, 146)); await flush() }
    await down()
    advance(200)
    state.touchMove(touch(253, 146))
    close(shiftX(last), 0)
    state.touchMove(touch(289, 146))
    const pulled = shiftX(last)
    assert.ok(pulled > 5)
    state.touchEnd(touch(289, 146), false)
    advance(90)
    const returning = shiftX(last)
    assert.ok(returning > 0 && returning < pulled)
    await down()
    close(shiftX(last), returning)
    advance(30)
    assert.ok(shiftX(last) >= 0 && shiftX(last) < returning)
    state.touchMove(touch(289, 146))
    advance(210)
    close(shiftX(last), pulled)
    state.touchEnd(touch(289, 146), true)
    advance(480)
    close(shiftX(last), 0)
    await down()
    advance(200)
    state.touchMove(touch(305, 146))
    hide()
    close(shiftX(last), 0)
    assert.ok(events.every(([name]) => name === 'focus-change'))
    assert.deepEqual(events.map(([, member]) => member?.key ?? null), [6, null, 6, null, 6, null])
    assert.equal(frames.size, 0)
})

test('AvatarGroup 同一端在回弹末段重新按下不会带出上一轮拉伸', async t => {
    const { state, ctx, advance } = await setup(t, { ...previewProps, gap: -18 })
    const first = ctx.nodes.value[0]
    state.touchStart(touch(53, 146))
    await flush()
    advance(200)
    state.touchMove(touch(-47, 146))
    state.touchEnd(touch(-47, 146), false)
    advance(210)
    const remaining = Math.abs(shiftX(first))
    state.touchStart(touch(53, 146))
    await flush()
    for (let i = 0; i < 10; i++) {
        advance(16)
        assert.ok(Math.abs(shiftX(first)) <= remaining + .001)
    }
})

test('AvatarGroup 按住中间成员向两端滑动，离开与回抓无误点或残留帧', async t => {
    const { state, ctx, events, advance, frames } = await setup(t, { ...previewProps })
    ctx.tip.value = node()
    state.touchStart(touch(144, 146))
    await flush()
    assert.equal(ctx.focused.value.key, 3)
    advance(210)
    assert.match(ctx.nodes.value[3].styles.transform, /scale\(1\.34/)
    const move = touch(400, 148)
    state.touchMove(move)
    assert.equal(move.prevented, true)
    state.touchMove(touch(408, 148))
    state.touchEnd(touch(408, 148), false)
    state.click(ctx.rows.value[6])
    advance(80)
    state.touchStart(touch(144, 146))
    await flush()
    advance(220)
    assert.match(ctx.nodes.value[3].styles.transform, /scale\(1\.34/)
    state.touchEnd(touch(144, 146), true)
    advance(1400)
    assert.equal(ctx.focused.value, null)
    assert.equal(ctx.tipMember.value, null)
    assert.deepEqual(events.map(([, event]) => event?.key ?? null), [3, 6, null, 3, null])
    assert.equal(frames.size, 0)
})

test('AvatarGroup 重叠区按下、点按、名片和计数按钮命中同一节点，外层量测可兜底', async t => {
    for (const marked of [false, true]) for (const detail of [false, true]) {
        const { state, ctx, events, box, panel } = await setup(t,
            { ...previewProps, max: 4, expandable: true }, detail ? { detail: () => null } : {})
        const cell = ctx.rows.value[1]
        const point = touch(box.left + cell.x + 2, box.top + cell.y + 24)
        if (marked) state.markCell(cell)
        state.touchStart(point)
        await flush()
        if (!detail) assert.equal(ctx.focused.value.key, 1)
        state.touchEnd(point, false)
        state.click(cell)
        if (detail) assert.equal(panel.active.value.key, 1)
        assert.deepEqual(events.filter(([e]) => e === 'click-item').map(([, m]) => m.key), [1])
    }
    const { state, ctx, box, events } = await setup(t, { ...previewProps, max: 4, expandable: true, stackOrder: 'left' })
    const button = ctx.rows.value.at(-1)
    const point = touch(box.left + button.x + 2, box.top + button.y + 24)
    state.markCell(button)
    state.touchStart(point)
    state.touchEnd(point, false)
    await flush()
    state.click(button)
    assert.deepEqual(events.map(([name]) => name), ['click-overflow', 'update:expanded'])
})

test('AvatarGroup Web 触摸直接打开名片时阻止穿透到遮罩，原生点击路径仍接收点击', async t => {
    for (const focusOnPress of [true, false]) {
        const { state, ctx, box, panel, events } = await setup(t, {
            ...previewProps, focusOnPress, max: 4
        }, { detail: () => null }, web)
        const cell = ctx.rows.value[1]
        const point = touch(box.left + cell.x + 2, box.top + cell.y + 24)
        state.markCell(cell)
        state.touchStart(point)
        await flush()
        state.touchEnd(point, false)
        assert.equal(!!point.prevented, focusOnPress)
        if (!point.prevented) state.click(cell)
        assert.equal(panel.active.value.key, 1)
        assert.deepEqual(events.map(([e]) => e), ['click-item'])
    }
})

test('AvatarGroup 优先使用实际命中的节点，从其中心连续滑到相邻头像，不提交拖动点击', async t => {
    const { state, ctx, box, events } = await setup(t, { ...previewProps })
    const cell = ctx.rows.value[1]
    const x = box.left + cell.x + 2, y = box.top + cell.y + 24
    state.markCell(ctx.rows.value[0])
    state.touchStart(touch(x, y))
    await flush()
    assert.equal(ctx.focused.value.key, 0)
    state.touchMove(touch(x + 6, y))
    assert.equal(ctx.focused.value.key, 0)
    state.touchMove(touch(x + 22, y))
    assert.equal(ctx.focused.value.key, 1)
    state.touchEnd(touch(x + 22, y), false)
    state.click(cell)
    assert.deepEqual(events.map(([, m]) => m?.key ?? null), [0, 1, null])
})

test('AvatarGroup 轻点只触发一次，竖滚让位，取消或第二触点不提交点击', async t => {
    const { state, events } = await setup(t, { ...previewProps })
    state.touchStart(touch(144, 146))
    await flush()
    state.touchEnd(touch(144, 146, 9), false)
    state.touchEnd(touch(144, 146), false)
    state.click(state.memberRows.value[3])
    state.touchStart(touch(144, 146))
    await flush()
    const vertical = touch(146, 194)
    state.touchMove(vertical)
    assert.ok(!vertical.prevented)
    state.touchEnd(vertical, false)
    state.click(state.memberRows.value[3])
    assert.deepEqual(events.filter(([e]) => e === 'click-item').map(([, m]) => m.key), [3])
    assert.deepEqual(events.filter(([e]) => e === 'focus-change').map(([, m]) => m?.key ?? null), [3, null, 3, null])
})

test('AvatarGroup 离页后忽略迟到量测，键盘预览与卸载收尾互不干扰', async t => {
    const { state, ctx, hide, show, events, frames, unmount } = await setup(t, { ...previewProps }, {}, web)
    let finish
    ctx.viewport.value.getBoundingClientRectAsync = () => new Promise(resolve => { finish = resolve })
    state.touchStart(touch(144, 146))
    hide()
    finish({ left: 12, top: 100, width: 264, height: 132 })
    await flush()
    assert.equal(events.length, 0)
    show()
    for (const key of ['End', 'ArrowLeft', 'Home', 'Escape']) state.keydown({ key, preventDefault() {} })
    assert.deepEqual(events.map(([, m]) => m?.key ?? null), [6, 5, 0, null])
    unmount()
    assert.equal(frames.size, 0)
})

test('AvatarGroup 退出中重新加入同一 key 复用运动起点，旧回调不清理新节点', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance, frames } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const full = layout(5), part = layout(4)
    ctx.nodes.value = full.cells.map(c => node(ctx.nodeId(c))).reverse()
    const last = ctx.nodes.value[0]
    motion.settle(full)
    motion.transitionTo(part, full)
    await nextTick()
    advance(100)
    const opacity = Number(last.styles.opacity)
    assert.ok(opacity < 1 && opacity > 0)
    const position = shiftX(last)
    assert.ok(position > 0)
    motion.transitionTo(full, part)
    close(Number(last.styles.opacity), opacity)
    close(ctx.origins.value.get(full.cells[4].id).x, full.cells[4].x + position)
    close(ctx.origins.value.get(full.cells[4].id).opacity, opacity)
    await nextTick()
    close(shiftX(last), position)
    close(Number(last.styles.opacity), opacity)
    advance(400)
    assert.deepEqual(ctx.rows.value.map(cell => cell.id), full.cells.map(cell => cell.id))
    assert.equal(Number(last.styles.opacity), 1)
    assert.equal(ctx.origins.value, null)
    motion.dispose()
    assert.equal(frames.size, 0)
})

test('AvatarGroup 缩放窗口时接回正在退出的成员，不保留透明度和偏移', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance, frames } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const full = layout(5), part = layout(4)
    ctx.nodes.value = full.cells.map(c => node(ctx.nodeId(c)))
    motion.settle(full)
    motion.transitionTo(part, full)
    await nextTick()
    advance(120)
    motion.transitionTo(layout(5, { width: 319 }), part)
    const styles = ctx.nodes.value.at(-1).styles
    assert.equal(Number(styles.opacity), 1)
    assert.match(styles.transform, /scale\(1, 1\)/)
    assert.equal(frames.size, 0)
    motion.dispose()
})

test('AvatarGroup 装饰圈位于滚动内容的绘制区内，收展均不增加占位或改变命中原点', async t => {
    for (const expanded of [true, false]) {
        const { state, ctx } = await setup(t, {
            ...previewProps, max: 4, gap: 8, expandable: true, expanded
        }, { item() {} })
        const l = ctx.layout.value
        const track = state.trackStyle.value, clip = state.clipStyle.value
        const cell = state.cellStyles.value[1]
        const y = parseFloat(cell.top)
        assert.ok(y + l.diameter + 3 <= parseFloat(track.height))
        close(parseFloat(clip.top) + parseFloat(track.top ?? 0) + y, l.cells[1].y)
        close(parseFloat(state.viewportStyle.value.height), l.height)
        close(parseFloat(clip.left) + parseFloat(track.left), 0)
        close(parseFloat(state.buttonStyle.value.top), l.cells.at(-1).y)
    }
})

test('AvatarGroup 同实例增删 item 和 tip 插槽，更新绘制留白和活动气泡的宽度及横坐标', async t => {
    const slots = {}
    const { state, ctx, props, advance } = await setup(t, {
        items: people.slice(0, 5).map(item => ({ ...item, label: '林' })), size: 48, previewTrigger: 'click'
    }, slots, web)
    ctx.tip.value = node()
    state.click(ctx.rows.value[2])
    await flush()
    advance(200)
    for (const custom of [false, true, false]) {
        if (custom) { slots.item = () => null; slots.tip = () => null }
        else { delete slots.item; delete slots.tip }
        props.rootClass = custom ? 'custom' : ''
        await flush()
        assert.equal(Boolean(state.slots.item), custom)
        assert.equal(Boolean(state.slots.tip), custom)
        assert.equal(state.viewportStyle.value.height, '70px')
        assert.equal(state.trackStyle.value.height, custom ? '86px' : '70px')
        assert.equal(state.clipStyle.value.top, custom ? '-8px' : '0px')
        close(parseFloat(state.cellStyles.value[2].top) + parseFloat(state.clipStyle.value.top), 22)
        assert.equal(state.tipStyle.value.width, custom ? '112px' : '31px')
        close(shiftX(ctx.tip.value) + ctx.tipWidth.value / 2, 132)
        assert.equal(ctx.focused.value.key, 2)
    }
})

test('AvatarGroup 的 item、tip、overflow 插槽读取原始成员、焦点、尺寸和真实计数', async t => {
    const { descriptor } = parse(preprocess(groupFile, web))
    const slots = {
        item: ({ item, index, size, focused }) => h('span', 'member-' + [item.key, index, size, focused].join('-')),
        tip: ({ index, label }) => h('span', 'tip-' + index + '-' + label),
        overflow: ({ count, total, size }) => h('span', 'more-' + [count, total, size].join('-'))
    }
    const { state, props } = await setup(t, { ...previewProps, max: 4, expandable: true }, slots, web)
    state.keydown({ key: 'End', preventDefault() {} })
    await nextTick()
    const draw = groupView(descriptor, state)
    const { html: output } = await draw()
    assert.match(output, /member-0-0-48-false/)
    assert.match(output, /member-2-2-48-true/)
    assert.match(output, /tip-2-昵称2/)
    assert.match(output, /more-4-7-48/)
    assert.doesNotMatch(output, /member-3-/)
    props.expanded = true
    await flush()
    const { html: open } = await draw()
    assert.doesNotMatch(open, /more-/)
    assert.match(open, /chevron-left/)
    props.expanded = false
    await flush()
    assert.match((await draw()).html, /more-4-7-48/)
})

test('AvatarGroup 队尾从右向左淡入、反向淡出，在新节点挂载前和离场结束后都不露出终态', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const part = layout(4), full = layout(5)
    ctx.nodes.value = full.cells.map(c => node(ctx.nodeId(c)))
    const last = ctx.nodes.value.at(-1)
    motion.settle(part)
    motion.transitionTo(full, part)
    const start = ctx.origins.value.get(full.cells.at(-1).id)
    assert.equal(start.opacity, 0)
    assert.ok(start.x > full.cells.at(-1).x)
    await nextTick()
    const offset = shiftX(last)
    assert.ok(offset > 0)
    advance(85)
    assert.ok(shiftX(last) > 0 && shiftX(last) < offset)
    assert.ok(Number(last.styles.opacity) > 0 && Number(last.styles.opacity) < 1)
    advance(300)
    close(shiftX(last), 0)
    motion.transitionTo(part, full)
    await nextTick()
    advance(85)
    assert.ok(shiftX(last) > 0 && shiftX(last) < offset)
    assert.ok(Number(last.styles.opacity) > 0 && Number(last.styles.opacity) < 1)
    advance(300)
    close(shiftX(last), offset)
    close(Number(last.styles.opacity), 0)
    assert.deepEqual(ctx.rows.value, part.cells)
    motion.dispose()
})

test('Android AvatarGroup 按住成员即隐藏计数，折返、取消和回位中重按不闪回，计数仍能展开', async t => {
    const android = new Set(['APP', 'APP-ANDROID'])
    for (const slots of [{}, { overflow: () => h('text', '+1') }]) {
        const { ctx, state, advance, box, events } = await setup(t, {
            ...previewProps, max: 5, expandable: true
        }, slots, android)
        const first = ctx.rows.value[0], more = ctx.rows.value.at(-1)
        const opacity = () => Number(ctx.control.value.styles.opacity)
        const point = cell => touch(box.left + cell.x + 24, box.top + cell.y + 24)
        const start = async cell => {
            state.markCell(cell)
            state.touchStart(point(cell))
            await flush()
        }
        await start(first)
        close(opacity(), 0)
        advance(32)
        state.touchMove(point(more))
        state.touchMove(point(first))
        close(opacity(), 0)
        advance(160)
        state.touchEnd(point(first), false)
        advance(32)
        assert.ok(opacity() > 0 && opacity() < 1)
        await start(first)
        close(opacity(), 0)
        state.touchEnd(point(first), true)
        advance(1000)
        close(opacity(), 1)
        await start(more)
        close(opacity(), 1)
        state.touchEnd(point(more), false)
        assert.deepEqual(events.filter(([name]) => name === 'update:expanded'), [['update:expanded', true]])
    }
})

test('AvatarGroup 滑过最后一名时计数头像原地淡出，释放后恢复，点计数项仍能展开', async t => {
    const { ctx, state, advance, events } = await setup(t, { ...previewProps, max: 4, expandable: true })
    ctx.tip.value = node()
    const button = ctx.control.value
    const c = ctx.rows.value[2]
    const x = c.x + 36, y = c.y + 124
    state.touchStart(touch(x, y))
    await flush()
    advance(75)
    assert.ok(Number(button.styles.opacity) > 0 && Number(button.styles.opacity) < 1)
    state.touchMove(touch(x + 80, y))
    advance(160)
    assert.equal(ctx.focused.value.key, 2)
    assert.ok(shiftX(ctx.nodes.value[2]) > 0)
    close(Number(button.styles.opacity), 0)
    assert.equal(button.styles.transform, undefined)
    assert.equal(state.counterHidden.value, true)
    state.touchEnd(touch(x + 80, y), false)
    advance(1200)
    close(Number(button.styles.opacity), 1)
    assert.equal(state.counterHidden.value, false)
    const more = ctx.rows.value.at(-1)
    state.touchStart(touch(more.x + 36, y))
    await flush()
    state.touchEnd(touch(more.x + 36, y), false)
    assert.deepEqual(events.map(e => e[0]), ['focus-change', 'focus-change', 'click-overflow', 'update:expanded'])
})

test('AvatarGroup 折叠时显式 click 且无详情，点按才切换昵称，横拖后松手不保留', async t => {
    const { state, ctx, events, box } = await setup(t, {
        items: people.slice(0, 5), size: 'small', previewTrigger: 'click', expandable: true, max: 4
    })
    const point = i => touch(box.left + ctx.rows.value[i].x + 24, box.top + ctx.rows.value[i].y + 24)
    for (const [i, prior, next] of [[0, null, 0], [1, 0, 1], [1, 1, null]]) {
        state.markCell(ctx.rows.value[i])
        state.touchStart(point(i))
        await flush()
        assert.equal(ctx.focused.value?.key ?? null, prior)
        state.touchEnd(point(i), false)
        state.click(ctx.rows.value[i])
        assert.equal(ctx.focused.value?.key ?? null, next)
    }
    assert.equal(state.counterHidden.value, false)
    state.touchStart(point(0))
    await flush()
    state.touchMove(point(2))
    state.touchEnd(point(2), false)
    assert.equal(ctx.focused.value, null)
    assert.deepEqual(events.filter(([e]) => e === 'click-item').map(([, m]) => m.key), [0, 1, 1])
})

test('AvatarGroup 点击模式无详情时，点按和按键切换昵称，不超时，滚动和离页结束预览', async t => {
    const { state, ctx, events, advance, hide } = await setup(t, {
        ...previewProps, items: people.slice(0, 12), max: 4, expanded: true, expandable: true, previewTrigger: 'click'
    }, {}, web)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    ctx.tip.value = node()
    const l = ctx.layout.value
    assert.ok(l.expandedFocus && !l.focus)
    state.onScroll({ detail: { scrollLeft: l.pitch * 4 } })
    state.click(l.cells[5])
    advance(170)
    assert.equal(ctx.tipMember.value.key, 5)
    assert.match(ctx.nodes.value[5].styles.transform, /scale\(1\.34/)
    close(shiftX(ctx.tip.value) + ctx.tipWidth.value / 2, l.cells[5].x - 4 * l.pitch + shiftX(ctx.nodes.value[5]) + l.diameter / 2)
    state.onScroll({ detail: { scrollLeft: l.track - l.port } })
    assert.equal(ctx.focused.value, null)
    state.cellKeydown({ key: 'Enter', stopPropagation() {}, preventDefault() {} }, l.cells[11])
    advance(170)
    assert.equal(ctx.focused.value.key, 11)
    assert.ok(shiftX(ctx.tip.value) + ctx.tipWidth.value <= l.port + .01)
    assert.ok(shiftX(ctx.tip.value) > l.port / 2)
    t.mock.timers.tick(700)
    state.click(l.cells[10])
    t.mock.timers.tick(300)
    assert.equal(ctx.focused.value.key, 10)
    t.mock.timers.tick(1600)
    assert.equal(ctx.focused.value.key, 10)
    state.click(l.cells[10])
    assert.equal(ctx.focused.value, null)
    advance(1200)
    assert.equal(ctx.tipMember.value, null)
    state.click(l.cells[9])
    hide()
    t.mock.timers.tick(1200)
    assert.equal(ctx.tipMember.value, null)
    assert.deepEqual(events.filter(e => e[0] === 'click-item').map(e => e[1].key), [5, 11, 10, 10, 9])
    assert.deepEqual(events.filter(e => e[0] === 'focus-change').map(e => e[1]?.key ?? null), [5, null, 11, 10, null, 9, null])
})

test('AvatarGroup 详情跟随稳定 key，换序保留，关闭、删除或折叠隐藏后清空，再加入不自动打开', async t => {
    const { descriptor } = parse(preprocess(groupFile, web))
    let dismiss
    const slots = {
        item: ({ item, selected }) => h('span', 'selected-' + item.key + '-' + selected),
        detail: ({ item, index, close }) => {
            dismiss = close
            return h('span', 'detail-' + item.key + '-' + index + '-' + item.label)
        }
    }
    const { state, ctx, props, advance, events } = await setup(t, { items: people.slice(0, 5), size: 'small' }, slots, web)
    const view = groupView(descriptor, state)
    const draw = async () => (await view()).html
    assert.doesNotMatch(await draw(), /detail-/)
    state.click(ctx.rows.value[2])
    assert.match(await draw(), /selected-2-true/)
    assert.match(await draw(), /detail-2-2-昵称2/)
    dismiss()
    await nextTick()
    assert.doesNotMatch(await draw(), /detail-/)
    state.click(ctx.rows.value[2])
    props.items = [people[0], { ...people[2], label: '新昵称' }, people[1], people[3], people[4]]
    await flush()
    assert.match(await draw(), /detail-2-1-新昵称/)
    advance(90)
    props.items = props.items.filter(item => item.key !== 2)
    await flush()
    assert.doesNotMatch(await draw(), /detail-|selected-2-true/)
    assert.ok(ctx.rows.value.find(c => c.id === 'n:2'))
    state.click(ctx.rows.value.find(c => c.id === 'n:2'))
    assert.equal(events.length, 2)
    props.items = people.slice(0, 5)
    await flush()
    advance(400)
    assert.doesNotMatch(await draw(), /detail-/)
    state.click(ctx.rows.value[3])
    assert.match(await draw(), /detail-3-3-/)
    props.max = 3
    await flush()
    assert.equal(state.detailId.value, null)
})

test('AvatarGroup 移除最后一人时保留高度到淡出完成，从空列表加入也有起点', async () => {
    const ctx = createAvatarGroupContext({})
    const { clock, advance } = frameClock()
    const motion = createAvatarGroupMotion(ctx, () => createMotionEngine({ driver: 'script' }, undefined, clock))
    const one = layout(1), empty = layout(0)
    const member = node(ctx.nodeId(one.cells[0]))
    ctx.nodes.value = [member]
    motion.settle(one)
    motion.transitionTo(empty, one)
    await nextTick()
    advance(110)
    assert.equal(ctx.height.value, one.height)
    assert.ok(Number(member.styles.opacity) > 0 && Number(member.styles.opacity) < 1)
    advance(400)
    assert.equal(ctx.height.value, 0)
    assert.equal(ctx.rows.value.length, 0)
    motion.transitionTo(one, empty)
    assert.equal(ctx.origins.value.get(one.cells[0].id).opacity, 0)
    await nextTick()
    advance(350)
    close(Number(member.styles.opacity), 1)
    close(shiftX(member), 0)
    motion.dispose()
})

test('AvatarGroup 名片打开后直接改数组，头像从选中帧退场，名片保留原成员到关闭结束', async t => {
    const { ctx, state, advance, props, panel } = await setup(t, {
        ...previewProps, items: people.slice(0, 12), expanded: true, expandable: true, max: 4
    }, { detail: () => null })
    ctx.tip.value = node()
    const selected = ctx.rows.value[1]
    const neighbor = ctx.rows.value[2]
    const target = ctx.nodes.value[1]
    state.click(selected)
    advance(170)
    panel.delaysClose = true
    assert.equal(state.detailMember.value.key, selected.member.key)
    assert.equal(ctx.tipMember.value, null)
    assert.match(target.styles.transform, /scale\(1\.34/)
    const neighborX = shiftX(ctx.nodes.value[2])
    assert.ok(neighborX > 0)
    props.items = props.items.filter(p => p.key !== selected.member.key)
    await flush()
    const pose = ctx.origins.value.get(selected.id)
    close(pose.y, selected.y - 48 * .28)
    close(pose.scale, 1.34)
    close(ctx.origins.value.get(neighbor.id).x, neighbor.x + neighborX)
    assert.equal(state.detailMember.value, null)
    assert.equal(state.detailContent.value.key, selected.member.key)
    assert.match(target.styles.transform, /scale\(1\.34/)
    advance(100)
    assert.ok(Number(target.styles.opacity) > 0 && Number(target.styles.opacity) < 1)
    advance(300)
    panel.active.onClosed()
    await nextTick()
    assert.equal(state.detailContent.value, null)
    assert.equal(ctx.rows.value.some(c => c.id === selected.id), false)
})

test('AvatarGroup Vapor 卸载期间旧插槽可读取自己的成员，旧关闭函数不影响刚打开的名片', async t => {
    const { state, ctx, panel, advance, props } = await setup(t, {
        ...previewProps, max: 4, expanded: true, expandable: true, previewTrigger: 'click'
    }, { tip: () => null, detail: () => null })
    const getters = row => ({ item: () => row.item, index: () => row.index, close: () => row.close })
    for (let i = 1; i <= 3; i++) {
        state.click(ctx.rows.value[i])
        const previous = getters(state.detailRows.value[0])
        advance(170)
        previous.close()()
        await nextTick()
        assert.deepEqual(state.detailRows.value, [])
        assert.equal(previous.item().key, i)
        assert.equal(previous.index(), i)
        state.click(ctx.rows.value[i + 1])
        previous.close()()
        assert.equal(panel.active.value.key, i + 1)
        state.detailRows.value[0].close()
        await nextTick()
    }
    props.previewTrigger = 'press'
    await flush()
    state.markCell(ctx.rows.value[1])
    state.touchStart(touch(102, 146))
    const tip = getters(state.tipRows.value[0])
    state.touchEnd(touch(102, 146), false)
    advance(1000)
    assert.deepEqual(state.tipRows.value, [])
    assert.equal(tip.item().key, 1)
})

test('AvatarGroup 长队回落中收拢不再扫描整组，反序节点也按队尾的当前姿态交接', async t => {
    for (const reverse of [false, true]) {
        const { state, ctx, advance, props, frames } = await setup(t, {
            items: Array.from({ length: 100 }, (_, key) => ({ key, text: String(key) })),
            expanded: true, expandable: true, max: 5, size: 48, previewTrigger: 'press'
        })
        ctx.arrow.value = node()
        const last = ctx.nodes.value.at(-1)
        const selected = ctx.rows.value.at(-2)
        const { track, port } = ctx.layout.value
        state.onScroll({ detail: { scrollLeft: track - port } })
        if (reverse) ctx.nodes.value.reverse()
        const point = touch(196, 145)
        state.markCell(selected)
        state.touchStart(point)
        advance(180)
        state.touchEnd(point, false)
        advance(32)
        const scale = scaleX(last)
        assert.ok(scale > 1 && scale < 1.34)
        let reads = 0
        for (const element of ctx.nodes.value) {
            const get = element.getAttribute
            element.getAttribute = name => { reads++; return get(name) }
        }
        props.expanded = false
        // 下一轮 DOM 挂载前只读取刚才绑定的 Motion 值，不能按旧名单查找节点。
        await nextTick()
        assert.equal(reads, 0)
        close(ctx.origins.value.get(selected.id).scale, scale)
        close(ctx.origins.value.get('n:0').scale, 1)
        await flush()
        close(scaleX(last), scale)
        advance(500)
        assert.equal(ctx.rows.value.length, 5)
        assert.equal(frames.size, 0)
    }
})

test('AvatarGroup 点按后直接收拢再反向，成员从抬起位置连续回落', async t => {
    const { state, ctx, advance, props } = await setup(t, {
        ...previewProps, items: people.slice(0, 12), expanded: true, expandable: true, max: 4, previewTrigger: 'click'
    })
    ctx.tip.value = node()
    ctx.arrow.value = node()
    const selected = ctx.rows.value[1]
    const target = ctx.nodes.value[1]
    state.click(selected)
    advance(180)
    props.expanded = false
    await flush()
    close(ctx.origins.value.get(selected.id).scale, 1.34)
    advance(65)
    const scale = () => Number(target.styles.transform.match(/scale\(([^,]+)/)[1])
    const midway = scale()
    assert.ok(midway > 1 && midway < 1.34)
    props.expanded = true
    await flush()
    close(scale(), midway)
    advance(500)
    close(scale(), 1)
    close(shiftX(target), 0)
})

for (const size of [48, undefined]) test('AvatarGroup ' + (size ? '固定' : '自动') + '尺寸展开中改 max 并收回，按可见帧接续按钮和成员，仍能立即反向', async t => {
    const { ctx, props, advance, frames } = await setup(t, {
        items: people.slice(0, 12), size, expandable: true, expanded: true, max: 5
    })
    ctx.arrow.value = node()
    props.expanded = false
    await flush()
    advance(500)
    props.expanded = true
    await flush()
    advance(235)
    assert.ok(ctx.folding.value)
    const positions = () => ctx.rows.value.map(cell => {
        const el = cell.member ? ctx.nodes.value.find(n => n.getAttribute('id') === ctx.nodeId(cell)) : ctx.control.value
        const d = ctx.layout.value.diameter
        return [cell.id, cell.x + shiftX(el) + d / 2, d * scaleX(el), Number(el.styles.opacity ?? 1)]
    })
    const arrow = () => Number(ctx.arrow.value.styles.opacity ?? ctx.arrowOpacity.value)
    const check = (before, opacityBefore) => {
        const after = positions()
        for (const [id, center, diameter, opacity] of before) {
            const target = after.find(row => row[0] === id)
            assert.ok(target)
            close(target[1], center)
            close(target[2], diameter)
            close(target[3], opacity)
        }
        assert.ok(ctx.folding.value)
        close(arrow(), opacityBefore)
    }
    const current = positions()
    const partial = arrow()
    assert.ok(partial > 0 && partial < 1)
    props.max = 2
    props.expanded = false
    await flush()
    check(current, partial)
    advance(50)
    const returning = positions()
    const fading = arrow()
    assert.ok(fading < partial)
    props.expanded = true
    await flush()
    check(returning, fading)
    advance(500)
    close(arrow(), 1)
    assert.deepEqual(ctx.rows.value, ctx.layout.value.cells)
    assert.equal(frames.size, 0)
})

test('AvatarGroup 展开按住立即预览，横滑时淡出并继续滚动，抬手不误开操作面板', async t => {
    const { state, ctx, advance, events, panel } = await setup(t, {
        items: people.slice(0, 12), size: 'small', max: 4, expanded: true, expandable: true, previewTrigger: 'press'
    }, { detail: () => null })
    ctx.tip.value = node()
    const cell = ctx.rows.value[1]
    assert.equal(ctx.canDetail.value, false)
    state.markCell(cell)
    state.touchStart(touch(95, 180))
    assert.equal(ctx.focused.value.key, 1)
    advance(160)
    assert.match(ctx.nodes.value[1].styles.transform, /scale\(1\.34/)
    state.touchMove(touch(93, 180))
    assert.equal(ctx.focused.value.key, 1)
    state.touchMove(touch(55, 180))
    assert.equal(ctx.focused.value, null)
    close(ctx.scrollLeft, 0)
    state.onScroll({ detail: { scrollLeft: 40 } })
    close(ctx.scrollLeft, 40)
    advance(65)
    assert.ok(Number(ctx.tip.value.styles.opacity) > 0 && Number(ctx.tip.value.styles.opacity) < 1)
    state.touchEnd(touch(55, 180), false)
    state.click(cell)
    assert.equal(panel.active, null)
    assert.deepEqual(events.map(([name, m]) => [name, m?.key]), [['focus-change', 1], ['focus-change', undefined]])
    advance(1100)
    assert.equal(ctx.tipMember.value, null)
    state.markCell(ctx.rows.value[2])
    state.touchStart(touch(104, 180))
    assert.equal(ctx.focused.value.key, 2)
    state.touchEnd(touch(104, 180), false)
    state.click(ctx.rows.value[2])
    assert.equal(ctx.focused.value, null)
    assert.equal(panel.active, null)
    assert.equal(events.filter(e => e[0] === 'click-item').length, 1)
})

test('AvatarGroup 按压的异步命中使用滚动量，迟到的量测、取消和纵滑不能重新显示昵称', async t => {
    const { state, ctx, box } = await setup(t, { ...previewProps, expandable: true, expanded: true, max: 4 }, {}, web)
    const l = ctx.layout.value
    const center = l.cells[1].x + box.left + l.diameter / 2
    const y = l.cells[1].y + box.top + l.diameter / 2
    state.onScroll({ detail: { scrollLeft: l.pitch * 2 } })
    state.touchStart(touch(center, y))
    await flush()
    assert.equal(ctx.focused.value.key, 3)
    const vertical = touch(center + 1, y - 20)
    state.touchMove(vertical)
    assert.ok(!vertical.prevented)
    assert.equal(ctx.focused.value, null)
    for (const cancel of [true, false]) {
        state.touchStart(touch(center, y))
        state.touchEnd(touch(center, y), cancel)
        await flush()
        assert.equal(ctx.focused.value, null)
    }
})

test('AvatarGroup 点击名片与按压预览的整组入场、停留和回弹逐帧一致', async t => {
    const props = { items: people.slice(0, 12), size: 'small', gap: -6, max: 5, expanded: true, expandable: true }
    const press = await setup(t, { ...props, previewTrigger: 'press' }, { detail: () => null }, web)
    const click = await setup(t, { ...props, previewTrigger: 'click' }, { detail: () => null }, web)
    press.ctx.tip.value = node()
    const row = group => group.ctx.nodes.value.map(el => el.styles.transform)
    const compare = ms => {
        press.advance(ms)
        click.advance(ms)
        assert.deepEqual(row(click), row(press))
    }
    const l = press.ctx.layout.value
    for (const [index, scrollLeft] of [[0, 0], [3, 112], [2, 132], [11, l.track - l.port]]) {
        for (const group of [press, click]) group.state.onScroll({ detail: { scrollLeft } })
        press.state.markCell(press.ctx.rows.value[index])
        press.state.touchStart(touch(110, 180))
        click.state.click(click.ctx.rows.value[index])
        compare(60)
        compare(90)
        assert.match(row(click)[index], /scale\(1\.34/)
        assert.equal(click.ctx.tipMember.value, null)
        assert.equal(press.ctx.tipMember.value.key, index)
        assert.deepEqual(click.state.cellStyles.value, press.state.cellStyles.value)
        const rect = await click.panel.active.readRect()
        close(rect.left, click.box.left + l.cells[index].x - scrollLeft + shiftX(click.ctx.nodes.value[index]) - 48 * .17)
        close(rect.top, click.box.top + l.cells[index].y - 48 * .45)
        press.state.touchEnd(touch(110, 180), false)
        click.state.detailContent.value.close()
        compare(85)
        compare(1100)
        await nextTick()
    }
})

test('AvatarGroup 横滚组在回落中换人不复位，重复点按和按压不再遍历全部节点，静止后无帧任务', async t => {
    for (const previewTrigger of ['press', 'click']) {
        const { ctx, state, advance, frames } = await setup(t, {
            items: people, size: 'small', max: 5, expanded: true, expandable: true, previewTrigger
        }, { detail: () => null }, web)
        const nodes = ctx.nodes.value
        let reads = 0
        for (const el of nodes) {
            const get = el.getAttribute
            el.getAttribute = key => { reads++; return get(key) }
        }
        if (previewTrigger === 'press') ctx.tip.value = node()
        const start = i => {
            const cell = ctx.rows.value[i]
            if (previewTrigger === 'click') state.click(cell)
            else {
                state.markCell(cell)
                state.touchStart(touch(116, 143))
            }
        }
        const release = async () => {
            if (previewTrigger === 'click') state.detailContent.value.close()
            else state.touchEnd(touch(116, 143), false)
            await nextTick()
        }
        const pose = () => nodes.map(el => el.styles.transform)
        const base = state.cellStyles.value
        start(1)
        advance(160)
        close(scaleX(nodes[1]), 1.34)
        assert.equal(base[2], state.cellStyles.value[2])
        const firstReads = reads
        assert.ok(firstReads > 0 && firstReads < people.length)
        assert.equal(nodes.at(-1).styles.transform, undefined)
        await release()
        advance(48)
        assert.ok(scaleX(nodes[1]) > 1)
        const before = pose()
        start(2)
        assert.deepEqual(pose(), before)
        advance(60)
        assert.ok(scaleX(nodes[1]) > 1 && scaleX(nodes[2]) > 1)
        advance(120)
        close(scaleX(nodes[2]), 1.34)
        await release()
        advance(1100)
        assert.equal(frames.size, 0)
        assert.equal(ctx.focusAnimated.value, false)
        assert.equal(ctx.tipMember.value, null)
        state.onScroll({ detail: { scrollLeft: 12 } })
        start(1)
        advance(160)
        close(scaleX(nodes[1]), 1.34)
        assert.equal(reads, firstReads)
        await release()
        advance(1100)
        const l = ctx.layout.value
        state.onScroll({ detail: { scrollLeft: l.track - l.port } })
        start(people.length - 1)
        advance(160)
        close(scaleX(nodes.at(-1)), 1.34)
        close(scaleX(nodes[1]), 1)
        assert.ok(reads > firstReads && reads < people.length)
        await release()
        advance(1100)
        assert.equal(frames.size, 0)
    }
})

test('AvatarGroup 横滚时从焦点向两侧逐格衰减，边缘裁切不改变位移，松开后归位', async t => {
    const { ctx, state, box, advance } = await setup(t, {
        items: people.slice(0, 12), max: 5, size: 'small', gap: -6, expandable: true, expanded: true
    }, { detail: () => null }, web)
    box.width = 346
    await state.refresh()
    await flush()
    const l = ctx.layout.value
    const offsets = () => ctx.nodes.value.map(shiftX)
    const open = (i, scrollLeft) => {
        state.onScroll({ detail: { scrollLeft } })
        state.click(l.cells[i])
        advance(180)
        close(ctx.scrollLeft, scrollLeft)
        return offsets()
    }
    const dismiss = async () => {
        state.detailContent.value.close()
        advance(1000)
        offsets().forEach(x => close(x, 0))
        await nextTick()
    }
    const fromFirst = open(0, 0)
    for (let i = 1; i <= 5; i++) {
        assert.ok(fromFirst[i] > 0)
        if (i > 1) assert.ok(fromFirst[i] < fromFirst[i - 1])
    }
    assert.ok(fromFirst[11] < .001)
    await dismiss()
    for (const scrollLeft of [0, 13, 32]) {
        const fromThird = open(2, scrollLeft)
        close(fromThird[2], 0)
        for (const distance of [1, 2]) {
            close(fromThird[2 - distance], -fromFirst[distance])
            close(fromThird[2 + distance], fromFirst[distance])
        }
        assert.ok(-fromThird[0] > fromFirst[3])
        await dismiss()
    }
    const fromLast = open(11, l.track - l.port)
    for (let i = 1; i < 12; i++) close(fromLast[11 - i], -fromFirst[i])
    await dismiss()
})

test('AvatarGroup 展开时第二人、横滚后的第二人和队尾倒数第二人抬起后两侧等距，气泡对准头像', async t => {
    for (const width of [328, 346, 376]) {
        const { ctx, state, box, advance, panel } = await setup(t, {
            items: people.slice(0, 12), max: 5, size: 'small', gap: -6, expandable: true, expanded: true
        }, { detail: () => null }, web)
        box.width = width
        await state.refresh()
        await flush()
        const l = ctx.layout.value
        const center = i => l.cells[i].x - ctx.scrollLeft + shiftX(ctx.nodes.value[i]) + l.diameter / 2
        const radius = i => scaleX(ctx.nodes.value[i]) * l.diameter / 2
        const gap = i => center(i + 1) - radius(i + 1) - center(i) - radius(i)
        for (const [i, scrollLeft] of [[1, 0], [3, l.pitch * 2], [4, l.pitch * 3 + 5], [10, l.track - l.port]]) {
            state.onScroll({ detail: { scrollLeft } })
            state.click(l.cells[i])
            const rect = await panel.active.readRect()
            for (const ms of [45, 55, 70]) {
                advance(ms)
                close(gap(i - 1), gap(i))
                assert.ok(gap(i) > 0)
                close(shiftX(ctx.nodes.value[i]), 0)
                assert.ok(shiftX(ctx.nodes.value[i - 1]) < 0)
            }
            close(rect.left + rect.width / 2, box.left + center(i))
            close(radius(i) * 2, 48 * 1.34)
            state.detailContent.value.close()
            advance(70)
            close(gap(i - 1), gap(i))
            advance(900)
            close(shiftX(ctx.nodes.value[i]), 0)
            await nextTick()
        }
    }
})

test('AvatarGroup 堆叠点击时计数项原地淡出，关闭名片后回位', async t => {
    const { state, ctx, advance } = await setup(t, {
        items: people.slice(0, 12), size: 'small', max: 4, expandable: true
    }, { detail: () => null })
    const counter = ctx.control.value
    state.click(ctx.rows.value[2])
    advance(75)
    assert.equal(state.counterHidden.value, true)
    assert.ok(Number(counter.styles.opacity) > 0 && Number(counter.styles.opacity) < 1)
    advance(75)
    close(Number(counter.styles.opacity), 0)
    assert.equal(counter.styles.transform, undefined)
    assert.ok(shiftX(ctx.nodes.value[1]) < 0)
    state.detailContent.value.close()
    advance(1100)
    assert.equal(state.counterHidden.value, false)
    close(Number(counter.styles.opacity), 1)
    close(shiftX(ctx.nodes.value[1]), 0)
})

test('AvatarGroup 聚焦节点不完整时名片使用静态轮廓，节点恢复后下一次按放大轮廓定位', async t => {
    const { state, ctx, panel, box, sync, advance } = await setup(t,
        { items: people.slice(0, 5), size: 48 }, { detail() {} })
    ctx.nodes.value = ctx.nodes.value.slice(0, -1)
    const member = ctx.rows.value[1]
    state.click(member)
    advance(180)
    assert.equal(ctx.focusAnimated.value, false)
    assert.deepEqual(await panel.active.readRect(), {
        left: box.left + member.x, top: box.top + member.y, width: 48, height: 48
    })
    state.closeDetail()
    await nextTick()
    sync()
    state.click(member)
    advance(180)
    assert.ok(ctx.focusAnimated.value)
    const rect = await panel.active.readRect()
    close(rect.width, 48 * 1.34)
    close(rect.top, box.top + member.y - 48 * .45)
})

test('AvatarGroup 网格点击只联动同排成员，窄容器内名片锚点保持可见', async t => {
    const { ctx, state, advance, panel } = await setup(t, {
        items: people.slice(0, 6), mode: 'grid', columns: 3, size: 'small'
    }, { detail: () => null })
    state.click(ctx.rows.value[2])
    advance(160)
    assert.ok(shiftX(ctx.nodes.value[1]) < 0)
    assert.equal(ctx.nodes.value[3].styles.transform, undefined)
    assert.equal(ctx.nodes.value[4].styles.transform, undefined)
    close((await panel.active.readRect()).width, 48 * 1.34)
    const narrow = await setup(t, { items: people.slice(0, 1), size: 'small' }, { detail: () => null })
    narrow.ctx.width.value = 52
    await flush()
    narrow.state.click(narrow.ctx.rows.value[0])
    narrow.advance(160)
    const rect = await narrow.panel.active.readRect()
    close(rect.left, narrow.box.left)
    close(rect.width, 52)
    assert.ok(rect.top >= narrow.box.top)
})

test('AvatarGroup 点击模式滑动不选中，横滚后的头像与弹层共用目标轮廓，切换模式会关闭', async t => {
    const { state, ctx, events, advance, props, panel, box } = await setup(t, {
        items: people.slice(0, 12), size: 'small', max: 4, expanded: true, expandable: true, previewTrigger: 'click'
    }, { detail: () => null })
    const l = ctx.layout.value
    const cell = l.cells[3]
    state.markCell(l.cells[1])
    state.touchStart(touch(200, 152))
    assert.equal(ctx.focused.value, null)
    assert.equal(panel.active, null)
    state.touchMove(touch(200 - 2 * l.pitch, 152))
    state.onScroll({ detail: { scrollLeft: 2 * l.pitch } })
    state.touchEnd(touch(200 - 2 * l.pitch, 152), false)
    state.click(l.cells[1])
    assert.deepEqual(events, [])
    state.markCell(cell)
    state.touchStart(touch(97, 152))
    state.touchEnd(touch(97, 152), false)
    assert.equal(panel.active, null)
    state.click(cell)
    assert.equal(ctx.detailId.value, cell.id)
    assert.equal(ctx.tipMember.value, null)
    const anchor = await panel.active.readRect()
    advance(180)
    close(anchor.left + anchor.width / 2, box.left + l.cells[1].x + 24 + shiftX(ctx.nodes.value[3]))
    close(anchor.top + anchor.height / 2, box.top + cell.y + 24 - 48 * .28)
    close(anchor.width, 48 * 1.34)
    assert.match(ctx.nodes.value[3].styles.transform, /scale\(1\.34/)
    close(shiftX(ctx.nodes.value[2]), -shiftX(ctx.nodes.value[4]))
    assert.ok(shiftX(ctx.nodes.value[4]) > 0)
    assert.deepEqual(events.map(e => e[0]), ['click-item'])
    props.previewTrigger = 'press'
    await flush()
    assert.equal(panel.active, null)
    assert.equal(ctx.detailId.value, null)
    assert.equal(state.detailContent.value, null)
})

test('AvatarGroup 同一批成员更新资料，保持按压与昵称位置，释放时提交最新成员', async t => {
    for (const expanded of [false, true]) {
        const { state, ctx, props, events, box, advance } = await setup(t, {
            ...previewProps, max: 4, expandable: true, expanded
        })
        ctx.tip.value = node()
        const cell = ctx.rows.value[1]
        const point = touch(box.left + cell.x + 24, box.top + cell.y + 24)
        state.markCell(cell)
        state.touchStart(point)
        await flush()
        advance(200)
        const transform = ctx.nodes.value[1].styles.transform
        props.items = props.items.map(m => ({ ...m, label: '更新后的姓名' + m.key }))
        await flush()
        assert.equal(ctx.focused.value?.key, 1)
        assert.equal(ctx.tipMember.value.label, '更新后的姓名1')
        assert.equal(ctx.rows.value[1].member.label, '更新后的姓名1')
        assert.equal(ctx.nodes.value[1].styles.transform, transform)
        close(shiftX(ctx.tip.value) + ctx.tipWidth.value / 2, cell.x + 24)
        state.touchEnd(point, false)
        state.click(cell)
        assert.deepEqual(events.map(([e]) => e), ['focus-change', 'focus-change', 'click-item'])
        assert.equal(events.at(-1)[1].item.label, '更新后的姓名1')
    }
})

test('AvatarGroup 在重排和折叠中刷新同键资料，动画不断，结束后保留最新内容', async t => {
    const { state, ctx, props, advance } = await setup(t, {
        ...previewProps, max: 4, expandable: true, expanded: true
    })
    ctx.arrow.value = node()
    props.items = props.items.filter(m => m.key !== 1)
    await flush()
    advance(80)
    const leaving = ctx.nodes.value[1]
    const opacity = Number(leaving.styles.opacity)
    assert.ok(opacity > 0 && opacity < 1)
    props.items = props.items.map(m => ({ ...m, label: '资料' + m.key }))
    await flush()
    close(Number(leaving.styles.opacity), opacity)
    assert.equal(ctx.rows.value[1].member.label, '资料2')
    advance(230)
    assert.equal(ctx.rows.value.length, ctx.layout.value.cells.length)
    assert.equal(ctx.rows.value[1].member.label, '资料2')
    props.expanded = false
    await flush()
    advance(80)
    assert.ok(ctx.folding.value)
    props.items = props.items.map(m => ({ ...m, label: '成员' + m.key }))
    await flush()
    assert.ok(ctx.folding.value)
    advance(300)
    assert.equal(ctx.folding.value, false)
    assert.equal(state.memberRows.value[1].member.label, '成员2')
})

test('AvatarGroup 自动直径跨过人数阈值时按原中心和大小开始淡出，打断后接续当前帧', async t => {
    const { props, ctx, advance, frames } = await setup(t, {
        items: people.slice(0, 7), max: 5, expandable: true, expanded: true
    })
    const before = ctx.layout.value
    const keep = ctx.nodes.value[0], removed = ctx.nodes.value[1]
    props.items = props.items.filter(m => m.key !== 1)
    await flush()
    const mid = ctx.layout.value
    assert.equal(before.diameter, 39)
    assert.equal(mid.diameter, 34)
    assert.ok(ctx.origins.value)
    for (const cell of before.cells) {
        const pose = ctx.origins.value.get(cell.id)
        close(pose.scale * mid.diameter, before.diameter)
        close(pose.x + mid.diameter / 2, cell.x + before.diameter / 2)
        close(pose.y + mid.diameter / 2, cell.y + before.diameter / 2)
    }
    advance(90)
    const opacity = Number(removed.styles.opacity)
    assert.ok(opacity > 0 && opacity < 1)
    const d = scaleX(keep) * mid.diameter
    const x = mid.cells[0].x + mid.diameter / 2 + shiftX(keep)
    props.items = props.items.slice(0, 5)
    await flush()
    const after = ctx.layout.value
    assert.equal(after.diameter, 64)
    const start = ctx.origins.value.get(after.cells[0].id)
    close(start.x + after.diameter / 2, x)
    close(start.scale * after.diameter, d)
    close(ctx.origins.value.get('n:1').opacity, opacity)
    advance(100)
    assert.ok(Number(removed.styles.opacity) < opacity)
    advance(300)
    assert.deepEqual(ctx.rows.value, after.cells)
    assert.equal(frames.size, 0)
})

test('AvatarGroup 更新头像资料不重复抬起，上一轮插槽的异步关闭不能影响新面板', async t => {
    const { state, props, ctx, panel, advance } = await setup(t, {
        items: people.slice(0, 5), size: 'small'
    }, { detail: () => null })
    state.click(ctx.rows.value[1])
    advance(180)
    const dismiss = state.detailContent.value.close
    props.items = props.items.map(item => item.key === 1 ? { ...item, label: '新姓名' } : item)
    await flush()
    assert.equal(state.detailContent.value.item.label, '新姓名')
    assert.equal(ctx.origins.value, null)
    assert.match(ctx.nodes.value[1].styles.transform, /scale\(1\.34/)
    assert.ok(panel.refreshes > 0)
    dismiss()
    await nextTick()
    state.click(ctx.rows.value[2])
    dismiss()
    assert.equal(state.detailMember.value.key, 2)
    assert.equal(panel.active.value.key, 2)
})

test('AvatarGroup 无收拢按钮时原生横滚不拦截拖动，合成点击不会选中头像', async t => {
    const { state, ctx, panel } = await setup(t, {
        items: people.slice(0, 12), size: 'small', expanded: true
    }, { detail: () => null }, web)
    assert.equal(state.nativeScroll.value, true)
    state.touchStart(touch(160, 135))
    const move = touch(90, 135)
    state.touchMove(move)
    assert.ok(!move.prevented)
    state.touchEnd(move, false)
    state.click(ctx.rows.value[1])
    assert.equal(panel.active, null)
    state.touchStart(touch(90, 135))
    state.touchEnd(touch(90, 135), false)
    state.click(ctx.rows.value[1])
    assert.equal(panel.active.value.key, 1)
    state.onScroll({ detail: { scrollLeft: 120 } })
    assert.equal(panel.active, null)
})

test('AvatarGroup 预览切到操作后立即点击，使用最终视口高度和滚动位置定位名片', async t => {
    const { state, props, ctx, panel, box, advance } = await setup(t, {
        items: people.slice(0, 12), size: 'small', expanded: true, expandable: true, max: 5, previewTrigger: 'press'
    }, { detail: () => null }, web)
    const height = ctx.height.value
    ctx.viewport.value = { getBoundingClientRectAsync: async () => ({ ...box, top: 300 - ctx.height.value / 2 }) }
    state.onScroll({ detail: { scrollLeft: 112 } })
    props.previewTrigger = 'click'
    await nextTick()
    const l = ctx.layout.value
    assert.equal(height, l.height)
    assert.equal(ctx.height.value, l.height)
    close(ctx.scrollLeft, 112)
    state.click(l.cells[3])
    const rect = await panel.active.readRect()
    close(rect.top + rect.height / 2, 300 - height / 2 + l.cells[3].y + 24 - 48 * .28)
    advance(180)
    close(rect.left + rect.width / 2, box.left + l.cells[3].x - 112 + 24 + shiftX(ctx.nodes.value[3]))
})

test('AvatarGroup 示例切换长短队、插入与清空成员，千人计数回传真实值', async t => {
    const { state: page } = await mount(t, 'pages/component/avatar-group.uvue', {}, { onPageHide() {} })
    const keys = list => list.map(item => item.key)
    for (const n of [6, 12, 50, 100]) {
        page.open.value = true
        page.groupSize.value = String(n)
        await nextTick()
        assert.equal(page.open.value, false)
        assert.equal(new Set(keys(page.expandMembers.value)).size, n)
    }
    const initial = keys(page.team.value)
    page.insert(true)
    assert.deepEqual(keys(page.team.value), [1, 3, 4, 5, 2, 6])
    page.remove()
    page.insert(false)
    page.rotate()
    assert.equal(new Set(keys(page.team.value)).size, 6)
    page.clearTeam()
    assert.equal(page.team.value.length, 0)
    page.reset()
    assert.deepEqual(keys(page.team.value), initial)
    page.largeCount.value = true
    await nextTick()
    const { state, ctx, events } = await setup(t, { items: page.mixedMembers.value, max: 4, gap: 8, size: 'small' })
    assert.equal(state.counterText.value, '999+')
    state.click(ctx.layout.value.cells.at(-1))
    assert.deepEqual(events, [['click-overflow', { count: 1000, total: 1003 }]])
    page.reportCount(events[0][1])
    assert.match(page.countHint.value, /1003.*1000/)
    page.narrow.value = true
    await nextTick()
    assert.equal(page.countHint.value, '')
})

test('AvatarGroup 示例移除失败保留成员，重试按身份删除，刷新、离页和卸载取消进行中的操作', async t => {
    let hide
    const { state: page, unmount } = await mount(t, 'pages/component/avatar-group.uvue', {}, { onPageHide(fn) { hide = fn } })
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const refreshed = []
    page.manageGroup.value = { refresh() { refreshed.push(page.failedKey.value) } }
    const keys = () => page.roster.value.map(member => member.key)
    const initial = keys()
    page.failNext.value = true
    page.removeMember(3)
    page.removeMember(4)
    assert.equal(page.removing.value, 3)
    t.mock.timers.tick(1000)
    await nextTick()
    assert.equal(page.failedKey.value, 3)
    assert.deepEqual(keys(), initial)
    assert.deepEqual(refreshed, [3])
    page.removeMember(3)
    await nextTick()
    assert.deepEqual(refreshed, [3, null])
    page.roster.value.reverse()
    t.mock.timers.tick(1000)
    assert.equal(page.failedKey.value, null)
    assert.deepEqual(keys(), initial.filter(id => id !== 3).reverse())
    for (const cancel of [page.resetRoster, hide, unmount]) {
        page.removeMember(2)
        t.mock.timers.tick(600)
        cancel()
        t.mock.timers.tick(500)
        assert.equal(page.removing.value, null)
        assert.deepEqual(keys(), initial)
    }
})
