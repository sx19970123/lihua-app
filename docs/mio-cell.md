# Mio 内部列表基础组件

同一列里相邻的内容行可以共用 [CellGroup](../shared/mio/cell/cell-group.uvue)。它负责排列插槽和分割线，接收一个高亮行下标。普通点击行可选用 [PressCell](../shared/mio/cell/press-cell.uvue)。有滑选、拖动或复用机制的组件继续管理手势和提交时机。

这两个视图随 Mio UI 的 `shared/cell/` 交付，在库内显式导入。现有组件的公开 API 保持不变。[实验页示例](../laboratory/cell/sample-list.uvue) 包含变高行、长按预览和按住时换序。

## List 接入

[普通 List](../components/mio-list/mio-list.uvue) 的默认插槽和非虚拟数据分支使用 CellGroup。[ListItem](../components/mio-list-item/mio-list-item.uvue) 复用已有的 `useRowPress` 和行内操作区，向组提交当前按压色。普通行直接作为网格子项，长按预览行以 PopoverTrigger 为锚点。

[列表适配](../components/mio-list/core/cells.ts) 将第 i 行顶线的开关和缩进传给第 i − 1 行后的轨道。显式首行顶线仍由行或触发器绘制。独立行保留自己的顶线。使用 `mio-list` 时无需再包一层 PressCell。

