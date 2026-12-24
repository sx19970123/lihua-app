import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref } from 'vue'
import { mount, loadComponent, mioSource } from './runtime.mjs'
import { Provider, mountConfigTree } from './config-fixture.mjs'
import { view } from './motion-view.mjs'

/** 让数字零、空串和同名字符串参与选择。 */
function options(...values) {
    return values.map(value => ({ label: String(value), value }))
}

/** 每次有效的用户请求都先更新，再通知一次相同的值。 */
function changes(...values) {
    return values.flatMap(value => [['update:modelValue', value], ['change', value]])
}

test('TagGroup 单选保留首项，同值、无效标识和禁止取消均静默，外部回写后才改选', async t => {
    const { state: s, props, events } = await mount(t, 'tag-group', {
        options: [...options(0, '0', '', Infinity, NaN), { value: 0, label: '重复', disabled: true }],
        modelValue: 0, min: 1, max: 0
    })
    const rows = () => s.uniqueOptions.value.map(row => [row.option.value, row.checked])
    assert.deepEqual(rows(), [[0, true], ['0', false], ['', false]])
    const keys = s.uniqueOptions.value.map(row => row.key)
    assert.equal(new Set(keys.map(String)).size, 3)
    props.options.reverse()
    // 反序后同值的首项变化，渲染键仍按值和类型保持稳定。
    assert.deepEqual(s.uniqueOptions.value.map(row => row.key), [keys[0], keys[2], keys[1]])
    props.options.reverse()
    s.onCheckedChange(0, true)
    s.onCheckedChange(0, false)
    s.onCheckedChange('0', false)
    s.onCheckedChange('不存在', true)
    s.onCheckedChange('', true)
    s.onCheckedChange('', true)
    assert.deepEqual(events, changes(''))
    assert.equal(rows()[0][1], true)
    props.modelValue = ''
    props.allowDeselect = true
    await nextTick()
    assert.equal(rows()[2][1], true)
    s.onCheckedChange('', false)
    s.onCheckedChange('', false)
    assert.deepEqual(events, changes('', null))
    props.modelValue = null
    props.options = options('0', 0)
    await nextTick()
    s.onCheckedChange('', true)
    assert.deepEqual(rows(), [['0', false], [0, false]])
    assert.deepEqual(events, changes('', null))
})

test('TagGroup 跨页多选按不同值计数，同轮连续点按不丢值、不超额，换页只更新展示', async t => {
    const { state: s, props, events } = await mount(t, 'tag-group', {
        options: options(0, 1, 2), modelValue: ['上页', '上页'], multiple: true, min: 1, max: 3
    })
    const rows = () => s.uniqueOptions.value
    for (const key of [0, 0, 1, 2]) s.onCheckedChange(key, true)
    assert.deepEqual(events, changes(['上页', 0], ['上页', 0, 1]))
    assert.deepEqual(props.modelValue, ['上页', '上页'])
    assert.ok(rows().every(row => !row.checked && !row.disabled))
    props.modelValue = ['上页', 0, 1]
    await nextTick()
    assert.deepEqual(rows().map(row => row.disabled), [false, false, true])
    s.onCheckedChange(2, true)
    s.onCheckedChange(1, false)
    s.onCheckedChange(0, false)
    assert.deepEqual(events, changes(['上页', 0], ['上页', 0, 1], ['上页', 0], ['上页']))
    props.modelValue = ['上页']
    props.options = options('上页', 2)
    await nextTick()
    assert.equal(rows()[0].readonly, true)
    assert.equal(rows()[0].disabled, false)
    s.onCheckedChange('上页', false)
    s.onCheckedChange(0, true)
    assert.equal(events.length, 8)
    props.options = []
    await nextTick()
    assert.deepEqual(rows(), [])
    assert.deepEqual(props.modelValue, ['上页'])
})

test('TagGroup 数量边界只约束用户操作，外部越界后允许回到区间内', async t => {
    const { state: s, props, events } = await mount(t, 'tag-group', {
        options: options(1, 2, 3), modelValue: [1, 2], multiple: true, min: 5, max: 0
    })
    s.onCheckedChange(3, true)
    s.onCheckedChange(2, false)
    s.onCheckedChange(1, false)
    s.onCheckedChange(3, true)
    assert.deepEqual(events, changes([1], []))
    Object.assign(props, { max: 2.9, modelValue: [1] })
    await nextTick()
    s.onCheckedChange(1, false)
    s.onCheckedChange(2, true)
    s.onCheckedChange(3, true)
    s.onCheckedChange(1, false)
    assert.deepEqual(events, changes([1], [], [1, 2]))
    Object.assign(props, { min: -1, max: NaN, modelValue: [1, 2] })
    await nextTick()
    s.onCheckedChange(3, true)
    assert.deepEqual(events, changes([1], [], [1, 2], [1, 2, 3]))
})

