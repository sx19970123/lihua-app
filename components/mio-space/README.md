# Space 间距布局

[mio-space](./types.ts) 是一个 Flex 容器。直接放入按钮、标签、文本或其他节点，默认横排、靠起点、不换行，占满父级宽度，相邻项间距为 8px。

## 直接排列子项

```vue
<mio-space wrap :gap="['md', 6]">
  <mio-tag v-for="name in names" :key="name" :text="name" round />
</mio-space>
```

同一行的标签之间留 12px，两行之间留 6px。容器边缘没有额外留白。把 `v-for`、`v-if` 和 `key` 放在实际参与排列的节点上，增删时由 Flex 重新排布。

| 写法 | 效果 |
| --- | --- |
| `gap="none"`、`gap="xs"`、`gap="sm"`、`gap="md"`、`gap="lg"`、`gap="xl"` | 依次为 0、4、8、12、16、20px |
| `:gap="10"` | 按像素指定间距，保留小数，负值按 0 处理 |
| `:gap="[12, 'xs']"` | 依次为水平、垂直间距。单行横排取第一项，竖排取第二项，横排换行时两项都用 |

## 分配宽度

普通横排中，给直接子项设置 `flex-grow` 和 `flex-basis: 0px`，按权重分配扣除间距和固定项后的余宽。按钮自身需要占满分配的列宽时，把 `block` 按钮放进列容器。

```vue
<mio-space gap="sm">
  <view style="flex: 1; min-width: 0">
    <mio-button block type="default" text="取消" />
  </view>
  <view style="flex: 1; min-width: 0">
    <mio-button block text="保存" />
  </view>
</mio-space>
```

两列权重为 1 和 2 时，父级宽 220px、间距 10px，列宽分别为 70px 和 140px。竖排、自动换行或按内容定宽时，保留 `flex-basis: auto`，让内容先占位。需要固定换行阈值也可以指定像素基准宽度。

## 排列与对齐

- `direction` 默认 `horizontal`。设为 `vertical` 后纵向排列，`wrap` 只用于横排。竖排时用 `align="stretch"` 拉伸未指定宽度的子项。
- `justify` 分配主轴余量。可选 `start`、`center`、`end`、`between`、`around`、`evenly`。后三种会让实际距离随可用空间增加。
- `align` 控制交叉轴，支持 `start`、`center`、`end`、`stretch`。换行且有多余高度时，前三种也控制多行整体的位置。子项自己的 `align-self` 优先。
- `inline` 让整组按内容宽度排列。`root-class` 和 `root-style` 作用于 Flex 容器。单项样式放在子项上，多段内容需要作为一个单元排列时用 `view` 分组。

## 全局与局部默认值

`app.use(createMio({ space: { gap: 'md' } }))` 将应用默认间距设为 12px。局部 [ConfigProvider](../mio-config-provider/README.md) 可以覆盖这个字段。

```vue
<mio-config-provider :config="{ space: { gap: [16, 6] } }">
  <mio-space wrap>
    <mio-tag text="想看" />
    <mio-tag text="在看" />
  </mio-space>
</mio-config-provider>
```

实例的 `gap` 优先，其次是最近有值的 Provider、应用配置、内置 `sm`。显式 `:gap="0"` 或 `gap="none"` 关闭间距，传 `undefined` 恢复继承。一对间距整体替换。嵌套的 Space 独立读取配置。

## 迁移到 5.41

移除原先的 `mio-space-item` 标签、对应的 Props 类型引用和 `native-gap` 开关。将原来的 `flex` 权重及单项样式迁到直接子项。运行环境需支持 Flex 的 `column-gap` 和 `row-gap`。