[侧滑行](../components/mio-swipe-action/core/swipe-cell.ts) 将固定外壳登记为一个网格子项，卡片外缘和 App 的列宽约束都落在外壳。正文中的第一条 ListItem 复用该位置，提供标题缩进和按压色。前一行有底线开关时，行序更新会把它关联到下一行的顶线。末行没有后继轨道。[组合用法](./mio-ui.md#侧滑操作)。

App 端的普通 List 在识别直属行后，默认给该 ListItem 加上 `width: 100%`，使多行文本变化时网格能重新计算高度。行的 `rootStyle` 已指定宽度、`margin` 或左右外边距时沿用调用方布局。独立行、包装内的行和虚拟行不套用此约束。复测入口为 List 示例的「个人简介」。

## 虚拟 List 接入

App 和 Web 的 `list-view` 仍直接承载 `list-item`，微信按窗口位置复用插槽。一个视口共用一份 [CellGroup 反馈状态](../shared/mio/cell/group.ts)，只记录按住行两侧的边界。[VirtualCell](../components/mio-list/parts/virtual-cell.uvue) 按原数组下标读取自己的上边界，滚动窗口中第一条数据也能正确显示顶线。

每个 `#item` 由一条 ListItem 提供缩进和按压色。分隔线占用该单元顶部的空间，反馈层从线下开始，行高、测量结果和滚动锚点保持一致。普通内容插槽不自动加线。省略 `#item` 的只读文本共用一份线高和缩进样式。回收、换源和窗口换项时，未提交的触点和按压色一起清除。

## Tree 接入

[Tree](../components/mio-tree/mio-tree.uvue) 的节点在折叠和搜索时保持挂载。[筛选](../components/mio-tree/core/tree-filter.ts)同时生成可见行号和 `rowPositions`，后者把可见行映射到常驻节点的插槽位置。网格按插槽位置画底线，按可见行号处理两侧反馈，折叠的分支不留下空轨道。

每条线的左端跟随上一节点的层级和箭头槽，右端对齐面板内距。带线行用负下外距抵消轨道高度。圆角按压区随层级缩进，使用 `hide` 隐藏相邻线。Android App 使用 `keep`，原生波纹裁在行内。

## Menu 接入

[MenuRows](../components/mio-menu/parts/menu-rows.uvue) 直接把每段的行和分割线传给 CellGroup。菜单沿用原来的 52px 和 64px 行距。带线行的下外边距抵消轨道高度，纵向按压底色为轨道留出相同高度，选项内容保持原位。[布局模型](../components/mio-menu/core/layout.ts)中的行号用于滑选，弹层定位、命中和展开高度仍共用原始行距。

异步段继续放在各自的 Collapse 里。段尾有线时，前段用零高占位代表下一段首行，分割线随前段一起裁切。按下下一段首行时，前段同步高亮该占位的上边界。菜单顶部的返回行在滑选区外，保留独立通栏线。

## 普通行

```vue
<template>
    <CellGroup card :count="rows.length" :active-index="activeIndex" :fill-class="activeClass">
        <PressCell v-for="(row, i) in rows" :key="row.key" :disabled="row.disabled"
            :first="i === 0" :last="i === rows.length - 1"
            @highlight="highlight(i, $event)" @select="select(row.key)">
            <mio-list-item :title="row.title" :hover="false" :divider="false" />
        </PressCell>
    </CellGroup>
</template>

<script setup lang="ts">
    import CellGroup from '@/shared/mio/cell/cell-group.uvue'
    import PressCell from '@/shared/mio/cell/press-cell.uvue'
    import { useCellHighlight } from '@/shared/mio/cell/index'

    defineProps<{ rows: { key: string, title: string, disabled?: boolean }[] }>()
    const emit = defineEmits<{ (e: 'select', key: string): void }>()
    const { activeIndex, activeClass, highlight } = useCellHighlight()
    function select(key: string) { emit('select', key) }
</script>
```

- `count` 等于可见行数，每行提供一个根节点。所有行均可见时省略 `rowPositions`。标题、空态和弹层放在组外。卡片允许长按预览越界，首尾圆角由行内反馈层处理。
- `activeIndex` 从 0 开始，传 `-1` 恢复分割线。只把当前按压传给组，勾选、展开等持久状态留在上层。按住时换序由上层按稳定键重定位，移除时清空。旧行迟到的释放不会取消另一个下标的高亮。
- `inset` 和 `endInset` 为左右缩进，单位 px。`dividers[i]` 控制第 i 行后的边界，`false` 完全移除，数字指定左缩进，其余沿用组设置。左缩进为 0 时右侧默认也为 0。自定义图标槽由上层提供标题起点。
- 每条线单独占高，默认将 0.5 px 对齐到物理像素。绑定 `:thickness="0"` 可关闭全部线。按压复用已有节点，只变更旧行和新行的相邻边界，不读取行矩形。固定行距的组件需要从带线行的内容高度中扣除线高，测量、命中与滚动定位共用同一行距。

## 反馈模式

| mode | 相邻边界 |
| --- | --- |
| `center` | 默认居中融合。上方线填靠下的一段，下方线填靠上的一段。奇数个物理像素时上方多填一个。 |
| `keep` | Android App 默认。保留原线，PressCell 的原生波纹裁在内容行内。 |
| `fill` | 两条线都填满高亮色。 |
| `hide` | 两条线透明，间距不变。 |

自绘高亮时，上层绘制行底色，组用 `--mio-row-press` 衔接相邻线，也可通过 `fillClass` 指定组内可用的同色类。横排局部高亮时传 `-1`，避免整条边界染色。

## 接入不同手势

| 场景 | 上层负责的部分 |
| --- | --- |
| Menu | [菜单手势](../components/mio-menu/core/menu-gesture.ts)统一管理滑选与滚动轻点。横排快捷项只点亮单格，禁用、加载、离开和结束时清空行号。滚动接管后撤销反馈，Android 滚动菜单的纵向行沿用 ListItem 波纹。 |
| SwipeAction | 普通 List 复用正文 ListItem 的按压反馈。横滑接管时撤销正文按压，操作区露出后局部按压不染整条分割线。按钮、横向位移和收起由 SwipeAction 处理，删除动画结束后再移除数据。 |
| CheckboxGroup、RadioGroup | [列表模式](./mio-ui.md#列表单选和多选)直接复用 List 和 ListItem。[ChoiceRow](../shared/mio/choice-row.uvue) 为左侧默认对勾预留固定宽度，只有自定义前缀按需量测。右侧图标放进值插槽，整行共用一次按压反馈。 |
| Tree | 整行选择、箭头收展和搜索共用常驻节点。按住的节点被过滤或折叠时取消反馈。 |
| 虚拟 List | 视口管理回收、测高和滚动定位。按压只更新相邻边界，无需查找邻行或读取矩形。 |
| 吸顶分组和索引 | 标题和索引由外层定位，每组按自己的可见行号驱动反馈。 |
