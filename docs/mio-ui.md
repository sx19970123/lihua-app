# Mio UI 接入与迁移

本仓库直接在项目根目录开发标准版。发布时，构建脚本从同一份源码生成 Lite 和标准版两个独立的 `uni_modules` 包。当前发布清单有 41 个组件。两个版本使用相同的模块 ID、标签和基础接口，每个应用只装一个版本。

## 在本仓库开发

修改下表中间一列的源码，直接在 `pages/component/` 的 Demo 验证。打包脚本负责整理目录并转换导入路径。开发项目里不要再安装生成的 `mio-ui`，以免 easycom 匹配到两个同名组件。

| 内容 | 本仓库开发路径 | 外部工程安装后的路径 |
| --- | --- | --- |
| 公共组件 | `components/mio-button/mio-button.uvue` | `uni_modules/mio-ui/components/mio-button/mio-button.uvue` |
| 共享视图与上下文 | `components/shared/mio/` | `uni_modules/mio-ui/shared/` |
| 工具与主题 | `utils/mio/` | `uni_modules/mio-ui/utils/` |
| 样式 | `styles/mio/` | `uni_modules/mio-ui/styles/` |
| 模块元数据 | `scripts/mio-package.json` | `uni_modules/mio-ui/package.json` |
| 原生插件 | `uni_modules/mio-native-*/` | 标准版的 `uni_modules/mio-native-*/` |

例如，本仓库从 `@/components/mio-sheet/types` 导入 `MioSheetExpose`，从 `@/utils/mio/theme` 导入 `useMioTheme`。全局样式引用 `@/styles/mio/tokens.scss` 和 `@/styles/mio/typography.scss`。构建后，外部工程使用下节的模块路径。

### 长按预览（仓库开发版）

[长按预览示例](../pages/component/popover-trigger.uvue) 在页面里创建一次控制器。循环里只放触发器，循环外放一个弹出层。预览和列表复用[同一个卡片组件](../pages/component/demo-series-card.uvue)，保持尺寸和内容一致。

```ts
import { usePopover } from '@/components/mio-popover/popover'

const popover = usePopover<Series>()
```

```vue
<mio-popover-trigger v-for="item in series" :key="item.id"
    :popover="popover" :value="item" @click="watchNext">
    <series-card :item="item" />
</mio-popover-trigger>

<mio-popover :controller="popover">
    <template #preview="{ value }">
        <series-card :item="value" />
    </template>
    <template #default="{ value, close }">
        <view style="width: 192px">
            <mio-menu :options="menuOptions(value)" @select="selectAction(value, $event, close)" />
        </view>
    </template>
</mio-popover>
```

- 轻点事件绑定在触发器上，回调收到当前条目。设置 `disabled` 只停用长按。开始滚动、多指触摸或系统取消会中断尚未完成的长按。
- 安卓会在按压后半段提前渲染预览和菜单，按满 400 毫秒才显示遮罩并触发轻震。提前松手时插槽可能已经挂载过，业务操作请放在点击或选中回调里。
- 长按菜单始终位于预览卡片下方，横屏也一样。下方空间不足时卡片会向上让位，必要时等比缩小预览，过长的菜单可以滚动。
- 长按后直接朝菜单滑动，预览和菜单保持原位。朝其他方向拖动时，整组小幅跟随，越往外拖阻力越大。松手后整组回弹，也可以再次按住预览拖动。
- 滑入短菜单时，整组回到原位，手指可以滑动选项。滑出菜单后，整组从出界处开始向任意方向跟手，直到再次滑入。松手只确认指下的可用项，在菜单外或禁用项上松手会保留预览。需要滚动的菜单先松手，再滚动或点选。
- 菜单操作完成时调用插槽的 `close()` 或页面里的 `popover.close()`。点预览、点遮罩或返回也会收起。
- 使用稳定的列表键。修改当前对象的字段可以同步刷新预览。更换条目对象、移除触发器或隐藏页面会结束当前预览。
- [普通点击弹出](../pages/component/popover.uvue) 继续用 `#anchor`，无需控制器或预览插槽。标准版可在面板上加 `:glass="{ enabled: true }"`，菜单本身保持透明。

## 在新项目里使用

1. 已拿到发布包时，直接使用其中的 `uni_modules/`。从源码生成发布包时，在仓库根目录使用 Node.js 22.18 或更高版本运行 `npm run mio:build`。
2. 两套构建结果分别在 `dist/mio/lite/uni_modules/` 和 `dist/mio/standard/uni_modules/`。将选定版本的模块复制到目标工程的 `uni_modules/`。切换版本时完整替换旧的 Mio 模块，保留其他业务模块。Lite 只有 `mio-ui`。标准版同时带有 8 个 `mio-native-*` 插件。标准版升级插件或从 Lite 切换到标准版后，重建 App 自定义基座。
3. 在 `App.uvue` 的全局样式引入变量与排版类。宿主有自己的全局样式时，把原来的样式保留在后面。

