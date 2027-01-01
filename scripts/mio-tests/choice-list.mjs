import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, reactive } from 'vue'
import { listView } from './list-view.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const { usePlainChoice } = await import(mioSource('shared/mio/choice.ts'))
const { useSlotInset } = await import(mioSource('components/mio-list-item/slot-inset.ts'))

function touch(y, end = false) {
    const finger = { identifier: 1, clientX: 60, clientY: y }
    return { touches: end ? [] : [finger], changedTouches: [finger] }
}

test('普通选项取消触摸后仍接受独立的鼠标、键盘和读屏点击', async t => {
    const web = new Set(['WEB'])
    const checkbox = await mount(t, 'checkbox', {}, {}, {}, web)
    for (const pointerType of ['mouse', 'pen', '']) {
        checkbox.state.startPress(touch(10))
        checkbox.state.endPress(touch(17, true))
        const count = checkbox.events.length
        checkbox.state.onClick({ pointerType: 'touch' })
        assert.equal(checkbox.events.length, count)
        checkbox.state.onClick({ pointerType })
        assert.equal(checkbox.events.length, count + 2)
    }

    const radio = await mount(t, 'radio')
    let now = 1000
    t.mock.method(Date, 'now', () => now)
    radio.state.startPress(touch(10))
    radio.state.cancelTouch(touch(10, true))
    radio.state.select()
    assert.deepEqual(radio.events, [])
    now += 500
    radio.state.select()
    assert.deepEqual(radio.events, [['update:modelValue', true], ['change', true]])
})

