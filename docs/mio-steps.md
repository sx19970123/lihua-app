# Steps 通用步骤条

[组件](../components/mio-steps/mio-steps.uvue) · [类型](../components/mio-steps/types.ts) · [示例页](../pages/component/steps.uvue) · [行为测试](../scripts/mio-tests/steps.mjs) · [五端记录](./mio-component-polish.md#导航与翻页)

用一组 `items` 描述流程，`current` 指向当前步骤。组件负责显示状态和转换过程。校验、异步确认、提交和内容切换由页面处理。旧版横向分页容器的用户请先看[迁移说明](#替换旧入口)。

## 横向步骤

省略 `value` 时用从零开始的下标。传入 `clickable` 后，点击节点或标题发出 `click`。只有页面回写 `current`，指示器才会移动。下面的详情可按需要常驻、替换或组合轮播。

```vue
<template>
    <mio-steps :items="items" :current="current" color="#008276" clickable @click="select" />
    <text>{{ details[current] }}</text>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const items = ['拟稿', '校对', '排版', '发布']
const details = ['编辑正文', '核对署名', '预览封面', '确认发布']
const current = ref(0)

function select(event: { index: number }) {
    current.value = event.index
}
</script>
```

要按稳定标识定位，给每一项提供唯一的 `value`，回写事件里的 `value`。步骤数较多时开启 `scrollable`。滚动项等宽，当前项变化时直接定位。长标题会换行。

## 纵向记录与头像

`#content` 为每项追加独立内容。记录类页面传 `:current="null"`，默认只显示中性细线。需要标记进度时传入对应的记录标识。同一人多次回复也使用不同的记录标识。

```vue
<template>
    <mio-steps direction="vertical" variant="avatar" :items="replies" :current="null">
        <template #content="{ index }">
            <text>{{ messages[index] }}</text>
        </template>
    </mio-steps>
</template>

<script setup lang="ts">
const replies = [
    { value: 'r1', avatar: '/static/lin.png', title: '小林', extra: '09:18' },
    { value: 'r2', avatar: '/static/xia.png', title: '小夏', extra: '09:32' }
]
const messages = ['封面标题能往下移一点吗？', '已经调整好了。']
</script>
```

- 横向只展示头像时，省略 `direction`、标题、附加信息和正文，保留 `avatar` 与标识即可。图片和回退占位由 [Avatar](../components/mio-avatar/types.ts) 处理。自定义头像可使用 `#icon`。
- 头像与其他节点共用线距，进度通过轨道和外环表达。头像始终可见，切换时不叠加填色、数字或完成图标。
- 只展开当前项时，在 `#content="{ isCurrent }"` 中组合 `<mio-collapse :expanded="isCurrent">`。内容变化会自然撑高连线。按钮、输入和收展不触发选步。

## 属性

| 属性 | 类型及默认值 | 用途 |
| --- | --- | --- |
| `items` | `string[]` 或 `StepsItem[]`，默认空 | 字符串作为标题。空列表不创建轨道 |
| `current` | `string`、`number` 或 `null`，省略时指向首项 | 匹配 `item.value ?? index` |
| `status` | `wait / process / finish / error`，默认 `process` | 指定当前节点的状态 |
| `direction` | `horizontal / vertical`，默认横向 | 决定布局和填充方向 |
| `variant` | `number / dot / avatar`，默认 `number` | 序号或图标、圆点、头像 |
| `size` | `small / medium / large`，默认中号 | 节点尺寸。圆点缩小仍保留点按区域 |
| `clickable`、`disabled` | 均默认 `false` | 开启点选、整组禁用点选。仍可滚动及操作独立内容 |
| `scrollable` | 默认 `false` | 仅横向启用滚动视口 |
| `color`、`finishIcon` | 默认主题色、保留原内容 | 激活色支持主题色名和十六进制。可指定序号模式下的完成图标 |
| `motion` | `full / essential`，默认 `full` | 必要动效直接落位，系统减少动态效果优先 |
| `rootClass`、`rootStyle` | 外部类和样式 | 作用于最外层，可分别覆盖和撤销 |

`StepsItem` 的可选字段有 `value`（字符串或数字）、`title`、`description`、`extra`、`icon`、`avatar`（均为字符串）、`status` 和 `disabled`。支持[配置继承](./mio-config-provider.md)的字段为 `size`、`disabled`、`motion` 和 `variant`。数据、选择与点击授权由实例提供。

## 插槽与事件

| 插槽 | 横向 | 纵向 |
| --- | --- | --- |
| `#icon` | 替换节点内部，保留轨道和外环 | 同横向 |
| `#title` | 节点下方居中 | 标题首行与节点对齐 |
| `#extra` | 标题行尾的短标签 | 标题右侧的时间、标签或操作 |
| `#description` | 标题下方说明 | 标题下方说明，可换行 |
| `#content` | 不调用，页面自行组织当前内容 | 逐项追加，保留标题、时间和描述 |

所有插槽接收 `{ item, index, value, status, isCurrent, disabled }`，`#icon` 另有 `size`（节点直径）和 `color`（当前前景色）。提供插槽后，该区域的所有分支由调用方输出。序号模式未提供 `#icon` 时，依次取已完成项的 `finishIcon`、单项 `icon`、序号。圆点默认不显示数字。

一次有效点选发出一次 `click({ item, index, value })`。字符串项归一为 `{ title }`。再次点选当前项也会通知。滑动、取消、禁用、点按附加区或正文都不选步。外部更新不补发事件。需要异步确认时，调用方负责丢弃过期结果。

## 节点与连线配色

在 `mio-steps` 上设置一次 `color`，整组已点亮的节点、已走过的连线、当前外环和进行中的默认标题都跟随这组颜色。可传主题色名或十六进制色。播放中换色不会重播，移除 `color` 恢复主题主色。未走过的连线保持中性轨道色。

`status="error"` 只改变对应节点、外环和标题提示，相邻线段仍按当前位置显示进度。需要区分类别或参与人时，可通过 `#icon`、`#extra` 或头像表达。

节点和 [Button](../components/mio-button/core/button-style.ts) 共用 [color.ts](../utils/mio/components/color.ts) 的 `solidLabelColors`，同时确定实底和黑白前景。当前标题使用文字按钮的取色规则，外环取同一色板的 `tintBorder`。切换主题时重新取色，位置与进度保持不变。在[示例页](../pages/component/steps.uvue)「外观与配置」中勾选「浅黄主题」，可以对照黑字和默认蓝底白字。

## 状态规则

- 严格区分数字和字符串。重复有效值只匹配首项，后续重复项不可选，开发环境给出提示。动态增删或重排时建议统一指定稳定标识。
- 先看 `item.status`，其次看当前项的 `status`，其余按位置推导。经过的节点完成，后续节点等待。单项覆盖只改变该节点，连线始终跟随 `current`。异常保留原标记，并在标题旁显示警告图标。
- `null` 或未匹配时没有当前项，保留显式单项状态。数据恢复后重新匹配原值。全部完成传最后一项的有效值和 `status="finish"`。末项仍是当前项，外环收起。`-1` 和 `items.length` 也可作为普通标识。

以有效值依次为 `0`、`'0'`、`3` 的 A、B、C 为例，未设置单项状态时结果如下。

| 输入 | A / B / C | 已经过的连线 | 当前外环 |
| --- | --- | --- | --- |
| 省略或 `:current="0"` | 进行中 / 等待 / 等待 | 无 | A |
| `current="0"` | 完成 / 进行中 / 等待 | A → B | B |
| `current="0" status="error"` | 完成 / 异常 / 等待 | A → B | B，异常色 |
| `:current="3"` | 完成 / 完成 / 进行中 | A → B → C | C |
| `:current="3" status="finish"` | 完成 / 完成 / 完成 | A → B → C | 无 |
| `:current="null"` 或值未匹配 | 等待 / 等待 / 等待 | 无 | 无 |

## 动效与首轮验收

线端与节点边缘默认留 8px，当前外环占其中 4px。位置紧凑时两侧留白等量收窄，保留至少 8px 的短线。较多步骤建议开启横向滚动。

等待轨道宽 2px，激活色沿流程方向填至 4px。每段连线用纯色填充，先快后慢。抵达线端后，节点整圆由等待色渐变为激活色，过半时数字或图标换色。回退时沿原路收回。

单步 240ms，序号和图标走线 144ms、上色 96ms。圆点和头像走线 180ms，剩余 60ms 用于圆点上色或当前外环显现。多步总时长最多 420ms，中间节点不停顿、不展开外环。快速改选时，连线从当前位置接续，外环从现有亮度继续变化。首次挂载、重排、切换布局、隐藏恢复和必要动效直接定位。

[绘制层](../components/mio-steps/parts/step-ink.uvue)和[传递逻辑](../components/mio-steps/core/motion.ts)共用一条 Mio Motion 数值轨道。常规布局无需读取尺寸。静止时无播放任务。自动化对照和真机复测范围见[首轮打磨](./mio-component-polish.md#steps-步骤条)。

## 替换旧入口

本次为公开接口变更。新版 `mio-steps` 使用 `items` 和 `current`，移除了旧版的 `count`、分页默认插槽和 `refresh()`。外部调用方如需保留多页表单，请在页面中维护各页的挂载和切换，再用同一个当前位置驱动步骤条。

仓库的[设置向导](../pages/user-setup/UserSetup.uvue)改用 App 私有的 [UserSetupTrack](../components/user-setup/UserSetupTrack.uvue)。原有的常驻插槽、容器量宽、300ms 位移与 `refresh()` 继续保留。该容器不进入 Mio UI 发布包。
