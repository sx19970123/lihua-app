# 存量组件迁移

目标是让没有安装插件、没有局部 Provider 的现有页面保持原样。按[主文件](../SKILL.md)选字段和登记类型，迁移时额外检查以下几处。

## 先找出默认行为

- 对照[逐组件进度](../../../docs/mio-config-provider.md#逐组件进度)和实际源码。按计划实施时先确认认领状态，候选字段以组件确实能消费的范围为准。遇到公共契约缺口，记录影响与建议再处理。
- 从 `defineProps`、`withDefaults` 和原有计算函数查到模板、样式、交互与原生分支。查调用页、二次封装和测试。特别留意父组件是否总给子项传入默认值，导致子项永远无法继承。
- 为每个候选记清原默认值、显式零值或空值的含义、最后消费它的地方。保留无配置时的尺寸、字号、行高、点击范围、事件次数与顺序。

## 只移动可继承的默认值

| 情况 | 迁移做法 |
| --- | --- |
| 内联 Props | 在组件 `types.ts` 提取原类型，保持可选性和注释。配置用 `Pick` 选字段，保留原有事件、插槽和暴露方法 |
| 可继承布尔值 | 在 `withDefaults` 显式设为 `undefined`，将原来的 true 或 false 放到 `computed` 的最后。核对生成的 Props 和「省略、显式 false、撤销」三种输入 |
| 三档尺寸 | 同步更新尺寸类型、映射表、类名、图标、原生参数、包装组件及示例。中档使用 `medium`，保留原像素。显式旧值 `default` 或未知档位由 `normalizeMioSize` 回退到中档。省略才向上继承。保留 Button 的 `type="default"` 等其他语义 |
| 依赖上下文的默认值 | 颜色取决于变体、尺寸由容器自适应时，保留缺省态直到原逻辑处理。扩展尺寸与组内约束见[复杂场景](advanced.md) |
| 同一属性被多处读取 | 查完所有 `props.xxx` 的消费点，同步替换成计算结果。需要区分「有无显式值」的地方继续读原 Props |

### 单字段示例

以 [Badge](../../../components/mio-badge/mio-badge.uvue) 的候选项 `max` 说明迁移步骤。可用范围以[已登记组件](../../../shared/mio/config/types/components.ts)为准。假设已提取 `BadgeProps`、声明 `export type BadgeConfig = Pick<BadgeProps, 'max'>` 并登记 `badge`，将原来的 `max: 99` 从 Props 默认值移到读取末尾。`value` 和 `dot` 的默认值保留。

```ts
const config = useMioComponentConfig('badge')
const max = computed(() => {
  const value = props.max ?? config.get('max')
  return value !== undefined && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 99
})
```

原标签计算使用 `max.value`，保留非正计数隐藏、圆点模式和非整数上限向下取整。计数为 120 时，无配置显示 `99+`，配置 9 后显示 `9+`，显式传 0 显示 `0+`，依次撤销后回到 `9+`、`99+`。这一个序列就能发现提前填默认值、误吞 0 和读到旧配置三类问题。

## 复用真实组件做回归

沿用 [Button 测试](../../../scripts/mio-tests/config-button.mjs) 的导入和已加载的 `Button`，一个用例可以覆盖整段优先级变化。

```js
test('按钮撤销显式值和局部配置后逐层恢复', async t => {
    const item = configNode(Button, { text: '确认' })
    const local = ref(undefined)
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render), { disabled: true })
    assert.equal(item.state.blocked.value, true)
    local.value = { button: { disabled: false } }
    await nextTick()
    assert.equal(item.state.blocked.value, false)
    item.props.disabled = true
    await nextTick()
    assert.equal(item.state.blocked.value, true)
    delete item.props.disabled
    await nextTick()
    assert.equal(item.state.blocked.value, false)
    local.value = undefined
    await nextTick()
    assert.equal(item.state.blocked.value, true)
})
```

`configNode` 使用真实 Props 和 setup，替代组件视图。样式落点、实际尺寸与原生反馈仍要在示例页验证。组件改动涉及兄弟隔离、页面缓存或重挂时，再补相应场景。公共解析顺序已有[解析用例](../../../scripts/mio-tests/config-resolve.mjs)，通用生命周期见 [Provider 用例](../../../scripts/mio-tests/config-provider.mjs)。

完成后将字段、排除项和结果写回自己的进度行，将各端的编译、实测与缺口写入[验收表](../../../docs/mio-component-polish.md#逐组件验收表)。只编译通过时保留待验证。