```scss
@import '@/uni_modules/mio-ui/styles/tokens.scss';
@import '@/uni_modules/mio-ui/styles/typography.scss';
```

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

| 能力 | Lite | 标准版 |
| --- | --- | --- |
| 普通组件与基础 API | 保留 | 保留 |
| 框架内置 input、picker-view、scroll-view、触感等 | 按平台支持 | 按平台支持 |
| Switch、Segmented、单列与多列滚轮的系统控件 | 无 use-native 属性 | 支持时用 use-native 开启，不可用时回退 |
| Button、Card、Input、Modal、Sheet、Tabs、Tag、TagGroup 的玻璃表面 | 无 glass 属性与相关类型 | iOS 26+ 按能力使用，Sheet 另有 allow-glass-overflow |
| 自研插件 | 不包含。遮罩覆盖页面内容区，圆角、按压等使用普通实现 | 系统控件、遮罩条带、圆角、涟漪、边缘渐隐、滚轮惯性适配 |

标准版保留原有的局部增强，例如抽屉的关闭按钮和裁剪工具栏。并非所有控件同时提供玻璃与系统模式。正在使用标准版专属属性或类型的页面，迁入 Lite 时先删除这些引用。Lite 发布时只取生成的 Lite 目录，开发仓库包含标准版源码。

## 公历与时间

[日历示例](../pages/component/calendar.uvue) 展示日期范围、单个日期、备忘日历和独立时间滚轮。切换到「单个日期」后，点底部时间即可调整时、分、秒。单选和范围各自保留精度与选值。[轮播示例](../pages/component/swiper.uvue) 展示手势翻页与外部定位。四个组件都能直接放在页面、卡片或弹层内容区，宽度跟随父容器。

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
| `mio-time-picker` | `hour`、`minute`、`second` | 默认使用 24 小时制 `HH`、`HH:mm` 或 `HH:mm:ss`。标准版默认开启 `use-native`，不支持时由滚轮回退。Lite 只保留普通滚轮，调用方可省略这一属性。 |
| `mio-datetime-picker` | 单选和范围共用同一组件，支持从年到秒的六档精度 | 默认按精度截取 `YYYY-MM-DD HH:mm:ss`。点时间打开滚轮，切换起止时间时保留草稿。再点高亮时间或组件内的留白，一次提交两端的修改。纯日期精度隐藏时间。 |
| `mio-swiper` | `v-model` 为逻辑页号，`min`、`max` 为闭区间，`height` 单位 px | 默认插槽提供 `index` 和 `active`，最多渲染三页。横滑或外部更新页码都可翻页，真实边界不循环。 |

- `mio-datetime-picker` 底部整行显示起止日期和时间。空间不足时，结束日期和时间一起换行。
- `mio-calendar` 和 `mio-datetime-picker` 都用 `show-action` 开启右上角入口，默认隐藏且不占位。编辑时间时入口暂时隐藏。可用 `#action="{ active, size, color, clear }"` 替换图标，组件负责点击区域。未提供 `#action-panel` 时，点击触发 `@action`，回调参数中的 `clear()` 可清空选中项。
- 提供 `#action-panel` 后，点击图标切换中间面板，点组件留白也能收起。插槽提供 `value`、`mode`、`precision`、`min`、`max`，以及 `select(value)`、`clear()`、`close()`。预设需按模式传入单值、多选数组或一对起止值。校验通过后定位到第一项并收起，值变化才触发 `change`。校验失败返回 `false`，保留原选择和面板。带时间的范围可只传两个日期，组件会按可选时段补齐起止时间。
- 单选绑定字符串，多选和范围绑定数组。空值分别用空字符串、空数组。单选再点已选项会清空，多选只取消点到的那一项。
- 范围第一次点选起点，第二次返回按日期排序的两项，允许同日。范围完整后，点起点或终点会移除该日期，保留另一端及其时间。起止同日时再点该日会清空。点其他日期会重新开始选择。日期时间范围默认为全天，受 `min` 和 `max` 限制。
- 公历默认从 1900 到 2099 年，可以用对应精度的 `min`、`max` 覆盖。`week-starts-on` 的 0 代表周日，1 代表周一。日期计算使用内置 Date，按本地时间取今天。
- 两个日期组件都支持 `disabled-dates`。默认按年、月、日分别传 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 字符串数组，带时间时仍用日期部分禁用整天。范围可跨过禁用日，但起止端点必须可选。快捷预设和手动点选遵循相同规则。
- 备忘日历使用 `marks` 标记文字或圆点。要自定义单格内容，按当前精度使用 `#day="{ cell }"`、`#month="{ cell }"` 或 `#year="{ cell }"`。插槽替换格内默认数字和标记，可读取 `cell.label`、`cell.color`、`cell.mark` 等字段。网格、选区背景、禁用和点击仍由日历负责。`#footer` 可附加底部内容。
- 组合组件可用 `v-model:panel-open`、`#panel` 和 `#panel-actions` 控制基础日历的中间区域和标题栏操作。受控面板打开时，右上角入口优先请求关闭当前面板。关闭后可继续使用 `#action-panel`。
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