// 同一组里切换普通布局、左右列表和自定义插槽，运行真实 List 与 ListItem。
for (const name of ['checkbox', 'radio']) {
    const multiple = name === 'checkbox'
    const values = multiple ? ['a', 'b', 'c'] : [0, '', 2]
    const initial = multiple ? ['a'] : 0
    const next = multiple ? ['a', 'b'] : ''

    async function renderGroup(t, settings, slots = {}) {
        const props = reactive({ modelValue: initial, rootClass: 'group', ...settings })
        const events = []
        const ordinaryPress = t.mock.fn(usePlainChoice)
        const slotInset = t.mock.fn(useSlotInset)
        const ListItem = await view('mio-list-item/mio-list-item', { useSlotInset: slotInset })
        const ChoiceRow = await view('../shared/mio/choice-row', {}, { 'mio-list-item': ListItem })
        const Group = await view(`mio-${name}-group/mio-${name}-group`, {}, { 'mio-list': await listView() })
        const Option = await view(`mio-${name}/mio-${name}`, { usePlainChoice: ordinaryPress }, { ChoiceRow })
        const { find } = await mountMotionView(t, () => ({
            render: () => h(Group, {
                ...props,
                'onUpdate:modelValue'(value) { events.push(['update', value]); props.modelValue = value },
                onChange(value) { events.push(['change', value]) }
            }, {
                default: () => values.map((value, i) => h(Option, {
                    value, label: String(i), rootClass: 'row-' + i, disabled: i === 2
                }, slots.item)),
                ...slots.group
            })
        }))
        await flush()
        return { props, find, events, ordinaryPress, slotInset }
    }

    test(name + ' 普通选项忽略滑动或取消后的补发点击，下一次轻点仍只提交一次', async t => {
        const { find, events } = await renderGroup(t)
        const row = find('row-1')
        const click = () => row.onClick({ stopPropagation() {} })
        row.onTouchstart(touch(10))
        await nextTick()
        assert.ok(find(`mio-${name}-pressed`, row))
        // 没有中间的 touchmove 时，也要检查松手坐标。
        row.onTouchend(touch(16, true))
        click()
        await nextTick()
        assert.equal(find(`mio-${name}-pressed`, row), null)
        assert.deepEqual(events, [])
        row.onTouchstart(touch(10))
        row.onTouchmove(touch(18))
        row.onTouchend(touch(10, true))
        click()
        row.onTouchstart(touch(10))
        row.onTouchcancel(touch(10, true))
        click()
        assert.deepEqual(events, [])
        row.onTouchstart(touch(10))
        row.onTouchend(touch(15, true))
        click()
        assert.deepEqual(events, [['update', next], ['change', next]])
    })

    test(name + ' 普通组不挂列表，列表只用行反馈，切换图标位置和布局保留选择', async t => {
        const { props, find, events, ordinaryPress, slotInset } = await renderGroup(t, { direction: 'horizontal' })
        assert.equal(find('mio-list'), null)
        assert.ok(find(`mio-${name}-horizontal`))
        assert.equal(ordinaryPress.mock.callCount(), 3)
        props.variant = 'list'
        await flush()
        assert.equal(ordinaryPress.mock.callCount(), 3)
        assert.equal(find('mio-' + name), null)
        assert.equal(find('group'), find('mio-list-content'))
        const grid = find('mio-cell-group')
        const lines = () => grid.children.filter(child => child.class?.includes('mio-cell-track'))
        assert.equal(lines().length, 2)
        assert.equal(find('mio-list-item-line'), null)
        const row = find('row-1')
        assert.equal(row.parent, grid)
        assert.equal(find('mio-list-item-icon'), null)
        assert.equal(find('mio-icon', find('mio-list-item-value', find('row-0'))).name, 'check')
        assert.equal(find('mio-icon', row), null)
        row.onTouchstart(touch(10))
        await nextTick()
        assert.ok(lines().every(line => find('mio-cell-part', line)))
        row.onTouchmove(touch(60))
        row.onTouchend(touch(60, true))
        row.onClick()
        await nextTick()
        assert.equal(find('mio-cell-part'), null)
        assert.deepEqual(events, [])
        row.onTouchstart(touch(10))
        row.onTouchend(touch(10, true))
        row.onClick()
        await nextTick()
        assert.equal(find('row-1'), row)
        assert.deepEqual(events, [['update', next], ['change', next]])
        assert.equal(!!find('mio-icon', find('row-0')), multiple)
        props.iconPosition = 'left'
        await flush()
        assert.equal(find('mio-list-item-value'), null)
        assert.equal(find('mio-icon', find('mio-choice-leading', find('row-1'))).name, 'check')
        assert.equal(slotInset.mock.callCount(), 0)
        assert.equal(lines().length, 2)
        find('row-1').onClick()
        await nextTick()
        assert.equal(events.length, multiple ? 4 : 2)
        assert.deepEqual(props.modelValue, multiple ? initial : next)
        props.variant = 'default'
        await flush()
        assert.equal(find('mio-cell-group'), null)
        assert.ok(find(multiple ? 'mio-checkbox-box-checked' : 'mio-radio-dot', find(multiple ? 'row-0' : 'row-1')))
    })

    test(name + ' 列表保留标签与图标插槽，只读和禁用行不响应按压', async t => {
        const { props, find, events, ordinaryPress, slotInset } = await renderGroup(t, { variant: 'list', size: 'large' }, {
            item: {
                default: () => h('text', { class: 'title' }),
                icon: state => h('text', { class: 'mark', state })
            }
        })
        assert.equal(ordinaryPress.mock.callCount(), 0)
        assert.ok(find('title', find('mio-list-item-title')))
        assert.equal(find('mio-icon'), null)
        assert.deepEqual(find('mark').state, { checked: true, size: 'large', disabled: false, readonly: false })
        assert.equal(slotInset.mock.callCount(), 0)
        props.iconPosition = 'left'
        await flush()
        assert.ok(find('mark', find('mio-list-item-icon')))
        assert.equal(slotInset.mock.callCount(), 3)
        for (const flag of ['item', 'readonly', 'disabled']) {
            props.readonly = flag === 'readonly'
            props.disabled = flag === 'disabled'
            await nextTick()
            const row = find(flag === 'item' ? 'row-2' : 'row-1')
            const read = flag === 'readonly'
            assert.equal(!!find('mio-list-item-disabled', row), !read)
            assert.equal(find('mark', row).state.readonly, read)
            assert.equal(find('mark', row).state.disabled, !read)
            row.onTouchstart(touch(12))
            await nextTick()
            assert.equal(find('mio-cell-part'), null)
            row.onTouchend(touch(12, true))
            row.onClick()
        }
        assert.deepEqual(events, [])
    })

    test(name + ' 组级 custom 优先于列表，仍沿用原有选择入口', async t => {
        const { find, events } = await renderGroup(t, { variant: 'list' }, {
            group: { custom: ({ toggle }) => h('view', { class: 'custom', onClick: () => toggle(values[1]) }) }
        })
        assert.equal(find('mio-list'), null)
        find('custom').onClick()
        assert.deepEqual(events, [['update', next], ['change', next]])
    })
}
