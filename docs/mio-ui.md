# Mio UI 接入与迁移

Mio UI 统一免费发布，包含普通实现、原生增强、玻璃效果和完整类型。随包组件以[发布清单](../scripts/mio-components.json)为准。原有模块 ID、标签、导入路径和属性默认值沿用原标准版。

[Modal](../components/mio-modal/mio-modal.uvue)、`Modal.show()`、[Calendar](../components/mio-calendar/mio-calendar.uvue) 和 [ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 已使用 [`mio-motion-transition`](./mio-motion-api.md#显隐组件试用)。Mio UI 随包提供 [Mio Motion](./mio-motion-api.md)，应用与组件共享一个引擎入口。[Slider](#滑块)、[Segmented](#分段器)、[Switch](#开关)、[Progress](#进度条) 和 [ProgressCircle](#环形进度条) 的自绘动效都已接入 Motion。升级时请移除 Slider 的 `motion-driver="legacy"`，默认自动选择执行路径。仍直接使用旧版 `mio-transition` 的应用请保留旧组件目录。

## 在本仓库开发

修改下表中间一列的源码，直接在 `pages/component/` 的 Demo 验证。打包脚本负责整理目录并转换导入路径。开发项目里不要再安装生成的 `mio-ui`，以免 easycom 匹配到两个同名组件。

| 内容 | 本仓库开发路径 | 外部工程安装后的路径 |
| --- | --- | --- |
| 公共组件 | `components/mio-button/mio-button.uvue` | `uni_modules/mio-ui/components/mio-button/mio-button.uvue` |
| 配置公共入口 | `shared/mio/config/index.ts` | `uni_modules/mio-ui/index.ts` 转发到 `shared/config/index.ts` |
| 轮播动画联动 | `shared/mio/pager-link.ts` | `uni_modules/mio-ui/index.ts` 导出 `usePagerLink` 和 `MioPagerLink` |
| 共享视图与上下文 | `shared/mio/` 下除 `motion/` 外的内容 | `uni_modules/mio-ui/shared/` |
| 动画引擎 | `shared/mio/motion/` | `uni_modules/mio-motion/` |
| 工具与主题 | `utils/mio/` | `uni_modules/mio-ui/utils/` |
| 样式 | `styles/mio/` | `uni_modules/mio-ui/styles/` |
| 模块元数据 | `scripts/mio-package.json` | `uni_modules/mio-ui/package.json` |
| 原生插件 | `uni_modules/mio-native-*/` | `uni_modules/mio-native-*/` |

例如，本仓库从 `@/components/mio-sheet/types` 导入 `MioSheetExpose`，从 `@/utils/mio/theme` 导入 `useMioTheme`。全局样式引用 `@/styles/mio/tokens.scss` 和 `@/styles/mio/typography.scss`。构建后，外部工程使用下节的模块路径。

### 组合与视觉迁移

库内开发列表、菜单和侧滑行时，可参考 [CellGroup 与 PressCell 的接入约定](./mio-cell.md)。

[通知设置示例](../pages/index/index.uvue) 演示了同级分组、表单内的局部操作和页面主操作。设计与验收方法见 [Mio 设计语言](../skills/mio-design/SKILL.md)。

- 默认输入框圆角由 20px 调整为 8px，与 20px 卡片和 12px 内距配合。独立胶囊表单仍用 `shape="round"`。需要保留原有 20px 外观时，可给普通输入框传 `root-style="border-radius:20px"`。
- 列表的常规单行文字、默认开关和小标签共用 52px 行高，长标题可自然撑高。单选和复选组的常规纵向选项改为 44px 独立触区，小号和横向项为 32px。检查曾为抵消组内空隙添加的外距及限高。
- 图形用色保留 `--mio-primary`、`--mio-success`、`--mio-warning`、`--mio-danger`。普通文字使用对应的 `-text`，白字实底使用 `--mio-primary-solid` 或 `--mio-danger-solid`。输入提示用 `--mio-placeholder-color`。升级时请一起更新主题样式。
- 按钮和标签等彩色实底使用[同一套黑白选字规则](../utils/mio/components/color.ts)。按当前主题的实际底色计算，白字对比度达到 2.1∶1 时用白字，低于该值时用黑字。渐变分别取黑字和白字在两端的最低对比度。若两种字都不足 2.1∶1，选最低对比度较高的一种。这个分界允许部分实底低于普通小字的 4.5∶1 目标。需要更高对比度时，可选淡底或加深实底。

### 卡片里的拖动与裁剪

[`mio-card`](../pages/component/card.uvue) 默认允许内容溢出。开关和滑块可以越过卡片边缘回弹，封面、按压底色和 Android 波纹各自沿圆角裁剪。

```vue
<mio-card title="工作通知" extra="仅工作日" hover @click="openSettings">
  <template #action><mio-switch v-model="enabled" /></template>
  <view class="mio-overflow-visible" @touchstart.stop @pointerdown.stop @click.stop>
    <mio-slider v-model="volume" :disabled="!enabled" />
  </view>
</mio-card>

<mio-card title="提醒方式" :body-padding="0">
  <mio-list variant="transparent">
    <mio-list-item title="应用内消息" :hover="false">
      <template #action><mio-switch v-model="inApp" /></template>
    </mio-list-item>
  </mio-list>
</mio-card>
```

- **标题与操作**　`title`、`extra`、`footer` 分别可用同名插槽替换。说明较长时用 `header-layout="vertical"` 放到标题下方。`#extra` 跟随整卡点击，`#action` 固定在右侧，独立处理点击和按压。正文、页脚里的独立控件可像上面的滑块一样在外层拦截事件。
- **内容与细线**　`#cover` 贴合顶部两角，单独使用时裁剪四角。默认插槽为正文。标题栏、正文和页脚之间各画一条 0.5px 细线。省略正文时不留内距，标题栏与页脚之间只有一条线。`:divider="false"` 可关闭这些线。微信小程序切换有无正文时，按[示例](../pages/component/card.uvue)在组件上分支，避免空插槽仍占位。
- **尺寸与裁剪**　默认圆角 20px，正文内距 12px。内嵌可选卡片用 `:radius="8"` 保持同心。正文内距为 0 时，头尾文字与贴边列表的 16px 起点对齐。`:overflow-visible="false"` 让整卡沿外壳裁剪。`root-style` 中的 `overflow` 和圆角优先。
- **额外容器**　卡片允许溢出时，分段器、开关和滑块外的每层布局 `view` 仍可能裁掉拉伸部分。在页面或组件的 SCSS 中引入 `@import '@/uni_modules/mio-ui/styles/overflow-visible.scss';`，给这些布局层加上 `mio-overflow-visible`，或在各自的样式中设置 `overflow: visible`。直接放在卡片正文或 `#action` 里无需额外设置。滚动窗口保留裁剪，在窗口内留出拉伸空间。
- **点击与选中**　`hover` 默认关闭，只控制按压反馈。滑动或中断后不会补发整卡点击。`disabled` 关闭整卡点击和反馈，内部控件仍可独立使用。普通卡片通过 `selectable` 预留描边，`selected` 由调用方更新。原生玻璃忽略这两项。

### 公共 token 与阴影

判断一个值放在哪里，先看它应该跟谁一起变。

| 适用范围 | 维护位置 | 例子 |
| --- | --- | --- |
| 跨组件、用途一致 | [公共样式](../styles/mio/tokens.scss) 和 [脚本尺度](../utils/mio/tokens.ts) | 常规和紧凑触区用 `--mio-hit-size`（44px）和 `--mio-hit-size-compact`（32px）。列表图标及分隔线缩进共用 24px 图标尺寸。 |
| 组件内部需要联动 | 组件目录下的 `tokens.scss`、`tokens.ts` 或现有布局模块 | 单选内点按外圈直径推导。验证码单格的 44px 独立于公共触区。 |
| 单处绘制或光学校正 | 保留在使用处，必要时注明依据 | 分隔线的 1px、图标的视觉偏移。 |

修改公共尺度后运行 `npm run mio:test` 核对样式和脚本。列表基准行高从 [metrics.scss](../styles/mio/metrics.scss) 取值，脚本按文字行高与上下内距计算。侧滑删除按当前行的实际高度收起。

在样式里直接使用 `box-shadow: var(--mio-shadow-sm)`。四档阴影由 [color.ts](../utils/mio/components/color.ts) 统一生成，跟随深浅主题切换。脚本需要具体值时，从 `lightPalette` 或 `darkPalette` 读取对应字段。

| CSS 变量 | 色板字段 | 纵向偏移 | 模糊半径 | 亮色 / 暗色不透明度 |
| --- | --- | ---: | ---: | ---: |
| `--mio-shadow-sm` | `shadowSm` | 0 | 8px | 14% / 40% |
| `--mio-shadow-md` | `shadowMd` | 0 | 12px | 15% / 45% |
| `--mio-shadow-lg` | `shadowLg` | 0 | 16px | 16% / 50% |
| `--mio-shadow-up-sm` | `shadowUpSm` | -4px | 16px | 12% / 36% |

#### 从旧变量迁移

旧名称已移除。项目中引用或覆盖过下列变量时，请同步更新。多个旧变量合并后，如需只改变一个组件的外观，可在组件局部设置样式。

| 原变量 | 现用值 |
| --- | --- |
| `--mio-shadow-float` | `--mio-shadow-lg` 保留原效果，可按需要改用小档或中档 |
| `--mio-switch-off-bg`、`--mio-input-bg` | 分别使用 `--mio-inactive-bg`、`--mio-emphasis-bg` |
| `--mio-card-pad-x`、`--mio-card-pad-y`、`--mio-form-gap`、`--mio-list-icon-gap` | `--mio-gap-md` |
| `--mio-list-pad-x`、`--mio-list-pad-y` | 分别使用 `--mio-gap-lg`、`--mio-row-pad-y` |
| `--mio-list-title-margin` | 上、左右、下依次取 `gap-lg`、`gap-lg`、`gap-sm` |
| `--mio-btn-pad-y` | `--mio-control-pad-y` |
| `--mio-click-dot-border` | 验证码组件内部按主题计算 |

脚本里的 `MIO_LIST_PAD_X`、`MIO_LIST_PAD_Y`、`MIO_LIST_ICON_GAP` 分别改用 `MIO_GAP_LG`、`MIO_ROW_PAD_Y`、`MIO_GAP_MD`。色板字段 `shadowFloat`、`switchOffBg`、`inputBg`、`navBg` 分别改用 `shadowLg`、`inactiveBg`、`emphasisBg`、`subtleBg`。树空态高度、抽屉玻璃染色、裁剪遮罩、滚轮渐隐和验证码描边由各自组件维护。

### 文本展示

[`mio-text`](../components/mio-text/mio-text.uvue) 默认完整换行，`align` 可选 `start`、`center`、`end`。用 `overflow="ellipsis"` 开启省略，默认单行，传 `lines` 指定最大行数。正数向下取整，小于 1 或非有限值按一行处理。多行和可展开正文保留原文换行，普通单行与跑马灯将连续换行转为空格。

```vue
<mio-text :text="description" align="center" />
<mio-text :text="title" overflow="ellipsis" />
<mio-text :text="description" overflow="ellipsis" :lines="2" />
<mio-text text="周六 10:00 出发" decoration="underline" strong />
<mio-text text="原定周六 09:00 出发" size="sm" decoration="line-through" />
```

`decoration` 默认 `none`。字号与行高随 `size` 成对变化，`color` 设置文字颜色，`root-class` 与 `root-style` 设置外层窗口。Web 多行尾部省略时，居中和右对齐先用完整宽度排版，只有省略号越界才为它留位。

`lines` 只影响 `ellipsis`。完整用法见[属性类型](../components/mio-text/types.ts)与[交互示例](../pages/component/text.uvue)。

#### 手机排版预设

`variant` 为整段纯文本选择字号、行高、字重和默认颜色。页面负责段间留白，组件不加外边距。手机页面可从 `h1`、`h2`、`body` 和 `caption` 开始。紧凑卡片常用 `h4` 和普通文字。

| `variant` | 适用内容 | `size` | 字号 / 行高（px） | 字重 | 默认色 |
| --- | --- | --- | --- | --- | --- |
| 省略 | 普通界面文字 | `base` | 15 / 20 | 400 | `emphasis` |
| `h1` | 页面主标题 | `2xl` | 28 / 33 | 700 | `emphasis` |
| `h2` | 章节标题 | `xl` | 22 / 27 | 700 | `emphasis` |
| `h3` | 小节标题 | `lg` | 17 / 22 | 700 | `emphasis` |
| `h4` | 卡片小标题 | `base` | 15 / 20 | 600 | `emphasis` |
| `h5` | 紧凑标题 | `sm` | 13 / 17 | 600 | `emphasis` |
| `h6` | 辅助分组 | `sm` | 13 / 17 | 600 | `secondary` |
| `body` | 阅读正文 | `lg` | 17 / 22 | 400 | `emphasis` |
| `caption` | 辅助说明 | `sm` | 13 / 17 | 400 | `secondary` |
| `footnote` | 简短、非关键注脚 | `2xs` | 11 / 13 | 400 | `secondary` |

```vue
<mio-text text="周末自然观察活动指南" variant="h1" />
<mio-text text="自然观察小组 · 周六上午" variant="caption" />
<mio-text text="行程安排" variant="h2" />
<mio-text :text="itinerary" variant="body" overflow="ellipsis" :lines="3" expandable />
<mio-text text="请自备饮用水和午餐" variant="body" mark />
<mio-text text="周六10:00出发" strong italic mark />
<mio-text text="已报名" variant="caption" color="success" />
<mio-text text="MIO-2607" code selectable copyable />
<mio-text text="原定周六 09:00 出发" color="secondary" italic decoration="line-through" />
```

- `size`、`strong` 和 `color` 分别覆盖预设。短标题可用 `size="3xl"` 选 34 / 39。省略 `strong` 沿用预设，传 `true` 用 600，传 `false` 恢复 400。撤销覆盖后恢复当前预设。`italic` 与 `decoration` 可叠加，斜体效果取决于平台字体。
- `color` 支持 `emphasis`、`secondary`、`tertiary`、`fourth`、`disabled` 和 `primary`、`success`、`warning`、`danger`，也接受原来的 CSS 变量和自定义色。状态色使用 [color.ts](../utils/mio/components/color.ts) 根据明暗主题校正的文字色。浅灰的 `fourth` 与 `disabled` 只用于弱提示或不可用内容。
- `mark` 为每行文字添加半透明暖色底，展开和收起入口单独着色。中英文、数字混排时保留原文空格。iOS 上叠加 `italic` 时，[行内标记单独绘制底色](../skills/cross-platform-pitfalls/references/ios.md#斜体标记在混排交界处出现深色条)，让各段底色保持一致。
- `code` 使用半透明中性底、圆角和左右内距，优先使用系统等宽字体。两者同时开启时使用 `code`。标记与代码分别使用主题色板的 `markBg` 和 `codeBg`，对应 `--mio-mark-bg` 和 `--mio-code-bg`。玻璃背景会透出下层色彩，优先保留默认前景色。
- `decoration` 默认由平台绘制。仅 iOS App 的[静态单行代码](../skills/cross-platform-pitfalls/references/ios.md#等宽代码混排时装饰线高低不齐)统一下划线和删除线的位置，包括自动换行时实际只占一行的代码。多行、省略位置为首部或中间、收展和跑马灯沿用系统装饰线，混排时线位可能略有差异。
- 两种底色都支持省略、收展、滚动、选择和复制。为保留文字底色，开启 `mark` 或 `code` 时跳过扫光。鸿蒙的斜体也跳过扫光。

更新 `text` 会直接显示新文案。升级时请移除 `transition` 属性和 `MioTextTransition` 类型引用。原来叠加扫光的用法可以只保留 `effect="shimmer"`，两轮之间的停留时间改由 `shimmer-interval` 指定，默认 0。

#### 跑马灯与整段扫光

```vue
<mio-text :text="notice" overflow="marquee" :active="playing" static-ellipsis />
<mio-text text="正在整理活动记录…" effect="shimmer" />
```

- `overflow="marquee"` 将换行转为空格，只在文字超宽时循环滚动。默认等待 350ms，以每秒 30px 移动，前后两份文字的默认间隔为 24px。可用 `:speed="40" :gap="0"` 调整速度和间距。`static-ellipsis` 控制等待和停止时的省略号。
- `effect` 默认 `none`。启用 `shimmer` 后，光带在 1.8 秒内扫过整段笔画，保留背景与字间空白。用 `shimmer-interval` 指定两轮之间的停留毫秒数，默认 0，首轮立即开始。需要默认的 `overflow="wrap"` 和能完整放入一行的文字。长文、显式换行、纯空白或平台缺少文字绘制能力时跳过扫光。指定 `color` 时支持[语义色](#手机排版预设)及三位或六位十六进制色，其他颜色及与光带相同的颜色按原样显示。显式省略或滚动优先。
- `active` 默认开启。手动关闭会让跑马灯回到开头、扫光恢复静态。离屏或进入后台会暂停，返回可见区域后继续。应用、局部配置或系统偏好关闭连续动效时也会恢复静态。

#### 行内展开与复制

```vue
<mio-text :text="description" overflow="ellipsis" :lines="3" expandable />
<mio-text v-model:expanded="expanded" :text="description" overflow="ellipsis"
  :lines="3" expandable expand-text="查看全文" collapse-text="收起全文" />
<mio-text :text="filename" overflow="ellipsis" ellipsis-position="middle"
  selectable copyable @copy="onCopy" @copy-error="onCopyError" />
```

- `expandable` 默认关闭。上例正文超过三行时，第三行末尾显示「… 展开」。组件按实际排版为省略号、间距和操作文案留位，刚好三行时不显示入口。展开后「收起」跟在全文末尾。传 `hide-collapse` 可隐藏它，仍能从外部收起。
- 省略 `expanded` 时组件自行切换，换文后恢复收起。传入时以调用方的值为准。点击行内操作依次发出 `update:expanded`、`change`，参数都是目标布尔值。外部赋值不重复发事件。
- 行内收展只改变高度，[Collapse](#折叠容器) 复用省略文和全文的实测高度。展开时立即显示全文，收起到位后一次显示省略文和「展开」。文案或可用宽度变化时按新排版直接落位。`text.motion` 设为 `essential` 或系统开启减少动态效果时直接切换。
- `ellipsis-position` 默认 `end`，`start` 保留末尾，`middle` 保留两端。只有可展开文本及首部、中间省略会挂载隐藏文字来确定截断位置。极窄时优先保留可操作的入口，文案过长可能换行。持续无法取得有效尺寸时显示完整正文。
- `selectable` 开启平台的文字选择。非空文本设置 `copyable` 后，右侧显示「复制」。写入成功通过 `copy` 返回点击时的完整原文，保留换行且不含额外的省略号和操作文案。写入失败触发 `copy-error`。

### 分割线

[`mio-divider`](../components/mio-divider/types.ts) 默认绘制半透明细实线，浅色主题用 7% 黑，深色主题用 9% 白。可用 `type="dashed"` 或 `type="dotted"` 切换线型，`:hairline="false"` 使用常规线宽。`no-margin` 取消外侧留白。通过 `root-style` 的 `border-color` 修改线色，撤销后恢复主题色。

```vue
<mio-divider />
<mio-divider text="未读消息" position="left" />
<mio-divider :text="notice" />
<mio-divider :text="notice" overflow="ellipsis" />
<mio-divider :text="notice" overflow="marquee" />
<mio-divider vertical />
```

- 横线使用 [Text](#文本展示) 排版。`overflow` 默认 `wrap`，文字逐行居中，线段对齐整块文字的垂直中点。`position` 控制内容位置，支持 `left`、`center`、`right`。两端各保留至少 10% 宽度，文字占满剩余空间时自然居中。
- `ellipsis` 单行尾部省略。`marquee` 仅在超宽时滚动，遵循 [Text 的动效偏好](#应用与局部配置)，关闭动效时回退到单行省略。
- 无插槽且文案为空或只有空白字符时显示整线。竖线忽略文字和插槽。上述情况均不挂载 Text。
- 默认插槽优先于 `text`。插槽自行控制内容的宽度、排版和溢出。动态切换时，像[示例页](../pages/component/divider.uvue)一样把条件放在组件上。只隐藏插槽内容可能保留两侧间距，微信还会[固定登记条件插槽](../skills/cross-platform-pitfalls/references/weixin.md#条件默认插槽与图片换源)。

```vue
<mio-divider v-if="saved">
  <mio-tag text="已收藏" icon="star" size="small" />
</mio-divider>
<mio-divider v-else :text="title" />
```

### 间距布局

[Space](../components/mio-space/README.md) 用 Flex 的行列间距排列直接子项。默认横排，占满父级宽度，间距 8px。下面的标签在空间不足时换行，水平间距 12px、行距 6px。

```vue
<mio-space wrap :gap="['md', 6]">
  <mio-tag v-for="name in names" :key="name" :text="name" />
</mio-space>
```

用 `direction="vertical"` 竖排，用 `inline` 让整组按内容定宽。普通横排时，给两个直接子项设置 `flex: 1; min-width: 0` 即可平分余宽。[交互示例](../pages/component/space.uvue)可切换间距、换行、对齐、外壳样式和局部配置。

迁移到使用 uni-app x 5.41 原生间距的新版 Space 时，删除 `mio-space-item` 和 `native-gap`。把循环、条件、键和单项样式移到实际子项。需要同一列容纳多个节点或给铺满宽度的按钮分配列宽时，使用普通 `view`，详见[分配宽度](../components/mio-space/README.md#分配宽度)。

### 折叠容器

[Collapse 示例](../pages/component/collapse.uvue)展示完整收展、保留部分高度、等高替换、异步内容和嵌套。用 `expanded` 控制展开，触发按钮和数据请求由调用方管理。把默认插槽留在组件内，收起过程中它仍需参与绘制。

```vue
<mio-button :text="open ? '收起' : '展开'" @click="open = !open" />
<mio-collapse :expanded="open" :refresh-key="loading" :reveal-key="resultVersion">
  <mio-loading v-if="loading" :paused="!open" />
  <text v-else>{{ detail }}</text>
</mio-collapse>
```

- 省略 `expanded` 时默认展开，首次布局直接显示，后续内容增减会带动下方布局平滑移动。设置 `appear` 可播放首次展开。
- `collapsed-height` 按 px 指定收起后保留的高度，上限为内容高度。默认保留 0px，插槽保持挂载。开启 `destroy-on-collapse` 只在完全收起后释放插槽。部分收起期间始终保留内容。
- 内容按自然高度排版。用 `root-class` 和 `root-style` 装饰内容层，内距与边框计入量测。已知总高度时可传 `content-height` 跳过量测，传 0 也生效，撤销后恢复自动量测。
- 微信等缺少尺寸监听的环境，给 `refresh-key` 绑定影响排版的状态。图片加载、异步子组件更新等场景可通过 [MioCollapseExpose](../components/mio-collapse/types.ts) 的 `refresh()` 主动重测。嵌套的 Collapse 自动同步高度。
- 收展和内容揭示共用弹簧。默认时长 `duration` 为 360ms，刚度 `stiffness` 为 360，阻尼 `damping` 为 38，初始速度 `velocity` 为 0。这四项和 `motion` 均可在 `collapse` 配置中逐项设置，实例属性优先。例如 `<mio-collapse :damping="32">` 只覆盖阻尼。时长为 0、仅必要动效或系统减少动态效果时直接落位。
- `duration` 控制结束时间，弹簧参数决定接近目标的速度。只延长时长，前段仍可能很快展开。示例的「慢速」将默认动作放慢 2.5 倍，使用 `{ duration: 900, stiffness: 57.6, damping: 15.2, velocity: 0 }`。
- 开始切换时发送 `expand` 或 `collapse`，最终落位后发送 `expanded` 或 `collapsed`。中途折返只完成最后的方向。`resize(height, duration)` 报告初始或变化后的目标高度（px）和过渡时长（ms）。等高替换不会重复发送 `resize`。

#### 内容替换与逐帧通知

请求完成后更新插槽数据，同时递增 `resultVersion`。保持 Collapse 的 Vue `key` 稳定，让加载行和结果复用同一个容器。常驻内容放在外面。

| 操作 | 效果 |
| --- | --- |
| 更改 `reveal-key`（字符串或数字） | 展开时从当前占位过渡到新高度，新内容从顶部向下揭示、下滑并渐显。52px 换成 52px 也会播放。自动高度会读取新插槽，无需再改 `refresh-key` |
| 只改 `content-height` 或自然高度变化 | 平滑调整占位。揭示途中换行会从已显示的位置接续 |
| 更改 `refresh-key` 或调用 `refresh()` | 重新量测自动高度，同高内容保持原状 |

首次挂载由 `appear` 控制。收起或页面隐藏时改变版本不会补播。替换内容本身不触发开合事件。

**在滚动区内揭示长内容**时，可用 `max-reveal-height` 传入当前区段能显示的高度（px）。`content-height` 仍传完整内容高度，也可省略并自动量测。下面的[示例](../pages/component/collapse.uvue)每行 52px，窗口可显示三行。

```vue
<scroll-view direction="vertical" style="height: 156px">
  <mio-collapse :reveal-key="version" :max-reveal-height="156"
    :content-height="items.length * 52">
    <view v-for="item in items" :key="item.id" style="height: 52px">
      <text>{{ item.label }}</text>
    </view>
  </mio-collapse>
</scroll-view>
```

- 从一行换到七行时，占位从 52px 展到 156px。从三行换到七行时，占位保持 156px。两种情况下，新内容都从顶部揭示到 156px，结束时直接恢复 364px 全高，可以滚动到末项。请在外层已限制可见高度的滚动区使用该属性，避免恢复全高时推移下方内容。
- 上限只用于 `reveal-key` 触发的换文。播放中修改或撤销上限会从当前进度接续，单独修改上限不会重新播放。0 表示换文直接显示，负数和非有限值按未设置处理。普通开合、首次入场和单纯的高度变化不受影响。

需要同步浮层位置时监听 `@resize-frame`。回调接收一个 [MioCollapseFrame](../components/mio-collapse/types.ts)，其中 `height` 是当前帧的外层占位，`targetHeight` 是预计落点，单位均为 px。等高揭示时两个值相等。普通使用可省略监听，每轮过渡开始时检查订阅。

限高揭示时，`resize` 和 `resize-frame.targetHeight` 使用最终全高。恢复全高只产生一次 `end`，没有第二轮过渡。

| `phase` | 时机 |
| --- | --- |
| `start` | 首帧前提供起始高度和目标，便于提前选择浮层方向 |
| `update` | 播放过程中同步当前高度，途中改目标时也会更新 `targetHeight` |
| `end` | 本轮完成，两个高度相等。零时长和减少动效时，开始后直接完成 |
| `cancel` | 折返、再次替换、隐藏或卸载中断本轮，报告中断位置和原目标 |

每轮开始后以 `end` 或 `cancel` 收尾。折返和再次替换先取消旧轮，再从当前高度开始新一轮。只关心最终尺寸时用 `@resize` 即可。

### 列表与列表项

[分组示例](../pages/component/list.uvue)可切换外观、行内操作和分隔线。点底部的[数据与虚拟滚动](../pages/component/list-data.uvue)可以试用一万条混合高度数据。普通分组直接写默认插槽，可以混放 [ListItem](../components/mio-list-item/types.ts)、复选组和其他内容。

```vue
<mio-list variant="plain" title="通用" footer="关闭推送后仍可在应用内查看消息。">
  <mio-list-item title="界面与显示" value="跟随系统" arrow @click="openAppearance" />
  <mio-list-item title="新消息通知" description="选择接收时段" @click="openPeriods">
    <template #action><mio-switch v-model="enabled" /></template>
  </mio-list-item>
</mio-list>
```

- **外观**　默认 `card` 有底色和圆角。`plain` 平铺到父容器两侧，分隔线延伸到右边缘，适合放在无水平内距的页面。`transparent` 透出页面底色。`title`、`#title`、标题右侧的 `#extra` 和 `footer`、`#footer` 都在内容区外。`root-class` 与 `root-style` 沿用原来的内容区落点。
- **行内容**　`title` 与 `value` 默认左右排列，数字 0 正常显示。`description` 跟在标题下，`extra` 跟在值下。`layout="vertical"` 把值移到标题和说明下方。`align="top"` 让图标、内容、操作与箭头顶部对齐。`required` 只显示星号。图标、标题、说明、值、辅助文字和箭头均可用同名插槽替换。`arrow` 开启内置箭头，`arrow-direction` 可选 `right`、`left`、`up`、`down`。
- **行操作**　`#value` 用于展示，`#action` 放开关、按钮等独立操作，点击该区不会再触发行点击。`:hover="false"` 只关反馈，`disabled` 同时关闭整行点击。插槽控件自己的禁用状态由调用方传入。滚动、折返、多指和取消手势不提交行操作。
- **开关回弹**　组标题右侧的 `#extra` 和行内的 `#action` 都允许控件向左右伸出插槽。行右侧默认留出 16px，自绘开关的轨道最多外拉 6px。紧凑行若贴着虚拟视口或开启裁切的外层容器，需在容器内给开关留出回弹空间。
- **整行长按**　在 `mio-list` 中用一个 `mio-popover-trigger` 包住一个 `mio-list-item`。默认由触发器提供按压反馈，行的 `hover` 仍可显式开启。完整写法见[长按菜单](#长按菜单)。
- **分隔线**　普通单行默认 52px，内容可以撑高。普通列表使用 [CellGroup](./mio-cell.md) 在相邻行之间独立绘制分隔线，线高按 0.5px 对齐到物理像素，计入组高。默认从下一行标题起点开始，首行上方留空。行上显式传 `:divider="true"` 可显示首线，传 `:divider="false"` 可隐藏该行顶线。`:divider-inset="0"` 让线从左缘开始。组外的 ListItem 默认显示自己的顶线。
- **按压反馈**　普通列表和虚拟列表中的 ListItem 默认居中融合，高亮向上下各填相邻分隔线的一半，奇数个物理像素时上方多填一个。按压前后行距保持不变。Android App 保留分隔线，波纹限于内容行。Web 上鼠标、笔或手指松开、移出或取消时立即撤销高亮。Android 保留原生和自绘波纹，波纹不可用时回退到普通按压底色。点击或拖动 `#action` 中的控件不会触发行按压。
- **内容裁切**　默认允许行内控件和预览阴影越出分组边界。给 `mio-list-item` 设置 `root-class` 或自定义圆角时，`#action` 和 `#value` 里的控件仍可伸出边缘回弹。需要连同内容一起裁切时用 `<mio-list :overflow-visible="false">`。虚拟列表仍由滚动视口裁切。
- **按压圆角**　`card` 首行的按压底色和波纹沿上圆角绘制，末行沿下圆角绘制，单行保留四角。用列表 `root-style` 的 `borderRadius` 统一调整分组圆角，或用行的 `root-style` 单独设置。
- **配置**　[应用或局部配置](#应用与局部配置)可指定 `list.variant`、`list.overflowVisible` 和 `listItem.hover`、`divider`、`dividerInset`、`motion`。Android 在 `motion="essential"` 下只显示按压底色。显式 `false` 和 `0` 优先，撤掉后恢复继承。

#### 列表单选和多选

在 [CheckboxGroup](../pages/component/checkbox.uvue) 或 [RadioGroup](../pages/component/radio.uvue) 上加 `variant="list"` 即可整行选择。组内直接放对应选项，分隔线和按压反馈沿用普通列表。选中后默认在右侧显示对勾，设 `icon-position="left"` 可移到左侧。未选中时保留图标位置，文字和分隔线不会随勾选移动。

```vue
<mio-checkbox-group v-model="channels" variant="list">
  <mio-checkbox value="push" label="应用推送" />
  <mio-checkbox value="mail" label="电子邮件" />
</mio-checkbox-group>

<mio-radio-group v-model="delay" variant="list" icon-position="left">
  <mio-radio :value="0" label="立即提醒" />
  <mio-radio :value="5" label="5 分钟后" />
</mio-radio-group>
```

列表固定纵排，`size` 调整对勾大小。选项的默认插槽可以替换标签，`#icon` 可按 `checked`、`disabled`、`readonly` 和 `size` 自定义图标。组级 `#custom` 优先接管布局。省略 `variant` 时保留普通选项和 `direction` 排列方式。

#### 展开行

用 `#expand` 放摘要下方的整行详情，`expanded` 默认关闭。展开状态由调用方管理，列表循环时请按稳定键记录。插槽保持挂载，只切换 `expanded`，以便收起和中途折返时继续播放动画。

```vue
<mio-list-item title="个人简介" arrow :arrow-direction="expanded ? 'up' : 'down'"
    :expanded="expanded" @click="expanded = !expanded">
    <template #expand>
        <text class="mio-t-lg mio-c-tertiary">用照片记录下班路上的风景。</text>
    </template>
</mio-list-item>
```

展开和收起默认使用 288ms 的 Collapse 动画，必要动效或系统减少动态效果时直接切换。省略 `#expand` 的行不创建折叠容器。普通内容换行仍然自然撑高。

#### 动态高度虚拟滚动

把数组传给 [List](../components/mio-list/types.ts) 的 `items`，用 `#item` 接收原数据和从 0 开始的下标。普通数据列表和虚拟列表可以共用这个插槽。空数组显示 `#empty`。省略 `#item` 时，默认以只读行展示字符串、数字或对象的 `title`，保留分隔线配置。需要整行点击或插槽操作时，在 `#item` 中使用 `mio-list-item`。

```vue
<template>
  <mio-list ref="feed" virtual :items="notes" item-key="id" :root-style="{ height: '320px' }">
    <template #item="{ item, index }">
      <mio-list-item :title="(index + 1) + ' · ' + item.title" :description="item.summary" />
    </template>
    <template #empty><mio-empty size="small" text="还没有手记" /></template>
  </mio-list>
  <mio-button text="回到开头" @click="feed?.scrollToIndex(0)" />
</template>

<script setup lang="ts">
import type { MioListExpose } from '@/uni_modules/mio-ui/components/mio-list/types'

const feed = ref<MioListExpose | null>(null)
const notes = ref([
  { id: 1, title: '第一班渡轮', summary: '' },
  { id: 2, title: '雨后的老街', summary: '橱窗上的水珠映着路灯。' }
])
</script>
```

`virtual` 默认关闭，配合 `items` 使用。开启后只需限定**视口高度**，可通过内容区样式指定，或让它填满有界的纵向弹性容器。每项按内容排版，不需要 `item-height` 或页面测量。默认插槽中的 `v-for` 仍由调用方完整渲染。要虚拟化已有列表，请把循环数组移到 `items`，把行模板移到 `#item`。

虚拟列表使用原数组下标判断首行。每个 `#item` 中的第一条 `mio-list-item` 提供分隔线开关和缩进，自定义内容可以自行处理。分隔线放在单元高度以内，按压、回收和再次显示都不会额外增加行高。

整页长列表建议像[数据示例](../pages/component/list-data.uvue)一样，在 `pages.json` 中为当前页设置 `disableScroll: true`，让列表接管纵向滚动。特别是需要下拉刷新时，避免外层页面在列表到顶时接走下拉手势。

- `item-key` 接受字段名或 `(item, index) => string | number`。默认读取 `id`、`key` 或原始值。缺失或重复时按位置兜底，同位置换成另一对象会撤销该兜底行的旧触点。排序、头插和换页请提供稳定且唯一的键。选中、展开及输入状态按键放在数据或页面中。不同结构需要分开复用时，可用 `item-type` 函数返回非负整数。只有使用 `list-view` 的虚拟列表会调用它，普通列表和微信小程序跳过此回调。
- `scrollToIndex(index)` 与 `scrollToKey(key)` 返回是否接受定位。普通模式、越界下标或找不到键时返回 `false`。可用 `scroll-top` 指定像素位置，`show-scrollbar` 控制滚动条，`@scroll` 和 `@scrolltolower` 接收滚动事件。
- 虚拟列表自带滚动容器，与 [RefreshScroll](#下拉刷新与分页) 共用下拉刷新提示和轻震偏好，分页使用 `mio-load-more`。传入返回 Promise 的 `refresh` 或 `load-more` 即可独立启用下拉或分页，同一时间只执行一种请求。分页失败后点页脚重试，末页传 `:has-more="false"`。用 `lower-threshold` 调整预加载距离（默认 50px），`:refresher-enabled="false"` 暂停下拉。
- 切换 `source-key` 会回到 `scroll-top` 指定的位置（默认顶部），取消旧行按压，重置请求状态并清除微信端的行高缓存。若换源后需要跳到指定项，等 `nextTick()` 提交新数据源再调用定位方法。页面仍需丢弃旧请求返回的数据。普通列表需要滚动和刷新时，可放进 RefreshScroll。
- App 和 Web 使用 [内置 list-view](https://doc.dcloud.net.cn/uni-app-x/component/list-view.html)。App 自定义基座需要包含 `uni-list-view`。在 HBuilderV 5.38 Alpha 的[微信编译产物](../skills/cross-platform-pitfalls/references/weixin.md#list-view-编译成-scroll-view)中，组件只提交视口附近的行，内部批量测高并修正占位。远处未渲染的高度会在行出现后校正。

### 侧滑操作

[SwipeAction](../components/mio-swipe-action/types.ts) 把默认插槽整行移开，露出左侧或右侧的操作。已有的 `{ text, event }` 仍可使用，继续拖动默认只会展开。操作按数组顺序从左到右显示，右侧最外项是最后一项，左侧最外项是第一项。

在普通 List 中，把 SwipeAction 直接放在列表下，用稳定的行键即可。列表会自动省略末行底线，增删和换序时无需维护下标。

```vue
<mio-list>
  <mio-swipe-action v-for="row in rows" :key="row.id" :actions="row.actions"
    @action="action => onAction(row, action)">
    <mio-list-item :icon="row.icon" :title="row.title" @click="showRow(row)" />
  </mio-swipe-action>
</mio-list>
```

独立使用时，下面的例子保留侧滑行的底线，关闭正文自己的顶线。

```vue
<template>
  <mio-swipe-action v-if="visible" ref="row" :actions="actions" :loading="busy" @action="run">
    <mio-list-item title="整理会议纪要" :value="time" :divider="false" />
  </mio-swipe-action>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { SwipeAction, SwipeActionHandle } from '@/uni_modules/mio-ui/components/mio-swipe-action/types'

const row = ref<SwipeActionHandle | null>(null)
const visible = ref(true)
const busy = ref(false)
const time = ref('09:30')
const actions: SwipeAction[] = [
  { text: '延后', event: 'later' },
  { text: '删除', event: 'delete', icon: 'trash', type: 'danger',
    confirm: true, confirmText: '确认删除', fullSwipe: 'confirm' }
]

async function run(action: SwipeAction) {
  if (action.event === 'later') {
    time.value = '明天'
    return
  }
  if (action.event !== 'delete' || busy.value) return
  busy.value = true
  try {
    // 有异步请求时，等待成功后再调用 remove。
    await row.value?.remove()
    visible.value = false
  } finally {
    busy.value = false
  }
}
</script>
```

- **按钮**　`text` 和同侧唯一的 `event` 必填。传 `icon` 显示圆钮，省略则显示文字胶囊。`side: 'left'` 在右滑时露出，省略时左滑露出。`disabled: true` 保留该按钮的位置，禁止点按和全滑。`color` 优先于 `type`。
- **窄行**　空间不足时优先截断长文案。建议使用短动词或图标，给每个操作留足点按空间。确认时可点正文取消。行宽变化会重新排列按钮，保留当前确认或加载状态。
- **松手策略**　仅最外项的 `fullSwipe` 生效。`'execute'` 在越过门槛后松手提交，`'confirm'` 先显示确认按钮。回拉至恢复淡色即取消本次全滑。`confirm` 单独控制点按是否需要确认。不可恢复的删除建议两条路径都要求确认。
- **事件与句柄**　`@action` 回传原操作对象和其中的 `data`。`open('left' | 'right')` 只展开，默认右侧。`close()` 收起本行。`@open` 携带方向，`@close` 报告收起。同页一次只展开一行。
- **自动收起**　点按提交时立即触发 `@action`，按钮保持实色 80ms 后开始收起。全滑直接执行和手动调用 `close()` 不加这段停留。
- **异步操作**　在 `@action` 回调中立即将 `loading` 设为 `true`，当前按钮显示加载指示，整行锁定。请求结束后设为 `false`，点按触发的操作从此时起再停留 80ms，然后自动收起并保留列表项。可左滑示例中的「项目评审」，点按「同步」体验。
- **异步删除**　删除成功时先 `await row.remove()`，再更新列表数据。失败时清除加载即可收起重试。`remove()` 只负责收起行高，重复调用返回同一个 Promise。撤销由调用方放回数据。
- **分隔线**　普通 List 中，侧滑行下方的线由该行 SwipeAction 的 `divider` 控制，左端跟随下一行 ListItem 的标题或 `dividerInset`。旧写法在内层设置 `:divider="false"` 也能保留上一侧滑行的底线。独立行和虚拟列表沿用各自的画线方式。[示例](../pages/component/swipe-action.uvue)可切换卡片、平铺和透明外观，体验行内开关、确认删除、失败重试和撤销。
- **多行内容**　勾选「展开纪要」可单独增高首行。操作区展开后，图标圆钮和文字胶囊保持原高，在行内垂直居中。每个按钮的触区沿各自所在列覆盖整行高度，点按按钮正上方或正下方的留白也会触发该操作。

### 徽标

把目标元素放进 [Badge](../components/mio-badge/mio-badge.uvue) 的默认插槽。只更新 `value` 就能让角标出现、滚动和消失。省略默认插槽时，徽标按自身尺寸参与排版。

```vue
<mio-badge :value="unread">
  <mio-icon name="bell" :size="28" />
</mio-badge>
<mio-badge dot bordered color="success" position="bottom-right" :offset="[-8, -8]">
  <mio-avatar text="林" :size="56" />
</mio-badge>
<mio-badge value="NEW" color="primary" />
<mio-badge :value="pending" :max="9" show-zero />
```

- `:value="0"` 传入数字，默认隐藏，`show-zero` 可让零值保持可见。负数、非有限数、空白字符串和未传值均隐藏。`value="0"`、`value="003"` 和 `value="新"` 是文字，原样显示，不滚动或封顶。
- `max` 默认 99，正数超过上限时显示上限和加号。上限向下取整，负数或非有限值回退到 99。`:max="0"` 时任意正数显示 `0+`。
- 内置圆点为 8px，数字和文字高 18px。单个数字保持圆形。`color` 接受 Mio 语义色、预设色、十六进制色或渐变，文字自动选色。`bordered` 默认关闭，开启后在外沿增加分隔描边，占位不变。
- `position` 默认 `top-right`，还支持 `top-left`、`bottom-left` 和 `bottom-right`。默认向角外伸出 4px，`offset` 在此基础上按 `[x, y]` 调整，单位 px，正值向右、向下。只在锚定时生效。靠近裁切边缘时给父容器留出空间。
- `#badge` 整体替换内置徽标，自行决定外观，优先级高于 `dot` 和 `value`。圆点忽略 `value`。锚定时角标不拦截点击，`root-class` 和 `root-style` 作用于包含目标的外层容器。

[交互示例](../pages/component/badge.uvue)可以长按加减、切换圆点、文字与插槽。首次挂载已有内容时和从隐藏恢复时，角标缩放出现，数字直接显示目标值。后续数字交给 [CountTo 的逐位滚动](#数字动效)。从 99 变到 100 时只展开加号，封顶后继续增加保持静止。清零后收到新消息会接续当前缩放。开启减少动态效果时直接显示最新状态。

### 标签

[Tag](../components/mio-tag/mio-tag.uvue) 默认展示单行文字。需要选择时开启 `checkable`，用 `v-model:checked` 保存选中值。关闭按钮只发出 `close`，由调用方决定何时移除。

```vue
<template>
  <mio-tag text="周末片单" color="primary" variant="outlined" round
    checkable show-check v-model:checked="checked"
    closable :show="visible" @close="visible = false" />
  <mio-button v-if="!visible" text="恢复标签" @click="visible = true" />
</template>

<script setup lang="ts">
import { ref } from 'vue'

const checked = ref(false)
const visible = ref(true)
</script>
```

- **选择与关闭**　点可选主体依次发出 `update:checked(next)`、`change(next)`，每次请求各一次。选中外观跟随 `checked` 回写，外部赋值不触发事件。普通标签保留父容器的点击。点 × 不切换选中状态。需要确认时，在 `close` 回调中确认后再修改 `show`。
- **显隐与锁定**　`show` 默认开启，首次挂载直接呈现。改为 `false` 后立即停止交互，退场结束时移除内部视图。重新显示可打断退场。父级 `v-if` 直接卸载，不保留过渡。如需额外的布局容器，应同步控制其显隐，避免空项占位。`disabled` 降低不透明度，`readonly` 保留正常外观。两者都禁止选择与关闭。
- **外观**　`size` 取 `small | medium | large`，默认中档。`variant` 取 `filled | outlined | solid`，默认淡底。可用 `round`、`color` 和 `optical-alignment` 设置胶囊、颜色和光学对齐。渐变仅用于普通实底。`root-class`、`root-style` 作用于普通或玻璃外壳。
- **内容**　默认省略超长的 `text`，开启 `wrap` 允许换行。默认插槽收到 `{ checked, disabled, readonly }`，替换文字并自行处理排版。前置 `icon` 可用 `#icon="{ iconSize }"` 替换。`show-check` 为可选标签预留对勾，切换时宽度不变。可在[标签示例](../pages/component/tag.uvue)查看自定义收藏数、长文与配置撤销。

### 标签组

[TagGroup](../components/mio-tag-group/mio-tag-group.uvue) 用 [Space](#间距布局) 排列可选 [Tag](#标签)。默认单选，再点已选项保持原值。开启 `allow-deselect` 后可以清空为 `null`。多选使用数组。

```vue
<template>
  <mio-tag-group v-model="selected" :options="genres" multiple :min="1" :max="3" show-check />
</template>

<script setup lang="ts">
import { ref } from 'vue'

const selected = ref<string[]>(['科幻'])
const genres = [
  { label: '科幻', value: '科幻' },
  { label: '悬疑', value: '悬疑', color: 'purple' },
  { label: '动画', value: '动画', icon: 'star' },
  { label: '经典电影修复与重映单元', value: '经典', wrap: true },
  { label: '暂未开放', value: '其他', disabled: true }
]
</script>
```

- **选项与回写**　`value` 接受字符串和有限数字，重复值只显示首项。数字 `0`、字符串 `"0"`、空串彼此独立。每次有效改选依次发出 `update:modelValue(next)`、`change(next)` 各一次，选中外观跟随父级回写。外部赋值、替换选项和被拦截的操作不发事件。
- **多选数量**　按完整选中数组中的不同值计数。换页保留其他页的选择，移除选项时由调用方决定是否清除对应值。达到 `max` 后禁用未选项，达到 `min` 后已选项保持外观并禁止取消。两者仅限制用户操作，默认最少 0 项、上限不限。非负小数向下取整，负数或非有限数沿用默认值。下限高于上限时按上限处理，`:max="0"` 禁止新增选择。
- **外观与交互**　`size`、`variant`、`color`、`round`、`showCheck` 优先取单项，其次取整组。省略时由 Tag 决定默认值。单项可以用 `icon` 和 `wrap` 设置图标和正文折行。`disabled` 或 `readonly` 在整组和单项任一处开启即生效。组的 `glass` 传给各项，`root-class`、`root-style` 作用于整组外壳。
- **布局与配置**　组内自动换行，每行用 `justify` 对齐。`gap` 省略时继承 `space.gap`，默认 `sm`。外观、光学对齐和动效沿用 `tag` 偏好，无需配置 `tagGroup`。可在[跨页多选示例](../pages/component/tag.uvue)切换分类、覆盖和撤销配置。

### 文字提示

使用 [Tooltip](./mio-tooltip.md) 时，将触发元素放进 `#anchor`，用 `content` 或默认插槽提供提示。气泡从实际箭头尖端展开，略微放大再回到原尺寸。隐藏箭头时，气泡从靠近锚点的边缘展开。气泡不挂遮罩，显示期间可以继续操作其他控件。

使用 `trigger="hover"` 时，鼠标停留 150ms 后显示，键盘聚焦立即显示，触屏可轻点。气泡默认随锚点原位移动，贴边临时隐藏箭头时外壳位置不变。拖动时可像[文字提示 Demo](../pages/component/tooltip.uvue) 一样传入 `movement` 实时避让。

祖先裁切时可用 `mio-overflow-visible`，跨层遮挡时可用 `position="fixed"`。固定定位默认在页面滚动时收起，详见[跟随与裁切](./mio-tooltip.md#跟随与裁切)。

### 头像与头像组

[Avatar 示例](../pages/component/avatar.uvue)展示图片、文字、图标、加载失败回退以及 `#decoration` 装饰层。[AvatarGroup 示例](../pages/component/avatar-group.uvue)可以滑动或点击查看昵称、展开百人名单、切换网格、中间插入成员，也能模拟图片和移除操作失败。

```vue
<template>
  <mio-avatar-group size="small" :gap="-12">
    <mio-avatar text="林" background="primary" />
    <mio-avatar icon="person" />
  </mio-avatar-group>

  <mio-avatar-group :items="members" :max="3" size="small"
    :avatar-props="{ shape: 'rounded' }" focus-on-press expandable />
</template>

<script setup lang="ts">
  import type { AvatarGroupItem } from '@/uni_modules/mio-ui/components/mio-avatar-group/types'

  const members: AvatarGroupItem[] = [
    { key: 'a', text: '林', label: '林小雨' },
    { key: 'b', text: '周', label: '周然' },
    { key: 'c', icon: 'person', label: '访客' },
    { key: 'd', text: '乔', label: '乔安' }
  ]
</script>
```

示例使用安装后的类型路径，本仓库改用 `@/components/mio-avatar-group/types`。直接放子头像时共享外观和间距，各自接收点击。使用 `items` 时由组管理位置和事件，`max` 包含计数项，空间足够时上例显示两人和 `+2`。

头像组内置的 `+N` 会采用头像根据背景和主题算出的前景色。自定义 Avatar 内容也可通过 `#default="{ color }"` 取得这个颜色，传给文字或图标。原来的无参插槽和头像组的 `#overflow` 用法不变。

开启 `expandable` 后，点击计数头像展开，按钮变为左箭头。长队使用横向 `scroll-view`，隐藏滚动条。成员从箭头下方经过时，箭头固定在右侧并显示阴影。到达队尾后阴影消失，支持系统回弹时箭头随整排头像移动。点击箭头即可收拢。单行组出现计数时，省略 `size` 和 `gap` 可让组件按可用宽度适配头像尺寸。

未绑定 `expanded` 时，删减成员或容器变宽后能放下所有人，组会自动收起，再增加成员时重新显示计数。绑定 `v-model:expanded` 时由调用方决定是否收起。隐藏人数超过 999 时默认显示 `999+`，`click-overflow` 和 `#overflow` 仍提供实际隐藏人数 `count` 及总人数 `total`。

成员身份使用稳定的 `key`。增删时相邻成员平滑补位，换序和切换网格直接落位。启用 `focus-on-press` 后，折叠时按住滑动，展开后按下预览，横滑时提示淡出。可通过 `#item`、`#tip`、`#overflow` 定制头像与提示。提供 `#detail` 时默认点击打开内置 Popover，调用方只需编写[名片和操作内容](./mio-avatar-group.md#点击查看详情并移除成员)，直接更新成员数组即可移除。显式指定 `preview-trigger="press"` 时按压看昵称，指定 `"click"` 时仅响应点按预览。点击与滑看共用头像放大和回弹。详见[交互与事件](./mio-avatar-group.md#输入与事件)、[头像类型](../components/mio-avatar/types.ts)和[头像组类型](../components/mio-avatar-group/types.ts)。

### 图片裁剪

[ImageCropper 示例](../pages/component/image-cropper.uvue)提供头像和多比例两种用法。调用方选好本地图片后挂载编辑器，在 `confirm` 或 `cancel` 后卸载。只允许正方形时可这样写。

```vue
<template>
  <mio-image-cropper v-if="source" :src="source" :output-size="512"
    :show-original="false" :show-free="false"
    @confirm="accept" @cancel="source = ''" @error="showError" />
</template>

<script setup lang="ts">
  import { releaseCropResult, type ImageCropResult } from '@/uni_modules/mio-ui/components/mio-image-cropper/types'

  const source = ref('') // 选图后填入本地路径
  const preview = ref('')
  function accept(result: ImageCropResult) {
    releaseCropResult(preview.value)
    preview.value = result.tempFilePath
    source.value = ''
  }
  function showError(message: string) {
    uni.showToast({ title: message, icon: 'none', position: 'bottom' })
  }
  onBeforeUnmount(() => releaseCropResult(preview.value))
</script>
```

- **构图**　默认打开正方形，同时提供原始比例和自由格式。`ratios` 可追加 `{ id, label, width, height }`，`initialRatio` 选择初始项。拖角或拖边调整裁剪框，单指平移，双指缩放。点击「完成」按已提交的目标构图导出。
- **文件**　`outputSize` 指长边像素数，默认 2048，传 0 按选区对应的原图像素导出。`confirm` 返回 `{ tempFilePath, width, height }`。默认 JPEG 质量为 0.9，可设为 0～1。部分 iOS 基座实际编码为 PNG，此时 JPEG 质量参数不生效。iOS 会回读文件尺寸，在像素不符时校正并复核。
- **App 导出限制**　输出单边不超过 8192px，总像素不超过 4096 × 4096。超限会触发 `error` 并保留当前构图。调用方可调低 `outputSize`，按原图像素导出时也可缩小选区后重试。
- **换图和重试**　替换 `src` 开始新一轮编辑，旧图片不会再交付结果。读取图片或初次量测失败可在原处重试，导出失败保留构图，可再次点击「完成」。`error` 提供提示文案。确认或取消在退场结束后通知。Web 预览和上传都结束后用 `releaseCropResult(path)` 释放临时地址。
- **动效**　[配置项](../components/mio-image-cropper/types.ts)为 `imageCropper.motion` 和 `imageCropper.frameRate`。实例可覆盖局部和应用配置。`essential` 或系统减少动态效果会跳过过渡和归中等待，仍可拖动和捏合。刷新率偏好用于显隐过渡和固定选区的原生联动。从相册返回时可单独设置 `:enter-animation="false"` 跳过入场。

### 加载指示器

[Loading 示例](../pages/component/loading.uvue)使用框架内置的 `loading`。iOS 显示系统雪花，其余端显示弧线。`size` 为边长，默认 16px，非正数或非有限值回退到默认值。iOS 建议不超过 37px。

```vue
<mio-loading v-if="fetching" primary />
<mio-loading v-show="syncing" :paused="!syncing" :size="20" />
<mio-config-provider :config="{ loading: { color: '#9061dc' } }">
  <mio-loading />
  <mio-loading color="" />
</mio-config-provider>
```

- 按需显示时可直接用 `v-if`。保留节点时用 `paused` 暂停旋转，暂停本身不会隐藏指示器。透明度设为 0 或被其他视图盖住时也要主动暂停。
- Web 支持相交观察时，远离视口自动暂停，接近视口后恢复。手动暂停始终优先。App 和微信端直接使用内置控件的暂停属性。
- 优先使用实例 `color`，其次是 `primary` 主色。两者都未指定时，读取最近的 `loading.color`，再回退到随明暗变化的强调文本色。显式空串跳过继承。上例的两个指示器分别显示紫色和强调文本色。跨端请传实际颜色值，例如 `#9061dc`。
- 应用和局部配置只开放 `loading.color`。尺寸、暂停和主色开关由实例决定。`root-class` 和 `root-style` 作用于外壳。

### 插画播放

用 `mio-illustration` 播放设计稿里已有的 SVG 动画。将[设置完成](../pages/component/static/illustration/done.svg)放入项目的 `static/`，或者直接传入自己的文件。指定 `:loop="false"` 后只播放一轮。

```vue
<mio-illustration src="/static/done.svg" :loop="false" />
```

[`size` 的三档画框](./mio-illustration.md#尺寸与布局)为 `small`、`medium`（默认）、`large`，最宽分别为 144、240、360px。容器较窄时画框按 3∶2 缩小，SVG 保持原比例。页面控制对齐，用 `root-style` 可指定其他宽高。

通过 `autoplay` 和 `speed` 控制自动播放和倍速，通过实例调用 `play()`、`pause()`、`stop()`、`replay()` 或 `seek(seconds)`。默认按文件的笔顺和节奏播放。静态图保持原样。局部 `illustration.motion` 或实例 `motion` 设为 `essential` 时直接显示末帧。建议在动画里声明 `fill="freeze"` 以保留完成效果。

[完整 API 与 SVG 导出建议](./mio-illustration.md)列出支持的 `animate`、`animateTransform` 语法和错误处理方式。[示例页](../pages/component/illustration.uvue)可切换素材、控制进度和比较静态稿。

### 空状态

[`mio-empty`](../pages/component/empty.uvue) 默认居中显示单色收件盒和「暂无数据」。只有一句话时用 `text`。需要解释原因或提供下一步时，补充 `description`，主句会自动加粗。保留页面上的搜索框和筛选条件，首次请求结束后再判断结果是否为空。已有内容的分页失败交给 `mio-load-more` 处理。

```vue
<mio-empty />
<mio-empty icon="search" text="没有匹配的示例" description="试试更短的关键词，或按用途搜索">
  <mio-button text="清空搜索" size="small" variant="filled" round @click="keyword = ''" />
</mio-empty>
<mio-empty size="small" icon="" text="暂无记录" />
```

| 从上到下 | 默认内容 | 插槽 |
| --- | --- | --- |
| 图形 | 优先展示 `image`，否则使用 `icon`，默认 `inbox` | `#image` 覆盖图片和图标 |
| 主文案 | `text` 默认「暂无数据」，有说明时作为标题 | `#text` 替换主文案 |
| 辅助说明 | `description` 默认留空，可以配合 `text=""` 单独使用 | `#description` 替换说明 |
| 操作 | 默认没有按钮，点击行为由页面处理 | 默认插槽 `#default`，可以直接放按钮 |

- 图形与文字间隔 8px，主句与说明间隔 4px，操作与上方内容间隔 16px。内置文字居中换行，空白文案不占位。自定义插槽的字体、颜色和内容由页面决定。多个按钮可用 [`mio-space`](../pages/component/space.uvue) 配合 `justify="center" wrap gap="sm"` 居中换行。
- `icon` 接受 [Mio 图标名](../components/mio-icon/glyphs.ts) 或 `family:name`，传空字符串隐藏图标。图片按原比例显示，失败时在原位置显示当前图标。没有可用图标时收起图形区。[三张示例插画](../pages/component/static/empty/)和 [SVG 源稿](./empty-design/)仅供页面选用，组件包不带插画。
- 默认图标 48px，图片区域最大 128×96px。选择面板或短列表可用 `size="small"`，图标 32px，图片区域最大 96×72px。支持[应用和局部配置](#应用与局部配置)的 `empty.size` 与公共 `size`，实例优先。`large` 和旧实例值 `default` 使用 `medium` 布局。
- 已声明的插槽优先，即使内容被隐藏也不会自动改用同名属性。微信小程序需要在自定义内容和内置图文间切换时，分别使用带插槽与不带插槽的组件分支，见[条件插槽说明](../skills/cross-platform-pitfalls/references/weixin.md#条件默认插槽与图片换源)。
- 组件默认按内容撑高，父容器负责定位。`root-class` 和 `root-style` 作用于整个外壳，详见[公开类型](../components/mio-empty/types.ts)。

### 加载更多

[`mio-load-more`](../components/mio-load-more/types.ts) 用作列表页脚。独立使用时，页面在请求开始时将 `status` 设为 `loading`，根据结果切换到 `idle`、`complete` 或 `error`。失败时保留列表，重试当前页。[RefreshScroll](#下拉刷新与分页) 已内置这个页脚，传入分页函数和 `has-more` 即可。

```vue
<mio-load-more :status="status" @load-more="loadNext" @retry="loadNext" />
```

| 状态 | 默认内容 | 文案属性 | 自定义插槽 | 点击事件 |
| --- | --- | --- | --- | --- |
| `idle`（默认） | 加载更多 | `idle-text` | `#idle="{ loadMore }"` | `load-more` |
| `loading` | 指示器和「加载中」 | `loading-text` | `#loading` | 无 |
| `complete` | 没有更多了 | `complete-text` | `#complete` | 无 |
| `error` | 加载失败，点击重试 | `error-text` | `#error="{ retry }"` | `retry` |

[示例](../pages/component/load-more.uvue)可切换窄栏、长文案和空文案。默认文字始终使用中性色，按下可操作的提示行时文字压淡。文案为空或全是空白时，加载中只显示居中的指示器，其他状态收起内置内容及触区。自定义插槽仍可使用，`root-class` 与 `root-style` 作用于共用外壳。

插槽中的操作由调用方绑定到 `loadMore` 或 `retry`。这两个回调执行时检查当前状态，加载中和已完成时均不发出事件。组件不做点击防抖。

### 下拉刷新与分页

[`mio-refresh-scroll`](../components/mio-refresh-scroll/types.ts) 是纵向滚动容器，父容器需提供可用高度。可以单独传入 `refresh` 或 `load-more`，也可以同时使用。两个函数都返回 `Promise<void>`，请求失败时应抛错或拒绝 Promise。

```vue
<mio-refresh-scroll :source-key="categoryId" :refresh="reload"
  :load-more="loadNext" :has-more="hasMore">
  <mio-list-item v-for="item in items" :key="item.id" :title="item.title" />
</mio-refresh-scroll>
```

- 切换分类或搜索条件时，更换 `source-key`。组件会清除本轮提示和分页状态，默认回到顶部。已指定 `scroll-top` 或 `scroll-into-view` 时遵循外部定位。普通追加保留阅读位置。调用方仍需避免旧请求写入新列表，见[局部示例](../pages/component/refresh-scroll-local.uvue)。
- 下拉达到 `refresh-threshold`（默认 80px）后松手刷新。提示区 `refresh-header-height` 默认 56px，至少保留一行。取消下拉会释放分页。设置 `:refresher-enabled="false"` 暂停刷新，正在执行的分页继续完成。
- [Web Vapor 5.41](./uniappx-5.41.md) 的 RefreshScroll 和虚拟 List 在顶部使用单指下拉。提示区移动距离为手指位移的一半，松手时仍达到阈值才刷新。切换标签页、回撤或取消后不会提交。Web VDOM 继续使用框架事件。
- 进入 `lower-threshold`（默认 50px）时预加载，刷新和分页互斥。失败后等用户重试，`has-more` 为 `false` 时停止加载。用 `bottom-change` 接收是否真正到底的变化，短列表也可能已经到底。
- [应用与局部配置](#应用与局部配置)支持 `refreshScroll.showScrollbar`、`refreshScroll.haptic` 和 `refreshScroll.motion`。默认显示滚动条，在支持的平台每次下拉首次达到阈值时轻震。默认箭头跟手旋转，`essential` 仅切换方向。三个实例属性优先，撤销后恢复继承。

| 插槽 | 参数 | 默认内容 |
| --- | --- | --- |
| `#default` | 无 | 调用方提供的列表 |
| `#pulling`、`#ready` | `distance` 为下拉距离（px），`progress` 为 0 到 1 的进度 | 箭头和「下拉刷新」或「松开刷新」 |
| `#loading` | 无 | Loading 和「正在刷新」 |
| `#result` | `status` 为 `success` 或 `error` | 「刷新完成」或「刷新失败」 |
| `#load-more` | `status`、`loadMore`、`retry` | [LoadMore](#加载更多) |

[整页示例](../pages/component/refresh-scroll-full.uvue)使用内置提示。[抽屉示例](../pages/component/demo-refresh-scroll-sheet.uvue)通过插槽替换结果和页脚，手势交接见[纵向滚动与抽屉](#纵向滚动与抽屉)。

### 进度条

[`mio-progress`](../components/mio-progress/types.ts) 展示只读进度。按住细条，左下方的读数跳进轨道，松手原路返回。传 `thick` 让读数常驻轨道内。可以在[进度条示例](../pages/component/progress.uvue)切换六个阶段、粗细形态和动效，或模拟上传、暂停、失败与重试。

```vue
<mio-progress :value="62" />
<mio-progress :value="uploaded" :phase="phase" thick pulse />
<mio-progress :value="96" :max="128" :value-formatter="formatFree" />
<mio-progress :value="pagesRead" :max="200" thick>
  <template #value="{ value, max, color }">
    <text class="mio-t-sm mio-w-bold" :style="{ color }">已读 {{ value }} / {{ max }} 页</text>
  </template>
</mio-progress>
```

**数值和阶段**

`min` 和 `max` 默认是 0 和 100。传入非有限端点或 `max <= min` 时整组回退到 0–100。`value` 超出范围时截到最近端点，省略或非有限时取下限。填充使用实际比例，百分比文本四舍五入，接近端点时显示 `<1%` 或 `>99%`。到达上限仍保持业务传入的阶段，校验通过后再传 `completed`。

| `phase` | 填充与动效 | 默认读数 |
| --- | --- | --- |
| `preparing` | 取下限，两组浅主题色云雾交替流过底轨 | 准备中 |
| `running`（默认） | 按实际比例填充。开启 `pulse` 后，白雾从填充区左端向前推进 | 百分比 |
| `paused` | 按传入值静止显示，停止脉冲。调用方暂停任务时一并停止上报 | 已暂停 62% |
| `finishing` | 取上限。完整动效保留已开启的脉冲，叠加一层慢速消散的白雾 | 收尾中 |
| `completed` | 取上限，停止云雾，保留进度色 | 已完成 |
| `failed` | 按传入值显示危险色。空轨失败时底轨变为浅红色，重试恢复 | 失败 |

读数立即显示最新值。填充在单次改值后减速到位，连续上报时接续当前速度，停止上报后最多 220ms 到位。切换阶段直接同步。传入进度可以回退，例如重新计算总量或重试。

**读数与插槽**

`valueFormatter` 接收一个 [`MioProgressContext`](../shared/mio/progress/types.ts) 对象。`value` 是按阶段校正后的实际值，`percent` 是 0–100 的比例。返回空串隐藏内置读数。短数字会先缩小留白和字号，仍无法完整显示时隐藏，长文案单行省略。

```ts
import type { MioProgressContext } from '@/uni_modules/mio-ui/components/mio-progress/types'

function formatFree({ max, value, phase, percent }: MioProgressContext) {
  if (phase === 'failed') return '失败 ' + Math.round(percent) + '%'
  return '剩余 ' + (max - value) + ' GB'
}
```

所有阶段默认只显示文字。需要状态图标时，在 `#value` 插槽中按 `phase` 自行添加。将当前层的 `color` 同时传给文字和图标，填充边界经过时两者会一起变色。

```vue
<mio-progress :value="uploaded" :phase="phase" thick>
  <template #value="{ phase, text, color }">
    <text class="mio-t-sm mio-w-bold" :style="{ color }">{{ text }}</text>
    <mio-icon v-if="phase === 'paused'" name="pause" :size="16" :color="color" />
  </template>
</mio-progress>
```

- `#value` 替换内置文字，可读取 `min`、`max`、`value`、`percent`、`phase`、格式化后的 `text`、是否展开的 `expanded` 和当前层的 `color`。组件会在底轨和填充层分别绘制插槽，保持两份内容的排版一致，交互和业务副作用放在外部。
- `showValue` 默认开启。`:show-value="false"` 同时隐藏内置文字和插槽。
- 从旧版升级时，把 `valueFormatter(value, phase)` 改为 `valueFormatter({ percent, phase })` 可保留原百分比含义。使用自定义范围时，按需要选取实际值 `value`。[环形进度条](#环形进度条)保留原来的前两个参数。

**外观和动效**

- `size` 可选 `small`、`medium`（默认）、`large`，细条依次高 3、4、5px，展开后高 24、28、32px。旧的标准尺寸 `default` 改用 `medium`。`trackSize` 自定义静止高度，单位 px，最大 44，展开时不会更细。
- `thick` 默认关闭，`pressable` 默认开启。可按压时预留至少 44px 的固定触区，展开不挤动相邻内容。手指滑出触区后仍保持展开，抬手或系统取消触摸时收回。滑动交给页面，不改变进度。Web 可聚焦后按住空格或回车。关闭按压后读数仍固定在细条左下方，同时关闭读数则只占轨道本身的高度。常驻粗条没有按压动作。
- `color` 默认 `primary`，支持语义色、预设色、HEX 和双色线性渐变。`trackColor` 指定单色底轨，省略时跟随进度色。`rootClass` 和 `rootStyle` 作用于整个外壳。
- 进度追随、按压展开、读数移动、云雾和基础扫光均由 [Mio Motion](./mio-motion-api.md#时间与曲线) 播放。连续改值沿用当前速度，读数直接显示真实进度。按住或松开时保留云雾的播放位置。
- `pulse` 默认关闭。`motion="full"` 使用完整云雾，按下和松开沿同一条弧线运动，单程 270ms。`motion="essential"` 保留填充跟随，改用单层线性扫光和 120ms 直入。支持系统减少动态效果检测的环境会停止循环并直接切换到目标位置。
- 页面隐藏时停止播放。循环动画和连续上报期间，Web、微信和支持相交监听的 App [观察可见性](../shared/mio/progress/visibility.ts)。离屏时暂停循环并同步数值，回到视口后继续。App 缺少接口、监听异常或 500ms 内没有首报时改为低频检查窗口位置，此时内部滚动容器的局部遮挡可能无法识别。

### 环形进度条

[`mio-progress-circle`](../components/mio-progress-circle/types.ts) 默认显示传统圆环。把图片放进默认插槽即可把进度叠在图片上，`mask` 会给图片加一层局部遮罩。上传、校验、失败和重试由页面控制。[环形进度条示例](../pages/component/progress-circle.uvue)可点击图片换图重传、暂停和继续上传、模拟失败并重试，也可以拖动滑块比较页数与百分比。

```vue
<mio-progress-circle :value="62" />
<mio-progress-circle :percent="76" :size="64" :thickness="8" status="warning" />
<mio-progress-circle :value="pagesRead" :max="200" :size="88" :stroke-width="4">
  <template #center="{ value, max, color }">
    <text class="mio-t-sm" :style="{ color }">{{ value }}/{{ max }}</text>
  </template>
</mio-progress-circle>

<mio-progress-circle variant="sector" mask :value="uploaded" :phase="phase"
  :root-style="{ width: '100px', height: '100px', borderRadius: '16px' }">
  <image :src="previewUrl" mode="aspectFill" style="width: 100%; height: 100%" />
</mio-progress-circle>
```

**数值与环心**

- `value` 使用 `min` 到 `max` 的实际范围，越界时取最近的端点。默认范围为 0–100，端点无效或 `max <= min` 时恢复默认范围。兼容 Sard 的 `percent` 始终按 0–100 换算，同时传入时以 `value` 为准。例如上限为 200 页时，`:value="124"` 和 `:percent="62"` 都显示 62%。
- `valueFormatter(percent, phase, context)` 保留原来两个参数。第三个参数提供 `min`、`max`、`value`、`percent` 和 `phase`。可用 `(_, __, { value }) => value + ' 页'` 显示实际页数。图形平滑追随时，环心始终读取当前值。
- 独立圆环默认显示读数，包裹图片时可用 `show-value` 开启。内径不足 32px 时隐藏内置文字，32px 到不足 36px 时默认阶段文案缩为两字。`status` 可选 `success`、`warning`、`error`，只改变状态色和圆环图标，`failed` 优先。
- `#center` 可读取上述五个字段和建议文字色 `color`。它会替换内置文字和状态图标，不受 `show-value` 控制，内容大小由调用方决定。提供插槽后默认保留圆环，即使上层配置了扇形。实例明确指定 `variant="sector"` 时隐藏环心。

**阶段与动效**

| 阶段 | 传统圆环 `ring` | 圆内扇形 `sector` |
| --- | --- | --- |
| `preparing` | 从点展开，短弧沿轨道旋转 | 从点展开，外环固定后，短弧在圆心旋转 |
| `running`（默认） | 从十二点起顺时针描边 | 外环保持静止，内部扇形顺时针填充 |
| `paused` | 保留进度，默认显示「已暂停」 | 保留当前扇形，停止动画 |
| `finishing` | 短弧沿满环旋转 | 首帧直接闭合为整圆，外框静止，只有内圆轻微缩放 |
| `completed` | 独立时保留满环 | 独立时保留满圆 |
| `failed` | 保留进度，显示失败色和图标 | 保留扇形比例，外环和扇形显示失败色 |

- `preparing` 取下限，`finishing` 和 `completed` 立即满格。仅上报上限仍等待调用方确认完成。各端用普通视图和 Mio Motion 绘制，无需 Canvas 或额外的 Android 插件。
- 上表是 `motion="full"` 的默认效果。包裹内容时，切到 `completed` 后用 380ms 散开并撤去遮罩，保留原图。扇形的内圆先向中心收起。退场中重试会立即恢复上传层。
- `motion="essential"` 保留追值、准备旋转和圆环收尾旋转，省去缩放与呼吸，完成时只淡出 160ms。支持系统减少动态效果检测的环境会停止动效、直接对齐目标。
- 页面隐藏或进度离开视口时暂停循环。初始已完成、离屏或后台完成的任务不会在返回后重播退场。App 循环优先使用相交监听。回退量测和一次性退场检查按窗口范围判断，内部滚动容器的局部遮挡可能无法识别。

**尺寸与颜色**

- `size` 是外径。数字和 `40px` 指定像素，`50%` 取被包裹元素短边的一半。独立时默认 48px，最大 1024px。包裹内容时默认 `auto`，圆环取短边的 50% 并限制在 24–64px，扇形取 40% 并限制在 24–48px。外径和散开范围始终受短边约束。
- `root-class` 和 `root-style` 作用于外壳。独立时，`root-style` 用数字或 px 设置的宽高和最大宽高会限制外径。其他相对单位或类名布局请配合 `size`。图片可撑起外壳，也可直接指定外壳宽高和裁切圆角。微信小程序动态改尺寸时可同步更新外壳样式触发量测。
- 线宽随外径缩放，`stroke-width` 指定像素，优先于 `thickness` 指定的百分比。圆环线宽上限为外径的 40%，扇形外框为 16%。`color` 和 `track-color` 支持语义色、预设色与 HEX 单色。扇形的轨道色控制外框。图片遮罩默认保留白色进度，实例可显式指定颜色。

### 按钮

[Button 示例](../pages/component/button.uvue)可切换三档尺寸、六种外观、图标和加载状态。内置标题单行显示，宽度不足时在末尾省略，操作名称保留全文。图标和标题间距为 4px。默认插槽自行排版，纯图标或自定义内容建议用 `aria-label` 说明动作。

```vue
<form @submit="save">
  <mio-button text="保存" icon="check" form-type="submit" :loading="saving" />
  <mio-button text="重置" type="secondary" form-type="reset" :disabled="saving" />
</form>
<mio-button icon="star" aria-label="收藏" round @click="favorite" />
```

- 提交逻辑放在表单的 `@submit` 中，同一操作只绑定一次。请求期间设 `loading`，成功和失败后都要解除。加载时图文按钮保留标题，纯文字按钮在原位置居中显示指示器。
- 禁用、加载和[冷却](#倒计时)期间拦截点击、表单动作和新的微信 `open-type` 请求。已发起的微信请求仍转发原始回调。Web 支持 Enter 和空格激活。
- 普通按钮用 `glass` 配置玻璃表面。尺寸、圆角、禁用、光学对齐和颜色遵循 [Button 配置](#应用与局部配置)。详见[属性](../components/mio-button/types.ts)。

### 数字动效

[CountTo 示例](../pages/component/count-to.uvue)提供金额、未读消息、输入字数和分秒四种场景。只传 `value` 时首次直接显示，后续从当前画面接续。要从指定数值开始，可在首次挂载时传入 `from`。

```vue
<mio-count-to :value="amount" :from="0" :precision="2" prefix="¥" separator="," tabular-digits @finish="onFinish" />
<mio-count-to mode="roll" :value="note.length" suffix="/100" />
<mio-count-to mode="roll" :value="seconds" direction="down" :min-digits="2" />
<mio-count-to mode="roll" :value="unread">
  <template #suffix><text class="mio-t-sm mio-c-secondary">条</text></template>
</mio-count-to>
```

- 默认 `mode="count"` 用 1000 毫秒连续计数。`mode="roll"` 用 200 毫秒滚动变化的数位。时长由组件内置，升级时移除原有的 `duration`。两种模式都由 Mio Motion 驱动。
- `roll` 只滚动变化的数位。递增从低位开始，递减从高位开始。例如 29 → 30 时个位先动，30 → 29 时十位先动。数字移动时笔画柔化，越过基线后轻轻回到原位，字号保持不变。
- 增加位数时左侧展开新位，原有数位向右移，减少位数时收回。大跨度变化直接滚到目标。连续输入时每位只显示一个字，移出时随速度增加而柔化，在速度最高时换字。新字从另一侧减速滚入，居中时已恢复清晰。中间值不排队。
- `direction` 控制上下方向，默认 `auto` 递增向上、递减向下。固定为 `up` 或 `down` 时，数位的先后顺序仍跟随数值增减。`tabular-digits` 让连续计数的数字等宽，默认关闭。滚动始终使用等宽数字。
- `precision` 指定小数位数，默认从数值推断，最多 20 位。`min-digits` 在整数左侧补零，默认 1，最多 32。四舍五入后，`trim-trailing-zeros` 可去掉小数末尾的零和多余的小数点，默认关闭。
- `separator` 每三位整数分组，默认不分组。`decimal-separator` 默认是 `.`。例如 `:value="1234.5" :precision="2" separator="." decimal-separator=","` 显示 `1.234,50`，开启 `trim-trailing-zeros` 后显示 `1.234,5`。
- 固定文字用 `prefix` 和 `suffix`。需要不同样式时，用 `#prefix`、`#suffix` 分别覆盖同名属性。两侧内容都在滚动区域外。`root-class` 作用于外框，`root-style` 可指定字号、行高、颜色和字重，字号与行高使用 `px`。
- 只有最新目标到达时才触发无参数的 `finish`。首次直接显示、被后续值打断、进入后台和卸载都不触发。减少动效时直接显示目标。详情见[公开类型](../components/mio-count-to/types.ts)和[配置继承](#应用与局部配置)。

需要胶囊融合时，可单独使用 [Motion 数字融合 API](./mio-motion-api.md#数字融合与前景虚化) 的 `via: 'capsule'` 绘制层。

### 倒计时

[CountDown](./mio-count-down.md) 用 `time` 指定时长，用 `deadline` 指定固定截止时间，两者单位都是毫秒。录音限时可通过组件 ref 暂停或继续。订单到期后可监听 `finish` 刷新状态。

```vue
<mio-count-down :time="60000" format="mm:ss" />
<mio-count-down :deadline="order.expiresAt" format="mm:ss" @finish="refreshOrder" />
<mio-button text="获取验证码" :loading="sending" @click="sendCode"
  :countdown="{ deadline: resendAt, format: 's 秒后重发' }" />
```

验证码重发只需给按钮传 `countdown`。发送成功后再将 `resendAt` 更新为下次可发送的时间戳。冷却到期触发 `countdown-finish`，外部的 `disabled` 和 `loading` 仍生效。[倒计时示例](../pages/component/count-down.uvue)还演示了自定义活动时间和取消自动跳转。

### 步进器

[Stepper 步进器](./mio-stepper.md) 默认显示数值和一对加减键。设置 `variant="pill"` 使用圆角三段式，再加 `shape="round"` 切换为连续胶囊。`variant="collapsible"` 适用于从零开始选购的列表。只有默认的 `split` 外观有按压形变。

```vue
<mio-stepper v-model="adults" :min="1" :max="10" unit="位" />
<mio-stepper v-model="weight" variant="pill" :step="0.25" unit="kg" editable @change="saveWeight" />
```

长按时，每调整一档就触发 `update:modelValue`，页面可以用 `v-model` 实时计算合计。长按结束时，只有父级实际接受的数值与起始值不同，组件才发出一次 `change`，供页面保存结果。

直接输入默认关闭。开启 `editable` 后，点数字进入编辑，确认或失焦时提交。[步进器示例](../pages/component/stepper.uvue) 可对照三种外观、数字进退位和小数输入。

### 评分、点赞与收藏

[Rate 和 Reaction](./mio-rate.md) 共用图标动效。评分绑定数字，点赞和收藏各自绑定布尔值。两者都可在 `change` 中保存结果。

```vue
<mio-rate v-model="score" :step="0.5" :color="['danger', '#FA3', 'success']"
  @preview="preview = $event" @change="saveScore" />
<mio-reaction v-model="liked" color="#FF476F" @change="saveLike" />
<mio-reaction v-model="favorited" type="favorite" />
```

[评分示例](../pages/component/rate.uvue) 用 `const preview = ref<number | null>(null)` 保存横滑中的临时分数，模板用 `{{ preview ?? score }}` 显示当前分值。松手或取消时预览恢复为 `null`。点按加分时，分值在松手时确认，新增的星随各自起跳依次点亮。

[点赞与收藏示例](../pages/component/reaction.uvue) 在松手时立即切换状态，由页面处理异步保存。连续点按时，给每次操作分配递增序号。只有最新操作失败时才回退到最近一次保存成功的状态，旧请求的失败响应不能撤销之后的选择。

### 开关

[开关 Demo](../pages/component/switch.uvue) 的「外观与交互」默认使用 Motion。普通开关由跟手层同步移动滑钮并调整填充透明度。带文字、图标、`#track-content` 或 `before-change` 的开关使用 Motion 通用手势。按压拉伸、越界牵引、触壁压缩和回弹共用 Motion 时钟。异步确认前保持已提交端点，拒绝时不触发 `change`。

Android、鸿蒙和 iOS 需要包含新版 `mio-native-motion` 的基座，才能启用滑钮位移和填充透明度的原生联动。旧基座会自动使用 Motion 通用手势。显式开启 `use-native` 且满足系统条件时由 UISwitch 接管。

Switch 的 `frameRate` 只影响 App 自绘开关的原生跟手。实际 `motionPath` 为 `android`、`ios` 或 `harmony` 时，新手势在触下时采用当时的偏好。省略时沿用 Motion 全局策略，`system` 表示本次不主动请求高刷，`maximum` 表示申请可用上限。系统决定实际刷新率。Web、微信 WXS、脚本手势、按压和松手动画、UIKit 系统开关都沿用各自的调度。

### 滑块

[滑块 Demo](../pages/component/slider.uvue) 和 [公开类型](../components/mio-slider/types.ts) 展示了自绘轨道、把手与手势。还可开启 [iOS 系统滑块](#ios-系统滑块)和[玻璃滑块](#玻璃滑块)。

自绘滑块使用 [Mio Motion](./mio-motion.md#首版联动回归)。普通单把手实色滑块由跟手层同步移动把手和填充。双把手、渐变、玻璃、标记、分隔缝、非整档末段和自定义把手使用 Motion 通用手势。点按滑行、按压变形、读数换边、松手惯性和回弹都由 Motion 播放。显式开启 `use-native` 时优先选择符合条件的系统滑块。

`motion-driver` 默认 `auto`，设为 `script` 可固定使用 Motion 通用手势。滑块「音量」和开关「外观与交互」通过组件引用的只读 `motionPath` 显示实际路径。取值为 `android`（Android 原生手势）、`harmony`（鸿蒙原生手势）、`ios`（iOS 原生手势）、`web`（Web 指针）、`weixin`（微信 WXS）、`script`（Motion 通用手势）或 `system`（系统控件）。

```vue
<mio-slider v-model="volume" :value-formatter="formatVolume" @change="saveVolume" />
<mio-slider v-model="price" mode="range" thumb-shape="circle" />
```

- 默认范围 0 到 100，步长 1。点选轨道时立即选定目标值，最近的把手和进度一起滑到目标刻度。途中可以重新抓住把手，点选动画经过的刻度不会触发额外事件。拖动和松手后的惯性滑动期间，`v-model` 按 `step` 实时更新数字或升序区间，未绑定时组件自行保存。最终落位后，值与操作前不同才触发一次 `change`。
- 按住时轨道变厚，进度色包住把手，沿圆弧留出 2px。选中段短于总行程的 8% 时，进度色随距离逐渐淡出，到最小值或双把手重合时消失。把手始终可见。
- 按下时轨道内显示当前把手的数值。把手会把数字从轨道一端推到另一端，越靠近边缘的字越小、越模糊，竖向同理。数字移动不到穿越行程的 60% 时可原路折返，达到 60% 后会自动滑完并留在另一端。双把手挡住两端时，数字会避让到区间内，空间不足时隐藏。
- 用 `:show-value="false"` 隐藏数值。`value-formatter` 接收数字并返回显示文本，例如 `function formatVolume(value: number) { return value + '%' }`。长文案先缩小一档，仍放不下时，单个读数会保留数字和常用单位，其他文案单行省略。连完整数字都放不下时会隐藏读数，不影响实际取值。
- 自绘滑块始终保留端点拉伸和松手惯性。拖过端点时，轨道、刻度和把手一起平移越界量的 25%，受力端再延伸其余 75%，轨道随拉伸变细，数值保持在边界。松手或快速甩到端点后平滑复原。慢拖或停稳再松手不滑行，分档较少时惯性减弱。旧版调用方可删除 `elastic` 和 `inertia` 绑定。
- 双把手允许交叉，拖动中不会换手。`#thumb` 的 `index` 是固定绘制编号。两个把手重合时，重新按下总是先拖动上层的 1 号把手。
- 微信小程序中，从把手沿轨道起拖后，手指偏离轨道也会继续调值，直到松手或取消。从横向把手直接上下滑、从空轨上下滑，或在禁用和只读状态下滑动，页面仍可滚动。页面无需额外设置滚动锁。
- 自定义把手可将 `#thumb` 提供的 `width`、`height` 和 `color` 绑定到尺寸和背景色。`press` 是当前把手从静止到按下的连续进度（0 到 1），轻按不拖动也会变化。`dragging` 在确认拖动后才变为 `true`。
- `vertical` 默认从下向上增大，`reverse` 反转方向。`root-class` 和 `root-style` 作用于整个外壳，可指定横向宽度或竖向高度。
- `show-stops` 按步长显示分隔缝，按下时变成圆点，间距过小时隐藏。`marks` 只标记指定位置，可用 `#mark` 绘制内容。

#### iOS 系统滑块

在 iOS 26+ 上可用 `use-native` 开启 [UISlider](https://developer.apple.com/documentation/uikit/uislider)，默认关闭。首次接入或更新插件后，需重新编译包含 `mio-native-slider` 的 iOS 基座。只更新页面代码无法装入原生插件。

```vue
<mio-slider v-model="volume" use-native @change="saveVolume" />
<mio-slider v-model="speed" use-native :min="0.5" :max="2" :step="0.25" show-stops />
<mio-slider v-model="volume" use-native :glass="{ enabled: true }" />
```

| 配置 | 开启 `use-native` 后的表现 |
| --- | --- |
| 横向单值、正向、默认步长 1 | 使用系统连续滑块，按从 `min` 起算的整数档位回传 |
| `show-stops` 且步长能等分范围 | 使用系统刻度，支持小数。最多 256 个区间，包含两端共 257 个刻度 |
| 区间、纵向、反向、文字标记、`#mark` 或 `#thumb` 插槽、渐变进度色 | 保留配置，回退自绘 |
| 自定义步长且隐藏刻度、末段不足一步、范围无效、刻度过密 | 回退自绘，沿用原数轴的取值规则 |
| `color`、`track-color`、`thumb-color` 单色 | 分别设置系统进度、轨道和把手颜色，未指定的轨道与把手沿用系统外观 |
| `show-value`、`value-formatter`、`thumb-shape`、`size`、`track-size`、`haptic`、`glass` | 仅自绘时生效。即使显式开启轨内数值也能使用系统滑块 |

原生不可用或挂载失败时，组件优先使用已开启且可用的玻璃把手，再回退普通把手。原生状态下由系统处理手势、惯性和按压反馈。自绘支持点按空轨选值，系统滑块请直接拖动把手。两种实现共用 `v-model`，最终落位与起点不同才提交一次 `change`。拖动中切换实现时，已绑定的滑块以父级最后接受的值为准，未绑定的滑块保留当前值。切换本身不触发 `change`。

在 Demo 顶部勾选「优先原生」后，先拖动「音量」，再切换「渐变与加粗」观察回退。取消「播放速度」的「文字标记」可试用系统等分刻度，重新勾选后恢复自绘标记。

### 分段器

[`mio-segmented`](../components/mio-segmented/types.ts) 在一组互斥选项中选择一个值。字符串同时用作标签和值。使用对象时，给每段一个稳定且唯一的字符串 `value`。

```vue
<template>
  <mio-segmented v-model="period" :options="periods" shape="round" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { SegmentedOption } from '@/uni_modules/mio-ui/components/mio-segmented/types'

const period = ref('week')
const periods: SegmentedOption[] = [
  { label: '按日', value: 'day' },
  { label: '按周', value: 'week' },
  { label: '按月', value: 'month', disabled: true }
]
</script>
```

- **选中与回写**　绑定值在选项中找不到时，控件暂时不选中任何项。此时可直接点击首项，或等选项恢复后按原值显示。空字符串也能作为选项值。省略 `modelValue` 时，组件自行保存选择，重排按值恢复，删除或禁用当前项后选择首个可用项。
- **禁用与事件**　父级可以指定一个禁用项作为当前值。此时自绘滑块不能起拖，用户仍可点击其他可用项。整组禁用时停止交互。用户选中不同项时依次发出 `update:modelValue` 和 `change`，每次各一次。以父级最终回写为准。外部改值、切换材质和重排均不额外触发事件。
- **图文与尺寸**　自绘支持 `small`、`medium`、`large`，对应段高 28、32、36px。旧的 `size="default"` 仍表示中档。默认横向铺满，`:block="false"` 按最宽项等分。图标可用 `icon` 或 `#icon="{ item, index, selected }"`，纯图标项将 `label` 设为空字符串。纵向使用 `vertical`，此时仅内容定宽的纯图标组可用胶囊形状。
- **操作与反馈**　自绘可点击任一可用项，拖动从可见滑块开始，松手跳过禁用项。Web 同时支持鼠标主键。关闭 `hover` 只影响按压高亮，关闭 `elastic` 停止轨道拉伸，保留滑块触边压缩。`motion="essential"` 或系统减少动态效果保留跟手，去掉形变并直接落位。拖动跨档轻震由 `haptic` 独立控制，点选不震。
- **系统控件**　iOS 26+ 可用 `use-native`。系统接管外观、手势和反馈，自绘偏好在[回退时](#玻璃滑块)生效。用[示例页](../pages/component/segmented.uvue)检查配置撤销、长标题和动态选项。

### 玻璃滑块

`mio-slider` 和 [`mio-segmented`](../components/mio-segmented/types.ts) 都可以在 iOS 26+ 上开启玻璃滑块。两者默认关闭，仅接受 `glass.enabled`。玻璃只用在移动的把手或选中块上，固定使用 `regular`，关闭系统交互动效。位置、按压和落位仍由组件控制。自绘时，整组禁用或设备不支持玻璃都会显示普通滑块。

```vue
<mio-slider v-model="volume" :glass="{ enabled: true }" />
<mio-segmented v-model="tab" :options="['推荐', '关注', '收藏']" :glass="{ enabled: true }" />
```

- Slider 的单值、区间和竖向模式都支持玻璃。静止时实色内层遮住轨道分界，按下时只有当前把手的内层随 `press` 淡出，松手后恢复。传入 `#thumb` 时由插槽绘制把手。可在[滑块 Demo](../pages/component/slider.uvue) 顶部切换「液态玻璃把手」，「标记 A / B」展示自定义插槽。
- 分段器同时开启 `use-native` 时优先使用系统控件，由系统管理外观。纵向排列、图文同段、自定义图标插槽、图标解析或原生挂载失败时，组件回到自绘并按 `glass.enabled` 选择材质。可在[分段器 Demo](../pages/component/segmented.uvue) 的「交互预览」勾选「玻璃滑块」和「优先原生」，再切换「纵向排列」观察回退。

### 对话框与二次确认

[Modal 示例](../pages/component/modal.uvue)包含表单、底部插槽、异步提交和二次确认。模板写法用 `v-model:visible` 控制显隐，收到 `confirm` 后由调用方决定何时关闭。标题和正文共用滚动区，底部操作栏固定。默认双按钮横排，确认在右。自动排布会按面板宽度、按钮字号和文案估算空间，放不下时改为竖排，确认在上。可显式指定 `buttonLayout`，或用 `reverseButtons` 交换顺序。

标题和正文插槽可以直接放分段器、带角标的输入框等控件。滚动区包含左右留白，控件可以向两侧拉伸。自定义布局额外包裹的 `view` 也要[允许内容溢出](#卡片里的拖动与裁剪)，滚动区边缘仍会裁剪。

静态调用需要在每个使用页面挂载一次 [ModalHost](../components/mio-modal/modal-host.uvue)。需要局部配置时，把宿主放进对应的 `mio-config-provider`。模板和静态弹窗都支持 `modal.buttonLayout`、`modal.reverseButtons`、`modal.confirmVariant` 和 `modal.motion`。实例传值优先，`false` 可覆盖继承的 `true`。显示状态、文案、关闭策略和确认回调由实例管理。

```ts
import { Modal } from '@/components/mio-modal/modal'

const result = await Modal.show({
    title: '提交当前设置？',
    confirmText: '下一步',
    async onConfirm() {
        const child = await Modal.show({ title: '同步到其他设备？', cancelText: '上一步' })
        return child.action === 'confirm'
    }
})
```

普通请求按发起顺序显示，退场后返回 `{ action: 'confirm' | 'cancel' }`。当顶层正在执行 `onConfirm` 时，同页新发起的 `Modal.show()` 会显示在它上面，包括其他代码发起的请求。回调返回 `false` 或抛错会保留原弹窗，便于重试。`Modal.hide()` 只取消未加载的顶层。页面卸载时，当前各层和队列中的请求都按取消结算。

### 普通弹出层与动态锚点

`mio-popover` 与 `mio-menu` 已列入发布清单。单个触发器可直接使用 [`#anchor` 示例](../pages/component/popover.uvue)。列表里的多个触发器可共用一个 `usePopover<T>()` 控制器，在列表外放置一个绑定 `:controller` 的 `mio-popover`。调用 `openAt({ value, readRect, onClose, onClosed })` 打开普通面板，默认插槽接收 `{ value, close }`。锚点仍在原位，无需提供预览副本。

`readRect()` 异步返回页面逻辑像素坐标 `{ left, top, width, height }`，锚点失效时返回 `null`。宿主未挂载、页面已隐藏或面板正忙时，`openAt` 返回 `false`。可选的 `onClose` 在开始关闭时调用，`onClosed` 在面板释放后调用。两者只负责通知，回调抛错或异步失败仍会释放遮罩。页面隐藏时会收起面板，回到前台后可重新打开。

- **异步操作**　默认插槽的 `close` 只关闭本次打开的面板。可以把它传给保存操作，保存成功后再调用。用户中途关闭并打开其他内容时，旧操作完成不会误关新面板。控制器的 `close()` 始终针对当前面板。
- **内容增高**　锚点与窗口不动时，优先留在原侧，超过可用高度后在面板内滚动。原侧只够放一行、另一侧能放下更多选项时，菜单会先换边再展开，避开触发按钮。
- **重新定位**　列表换序、两端对齐切换等只改变锚点位置的操作，在页面更新后调用 `refresh()`。动态锚点用控制器，普通 `#anchor` 用组件引用。同一轮更新里的多次刷新合并量测，关闭后调用不会重开。
- **面板宽度**　[应用或局部配置](#应用与局部配置)支持 `popover: { contentWidth: 252 }`。宽度单位为 px，受安全区限制。实例的 `:content-width="0"` 恢复内容自适应，撤掉属性后重新继承。给内容本身写死宽度会限制自适应效果。
- **展开回弹与时长**　默认开启回弹，入场 250ms。可用 `createMio({ popover: { elastic: false, duration: 220 } })` 统一设置，也可用局部 Provider 或 `<mio-popover :elastic="false" :duration="220">` 单独调整。每次展开时读取，关闭回弹后在指定时间内减速展开至原尺寸。`duration` 为非负毫秒数，传 0 只跳过面板入场，保留退场与长按预览。内置子菜单和复用 Popover 的自绘面板继承配置，系统原生菜单沿用系统动效。
- **减少动效**　`motion="essential"` 或系统开启减少动态效果时直接落位，保留点选、首指滑选和原卡交接。菜单加载行的揭示由 `menu.motion` 控制，需要整组减少动效时可设置公共 `motion`。

普通锚点的[局部配置与重新定位示例](../pages/component/popover.uvue)把组件实例绑定到 `ref="sample"`。独立安装时使用包内的公开类型。

```ts
import { nextTick, ref } from 'vue'
import type { MioPopoverExpose } from '@/uni_modules/mio-ui/components/mio-popover/types'

const sample = ref<MioPopoverExpose | null>(null)
const onRight = ref(false)

function moveAnchor() {
  onRight.value = !onRight.value
  nextTick(() => sample.value?.refresh())
}
```

### 按钮菜单

`mio-button-menu` 已加入[完整包](../scripts/mio-components.json)。安装后直接传入 `menu-options`，无需插槽或控制器。在「菜单与弹层 → 弹出层」切换到[按钮菜单](../pages/component/button-menu.uvue)，或搜索 `mio-button-menu` 直达。

```vue
<mio-button-menu text="更多操作" icon="settings" type="secondary" round
    :menu-options="options" @expand="loadChildren" @select="selectAction" />
```

需要标注类型时，从完整包的组件目录导入。

```ts
import type { MioButtonMenuProps } from '@/uni_modules/mio-ui/components/mio-button-menu/types'
import type { MioMenuOption, MioMenuOptions } from '@/uni_modules/mio-ui/components/mio-menu/types'
```

- `text` 和 `icon` 指定触发按钮的内容，纯图标按钮用 `aria-label` 补充名称。选项各自的 `icon` 只显示在菜单内。
- 触发按钮沿用 [Button](#按钮) 的 `size`、`round`、`disabled` 和 `color` 配置。显式属性优先，撤销后恢复继承。加载时有图标就用指示器替换图标，保留标题和按钮宽度。
- 自绘模式下，`root-class`、`root-style` 传给按钮的可见外壳。`block` 同时铺满按钮和定位区域。弹层内容默认宽 216px，窄窗口下会收窄。直接组合 `mio-popover` 时可用 `anchor-block` 和 `content-width` 分别控制这两个尺寸。
- `@expand` 和 `@select` 与 `mio-menu` 一致，收到完整选项。需要连续选择时给对应项设置 `closeOnSelect: false`，并由页面更新 `checked`。
- 按钮 `disabled`、`loading`、选项为空数组或全是空组时，按钮不可用，已打开的菜单会收起。全部选项都被禁用时仍可打开查看。
- 只想让菜单内容显示加载状态时，用 `{ key: 'pending', loading: true }` 占一行。子菜单加载失败时保留父项的 `key`，将 `children` 换成 `[{ key: 'retry', label: '加载失败，重试', closeOnSelect: false }]`。在 `@select` 中处理重试并原位更新子项。示例里的「模拟首次加载失败」可验证整段流程。
- 可传 `:glass="{ enabled: true, interactive: true }"` 同时开启按钮和菜单的液态玻璃，按钮的按压回弹由 `interactive` 控制。

#### 系统按钮菜单

在 iOS 26 及以上可使用 `use-native`，默认关闭。开启时由 UIKit 同时管理按钮、菜单、手势与过渡。原生模式忽略整个 `glass` 配置，`root-class` 和 `root-style` 作用于按钮宿主，菜单尺寸、圆角和动画由系统决定。

```vue
<mio-button-menu icon="settings" type="secondary" aria-label="追番偏好"
    use-native :menu-options="options" @select="selectAction" @expand="loadChildren" />
```

- 默认按钮使用强调玻璃，`type="secondary"` 使用普通玻璃，`variant="text"` 使用透明按钮。标题和图标可分别省略。纯图标按钮请设置 `aria-label`。
- 每级菜单内的 `key` 需要唯一。子菜单单独使用 `[{ key: 'waiting', loading: true }]` 时，进入后触发 `@expand`，系统显示加载指示器。用相同父项的 `children` 替换占位，加载失败也要提供可见的结果或重试项。
- 横向操作按系统布局分行，纯图标每行最多 4 项，带文案最多 3 项。连续勾选仍由页面修改 `checked`。
- 页面隐藏时收起系统菜单并暂停挂载。期间可以替换选项，返回时只同步最新内容，菜单保持收起。
- 指定加载文案、混排加载行、需要同时展示勾选和可用子菜单入口，或使用显式描边、虚线、链接、渐变等系统样式无法表达的配置时，保留跨端实现。系统不支持或挂载失败时也会回退，回退后按 `glass` 设置选择材质。
- iOS 基座需包含 `mio-native-menu` 和它依赖的 `mio-native-icon`。修改原生插件后重新编译基座，单独热更新页面无法替换 Swift 实现。

#### 共用原生图标

原生按钮菜单、长按菜单、滚轮和分段器共用 `mio-icon` 解析逻辑。内置图标仍用原名称。自定义库通过 `registerIconFamily` 注册，使用 `family:name` 引用。iOS 需要能读取该字体的单个字形，页面的 `@font-face` 别名与已登记的字体名不同，可额外传入 `iosFontName`（PostScript 名）。该字段不会安装字体，字体资源仍由应用提供。

系统分段器支持各段独立使用文字或图标。自定义图标无法解析时会[回退到自绘分段器](#玻璃滑块)，调用方无需再维护一份图标映射。

### 长按菜单

`mio-context-menu` 随 [Mio UI 完整包](../scripts/mio-components.json)发布。在「菜单与弹层 → 长按预览」切换到[长按菜单](../pages/component/context-menu.uvue)，或搜索 `mio-context-menu` 直达。示例可切换默认操作、异步加载、失败重试和空菜单。打开列表模式可试整行长按。

普通列表中每个触发器包一行，所有行共享列表外的一份菜单。轻点绑定触发器的 `@click`，开关放在行的 `#action` 插槽。行也可以封装为[业务子组件](../pages/component/demo-series-row.uvue)，供原行和 `#preview` 复用。

列表提供静止底色，只有浮起的行绘制独立底色。默认分隔线留在原位，继续使用行的 `divider` 和 `divider-inset`。自定义图标未指定缩进时，分隔线由内容列定位，浮起时隐藏。保持默认的列表溢出设置即可，无需记录触摸行、设置层级或为相邻行绘制背景。

多张卡片共用一个菜单。页面创建一次控制器，把 `mio-context-menu` 放在循环外。一个控制器只绑定一个宿主。需要完全自定义菜单内容时，可用[长按预览](#长按预览)组合。

```ts
import { usePopover } from '@/uni_modules/mio-ui/components/mio-popover/popover'
import type { MioMenuOption, MioMenuOptions } from '@/uni_modules/mio-ui/components/mio-menu/types'

type Series = { id: string, title: string, favorite: boolean, disabled?: boolean }
const context = usePopover<Series>()
function isSeries(item: unknown): item is Series {
    return item != null && typeof item === 'object' && 'id' in item && typeof item.id === 'string'
        && 'title' in item && typeof item.title === 'string' && 'favorite' in item && typeof item.favorite === 'boolean'
}
function actions(item: unknown): MioMenuOptions {
    if (!isSeries(item)) return []
    return [{ key: 'favorite', label: '收藏', icon: 'star', checked: item.favorite, closeOnSelect: false }]
}
function selectAction(item: unknown, option: MioMenuOption) {
    if (isSeries(item) && option.key === 'favorite') item.favorite = !item.favorite
}
```

```vue
<mio-list>
    <mio-popover-trigger v-for="item in series" :key="item.id"
        :popover="context" :value="item" @click="watchNext">
        <mio-list-item :title="item.title" :disabled="item.disabled" />
    </mio-popover-trigger>
</mio-list>

<mio-context-menu :controller="context" :menu-options="actions" use-native :glass="{ enabled: true }"
    @select="selectAction" @preview-click="showProgress">
    <template #preview="{ value }">
        <mio-list-item v-if="isSeries(value)" :title="value.title" />
    </template>
</mio-context-menu>
```

- `menuOptions` 可传数组或同步函数。函数可能多次调用，请只读取数据。空数组或全空分组时，长按确认后连续轻震三次并自动回落，不打开浮层、不触发点击。关闭触感时直接回落。自绘时缺少预览插槽则不浮起。已打开的菜单被清空时仍会收起。
- `open(item)` 在预览开始展示时触发，`close(item)` 在退场或离开页面时触发。提前松手和预排版取消都不发送这对事件。进入子菜单发 `expand(item, option)`，选择操作发 `select(item, option)`。连续勾选由页面更新 `checked`。
- 整层异步加载时先返回 `[{ key: 'pending', loading: true }]`，在 `open` 中请求。子菜单把同样的占位项放入 `children`，在 `expand` 中加载。加载失败时换成带 `closeOnSelect: false` 的重试项，在 `select` 中原位重试。按卡片标识隔离请求，关闭时取消或丢弃过期结果。
- 列表重排后调用 `context.refresh()`，让自绘预览和菜单重新定位。调用 `context.close()` 可取消正在等待的长按或收起菜单。提前取消不会补发原卡点击。
- 原卡轻点走 Trigger 的 `click(item)`，禁用长按仍可轻点。预览轻点走 `preview-click(item)`，原生由系统的预览提交回调决定。拖动后松手或点击遮罩不会触发预览点击。
- `use-native` 默认关闭。iOS 26+ 开启后，UIKit 直接预览触发视图，接管手势与动画，忽略 `glass`。初始配置无法完整展示、平台不支持或绑定失败时，复用自绘预览。已展示的原生菜单如果更新为不支持的内容会先收起，下次按压重新判定。两种菜单使用同一套 `mio-native-menu` 和 `mio-native-icon` 插件，切换新版时需重新编译 iOS 基座。
- 请为回退提供 `#preview`，与原卡使用同一个组件和尺寸。撤下整个插槽时自绘预览释放原卡。`content-width`、`root-class`、`root-style` 只作用于自绘菜单面板。
- 自绘内容默认宽 250px，窄屏会自动收窄。通过 `createMio` 或 `mio-config-provider` 设置 `{ contextMenu: { contentWidth: 216 } }`，类型 `ContextMenuConfig` 从包根导出。实例 `:content-width="288"` 优先，传 `0` 自适应，撤销实例值后恢复继承。与 `popover.contentWidth` 分开配置。
- 自绘长按菜单与[长按预览](#长按预览)共用触发器和浮层动画。提前松手时卡片平滑复位，滑动或多指触摸会取消长按。
- iOS 原生整行预览按实测短边的一半取圆角，底色、可见区域和阴影使用同一轮廓。普通卡片默认使用 `MIO_RADIUS`。要自定义圆角，在触发器上传 `:root-style="{ borderRadius: '12px', overflow: 'hidden' }"`，传 `0` 保留直角。使用 `root-class` 时读取生效的像素值。
- 自绘长按时，原卡和浮层副本共用 `--mio-shadow-lg`，投影随抬起淡入、归位淡出。未设置触发器圆角时，投影使用 `--mio-radius`。原卡外层需允许溢出，避免裁掉阴影。
- 自绘长按菜单与按钮菜单、独立菜单共用加载行样式。需要系统原生加载效果时保留整层单条占位并省略 `label`。

### 长按预览

`mio-popover-trigger` 随 Mio UI 发布。它负责识别轻点和长按，把原卡位置、当前缩放和首指移动交给 `mio-popover`。只需要点击打开面板时，直接使用 [Popover 的 `#anchor`](#普通弹出层与动态锚点)。

[长按预览示例](../pages/component/popover-trigger.uvue)演示卡片浮起、拖动和回弹。卡片下方显示只读的剩余集数。切换到[长按菜单](../pages/component/context-menu.uvue)后，长按卡片会同时显示预览和操作菜单。

页面创建一次控制器，循环里只放触发器，循环外放一个弹出层。预览和列表复用[同一个卡片组件](../pages/component/demo-series-card.uvue)，保持尺寸和内容一致。若弹出层未提供 `#preview`，触发器仍响应轻点，长按不会放大原卡、打开面板或触发轻震。独立安装后从包内导入控制器。

```ts
import { usePopover } from '@/uni_modules/mio-ui/components/mio-popover/popover'

const popover = usePopover<Series>()
```

```vue
<mio-popover-trigger v-for="item in series" :key="item.title"
    :popover="popover" :value="item">
    <series-card :item="item" />
</mio-popover-trigger>

<mio-popover :controller="popover" :content-width="0">
    <template #preview="{ value }">
        <series-card v-if="isSeries(value)" :item="value" />
    </template>
    <template #default="{ value }">
        <text v-if="isSeries(value)">{{ value.watched === value.total ? '已全部看完' : '还剩 ' + (value.total - value.watched) + ' 集' }}</text>
    </template>
</mio-popover>
```

**卡片外观**　`root-class` 和 `root-style` 作用于保留占位的外壳，内部内容单独缩放。在示例底部打开「大圆角」，外部类同时用于触发器和 `#preview` 中的卡片，使两者交接时轮廓一致。「淡化原卡」只设置触发器的行内透明度，预览仍清晰显示。

**触发器的配置**　通过 [`createMio` 或局部 Provider](#应用与局部配置) 设置 `popoverTrigger: { holdDuration: 600, disabled: false, motion: 'full', haptic: true }`。实例属性优先，撤销后恢复继承。`popover`、`value`、`root-class` 和 `root-style` 由每张卡片提供。

| 属性 | 默认值 | 作用 |
| --- | --- | --- |
| `disabled` | `false` | 仅停用长按预览。原地按住再松手时，平台若派发普通点击，仍发送 `click(value)`。滚动、系统取消和多指触摸会取消轻点 |
| `hold-duration` | `500` | 自绘长按时长，单位毫秒。按下时确定，本次按压中途改值会在下次生效。按毫秒取整，超出 1～2147483647 或非有限值时使用默认值。iOS 系统菜单由 UIKit 判定长按 |
| `motion` | `'full'` | `'essential'` 跳过原卡浮起和回落，确认时间不变。支持系统减少动态效果的环境会优先遵循系统设置 |
| `haptic` | `true` | 在支持触感的设备上，自绘预览打开时轻震一次，空菜单连续轻震三次。菜单滑选和原生菜单的反馈分别由菜单与系统处理 |

如需让卡片、预览和菜单一起减少动效，将触发器和循环外的弹层放进同一个 `mio-config-provider`，设置公共 `motion: 'essential'`。单独设置 `popoverTrigger.motion` 只改变原卡动效。控制面板和菜单可分别使用 `popover.motion` 与 `menu.motion`。

- [示例](../pages/component/popover-trigger.uvue)可切换 500、600、700 毫秒。按下 100 毫秒后，原卡用最多 520 毫秒放大到 1.07 倍，剩余时间较短时缩短浮起动画。提前松手从当前比例回落，按满指定时间后预览从原卡当前比例接手，空间充足时达到 1.14 倍。进入预览后松手不会重复触发卡片点击。
- Android 在浮起后剩余时间超过 140 毫秒时，利用最后 140 毫秒预排版。此时原卡仍可滚动，提前松手时插槽可能已经挂载过，业务操作请放在点击或选中回调里。
- 松手后卡片回弹，轻点预览或遮罩收起。使用稳定的列表键。修改当前对象的字段可以同步刷新预览。更换条目对象、移除触发器或隐藏页面会结束当前预览。

### 菜单与子菜单

- 自绘长按菜单始终位于预览卡片下方，横屏也一样。下方空间不足时卡片会向上让位，必要时等比缩小预览，过长的菜单可以滚动。
- 自绘预览展开后，菜单位置固定。直接朝菜单滑动时，卡片保持原位。朝其他方向拖动时，只有卡片小幅跟随，越往外拖阻力越大。松手后卡片回弹，也可以再次按住预览拖动。
- 滑入短菜单时，卡片回到原位，手指可以滑动选项。滑出菜单后，卡片从出界处开始向任意方向跟手，直到再次滑入。松手只确认指下的可用项，在菜单外或禁用项上松手会保留预览。需要滚动的菜单先松手，再滚动或点选。
- 选择没有子菜单的选项时，`mio-menu` 发出 `select` 后默认收起弹层。需要连续选择时给对应选项设置 `closeOnSelect: false`，由页面更新 `checked`。自定义内容可调用插槽的 `close()` 或页面里的 `popover.close()`。
- 进入 `children` 时触发 `expand`，只在选择叶子项时触发 `select`。独立使用的 `mio-menu` 在原位置切换到子列表，点顶部返回行可回到父列表。在 Popover 中，子面板叠在父菜单上，点顶部返回行、露出的父菜单或系统返回键会逐级返回。点预览或外围遮罩会关闭整个弹层。
- [菜单示例](../pages/component/mio-menu.uvue) 展示了异步加载片单。所有自绘菜单及其子菜单的 `{ key: 'loading', loading: true }` 行默认左侧转圈，右侧显示「正在加载…」，可用 `label` 替换文案。加载行不能选中，也不会触发轻震。
- 在同一层把加载行替换为实际选项即可。Menu 会复用同一个 [Collapse](#内容替换与逐帧通知) 揭示新内容，加载行和结果可以用不同的 `key`。页面无需维护 `revealKey` 或额外包裹组件。等高替换也会从顶部逐渐显现，常驻选项和返回行保持可见。
- 普通弹层和子菜单按可见高度展开。长列表会用完整的揭示时长展开到可用边界，结束后可以滚动查看其余选项。外框、预览卡片和子菜单位置随内容同步调整。揭示中可以轻点已露出的选项，所有区段结束后短菜单恢复滑选。iOS 原生菜单仍由系统处理。
- 自绘菜单揭示加载结果时默认沿用 ListItem 的展开速率，子菜单沿用根菜单的设置。各字段优先使用 `reveal`，其次读取 `collapse` 配置。默认值为 `{ duration: 288, stiffness: 562.5, damping: 47.5, velocity: 0 }`。例如 `:reveal="{ damping: 32 }"` 只调整阻尼。
- 设置 `duration: 0`、`motion="essential"` 或在支持的环境中开启系统减少动效，结果会直接显示。可通过 `menu.motion` 统一设置偏好。
- 按需加载子菜单时，预先设置 `children: [{ key: 'loading', loading: true }]`。空数组会被当作没有子菜单。每次进入任意一级分支，根菜单的 `@expand` 收到当前父选项。页面按需发起请求、去重并替换 `children`，保留父项的稳定 `key`。空结果可放一条禁用提示，移除分支则自动退回。更新数据不会重复触发展开，也不会重新打开已返回的子菜单。
- 各层的选项 `key` 在同一层内保持唯一。菜单移位或分支失效时，当前滑选会取消，用户可以重新按下。
- [普通点击弹出](../pages/component/popover.uvue) 继续用 `#anchor`，无需控制器或预览插槽。可在面板上加 `:glass="{ enabled: true }"`，菜单本身保持透明。

## 在新项目里使用

1. 已拿到发布包时，直接使用其中的 `uni_modules/`。从源码生成发布包时，在仓库根目录使用 Node.js 22.18 或更高版本运行 `npm run mio:build`。
2. 将 `dist/mio/uni_modules/` 中的 `mio-ui`、`mio-motion` 和随附的 `mio-native-*` 模块一起复制到目标工程的 `uni_modules/`。升级时完整替换对应的 Mio 模块，保留其他业务模块。原 Lite 项目也需要补齐插件。首次接入或更新原生插件后，重新构建包含相应插件的 App 运行包或自定义基座。仅更新页面代码可能缺少[数字融合接口](./mio-motion.md#调试页排查)。
3. 在 `App.uvue` 的全局样式引入变量与排版类。宿主有自己的全局样式时，把原来的样式保留在后面。

```scss
@import '@/uni_modules/mio-ui/styles/tokens.scss';
@import '@/uni_modules/mio-ui/styles/typography.scss';
```

默认将变量声明在 `page`，不改宿主的内置配色。使用 5.41 或更高版本时，可以在上面两条导入之前按需设置以下 Sass 变量。

| 设置 | 效果 |
| --- | --- |
| `$mio-global-tokens: true;` | Vapor 在 `App.uvue` 使用应用级 `:root`，页面和组件仍可局部覆盖。Web VDOM 继续用 `page`，避免作用域选择器匹配不到根节点。 |
| `$mio-uni-colors: true;` | 从同一套明暗色板生成 `--uni-primary-color`、`--uni-text`、`--uni-secondary-text` 和 `--uni-tertiary-text`。只影响读取这些变量的控件。已有全局配色的宿主可以保持关闭。 |

本仓库只启用第一项。两套变量在构建时生成，运行时只改局部 `--mio-primary` 不会同时改写 `--uni-primary-color`。升级前请对照[各平台验证范围](./uniappx-5.41.md)。

公共标签按默认 easycom 使用。无需额外配置 pages.json 的匹配规则，也无需安装 Pinia。

```vue
<template>
    <mio-card title="个人资料">
        <mio-input v-model="name" placeholder="昵称" />
        <mio-button text="保存" @click="save" />
    </mio-card>
</template>

<script setup lang="ts">
const name = ref('')
function save() {
    uni.showToast({ title: name.value, icon: 'none' })
}
</script>
```

### 应用与局部配置

应用插件和局部 Provider 都可独立使用。[ConfigProvider 组件文档](../components/mio-config-provider/README.md)列出继承顺序、动态更新和撤销方式。[Icon](../pages/component/icon.uvue)、[Text](../pages/component/text.uvue)、[MotionTransition](../pages/component/motion-transition.uvue)、[Divider](../pages/component/divider.uvue)、[Space](../pages/component/space.uvue)、[Badge](../pages/component/badge.uvue)、[Tag](../pages/component/tag.uvue)、[CountTo](../pages/component/count-to.uvue)、[CountDown](../pages/component/count-down.uvue)、[Progress](../pages/component/progress.uvue)、[ProgressCircle](../pages/component/progress-circle.uvue)、[Button](../pages/component/button.uvue)、[Switch](../pages/component/switch.uvue)、[Avatar](../pages/component/avatar.uvue)、[AvatarGroup](../pages/component/avatar-group.uvue)、[Loading](../pages/component/loading.uvue)、[Empty](../pages/component/empty.uvue) 和 [RefreshScroll](../pages/component/refresh-scroll-local.uvue) 已支持配置继承。自己的子组件也可以[按字段读取](../pages/component/config-provider.uvue)。其他组件见[逐组件进度](./mio-config-provider.md#逐组件进度)。`theme` 只传递语义色，尚不生成色板或写入 CSS 变量。

**应用级**。在 `main.ts` 的 `createApp` 内安装一次。固定配置可直接写 `app.use(createMio({ size: 'medium' }))`。需要动态更新时传入 `reactive` 对象，需要整体替换时传入 ref 或 computed。

```ts
import { createSSRApp, ref } from 'vue'
import { createMio, type MioConfig } from '@/uni_modules/mio-ui'
import App from './App.uvue'

export function createApp() {
  const app = createSSRApp(App)
  const options = ref<MioConfig | undefined>({
    size: 'medium', round: true,
    platform: { mp: { size: 'small' } },
    button: { color: 'success' },
    switch: { maxStretch: 0 }
  })
  app.use(createMio(options))
  return { app }
}
```

插件保留输入引用。普通对象原地修改不会触发更新。传入 ref 时保留 ref 本身，后续可用 `options.value = { size: 'large' }` 替换，或赋为 `undefined` 撤销整层。每个应用独立创建作用域，多应用需要独立更新时分别创建配置对象。

本仓库开发时从 `@/shared/mio/config/index` 导入正式插件。[main.ts](../main.ts) 中的 `createLabTheme` 只服务于跨页主题实验，和正式配置各自独立。安装发布包后使用上面的包根导入。

**局部配置**。默认 easycom 识别 `mio-config-provider`。只接收可选的 `config`，直接渲染默认插槽，可嵌套，也可在没有应用插件时单独使用。

```vue
<template>
  <mio-config-provider :config="local">
    <mio-button text="跟随配置" />
    <mio-button text="仍可点击" :disabled="false" size="medium" />
    <ConfigProbe />
  </mio-config-provider>
  <ConfigProbe />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { MioConfig } from '@/uni_modules/mio-ui'
import ConfigProbe from './ConfigProbe.uvue'

const local = ref<MioConfig>({ size: 'large', round: false, button: { disabled: true } })
</script>
```

第一个按钮继承大尺寸和禁用状态，第二个按钮显式指定中档并允许点击。两个按钮都用标准圆角，颜色继承应用的 `success`。将 `local.value.button = undefined` 即可撤销局部禁用。

**Icon 光学对齐**

参阅 [Icon 组件文档](../components/mio-icon/README.md)，查看 `rotate` 静态旋转、`flip` 镜像、`spin` 连续旋转、展开箭头示例和完整属性表。连续旋转使用 Mio Motion，读取公共或 `icon` 下的 `motion` 和 `frameRate`。

内置图标默认按字形面积重心自动修正横纵位置。显式传入数值 `size` 时，偏移量等于字号乘以[字典比例](../components/mio-icon/optical-offsets.ts)。`rootStyle` 指定 px 字号时按覆盖后的字号计算。仅靠样式类设置字号时按节点宽高折算，字体行高和拉伸可能影响结果。精确对照时请传 `size`。

通过 `rootStyle.transform` 传入旋转或缩放时，先在字形坐标内修正，再应用调用方变换。样式类、普通 `style` 和动画的 transform 不会自动合并，独立动画可放在外层容器。关闭 `opticalAlignment` 可单独保留调用方变换。

名称补全来自 `mioGlyphs`，仍接受动态字符串。命中自定义库时，即使复用内置字体名，也不查内置偏移和留白。默认库缺字并回退到内置字形时恢复内置修正。开发环境中，非空名称渲染失败会按字库与图标名提示一次，生产环境静默。

可通过 `createMio({ icon: { opticalAlignment: false } })` 或局部 Provider 关闭。实例 `<mio-icon name="search" :size="20" :optical-alignment="false" />` 优先级最高，撤销后恢复继承。Button 和 Tag 自己显式控制图标对齐。新增图标按[维护流程](../skills/create-icon/SKILL.md)自动生成偏移。

**MotionTransition 显隐过渡**

`createMio({ motionTransition: { motion: 'essential' } })` 让[显隐过渡](./mio-motion-api.md#显隐组件试用)直接到达目标状态。局部 Provider 和实例均可覆盖，删除字段或赋为 `undefined` 恢复继承。系统减少动态效果优先。每次起播读取 `frameRate`，支持 `system` 和 `maximum`。显示状态、预设、全屏和进退场开关由实例控制。

**Mask 遮罩**

`createMio({ mask: { motion: 'essential' } })` 让[遮罩](../components/mio-mask/types.ts)立即显隐。实例的 `motion` 优先，其次从最近的 Provider 逐层查到应用，每层先读 `mask.motion`，再读公共 `motion`。撤销配置后恢复继承。系统开启减少动态效果时跳过自动渐变。默认时长为 200ms，默认匀速，`easing="ease-out"` 使用三次缓出。

```vue
<mio-config-provider :config="{ mask: { motion: 'essential' } }">
  <mio-mask :visible="open" @click="open = false" />
</mio-config-provider>
```

遮罩只发出 `click`，由宿主决定是否关闭。面板和遮罩放在同一父容器下，面板的层级要高于遮罩。`z-index` 指定遮罩层级，默认 999。`opacity` 指定满进度时的不透明度，范围 0～1，省略时沿用主题遮罩色。同一宿主叠开多层时，点击只交给最后打开且覆盖该位置的一层。传入 `transparent` 可以只拦截点击。面板有独立退场动画时，像 [Modal](../components/mio-modal/mio-modal.uvue) 一样将 `keep-on` 设为真，等面板退出后再撤销或一起卸载，避免进度归零时提前放行。

拖动时通过组件引用调用 `setProgress(progress)`，范围为 0 至 1，立即接管当前渐变。调用 `setProgress(0, true)` 可在完全透明时继续拦截，下一次传 `setProgress(0)` 释放手动拦截。实例的 `keep-on` 独立有效。切换动效偏好不会覆盖外部进度，下一次 `visible` 变化恢复自动显隐。可在[遮罩示例](../pages/component/mask.uvue)对比两种模式。

**Sheet、FloatingPanel 和 SheetStack**

用 `sheet` 设置同心卡片的边距与顶角，用 `sheetStack` 设置相邻层的顶边间距。两种面板分别读取 `sheet.motion` 和 `floatingPanel.motion`，省略时继承公共 `motion`。实例属性优先，撤销后逐层恢复。也可以把同一组设置传给 `createMio`。

```vue
<mio-config-provider :config="{
  sheet: { inset: 16, radius: 28 },
  sheetStack: { edgeOffset: 20 },
  floatingPanel: { motion: 'essential' }
}">
  <mio-sheet-stack>
    <mio-sheet v-model:visible="showFilter" mode="card" title="筛选" />
    <mio-sheet v-model:visible="showDetail" mode="card" title="详情" :inset="0" />
  </mio-sheet-stack>
  <mio-floating-panel v-model:anchor="anchor" :anchors="[0, 0.35, 0.8]" />
</mio-config-provider>
```

- [同心卡片](#纵向滚动与抽屉)贴底时默认内缩 8px。`radius` 只设置顶角，底角仍按设备适配。宽屏居中时四角共用 `radius`。满宽抽屉保留原有轮廓。`edgeOffset` 默认 10px，`inset` 和 `edgeOffset` 都接受 0。
- `full` 保留上提阻尼与松手回弹。`essential` 或运行环境报告减少动态效果时，拖动仍跟手，越界时停在边界，开合与换档用 140ms 短缓出。静止高度、选档规则和事件保持不变。
- 模式、档位、[露出量和遮罩](#浮动面板)、玻璃、拖动与关闭策略由实例控制。堆叠内每一层独立读取动效偏好。

**Tooltip 文字提示**

用 `createMio({ tooltip: { placement: 'bottom', offset: 12, maxWidth: 200, arrow: true, color: 'primary' } })` 设置默认外观。还可单独设置 `tooltip.disabled`、`tooltip.motion` 和 `tooltip.frameRate`，省略时继承同层公共偏好。支持[平台覆盖、局部配置和逐项撤销](./mio-tooltip.md#应用与局部配置)。

实例传入 `:arrow="false"`、`:offset="0"` 或 `color=""` 可隐藏箭头、取消间隔或恢复主题反差色。`:animated="false"`、必要动效和系统减少动态效果都会让提示立即显隐。点击提示的停留时间仍由实例的 `duration` 控制。

**Text 动效偏好**

`createMio({ text: { motion: 'essential' } })` 让行内收展直接落位，[跑马灯和扫光](#跑马灯与整段扫光)显示静态文字。局部 Provider 可覆盖或撤销。省略 `text.motion` 时继承公共偏好，系统减少动态效果仍优先。跑马灯和扫光在起播时把 `text.frameRate` 或公共 `frameRate` 传给 Motion，实际刷新率由执行平台决定。行内收展跟随 [Collapse](#折叠容器) 的帧时钟。字号、播放状态、速度与效果由实例控制。

**Badge 提示与计数**

`createMio({ tag: { size: 'medium', round: true, variant: 'outlined', color: 'purple' } })` 可设置[标签](#标签)默认外观。还支持 `tag.opticalAlignment` 和 `tag.motion`。显式 `color=""` 取消继承色，移除属性后恢复继承。选中、关闭、禁用、只读和显隐由实例控制。设置 `motion: 'essential'` 或系统减少动态效果时保留即时按压反馈，选择和显隐直接落位。交互玻璃使用系统按压。

`createMio({ badge: { max: 99, showZero: false, bordered: false } })` 可统一[徽标](#徽标)的显示规则。局部 Provider 可按字段覆盖，实例显式设置的 `0` 和 `false` 优先，移除后恢复继承。

`badge.motion` 和 `badge.frameRate` 省略时继承公共偏好。解析后的偏好只传给内置数字，默认插槽与自定义角标仍沿用调用方的配置。`motion: 'essential'` 会同时关闭显隐、轮廓过渡和数字滚动。

**CountTo 数字动效与排版**

`createMio({ countTo: { direction: 'auto', tabularDigits: true, separator: ',', decimalSeparator: '.', trimTrailingZeros: true } })` 为[数字动效](#数字动效)设置默认偏好。局部 Provider 可逐项覆盖，实例显式传入 `separator=""`、`:trim-trailing-zeros="false"` 能关闭相应偏好。移除属性后恢复继承。

`countTo.motion`、`countTo.frameRate` 省略时继承公共偏好。`motion: 'essential'` 或系统减少动态效果让数字直接落位。方向和帧率在下一段起播时读取。数值、模式、精度、补零和前后缀由实例控制。

**CountDown 倒计时**

`createMio({ countDown: { tabularDigits: true, motion: 'essential' } })` 让[倒计时的默认数字](./mio-count-down.md#默认数字的配置)等宽并直接更新。局部 Provider 可逐项覆盖，实例可用 `:tabular-digits="false"` 关闭等宽。撤销配置不重启计时。自定义插槽和按钮冷却各自设置展示方式。

**Progress 横向进度**

`createMio({ progress: { thick: true, pulse: true, platform: { mp: { motion: 'essential' } } } })` 让[进度条](#进度条)默认使用粗条和脉冲，小程序采用单层扫光。也可配置 `size`、`pressable`、`showValue`、`color` 和 `trackColor`。`size` 与 `motion` 还可继承公共偏好。显式 `false` 可以关闭上层设置，移除实例属性或局部配置后恢复继承。[示例](../pages/component/progress.uvue)可切换「局部配置」对照默认效果。

**ProgressCircle 环形进度**

`createMio({ progressCircle: { variant: 'ring', color: 'purple', motion: 'essential' } })` 为[环形进度条](#环形进度条)设置默认形态、进度色和动效。也可配置 `trackColor` 和 `showValue`。省略 `motion` 时继承公共动效偏好。图片遮罩不继承配色，环心插槽默认保留圆环。实例属性优先，撤销后恢复继承。[示例](../pages/component/progress-circle.uvue)可切换「局部配置」查看效果。

**Card 卡片**

`createMio({ card: { hover: true, radius: 16, bodyPadding: 12, divider: true, overflowVisible: true } })` 设置[卡片](#卡片里的拖动与裁剪)的默认行为。还可指定 `card.motion`，省略时继承公共动效偏好。`essential` 保留已开启的即时按压底色，跳过 Android 波纹和 iOS 玻璃形变。

平台与局部 Provider 都能逐项覆盖。[实例属性](../components/mio-card/types.ts)优先，显式 `false` 和 `0` 有效，撤销后恢复继承。内容、标题布局、禁用、选中、玻璃和外壳样式由单张卡片决定。

**SwipeAction 侧滑操作**

`createMio({ swipeAction: { divider: true, motion: 'essential', haptic: false } })` 设置[侧滑行](#侧滑操作)的默认偏好。`disabled`、`motion` 和 `haptic` 可以继承公共设置。`divider` 默认开启。局部 Provider 和实例可逐项覆盖，显式 `false` 有效。操作、全滑策略与加载状态由实例决定。

`motion="essential"` 或系统减少动态效果保留直接跟手和越线变色，松手、确认和移除直接落位。支持轻震的平台默认在每次手势首次越线时提示一次。

**Segmented 分段器**

`createMio({ segmented: { size: 'medium', round: true, motion: 'essential', haptic: false } })` 设置[分段器](#分段器)的默认偏好。`size`、`round`、`disabled`、`motion`、`haptic` 可继承公共设置，`hover` 和 `elastic` 只在 `segmented` 下配置，默认开启。

实例用 `shape="default"` 覆盖继承的胶囊形状。其他字段使用同名属性，显式 `false` 生效。撤销实例属性后恢复最近的局部配置，撤销局部配置后恢复应用偏好。方向、宽度布局、选项、绑定值、原生与玻璃开关由实例决定。

**Divider 线条偏好**

`createMio({ divider: { type: 'dashed', hairline: false } })` 可统一设置线型和细线开关。局部 Provider 可按字段覆盖。实例显式指定的 `type` 和 `hairline` 优先，撤销后恢复继承。Card、List 和 Tree 的内部结构线共用独立的 0.5px 实线，App 会对齐到最近的物理像素，至少保留 1 个。方向、位置、边距、文案及溢出策略由实例决定，见[分割线用法](#分割线)。

**Space 默认间距**

`createMio({ space: { gap: 'md' } })` 给省略 `gap` 的 [Space](#间距布局) 和[标签组](#标签组)设置 12px 默认间距。局部 Provider 可用 `{ space: { gap: [16, 6] } }` 整体覆盖水平与垂直间距。显式 `:gap="0"` 和 `gap="none"` 均保留零间距，改回 `undefined` 恢复继承。嵌套的 Space 各自读取配置。

**Button 可配置项**

| 字段 | 可设置位置 | 未设置时 |
| --- | --- | --- |
| `size` | 公共、`button` | `medium`，支持 `small`、`medium`、`large` |
| `round` | 公共、`button` | 标准圆角 |
| `disabled` | 公共、`button` | 允许点击，加载和冷却期间仍会拦截 |
| `opticalAlignment` | `button` | 开启，沿用原有内容和布局限制 |
| `color` | `button` | 跟随 `type` 预设 |

显式属性优先。省略或传 `undefined` 时，由最近的 Provider 逐层向上查找。同一层先读 `button`，再读公共字段。每个对象内按具体平台、平台类别和通用值的顺序查找。Button 不读取 `motion`。

配置 `disabled: true` 或 `button.disabled: true` 时，Modal 内置操作和 Sheet 内置关闭按钮仍按弹层自身的规则工作，避免禁用唯一出口。Modal 加载期间仍拦截确认和取消，Sheet 设置 `:closable="false"` 后仍隐藏关闭按钮。自定义插槽里的普通 Button 继续继承配置。

例如应用设置 `button.size = 'large'`，局部 Provider 只设置 `size: 'small'`，其中的按钮会显示小档。局部再加 `button.platform['mp-weixin'].size = 'medium'`，微信小程序下的按钮就改用中档。撤销这一项后恢复小档，撤销整层后恢复大档。

**Switch、Avatar 和 AvatarGroup**

下面的对象可直接传给 `createMio` 或局部 Provider 的 `config`。

```ts
import type { MioConfig } from '@/uni_modules/mio-ui'

const preferences = {
  size: 'medium',
  switch: { motion: 'essential', haptic: false, checkedColor: 'success' },
  avatar: { size: 'xl', shape: 'rounded', background: 'primary' },
  avatarGroup: { size: 52, gap: 0, avatarProps: { shape: 'circle', borderWidth: 2 } }
} satisfies MioConfig
```

- **Switch** 继承 `size`、`round`、`disabled`、`readonly`、`motion`、`frameRate` 和 `haptic`。自绘开关默认胶囊把手，`round: false` 使用圆形，显式 `thumb-shape` 优先。专属项还有 `elastic`、`maxStretch`、`checkedColor`、`uncheckedColor` 和 `thumbColor`。
- 自绘开关的 `maxStretch: 0` 只关闭拉长，`elastic: false` 关闭越界牵引。`motion: 'essential'` 同时省去拉长、牵引和碰撞，保留跟手、落位和加载提示。轻震独立控制。`frameRate` 仅用于[开关的原生跟手](#开关)。iOS 系统开关由 UIKit 处理动效与触感。
- `before-change`、`loading` 和绑定值仍由实例管理。手势或确认期间一旦开关进入禁用或只读状态，本次操作即失效。即使同步确认返回 `true`，解除限制后也需要重新操作。
- **Avatar** 使用 `size`、`motion`，可设置 `shape`、`radius`、`borderWidth`、`borderColor`、`background` 和 `color`。上例单头像为 96px 圆角矩形。公共三档对应 48、64、80px。`avatar.size` 和 `avatarGroup.size` 及其平台覆盖还支持 `'xl'` 和正有限数值（px）。
- **AvatarGroup** 用自身的 `size` 或公共尺寸统一布局。上例组内头像为 52px 圆形，间距为 0。省略尺寸与间距可保留可展开组的自动尺寸。数据模式可设 `stackOrder`。组的 `motion` 控制单行收展、增删补位和聚焦，头像的 `motion` 控制圆角和内容过渡。
- `avatarProps` 只接收形状、半径、描边宽度和描边颜色。单头像显式属性优先，其次是组显式属性，再逐层查配置。同一层先取 `avatarGroup.avatarProps`，再取 `avatar`。高优先级形状会屏蔽更低优先级的半径。同一来源同时给出形状和半径时以半径为准。设为 `undefined` 恢复继承，`0`、`false` 和空字符串均保留。

这四个组件原有的 `size="default"` 请改成 `size="medium"`。旧尺寸名在运行时仍按中档显示。希望跟随上层尺寸时省略 `size`。次级按钮的 `type="default"` 保持不变。

**读取配置**。在上例的 `ConfigProbe.uvue` 内注入。只有 Provider 的后代能读取它提供的配置，声明 Provider 的页面自身仍读取上层。

```vue
<template>
  <text>{{ size ?? '未设置' }} · {{ stretch ?? '未设置' }}</text>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useMioConfig, useMioComponentConfig } from '@/uni_modules/mio-ui'

const config = useMioConfig()
const toggle = useMioComponentConfig('switch')
const size = computed(() => config.get('size'))
const stretch = computed(() => toggle.get('maxStretch'))
</script>
```

按前面的应用和局部配置，第一个节点读到 large，第二个在小程序读到 small，其他端读到 medium。两处拉伸值均为 0。将 `local.value.size` 设为 `undefined` 或删除后，第一处恢复继承，`round: false` 仍保留。

`get` 返回当前作用域的配置值，未命中时返回 `undefined`。实例的显式属性和内置默认值由组件自己处理。因此 `toggle.get('maxStretch')` 不会读到某一个开关上单独传入的值。用 `??` 保留合法的 false、0 和空字符串。

同一层的多个实例按需共享相同组件、相同基础字段的计算。频繁修改时，优先在响应式对象上更新具体字段。整层替换会重新检查已使用的字段。主题色和 `avatarGroup.avatarProps` 分别按子项继承，每次读取返回独立结果。要改主色，应修改配置来源，读取时可用 `computed(() => config.get('theme')?.primary)`。

从外部加载配置时，遇到 `config`、`button` 或 `platform.app` 等节点为 `null` 或其他非配置对象，读取器跳过该分支并继续查找。开发环境按作用域和路径提示一次。撤销配置请删除对应属性或赋为 `undefined`。字段值仍按各组件的类型约定处理。

应用配置可跨页面读取。局部配置仅沿组件树传递，打开新页面不会带上来源页的局部覆盖。宿主若有统一页面根组件，可在其中放置 Provider，Mio 不依赖路由插件。

需要按需引用时，插件位于 `@/uni_modules/mio-ui/shared/config/create-mio`，两个读取器位于 `@/uni_modules/mio-ui/shared/config/use-config`。包根同时导出 `MioConfig`、`MioConfigProviderProps`、公共配置、平台、主题及试点组件配置[类型](../shared/mio/config/index.ts)。安装插件不会全局注册控件。

### 平台能力与回退

| 能力 | 默认行为与可选增强 |
| --- | --- |
| 框架内置 input、picker-view、scroll-view、触感等 | 按平台支持 |
| Switch、Slider、Segmented、单列与多列滚轮的系统控件 | 支持时可用 `use-native` 开启，不可用时回退 |
| Slider 和 Segmented 的玻璃滑块 | iOS 26+ 支持 `glass.enabled`，优先使用已开启且可用的系统控件 |
| Button、Card、Input、Modal、Sheet、FloatingPanel、Tabs、Tag、TagGroup 的玻璃表面 | iOS 26+ 按能力使用，两种面板另有 `allow-glass-overflow` |
| Modal、Calendar 面板、ImageCropper 全屏过渡与复原按钮 | Web 使用浏览器动画，微信使用视图层过渡，Android、鸿蒙和 iOS 优先使用原生图层动画。无法整组执行时回退通用时钟 |
| ImageCropper 旋转、镜像、移动与复原 | 固定选区的旋转和镜像优先使用 [Android](./mio-motion.md#android-真机验证)、[鸿蒙](./mio-motion.md#鸿蒙真机验证) 或 [iOS](./mio-motion.md#ios-原生联动验证) 原生联动。需要重新布局、复原或插件不可用时，整组沿用[通用时钟](./mio-motion.md#连续动画接管) |
| 微信单轴跟手 | 普通单把手 Slider 和无内容 Switch 内部使用 [WXS 拖动容器](./mio-motion.md#微信拖动接入安排)，无需页面接线 |
| [Illustration 插画播放](./mio-illustration.md) | Web、微信使用 Canvas 2D。Android、鸿蒙和 iOS 优先使用 `mio-native-illustration`，原生视图无法挂载时尝试 Canvas 2D。静态 SVG 走图片控件 |
| [Motion 数字融合与前景虚化](./mio-motion-api.md#数字融合与前景虚化) | Web、微信使用 Canvas 2D。Android 使用 Canvas，鸿蒙使用独立 native-view 与 ArkGraphics2D，iOS 使用 Core Text 和 Metal。绘制不可用时由调用方显示完整目标文字 |
| 自研插件 | 系统控件、遮罩条带、圆角、涟漪、边缘渐隐、滚轮惯性适配 |

Android 按钮、可选标签、可按列表行、树节点和卡片等使用系统涟漪，其他平台沿用各组件的按压态。圆角跟随可见外壳，颜色根据主题和组件底色选择。自定义深浅底色时，优先通过组件的 `color` 或 `root-style` 提供可解析的颜色。仅用外部类或 CSS 变量时按当前主题选色。标签关闭区只反馈关闭图标。列表行的 `:hover="false"` 仅关闭按压反馈，仍会触发点击。

[List](../pages/component/list.uvue) 和 [Tree](../pages/component/tree.uvue) 的分隔线默认 0.5px。App 按屏幕倍率取最近的整数物理像素，至少 1 个，2 倍屏取 1 个，3 倍屏取 2 个。普通列表和虚拟列表按下时与相邻线居中融合。树节点的圆角高亮随层级缩进，按下时隐藏上下相邻的线，搜索或收展后按可见顺序重新判断。Android App 保留分隔线，原生波纹限制在内容区内。

本次 [mio-native-ripple](../uni_modules/mio-native-ripple/) 更新了原生接口。使用旧版 Android 自定义基座时，请同步更新完整插件并重建基座或安装包。可在仓库运行 `npm run ripple:test:android -- <设备序列号>`，用 [Kotlin 系统按钮](../scripts/mio-tests/ripple-android.kt) 与 UTS 涟漪对比。测试需要解锁的 Android 8.0+ 设备或模拟器、Android SDK 35+ 和 Build Tools、JDK、Kotlin 以及 HBuilderV 的 UTS 编译器。可用 `HX_APP_ROOT` 指定 HBuilderX 目录，`MIO_RIPPLE_SCREENSHOT` 指定按住时的 PNG 输出路径。测试结束后会移除临时应用。

鸿蒙 App 使用分段器、滑块等组件的触感反馈时，需要宿主在 [`harmony-configs/entry/src/main/module.json5`](../harmony-configs/entry/src/main/module.json5) 的 `module.requestPermissions` 中加入 `{ "name": "ohos.permission.VIBRATE" }`，保留宿主原有入口和权限，重新构建并安装运行包。触感反馈还受手机「声音和振动 → 系统触感反馈」控制。

在 Android、iOS 和鸿蒙 App 上通过 [mio-native-mask](../uni_modules/mio-native-mask/) 补齐内容区外的遮罩。升级插件后需重建运行包。默认覆盖导航栏和 tabBar，传入 `:cover-tab-bar="false"` 可保留底栏操作。`transparent` 只隐藏底色，仍拦截覆盖区域内的点击。可从[遮罩示例](../pages/component/mask.uvue)进入「tab 页自检」核对。

抽屉关闭按钮和裁剪工具栏等局部增强保持原有行为。各组件支持的玻璃与系统控件选项以对应的属性定义为准。

## 轮播与视差图层

[Swiper](./mio-swiper.md) 支持普通轮播、全屏内容、有限区间和循环切换。用 `count` 指定列表长度，或沿用日历的 `min` 和 `max`。需要视差时，用 `mio-swiper-layer` 分别包住海报和文案，固定操作放在 `#overlay` 中。通过 [`usePagerLink()`](./mio-swiper.md#tabs-联动) 与 [Tabs](../pages/component/tabs.uvue) 共享动画场景。

[轮播示例](../pages/component/swiper.uvue) 顶部可切换平移、视差、叠化、斜切、叠卡。按住右侧短条上下拖动选片。点「收起」可试首尾回弹、卡片页间距、指示器位置和月份与 Tabs 联动。详见[属性与配置](./mio-swiper.md#属性与配置)。

### 标签栏动效与轮播联动

[`mio-tabs`](../pages/component/tabs.uvue) 在父级确认新值后，用[同一个 Motion 场景](../components/mio-tabs/core/tabs-motion.ts)移动指示器、滚动标题栏并渐变默认文字颜色。支持原生场景的 App 基座在本地播放，Web、微信和不支持这些属性的旧基座共用脚本时钟。自定义 `#item` 仍由调用方按插槽参数 `weight` 和 `color` 渲染。

连续改选从当前画面接续，跨项点选只在起点和目标之间换色。手动横滑会接管标题栏的滚动，指示器和文字继续落位。重复点选当前标签只会重新居中，不重复发送 `change`。

配合 [Swiper](./mio-swiper.md#tabs-联动) 时，在页面创建 `const pager = usePagerLink()`，两边都传 `:pager="pager"`。选中项仍由各自的 `v-model` 确认。可选标签与轮播页按顺序一一对应，禁用标签保留显示宽度并跳过编号。联动时指示器、滚动和默认标题颜色共用轮播场景，跨过中间项不会触发独立回弹。原有的 `progress` 属性仍可单独使用，传入有限数值时优先，清空后恢复联动。

实例的 `motion` 可以覆盖应用或局部配置中的 `tabs.motion` 和公共 `motion`。默认 `full` 保留点选时的拉伸与轻微回弹。设为 `essential` 或系统开启减少动态效果时，独立点选直接落位，轮播仍然跟手。

[TabsConfig](../components/mio-tabs/types.ts) 还支持 `disabled`、`variant`、`activeColor` 和 `edgeFade`。缺省使用横条、主题主色和普通渐隐，允许点选。通过 `createMio` 或局部 Provider 设置默认值，实例属性优先。显式传 `:disabled="false"` 可覆盖整组禁用，单项的 `disabled` 仍然生效。整组禁用时仍能横滑浏览，`#item` 拿到的 `disabled` 和 `color` 包含整组和单项的结果。

```ts
app.use(createMio({
  tabs: { variant: 'pill', activeColor: '#087F79', edgeFade: true, platform: { web: { edgeFade: 'blur' } } }
}))
```

默认标题按左右插槽之间的可用宽度单行省略，选中时为两侧渐隐留出空间。每项的点击区域至少为 44×44px。`#item` 自行控制内容宽度和换行。微信小程序中，如果仅插槽内容尺寸改变或外层从隐藏恢复，可调用实例的 `refresh()` 重新量测。

每项的 `value` 应唯一且稳定。头部插入、排序或改名时保留选中值。当前项被移除或单独禁用时，Tabs 不会自行修改模型或发出 `change`，没有外部进度时隐藏指示器。[动态示例](../pages/component/tabs.uvue)用 `enabledTabs(options)` 计算轮播页，优先保留原频道。频道失效时选同一序号的下一项，移除末项则选上一项，全部失效时显示空态。页序变化后清空进度，等量重排时同时更新 Swiper 的 `reset-key`。

### 标签栏边缘渐隐

[`mio-tabs`](../pages/component/tabs.uvue) 默认只在还有内容可滚动的一侧渐隐。范围最宽 20px，最外 4px 只显示背景，往内 16px 逐渐显出文字和指示器。接近首尾时两段等比收窄，到头后该侧完全显示。左右固定插槽始终清晰。设置 `:edge-fade="false"` 可关闭。

彩色背景或图片放在滚动窗口外，渐隐只作用于标签内容。示例中的[渐变背景](../pages/component/demo-backdrop.uvue)与标签栏等宽，左右与下方轮播对齐。iOS 和 Android 的渐隐曲线由 `mio-native-edge-fade` 绘制，更新原生插件后需重建基座。

Web 可试用 `edge-fade="blur"`。两层滤镜在渐隐范围内由轻到重地模糊标签和指示器。App、小程序和缺少所需 CSS 能力的浏览器沿用普通渐隐。打开[交互对照页](./prototypes/tabs.html)，拖动任一行或点「慢放」可比较相同位置的效果。对照页的模糊强度仅用于预览。

## 公历与时间

[日历示例](../pages/component/calendar.uvue) 展示日期范围、单个日期、备忘日历和独立时间滚轮。切换到「单个日期」后，点底部时间即可调整时、分、秒。单选和范围各自保留精度与选值。四个组件都能直接放在页面、卡片或弹层内容区，宽度跟随父容器。

```vue
<template>
    <mio-datetime-picker v-model="range" mode="range" precision="second" show-action
        :disabled-dates="['2025-10-12', '2025-10-19']">
        <template #action-panel="{ select, clear }">
            <mio-button text="2025 年 10 月" @click="select(['2025-10-01', '2025-10-31'])" />
            <mio-button type="text" text="清空选择" @click="clear()" />
        </template>
    </mio-datetime-picker>
    <mio-calendar v-model="day" v-model:visible-month="month" shape="rounded" color="purple" show-action
        :marks="[{ date: '2025-10-08', text: '开会' }]" @action="clearSelection">
        <template #action="icon">
            <mio-icon name="mio:close" :size="icon.size" :color="icon.color" />
        </template>
    </mio-calendar>
</template>

<script setup lang="ts">
const range = ref(['2025-10-01 00:00:00', '2025-10-24 23:59:59'])
const day = ref('2025-10-08')
const month = ref('2025-10')
function clearSelection(action: { clear: () => void }) {
    action.clear()
}
</script>
```

| 组件 | 选择方式 | 值与交互 |
| --- | --- | --- |
| `mio-calendar` | `mode` 为 `single`、`multiple`、`range`，`precision` 为 `year`、`month`、`day` | 默认绑定公历字符串 `YYYY`、`YYYY-MM` 或 `YYYY-MM-DD`。通过 `visible-month` 或实例的 `locate(value)` 定位，浏览不会改选值。 |
| `mio-time-picker` | `hour`、`minute`、`second` | 默认使用 24 小时制 `HH`、`HH:mm` 或 `HH:mm:ss`。默认开启 `use-native`，不支持时由滚轮回退。 |
| `mio-datetime-picker` | 单选和范围共用同一组件，支持从年到秒的六档精度 | 默认按精度截取 `YYYY-MM-DD HH:mm:ss`。点时间打开滚轮，切换起止时间时保留草稿。再点高亮时间或组件内的留白，一次提交两端的修改。纯日期精度隐藏时间。 |
| [`mio-swiper`](./mio-swiper.md#普通轮播与日历) | 日历使用闭区间 `min`、`max`，`v-model` 为逻辑页号，`height` 单位 px | 默认插槽提供 `index`、`active` 和从 0 开始的复用页位 `position`。最多保留三页，翻页后同一 `position` 可对应新的 `index`。默认不循环。 |

- `mio-datetime-picker` 底部整行显示起止日期和时间。空间不足时，结束日期和时间一起换行。
- `mio-calendar` 和 `mio-datetime-picker` 都用 `show-action` 开启右上角入口，默认隐藏且不占位。编辑时间时入口暂时隐藏。可用 `#action="{ active, size, color, clear }"` 替换图标，组件负责点击区域。未提供 `#action-panel` 时，点击触发 `@action`，回调参数中的 `clear()` 可清空选中项。
- 提供 `#action-panel` 后，点击图标切换中间面板，点组件留白也能收起。插槽提供 `value`、`mode`、`precision`、`min`、`max`，以及 `select(value)`、`clear()`、`close()`。预设需按模式传入单值、多选数组或一对起止值。校验通过后定位到第一项并收起，值变化才触发 `change`。校验失败返回 `false`，保留原选择和面板。带时间的范围可只传两个日期，组件会按可选时段补齐起止时间。
- 单选绑定字符串，多选和范围绑定数组。空值分别用空字符串、空数组。单选再点已选项会清空，多选只取消点到的那一项。
- 范围第一次点选起点，第二次返回按日期排序的两项，允许同日。范围完整后，点起点或终点会移除该日期，保留另一端及其时间。起止同日时再点该日会清空。点其他日期会重新开始选择。日期时间范围默认为全天，受 `min` 和 `max` 限制。
- 公历默认从 1900 到 2099 年，可以用对应精度的 `min`、`max` 覆盖。`week-starts-on` 的 0 代表周日，1 代表周一。日期计算使用内置 Date，按本地时间取今天。
- 两个日期组件都支持 `disabled-dates`。默认按年、月、日分别传 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 字符串数组，带时间时仍用日期部分禁用整天。范围可跨过禁用日，但起止端点必须可选。快捷预设和手动点选遵循相同规则。
- 备忘日历使用 `marks` 标记文字或圆点。要自定义单格内容，按当前精度使用 `#day="{ cell }"`、`#month="{ cell }"` 或 `#year="{ cell }"`。插槽替换格内默认数字和标记，可读取 `cell.label`、`cell.color`、`cell.mark` 等字段。网格、选区背景、禁用和点击仍由日历负责。`#footer` 可附加底部内容。
- 组合组件可用 `v-model:panel-open`、`#panel` 和 `#panel-actions` 控制基础日历的中间区域和标题栏操作。受控面板打开时，右上角入口优先请求关闭当前面板。关闭后可继续使用 `#action-panel`。自定义面板淡出结束后发出 `panelClosed`，可在此时释放内容。退场中重开会取消这次通知，单独收起年月层也不会触发它。
- `mio-calendar` 和 `mio-datetime-picker` 支持 `color`。指定的语义色、预设色或十六进制颜色优先，例如 `color="success"`、`color="purple"`、`color="#fff2a0"`。省略、清除、传入无效值或渐变时跟随主题主色。主色用于选区、图标和底部时间块。独立和内嵌的时间滚轮数字统一使用浅色模式黑字、深色模式白字。
- `shape="circle"` 使用圆形日期和胶囊形年月，`shape="rounded"` 全部使用圆角矩形。日历与时间的 `size` 为 `small`、`default`、`large`。设置 `:swipeable="false"` 后仍可点击日历标题栏箭头翻页。

### 选择精度、显示格式与绑定值

`precision` 决定可选到哪一位。日期时间选择器的底部日期和时间可以分别设置显示格式，两处仍可单独点击。示例中底部显示「10月8日」和「09:30」，滚轮可继续选择秒，绑定值保留完整的 `20251008093045`。

```vue
<template>
    <mio-datetime-picker v-model="dateTime" precision="second"
        date-format="M月D日" time-format="HH:mm" value-format="YYYYMMDDHHmmss" />
    <mio-calendar v-model="day" value-format="DD/MM/YYYY" />
    <mio-time-picker v-model="time" precision="minute" value-format="HHmm" />
</template>

<script setup lang="ts">
const dateTime = ref('20251008093045')
const day = ref('08/10/2025')
const time = ref('0930')
</script>
```

| 属性 | 适用组件 | 默认行为 |
| --- | --- | --- |
| `date-format` | `mio-datetime-picker` | 底部按精度显示 `YYYY年`、`YYYY/MM` 或 `YYYY/MM/DD` |
| `time-format` | `mio-datetime-picker` | 底部按精度显示 `HH`、`HH:mm` 或 `HH:mm:ss` |
| `value-format` | 三个日期和时间组件 | `v-model`、`update:modelValue` 和 `change` 使用上表的默认绑定格式 |

格式支持 Day.js 常用数字占位符 `YYYY`、`M` / `MM`、`D` / `DD`、`H` / `HH`、`m` / `mm`、`s` / `ss`。大写 `M` 表示月份，小写 `m` 表示分钟。单字母不补零，双字母补零。方括号保留原样文字，例如 `YYYY-MM-DD[T]HH:mm:ss`。组件不依赖 Day.js，不处理时区转换。

- 显示格式可省略字段。绑定格式必须按当前精度完整且唯一地包含各字段。连续数字中最多允许一个不定长字段，例如 `YYYYMMDD` 可用，`YYYYMD` 有歧义。格式配置无效时回退到该项的默认格式。
- 已绑定的值要与 `value-format` 同步切换。只改显示格式不会更改选值或触发事件。单选、范围和多选的值类型保持不变，范围仍按实际日期时间排序。
- `min`、`max`、`disabled-dates`、`marks[].date`、`locate()` 及快捷面板的 `select()` 支持对应的自定义格式，也兼容标准格式。带时间时，边界与预设可只传日期，禁用日只传日期。
- `#action-panel` 的 `value`、`min`、`max` 和基础日历的 `cell.value`、`cell.mark.date` 跟随绑定格式。浏览位置 `visible-month` 始终使用 `YYYY-MM`。

## 从 app-* 迁移

下表按外部工程安装发布包后的路径列出。迁移本仓库内的页面时，按上面的开发路径表导入。

| 原调用 | 外部工程的新调用 |
| --- | --- |
| `<app-button />` | `<mio-button />` |
| `components/app-button/index.uvue` | `uni_modules/mio-ui/components/mio-button/mio-button.uvue` |
| `@/components/app-sheet/types` 中的 `AppSheetExpose` | `@/uni_modules/mio-ui/components/mio-sheet/types` 中的 `MioSheetExpose` |
| `@/stores/theme` 中的 `useThemeStore()` 加 `init()` | `@/uni_modules/mio-ui/utils/theme` 中的 `useMioTheme()`，直接读取 `theme.isDark` |
| `--std-*`、`STD_*`、`app-t-*`、`app-c-*`、`app-w-*` | `--mio-*`、`MIO_*`、`mio-t-*`、`mio-c-*`、`mio-w-*` |
| `@/utils/components/color` | `@/uni_modules/mio-ui/utils/components/color` |
| `@/utils/tokens-std` | `@/uni_modules/mio-ui/utils/tokens` |
| `lihua-*` 自研 UI 插件 | `mio-native-*`。业务验证码插件 `lihua-pow` 保持独立 |

脚本 API 仍需手动导入。使用 `Modal.show()` 时，本仓库从 `@/components/mio-modal/modal` 导入 `Modal`，外部工程从 `@/uni_modules/mio-ui/components/mio-modal/modal` 导入。两种情况下，都要从对应目录的 `modal-host.uvue` 导入 `ModalHost`，在调用页面挂载一次。图标注册仍由 `mio-icon/index.ts` 提供，保留原字体文件与已有的 `lihua:图标名` 引用。框架平台名、内置 `app-parameter` 等参数不可做全局文本替换。

### 纵向滚动与抽屉

[底部面板](../pages/component/sheet.uvue)保留 `drawer` 和 `card` 两种模式。默认抽屉满宽贴底。同心卡片默认内缩 8px，底角随设备适配，顶角独立计算。两种模式在宽屏上都可居中，居中时四角一致。常驻页面、收起后需要保留入口的内容使用[浮动面板](#浮动面板)。

`mio-sheet` 默认插槽自带滚动容器和底部安全区。省略 `height` 时，独立贴底的抽屉和同心卡片展开后随内容增减而伸缩，达到可用高度上限后只滚动正文。宽屏居中面板仍按尺寸档定高，`mio-sheet-stack` 内的面板仍由栈协调高度。

```vue
<mio-sheet v-model:visible="visible" title="操作">
  <mio-list-item v-for="item in actions" :key="item.id" :title="item.title" />
</mio-sheet>
```

从旧版本迁移时，移除 `auto-height`、`fit()` 和 `fitBy()`。页面自带 `mio-refresh-scroll` 或 `scroll-view` 时，把列表和固定操作栏一起放进 `#body`，自行处理底部安全区。此时只渲染 `#body`，省略高度就占满可用空间。两种插槽均可用 `height` 指定面板高度。

`mio-refresh-scroll` 默认提供普通纵向滚动。按需启用[下拉刷新与分页](#下拉刷新与分页)。

```vue
<mio-sheet v-model:visible="visible" title="消息">
  <template #body>
    <mio-refresh-scroll safe-area-bottom>
      <mio-list-item v-for="item in messages" :key="item.id" :title="item.title" />
    </mio-refresh-scroll>
  </template>
</mio-sheet>
```

- 抽屉内自动识别滚动位置。列表在顶部起手下拉可收起，开启刷新时优先刷新，仍可拖动标题栏收起。iOS 列表还在顶部回弹时，本次手势交给列表，等列表自然归位后重新下拉即可收起。微信小程序中途滚到顶部后，松手再下拉才能收起。
- 列表到底后继续上滑，由列表自己处理回弹，抽屉保持原位。可用 `:bounces="false"` 关闭列表回弹。微信小程序保留边界拦截，避免背景页面跟着滚动。
- [完整动效](#应用与局部配置)下，标题栏、把手和固定高度面板的静态正文（`:body-scrollable="false"`）可上提回弹。可用 `:lift-enabled="false"` 关闭抽屉的上提回弹。
- 普通页面按原有方式给滚动容器留出高度。支持 `scroll-top`、`scroll-into-view`、`scroll-with-animation`、`show-scrollbar`、`upper-threshold` 和 `lower-threshold`。可监听 `scroll`、`scrolltoupper` 和 `scrolltolower`。判断是否真正到底请用 `bottom-change`。
- 使用原生 `scroll-view` 时，将 `useSheetScroll()` 返回的 `atTop` 传给抽屉的 `body-at-top`，将 `onScroll` 绑定到列表的 `@scroll`。上提时原生列表的视口保持原高，底部留白由面板提供。`#body` 的 `lift` 仍返回贴底面板的上提距离（px），无需额外补高。微信端的内部手势拦截由 `mio-refresh-scroll` 提供。

### 多段停靠

独立贴底的 `drawer` 支持多个停靠高度。可以只绑定 `v-model:anchor`，也可只用 `v-model:visible` 打开到最低展开档。同时改变两个值时，显式开合优先。切换展开档只更新 `anchor`，跨过收起位才触发开合事件。同心卡片、宽屏居中和堆叠保持单段布局。

```vue
<mio-sheet v-model:anchor="anchor" :anchors="[0, 0.3, 0.58, 0.86]" title="筛选">
  <mio-list-item v-for="item in options" :key="item.id" :title="item.title" />
</mio-sheet>
```

- `0` 表示收起。正数不超过 1 时按可用高度比例计算，更大时按像素计算，均包含头部。有效档位优先于 `height`，按实际高度排序、去重。双向绑定使用传入的档位值。
- 慢拖标题栏后松手停在最近一档，快甩按方向选档。列表上滑仍滚动列表，顶部下拉沿用刷新优先的规则。
- 正文在停稳后按当前档位布局。在 `#body` 中把底栏放在列表之后，作为列表的同级元素，并为底栏预留安全区。内置列表和 `mio-refresh-scroll` 在切档前已滚到底时保持最后一项贴底，内容不满一屏时靠上，浏览中间内容时尽量保留原位置。使用原生 `scroll-view` 或页面已经控制滚动位置时，由页面管理滚动位置。

### 浮动面板

[浮动面板示例](../pages/component/floating-panel.uvue)提供收起高度、遮罩、评论列表和上方叠开 Sheet 的交互。[公开类型](../components/mio-floating-panel/types.ts)定义属性、事件和操作方法。

```vue
<mio-floating-panel v-model:anchor="commentAnchor" head="header" title="评论"
  peek-height="header" :anchors="[0, 0.3, 0.58, 0.86]" overlay :overlay-opacity="0.45">
  <template #body>
    <mio-refresh-scroll :refresh="refresh" :load-more="loadMore" :has-more="hasMore">
      <mio-list-item v-for="item in comments" :key="item.id" :title="item.text" />
    </mio-refresh-scroll>
    <view class="comment-bar"><text>写评论</text></view>
  </template>
</mio-floating-panel>
```

`anchor` 初始默认 0，展开档位的单位和手势规则与多段抽屉一致。省略 `anchors` 时可在收起和 80% 之间切换。组件始终保留收起档，低于或等于收起高度的展开档会跳过。手机上满宽贴底，宽屏按设备短边限宽并水平居中。切换窗口尺寸时重新计算实际高度，保留有效的目标档位。

| 收起高度 | 表现 |
| --- | --- |
| `peek-height="header"`（默认） | 露出把手或标题栏，自动计入底部安全区。点击头部进入最低展开档 |
| `:peek-height="0"` | 完全隐藏并保留正文实例。由页面改变 `anchor` 或调用 `expand()` 再次展开 |
| `:peek-height="120"` | 合计露出 120px，可显示部分正文。数值已包含安全区，不再额外累加 |

- 头部默认 `handle`，设为 `header` 可显示标题和收起按钮。标题栏的 `#left`、`#title`、`#right` 提供 `anchor`、`expand`、`collapse`。默认正文和 `#body` 的滚动规则沿用 Sheet。
- `update:anchor` 同步新的目标档位。`change` 在停到新档位时返回该档的原始值。拖动中不逐帧触发，中途反向只通知最终到达的档位。实例可调用 `expand()`、`collapse()` 和 `snapTo(value)`。
- `overlay` 默认关闭，背景可操作。开启后，面板离开收起位即拦截背景点击，遮罩按实际拉出距离逐渐加深，在最高档达到 `overlay-opacity`（默认沿用 Mask）。设为 0 仍会拦截。点击遮罩收起，回到收起位后释放背景。
- 浮动面板不注册到 `mio-sheet-stack`，也不接管页面返回。可将 Sheet 或 SheetStack 放在同一页面的兄弟位置，逐层返回后保留浮动面板的档位与滚动状态。

**从旧 Peek 迁移**　把 `mio-sheet mode="peek"` 改为 `mio-floating-panel`。去掉 `visible` 和 `closable`，改用 `anchor` 控制档位，单段 `:height="0.8"` 可改成 `:anchors="[0, 0.8]"`。原先依赖内容自然高度的面板需指定展开档，或使用普通 Sheet。将 `close-on-content-drag` 改为 `drag-from-content`，用 `collapse()` 收起，监听 `change` 获取落位结果。需要遮罩时显式传入 `overlay`。

### 数据与布局更新

- 切换账号、筛选条件或列表来源时，给 `mio-refresh-scroll` 传更新后的 `:source-key="listKey"`。组件会清理上一轮的刷新、分页和量测。业务请求若会直接修改外部数组，也要由业务侧校验数据源。更换内联函数本身不会重置列表。
- [`mio-steps`](./mio-steps.md) 用 `items` 描述全部步骤，`current` 匹配单项 `value` 或默认下标。横向内容由页面组合，纵向在 `#content` 里逐项追加。旧版的 `count`、分页默认插槽和 `refresh()` 已移除，升级时请看[旧入口迁移](./mio-steps.md#替换旧入口)。

## 新组件与发布维护

- 公共组件使用默认 easycom，在 `components/` 下新建与目录同名的入口，例如 `components/mio-calendar/mio-calendar.uvue`。组件私有实现留在本组件目录，按需补 `types.ts`、`core/`、`core/platform/` 和 `parts/`。
- 多个组件共用的视图和交互逻辑放在 `shared/mio/`，按功能归入 `sheet/`、`calendar/`、`popover/`、`wheel/` 等子目录。共享视图显式导入，例如 `import TagSurface from '@/shared/mio/tag-surface.uvue'`。公共工具放 `utils/mio/`，公共样式放 `styles/mio/`。普通逻辑避免依赖宿主页面、业务 store 或其他组件的私有实现。
- 微信 WXS 用相对路径引用。以 `mio-refresh-scroll` 为例，私有的 `scroll-guard.wxs` 放在组件目录，复用的 `drag-guard.wxs` 放在 `shared/mio/`。构建时会同时转换并校验 `<script src>` 和 WXS 中的 `require()` 路径。
- 开发期间可直接在宿主的 Demo 验证。准备交付时，在 `scripts/mio-components.json` 追加名称。清单外的组件不会进入发布包。被其他公共组件引用的组件也要登记。UI 和 Motion 的版本及依赖分别维护在 `scripts/mio-package.json` 和 `scripts/motion-package.json`。`npm run motion:build` 可单独构建引擎。
- 原生视图放在 `parts/native-*.uvue`，按目标平台做条件编译。原生能力不可用时检查普通实现，特别是交互、事件顺序与尺寸。
- 核对主题用 `npm run theme:check`。修改取色规则后运行 `npm run theme` 再检查。运行 `npm run mio:test` 验证行为，`npm run mio:check` 检查入口、原生依赖和包内引用，`npm run mio:build` 重建 UI 完整包。生成目录不用于手工开发。

## 发布前验收

1. 在干净工程安装 UI 完整包。页面直接写清单内的所有标签，不写组件 import，验证微信 `usingComponents` 每个标签都指向同名入口。按平台实际构建，检查原生执行路径和通用回退。涉及 Motion 时另验引擎独立安装。
2. App 真机检查弹窗连续打开与取消、遮罩跨页和多层关闭、Sheet 堆叠、浮动面板露头与滚动接管、键盘聚焦时切换外观。重建基座后，对照启用和停用系统控件、玻璃、Android 波纹的效果。
3. 微信重点看嵌套高度过渡、短列表刷新和上拉到底。Web 检查亮暗切换、指针拖动、键盘输入、横向滚动。裁剪器在导出过程中更换图片，确认旧结果不会覆盖新图。

### 统一发布验证

2026-12-20，用改造前的工作区重新构建标准版，分别与统一后的完整包和独立引擎逐文件比对。以各自的 `uni_modules/` 为根目录，文件路径清单完全一致。

| 产物 | 文件数 | 字节相同 | 其余差异 |
| --- | ---: | ---: | --- |
| Mio UI 完整包 | 549 | 544 | UI、Motion 两个模块的 `displayName` 去掉后缀，Calendar、ProgressCircle、Tooltip 各更新一处注释 |
| Mio Motion 独立包 | 94 | 93 | Motion 的 `displayName` 去掉后缀 |

原生插件、主题值、公开类型和执行代码均保持一致。完整包内的 Motion 与独立包逐字节相同。[打包回归](../scripts/mio-tests/package.mjs)检查输出路径、模块依赖和引擎一致性。`npm run mio:test` 从 1265/1265 增至 1266/1266，`npm run mio:check`、`npm run theme:check` 和配置严格类型检查通过。

HBuilderV 5.38 本地编译器分别验证两个空白工程，Web、微信小程序、Android、iOS、鸿蒙共 10 组构建通过。UI 工程引用清单内全部 56 个组件，微信 `usingComponents` 全部指向同名入口。Chrome 验证 UI 按钮渲染与独立 Motion 实例创建。三个 App 端验证到 Vapor 字节码构建，未验证基座安装或真机交互。微信未做运行验收。