`mio-refresh-scroll` 默认提供普通纵向滚动。按需传入 `refresh` 开启下拉刷新，或传入 `load-more` 和 `has-more` 开启分页。`refresh` 和 `load-more` 都接收返回 `Promise<void>` 的请求函数。可用 `:refresher-enabled="false"` 暂停已配置的刷新。

```vue
<mio-sheet v-model:visible="visible" title="消息">
  <mio-refresh-scroll :bounces="false" safe-area-bottom>
    <mio-list-item v-for="item in messages" :key="item.id" :title="item.title" />
  </mio-refresh-scroll>
</mio-sheet>
```

- 抽屉内自动识别滚动位置。列表在顶部起手下拉可收起，开启刷新时优先刷新，仍可拖动标题栏收起。
- 微信小程序滚到顶部后，松手再下拉才能收起。正文到底后继续上推时不带动抽屉。App 和 Web 在最后一页到底后可上提回弹。
- 普通页面按原有方式给滚动容器留出高度。支持 `scroll-top`、`scroll-into-view`、`scroll-with-animation`、`show-scrollbar`、`upper-threshold` 和 `lower-threshold`。可监听 `scroll`、`scrolltoupper` 和 `scrolltolower`。判断是否真正到底请用 `bottom-change`。
- 原生 `scroll-view` 可继续使用 `useSheetScroll()` 手动传入 `body-at-top` 和 `body-at-bottom`，并通过默认插槽的 `lift` 补齐底部留白。微信端的内部手势拦截由 `mio-refresh-scroll` 提供。

### 数据与布局更新

- 切换账号、筛选条件或列表来源时，给 `mio-refresh-scroll` 传更新后的 `:source-key="listKey"`。组件会清理上一轮的刷新、分页和量测。业务请求若会直接修改外部数组，也要由业务侧校验数据源。更换内联函数本身不会重置列表。
- `mio-steps` 按实际容器宽度定位。无法自动观察尺寸变化时，通过组件引用调用 `refresh()` 重测。

## 新组件与版本维护

- 在 `components/` 下新建与目录同名的入口，例如 `components/mio-calendar/mio-calendar.uvue`，按需补 `types.ts`、`core/`、`core/platform/` 和 `parts/`。多个组件共用的视图和上下文放 `components/shared/mio/`，公共工具放 `utils/mio/`，公共样式放 `styles/mio/`。普通逻辑避免依赖宿主页面、业务 store 或其他组件的私有实现。
- 开发期间可直接在宿主的 Demo 验证。准备交付时，在 `scripts/mio-components.json` 追加名称。清单外的组件不会进入两个版本。被其他公共组件引用的组件也要登记。更新模块版本或原生插件依赖时，修改 `scripts/mio-package.json`。
- 源码默认就是标准版。仅标准版代码用独占行的 `// @mio:standard` 和 `// @mio:end` 包住，不嵌套。模板和样式分别使用 HTML、CSS 注释。仅一行的普通回退可以在区块外写 `// @mio:lite 实际代码`。两个版本共用同一标签时，在前一行写 `<!-- @mio:omit :glass -->` 让 Lite 只删除该绑定。属性值用双引号，多个绑定以空格分开。
- 专属视图用 `parts/native-*.uvue`。需要整文件排除的其他实现登记到 `scripts/build-mio.mjs` 的 `standardOnly`。平台条件编译只控制平台，版本标记只控制交付版本。生成后的代码无需执行版本脚本。
- 核对主题用 `npm run theme:check`。修改取色规则后运行 `npm run theme` 再检查。运行 `npm run mio:test` 验证行为，`npm run mio:check` 检查入口、版本标记、原生依赖和包内引用，`npm run mio:build` 重建两份产物。生成目录不用于手工开发。

## 发布前验收

1. 分别用干净工程安装 Lite、标准版。测试页面直接写清单内的所有标签，不写组件 import，验证微信 `usingComponents` 每个标签都指向同名入口。按平台实际构建，单独检查鸿蒙普通路径。
2. App 真机检查弹窗连续打开与取消、遮罩跨页和多层关闭、Sheet 露头与滚动接管、键盘聚焦时切换外观。标准版重建基座后，对照启用和停用系统控件、玻璃、Android 波纹的效果。
3. 微信重点看嵌套高度过渡、短列表刷新和上拉到底。Web 检查亮暗切换、指针拖动、键盘输入、横向滚动。裁剪器在导出过程中更换图片，确认旧结果不会覆盖新图。
