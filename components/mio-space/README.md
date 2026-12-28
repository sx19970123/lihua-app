# Space 与 SpaceItem

用 [mio-space](./types.ts) 排列一组内容，每个独立排列的单元放进一个 [mio-space-item](../mio-space-item/types.ts)。默认横排、靠起点、不换行，整组占满父级宽度，项间距为 8px。

## 标签换行

```vue
<mio-space wrap :gap="['md', 6]">
  <mio-space-item v-for="name in names" :key="name">
    <mio-tag :text="name" />
  </mio-space-item>
</mio-space>
```

上例在同一行的标签之间留 12px，两行之间留 6px。第一项与最后一项没有额外的外侧留白。动态增删时把 `v-for` 或 `v-if` 放在 SpaceItem 上，避免保留空项。

| 写法 | 效果 |
| --- | --- |
| `gap="none"`、`gap="xs"`、`gap="sm"`、`gap="md"`、`gap="lg"`、`gap="xl"` | 依次为 0、4、8、12、16、20px |
| `:gap="10"` | 用像素数指定间距，允许小数，负值按 0 处理 |
| `:gap="[12, 'xs']"` | 始终按水平、垂直排列。单行横排取第一项，竖排取第二项，横排换行时两项都用 |

如果所有直接子项都是 SpaceItem，且没有单独设置左、上外边距，可以加 `native-gap`。在 5.41 及以上的 Android 和 iOS Vapor 基座、实测支持 Flex 间距的 Web Vapor 上，动态改间距只需更新容器的 `row-gap` 和 `column-gap`。Web 首次使用时量一次，后续共用结果。其他环境和未指定此属性时沿用外边距补偿。

这个开关只影响当前 Space。嵌套的 Space 各自决定是否启用。TagGroup 内部已启用，调用方无需额外设置。

## 两个按钮等宽

```vue
<mio-space gap="sm">
  <mio-space-item :flex="1"><mio-button block type="default" text="取消" /></mio-space-item>
  <mio-space-item :flex="1"><mio-button block text="保存" /></mio-space-item>
</mio-space>
```

普通横排先扣除间距和固定项宽度，再按正数 `flex` 分配余宽。父级宽 220px、间距 10px 时，两个权重分别为 1 和 2 的子项占 70px 和 140px。省略或传 0 沿用内容尺寸。竖排、换行或 `inline` 时先按内容占位，再按权重分配剩余空间。

## 方向、对齐和外壳

- `direction` 默认 `horizontal`。设为 `vertical` 后纵向排列，`wrap` 只用于横排。要让竖排中的各项占满组宽，设置 `align="stretch"`。
- `justify` 分配主轴上扣除间距后的余量。可选 `start`、`center`、`end`、`between`、`around` 和 `evenly`。后三种会让实际距离随可用空间增加。
- `align` 控制交叉轴，支持 `start`、`center`、`end` 和 `stretch`。换行且有多余高度时，前三种也控制多行整体的位置。
- `inline` 让整组按内容宽度排列。两种组件都可用 `root-class` 和 `root-style` 修饰外壳。单项样式显式指定的外边距可能覆盖组间距。整组留白宜加在 Space 外壳上。

## 全局与局部默认值

`app.use(createMio({ space: { gap: 'md' } }))` 只影响省略 `gap` 的 Space。局部 [ConfigProvider](../mio-config-provider/README.md) 可以覆盖这个字段。

```vue
<mio-config-provider :config="{ space: { gap: [16, 6] } }">
  <mio-space wrap>
    <mio-space-item><mio-tag text="想看" /></mio-space-item>
    <mio-space-item><mio-tag text="在看" /></mio-space-item>
  </mio-space>
</mio-config-provider>
```

实例的 `gap` 优先，其次是最近有值的 Provider、应用配置、内置 `sm`。显式 `:gap="0"` 或 `gap="none"` 关闭间距，传 `undefined` 恢复继承。一对间距整体替换。嵌套的 Space 独立读取配置，SpaceItem 只取最近 Space 分配的间距。

为保持跨端表现一致，Space 通过 SpaceItem 的左、上外边距和布局层补偿实现间距，直接插入普通节点不会自动获得间距。