test('TagGroup 组与单项锁定叠加，动态替换后按最新选项拦截', async t => {
    const { state: s, props, events } = await mount(t, 'tag-group', {
        options: [{ label: 'A', value: 0, disabled: false, readonly: false }, ...options(1, 2)], modelValue: 0, allowDeselect: true
    })
    for (const field of ['disabled', 'readonly']) {
        props[field] = true
        await nextTick()
        assert.ok(s.uniqueOptions.value.every(row => row[field]))
        s.onCheckedChange(0, false)
        s.onCheckedChange(1, true)
        props[field] = false
        props.options[1][field] = true
        await nextTick()
        assert.equal(s.uniqueOptions.value[1][field], true)
        s.onCheckedChange(1, true)
        props.options[1][field] = false
    }
    props.options = [{ label: '替换', value: 2, disabled: true }]
    await nextTick()
    s.onCheckedChange(2, true)
    s.onCheckedChange(1, true)
    assert.deepEqual(events, [])
    props.options[0].disabled = false
    await nextTick()
    s.onCheckedChange(2, true)
    await nextTick()
    // 父级未回写后仍可再次发出同一请求。
    s.onCheckedChange(2, true)
    assert.deepEqual(events, changes(2, 2))
})

/** 运行组模板和三个子组件的真实 setup，记录各层最终使用的配置。 */
async function mountGroup(t, props, local, app) {
    const tags = [], spaces = [], items = [], events = []
    async function child(name, instances) {
        const component = await loadComponent(mioSource('components/mio-' + name + '/mio-' + name + '.uvue'),
            { onPageHide() {}, onPageShow() {} })
        return {
            ...component,
            setup(input, ctx) {
                const instance = { input, state: component.setup(input, ctx), renders: 0 }
                instances.push(instance)
                return () => {
                    instance.renders++
                    return h('view', ctx.slots.default?.())
                }
            }
        }
    }
    const Group = await view('mio-tag-group/mio-tag-group', {}, {
        'mio-space': await child('space', spaces),
        'mio-space-item': await child('space-item', items),
        'mio-tag': await child('tag', tags)
    })
    mountConfigTree(t, () => h(Provider, { config: local.value }, () => h(Group, {
        ...props,
        'onUpdate:modelValue': value => events.push(['update:modelValue', value]),
        onChange: value => events.push(['change', value])
    })), app)
    return { tags, items, space: spaces[0].state, events }
}

test('TagGroup 原地更换标识时，旧节点的迟到点击不能选中新选项', async t => {
    const props = reactive({ options: options('A', 'B') })
    const { tags, events } = await mountGroup(t, props, ref({ motion: 'essential' }))
    props.options[0].value = 'C'
    tags[0].state.onBodyClick({ stopPropagation() {} })
    await nextTick()
    assert.deepEqual(events, [])
    tags.at(-1).state.onBodyClick({ stopPropagation() {} })
    assert.deepEqual(events, changes('C'))
})

test('TagGroup 改选只更新相关项，单项锁定不刷新邻项，跨过上限才联动其余项', async t => {
    const props = reactive({ options: options(...Array.from({ length: 50 }, (_, i) => i)), modelValue: 0 })
    const { tags, items, events } = await mountGroup(t, props, ref({ motion: 'essential' }))
    const counts = () => items.map(item => item.renders)
    const expected = counts()
    for (let i = 1; i <= 10; i++) {
        props.modelValue = i
        await nextTick()
        expected[i - 1]++
        expected[i]++
        assert.deepEqual(counts(), expected)
        assert.equal(tags[i].input.checked, true)
        assert.equal(tags[i - 1].input.checked, false)
    }
    props.options[2].disabled = true
    await nextTick()
    expected[2]++
    assert.deepEqual(counts(), expected)
    Object.assign(props, { multiple: true, max: 2, modelValue: [10, '上页'] })
    await nextTick()
    assert.ok(tags.every(({ input }, i) => input.disabled === (i !== 10)))
    props.modelValue.pop()
    await nextTick()
    assert.ok(tags.every(({ input }, i) => input.disabled === (i === 2)))
    assert.deepEqual(events, [])
})

test('TagGroup 外观和间距按选项、实例、局部、应用逐级撤销，false、空色、零间距有效', async t => {
    const props = reactive({
        options: [{ label: '长文', value: 0, color: '', wrap: true, icon: 'star', round: false, showCheck: false }, ...options('B')],
        showCheck: true, size: 'small', color: 'success', variant: 'solid', round: true, gap: 0, justify: 'center'
    })
    const app = ref({ tag: { color: 'primary', size: 'small' }, space: { gap: 'xs' } })
    const local = ref({ tag: { color: 'purple', variant: 'outlined', size: 'large', round: true, opticalAlignment: false },
        space: { gap: ['md', 6] }, motion: 'essential' })
    const { tags, items, space, events } = await mountGroup(t, props, local, app)
    const read = ({ state: s }) => [s.size.value, s.color.value, s.round.value, s.variant.value, s.hasCheck.value]
    const gap = () => items[0].state.resolvedRootStyle.value
    assert.deepEqual(read(tags[0]), ['small', '', false, 'solid', false])
    assert.deepEqual(read(tags[1]), ['small', 'success', true, 'solid', true])
    assert.equal(tags[0].input.icon, 'star')
    assert.match(tags[0].state.labelLayout.value.style, /white-space:normal/)
    assert.equal(tags[0].state.essential.value, true)
    assert.equal(tags[1].state.opticalAlignment.value, false)
    assert.deepEqual(gap(), { marginLeft: '0px', marginTop: '0px', flexShrink: 1 })
    assert.ok(space.layoutClasses.value.includes('mio-space-justify-center'))
    assert.ok(space.layoutClasses.value.includes('mio-space-wrap'))
    props.options[0] = { label: '新标题', value: 0 }
    props.round = false
    await nextTick()
    assert.deepEqual(read(tags[0]), ['small', 'success', false, 'solid', true])
    assert.equal(tags[0].input.text, '新标题')
    assert.match(tags[0].state.labelLayout.value.style, /text-overflow:ellipsis/)
    for (const key of ['size', 'round', 'variant', 'color', 'gap', 'showCheck']) delete props[key]
    await nextTick()
    assert.deepEqual(read(tags[0]), ['large', 'purple', true, 'outlined', false])
    assert.deepEqual(gap(), { marginLeft: '12px', marginTop: '6px', flexShrink: 1 })
    local.value = undefined
    await nextTick()
    assert.deepEqual(read(tags[1]), ['small', 'primary', false, 'filled', false])
    assert.equal(gap().marginLeft, '4px')
    app.value = {}
    await nextTick()
    assert.deepEqual(read(tags[1]), ['medium', '', false, 'filled', false])
    assert.deepEqual(gap(), { marginLeft: '8px', marginTop: '8px', flexShrink: 1 })
    assert.deepEqual(events, [])
})

test('TagGroup 子项点击只上报一次，数量和锁定状态即时传给 Tag，玻璃回退后恢复间距', async t => {
    const props = reactive({ options: options('A', 'B'), multiple: true, max: 1, glass: { enabled: true, interactive: true } })
    const { tags, events, items } = await mountGroup(t, props, ref({ motion: 'essential' }))
    const click = i => tags[i].state.onBodyClick({ stopPropagation() {} })
    assert.equal(tags[0].state.glassInteractive.value, true)
    assert.equal(items[0].state.resolvedRootStyle.value.marginBottom, '4px')
    click(0)
    click(1)
    assert.deepEqual(events, changes(['A']))
    assert.equal(tags[0].state.selection.value, 0)
    props.modelValue = ['A']
    await nextTick()
    assert.equal(tags[0].state.selection.value, 1)
    assert.equal(tags[1].input.disabled, true)
    assert.equal(tags[1].state.glassInteractive.value, false)
    click(1)
    props.readonly = true
    props.glass = undefined
    await nextTick()
    assert.equal(items[0].state.resolvedRootStyle.value.marginBottom, undefined)
    assert.equal(tags[0].input.readonly, true)
    click(0)
    assert.deepEqual(events, changes(['A']))
    props.readonly = false
    await nextTick()
    click(0)
    assert.deepEqual(events, changes(['A'], []))
})

test('iOS TagGroup 取消再切回圆角时外壳类名稳定，淡底、描边和实底都恢复到未选外观', async t => {
    const props = reactive({ options: options('A', 'B'), round: true, color: 'purple' })
    const { tags } = await mountGroup(t, props, ref({ motion: 'essential' }))
    const [first, second] = tags.map(tag => tag.state)
    const shell = first.surfaceClass.value
    for (const variant of ['filled', 'outlined', 'solid']) {
        Object.assign(props, { modelValue: 'A', variant })
        await nextTick()
        assert.notEqual(first.surfaceStyle.value, second.surfaceStyle.value)
        Object.assign(props, { modelValue: null, color: 'success', round: false, disabled: true })
        await nextTick()
        assert.equal(first.surfaceClass.value, shell)
        assert.match(first.surfaceStyle.value, /opacity:var\(--mio-active-opacity\)/)
        assert.doesNotMatch(first.surfaceStyle.value, /border-radius/)
        Object.assign(props, { color: 'purple', round: true, disabled: false })
        await nextTick()
        assert.equal(first.surfaceClass.value, shell)
        assert.equal(first.surfaceStyle.value, second.surfaceStyle.value)
        assert.equal(first.textStyle.value, second.textStyle.value)
        assert.match(first.surfaceStyle.value, /border-radius:var\(--mio-radius-full\)/)
        assert.doesNotMatch(first.surfaceStyle.value, /opacity/)
    }
})
