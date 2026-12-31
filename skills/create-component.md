---
name: create-component
description: 指导 lihua-app（uni-app x 蒸汽版）新建、修改或审查 components/mio-* 公共组件。覆盖官方优先与 sard 参考、样式 token、按压反馈、组件按职责拆分、公开类型归属、any 边界、动态数据、手势、异步量测、动画清理和跨端回归。平台实证见 cross-platform-pitfalls.md。
---

# 新建/修改公共组件（uni-app x 手搓组件规范）

涉及视觉与布局时，先读 [Mio 设计语言](mio-design/SKILL.md)。保留现有字号和行高，优先调整留白、配色和轮廓，并在[组合示例](../pages/index/index.uvue)中检查相邻控件。

优先采用 uni-app x 内置组件和官方扩展。需要手搓时，以 sard-uniapp 为视觉和交互参考（源码参考
`npm pack sard-uniapp` 解包后的 `components/<名>/`），按 x 端平台能力实现。

## 打磨与无损精简

新建或打磨组件前，先用实际调用或可复现的通用场景说明要解决的问题。存量组件记录一组改动前的操作和结果，明确本轮要保留的行为与动效。已有能力足够时，可以只修问题或保留现状。

- **新增属性、事件、配置或交互前，先试用现有组件和插槽组合实现。** 只补有明确通用场景的缺口，单页特例留给调用方。增加模式时，核对它与已有模式如何共存、切换和退出，优先消除互相冲突的组合。
- **保留已有动效，谨慎叠加装饰。** 先确认新反馈能帮助用户辨认哪个操作或状态。按[动效分工](../docs/mio-component-motion.md#存量动画怎么迁)复用 Motion、`mio-collapse` 和已有共享实现。系统或子组件已负责的反馈只驱动一次。
- **同一状态由一处决定，能推导的值直接计算。** 只分开保存含义独立的状态，例如拖动预览与已提交值。明确谁提交、谁取消，避免父子组件或不同平台各自推断同一次操作是否完成。
- **同一问题需要在多处补判断时，先追到首次出错的状态变化、事件或异步回调。** 优先合并重复判断和清理路径，再考虑新增标记、监听、延时或缓存。新任务要有明确的失效和释放时机。
- **未启用的能力不启动专属量测、监听或播放。** 相同的有效输入复用已有结果，同时保留后续判断需要的原始意图。例如显式关闭循环与沿用文件默认值在当前插画上可能相同，换源后仍要区分。

**精简默认保留公开行为、动效和有实测依据的平台兼容处理。** 先清理确认无调用的私有逻辑、重复工作和多余状态。删除前核对公开导出、动态调用和各端回退。仓库内没有调用方不足以判定公开能力可删。删功能、改契约或改变既有动效观感属于单独的产品取舍，按用户明确的范围处理。

**用减少的状态、交互组合或运行开销衡量精简收益。** 行数只用于定位问题。拆文件或搬到 `shared/mio/` 后，仍将入口、私有模块和共享实现一并纳入对照。每个组件在本轮完成[无损精简验收](component-final-review/SKILL.md#无损精简验收)。

## Mio UI 新组件约定

- 新组件直接放在 `components/mio-<name>/mio-<name>.uvue`，例如 `mio-calendar/mio-calendar.uvue`。标签使用 `<mio-calendar />`，只靠默认 easycom。目录和入口同名，禁止公开入口使用 index.uvue、自定义匹配或另加转发壳。脚本 API、类型、内部视图按需显式导入。
- 开发时组件在项目根目录的 `components/`，工具放 `utils/mio/`，样式放 `styles/mio/`，原生插件保留在 `uni_modules/mio-native-*/`。同组件内使用相对路径，跨目录优先用 `@/` 从项目根目录引用。打包脚本会将这些引用转换为发布路径。样式名用 `.mio-calendar-*`，变量用 `--mio-*`，排版用 `mio-t-*`、`mio-c-*`、`mio-w-*`，常量用 `MIO_*`。亮暗使用 `utils/mio/theme.ts` 的 `useMioTheme()`。禁用宿主 store、业务工具、全局业务样式和其他组件的私有文件。
- 新公开类型如 `MioCalendarProps`、`MioCalendarExpose` 由组件的 `types.ts` 导出。复杂逻辑放 `core/`，平台差异放 `core/platform/`，私有视图放 `parts/`，仅按需建立目录。跨组件共享的视图和注入契约放 `shared/mio/`，同一功能的多个文件按目录归类，例如 `shared/mio/sheet/`。共享视图显式导入，WXS 使用相对路径。通用工具放 `utils/mio/`。
- Mio UI 统一交付普通实现、原生增强、玻璃效果和完整类型。先让普通实现完整工作，再按平台能力增强。新增原生依赖时同步模块元数据、构建检查和独立安装测试。
- 分别验证 Android、iOS、鸿蒙、微信小程序和 Web。App 原生分支按具体平台区分。对不支持的分支给出可用回退。
- 并行开发时，新组件窗口负责新增组件目录、独立 Demo 和路由与菜单的增量登记。公共依赖、存量组件和批量迁移由重构窗口统一处理。保留其他窗口的修改，不要在新组件中恢复旧前缀、复制过渡工具或另建主题。

### 配置继承

新组件设计 Props 时，先判断哪些字段适合作为同类组件的默认偏好。没有独立偏好时可以跳过配置接入。需要接入或评审时使用项目内的 `$mio-config`，按[配置接入规范](mio-config/SKILL.md)选字段、登记类型和验证覆盖。存量组件另看[迁移清单](mio-config/references/migration.md)。

简单组件在入口用 `computed` 按字段读取，多个模块共用时再拆出配置函数。保留没有插件和 Provider 时的外观与行为。实例数据、操作状态和业务回调由调用方管理。

### 构建与交付

- 仅在生成交付包时组装 `uni_modules/mio-ui/`，不要在该路径创建或维护开发源码。模块元数据位于 `scripts/mio-package.json`。
- 平台差异用条件编译隔离，专属视图放在 `parts/native-*.uvue`。组件共享同一套公开属性与类型，保留原生能力不可用时的普通实现。
- `npm run mio:build` 输出 `dist/mio/uni_modules/`，含 Motion 及所需的原生插件。`npm run motion:build` 输出 `dist/motion/uni_modules/`，可独立使用。安装验证见 [Mio UI 接入与迁移](../docs/mio-ui.md)。
- 普通实现先在 Demo 里验证。发布时才把组件加入 `scripts/mio-components.json`，同步复跑 `npm run mio:test`。每次交付只取一个生成目录。

## 前置流程（落笔前必做）

1. **官方优先三档**：① x 内置组件（button/checkbox/loading…）改 css 能用则直接用；
   ② uni-ui x 官方扩展（uni_modules）覆盖则导入用；
   ③ 都没有才手搓。简单弹窗可用 uni.showModal，需要插槽、异步或自定义布局时复用 mio-modal。badge、tag 使用库内组件
   （mio-badge / mio-tag，不用 uni-badge-view）。
   内置 loading 统一经 `components/mio-loading/` 薄壳消费：iOS 出系统雪花（非矢量勿超
   37px）、其余端引擎弧线；border-color/color 不支持 CSS 变量——色值壳内 JS 解
   （优先级 color prop > primary prop 走主色 > 默认文本色，随亮暗切换）；常驻但隐藏的
   实例须传 paused 停转。
2. **读 sard 源码再落笔**，别凭文档脑补样式（mio-tree 复刻走弯路的教训）。
3. 通用组件不带业务名（mio-steps 非 setup-track），进 `mio-*` 族；业务组件进业务域目录。
   通用图标统一使用 `mio-icon`，新增或修改字形时读 [图标维护规范](create-icon/SKILL.md)。
4. 查现有 `mio-*` 能力，优先复用遮罩、高度过渡等组件。修改存量组件先查正式入口、业务引用和
   demo，核对 props、默认值、事件顺序、插槽参数和 `defineExpose`。类型整理与行为修复分别验证。
   涉及平台能力时按[跨端排障](cross-platform-pitfalls/SKILL.md)选读对应分册
   和 [条件编译](conditional-compilation.md)，接入玻璃时读 [液态玻璃组件适配](liquid-glass-component-adaptation/SKILL.md)。

## 原生控件接入

公共组件按实际能力开放选项。提供可选系统控件时使用 `useNative?: boolean`（模板写 `use-native`），提供可选玻璃表面时使用 `glass`。像 Card 这样只提供玻璃表面的组件，只需开放 `glass`。始终包装同一平台控件的组件可以直接使用它，无需增加开关。

有多种实现时，按 **native > glass > none** 选择第一个满足条件的分支。新加的可选模式默认关闭。

| 顺序 | 进入条件 | 使用的实现 |
| --- | --- | --- |
| native | `useNative` 为真，且该组件在当前平台和系统版本已有可用的原生实现 | 挂载整个系统控件，采用系统外观和交互。 |
| glass | `glass.enabled` 为真，且组件已实现玻璃表面、当前环境支持该表面 | 由组件管理内容和交互，在指定部位使用玻璃表面。 |
| none | 前两项均未命中 | 使用组件的常规实现。 |

- 原生可用性按具体控件判断，iOS、鸿蒙等平台分别接入。`supportsGlass()` 只用于判断玻璃表面。原生不可用或挂载失败时，若同时请求了玻璃则尝试玻璃分支，否则直接使用常规实现。
- 各分支共用值、禁用状态和对外事件约定。切换模式或回退时同步当前值，只响应一次用户操作。专属插槽、样式和动效在 Props 或 Demo 中注明适用分支。
- Switch、Segmented 和滚轮的系统控件由 useNative 显式选择。不得将 glass 作为旧的系统控件开关。

### 系统控件的实现边界

- 本项目接入系统原生控件时，只使用平台或框架官方文档公开支持的 API，并核对目标版本。保留系统对控件绘制、手势和动效的处理。
- 官方接口未开放的能力，原生模式沿用系统默认行为。不得调用私有 API、读写未公开字段或依赖内部视图层级，也不得用透明覆盖层截走系统手势、按截图坐标叠画内部元素或缩放整个宿主来模拟控件局部形变。需要自定义效果时，放在独立的自绘实现中。
- 例如，系统 `UISwitch` 通过公开接口同步开关值和处理变更事件；把手内的自定义 loading 和果冻形变属于普通自绘开关。这一边界也适用于后续接入的其他控件。

## 无障碍范围

- 二次封装现有控件时，保留底层控件已有的无障碍语义、焦点行为和键盘操作，继续传递调用方提供的标签等配置。
- 自建组件暂缓额外的无障碍开发，设计公共 API 时暂不新增 `aria-label` 属性，自定义读屏角色、ARIA 状态和键盘导航也留待后续。自建组件内部复用原生控件或其封装时，沿用该控件的无障碍能力。

## 样式铁律（x 端限制，全部实证）

- **选择器仅单类**：后代/嵌套/`.a.b` 连写全不生效；BEM 扁平单类命名。
- 无伪类（:first-child/:not）、无伪元素（::before）——分隔线用独立 view，首末行
  特殊化用烘焙字段。
- **rpx 归零**，全 px（官方推荐；rpx 仅随屏宽的 width 合法，本项目无此场景）。
- 样式取值按下文「样式取值顺序」执行。字号与行高成对使用，颜色遵循「暗色模式」和「动态取色」，不再引用 `--lh-*`。
- **text 样式不继承**：每段 text 显式 color/font-size/line-height（字号和行高使用同一档的文本工具类，避免仅覆盖其中一项导致裁字）。
- 横向 flex 布局必须显式 `flex-direction: row`——**uvue view 默认 column**，
  justify-content 管的是竖轴（水平偏移踩坑实录）。
- `overflow` 默认 hidden（W3C 才是 visible）；子元素越盒渲染需显式 `overflow: visible`
  （view 全端支持）。
- `:hover-stay-time` 等为原生属性族（stay 默认 400ms 太长，统一 100）。
- scroll-view 的 css padding 不生效；其滚动方向新规范为 `direction`（默认 vertical），
  scroll-y 已废弃。
- **行高定高=padding 直构**（跨端统一账，详规见 cross-platform-pitfalls.md）：行高
  =上下 padding×2+文字行高，**禁用 min-height 抬行**——App 端引擎按 content 区计
  （min+padding 叠加）、MP 按 border-box，同一声明两种高度（2026-11-22 诊断卡实锤）；
  布局有固定行高要求时，图形列（icon/arrow）使用明确的容器高度和 `overflow: visible`，
  `mio-icon` 自身保留字体行高；tree 式 max-height 钳制法（内容自然高+max 单属性）也是一种做法。
- 条件编译铁律：业务页面禁 #ifdef；平台分叉收敛在工具类/组件内。
- **层序只在同父兄弟间排**：需要互相压盖的层做成同一父级的直接子元素并各给显式
  z-index；跨层级（孙辈压叔辈）iOS 蒸汽端不生效（cross-platform-pitfalls 坑⑧）。

## 外部排版

- 公共组件负责内部布局和内距，组件与相邻内容之间的距离由页面容器决定。连续排列优先用 `mio-space` 的 `gap`，单块与前后内容的留白用页面自己的布局容器。
- Demo 同样遵循此规则。把用于排版的外边距挂在外层布局节点，保持组件根节点只承担组件自身的样式，避免依赖跨组件的边距类透传。

## 公共组件的根样式

- 新增有可见外壳的公共组件时，同时提供 `root-class` 和 `root-style`。在公开 Props 中声明可选的 `rootClass?: string` 和 `rootStyle?: StyleValue`（从 `vue` 导入类型）。省略或清除属性时应恢复组件默认外观。
- 先选定调用方要装饰的可见节点，在属性注释中写明两个属性共同作用的层。组选整组容器，单项选单项外壳；像 `dict-tag` 这样复用现有可见组件的包装层，将两项透传给实际组件。普通、液态玻璃和平台回退使用不同节点时，逐个分支绑定并说明落点。内部文字、格子、滑块等局部外观沿用各自的属性或插槽。
- 用 `defineOptions({ externalClasses: ['root-class'] })` 注册外部类，将 `props.rootClass` 与落点已有的状态类一起绑定。经过私有表面组件时，公开入口和表面组件均注册该外部类，并逐层透传两个属性。组件有静态调用入口时，也从公开选项传到同一落点。
- 仅绑定样式时用 `@/utils/mio/components/style` 的 `normalizeStyleObject(props.rootStyle)` 归一化字符串、对象或数组。根样式变化会触发量测时，优先用同模块的 `useMeasuredRootStyle(props)`，让绑定和量测共用归一化结果。等值重建不重复量测，原地修改、撤销和容器实际变化仍要更新布局。合并时保留组件维护的动画位移、测量高度等必要样式。
- 纯逻辑、协调层和私有辅助组件按需开放。若页面层与原生绘制层共同组成外观，先核对样式能覆盖的范围。例如 `mio-mask` 的 UTS 原生条带与页面遮罩需要视觉一致，因此保留统一外观并记录例外。已有组件的落点与例外见[公共组件的样式入口](../docs/todo.md#公共组件的样式入口)。

## 样式取值顺序

CSS、SCSS、JS 和 TS 的样式数值按以下顺序选择。先核对用途，数值恰好相等时也要区分含义。

公共 token 只表达通用尺度、方向、视觉属性和状态。CSS 变量、TS 常量、主题色板的字段都不带组件名、业务名或专用计算。组件对公共值的组合、透明度和特殊几何关系留在使用方。

1. **优先使用公共 token**。字号、行高、内外边距、间隙、圆角和主题色先查 `styles/mio/tokens.scss` 和 `styles/mio/typography.scss`。脚本布局和原生属性优先取 `utils/mio/tokens.ts` 的对应值。跨组件共享的动效时长由公共样式或共享逻辑统一提供。
2. **组件内复用的规则放在组件目录**。公共取值不能表达、且多个状态、节点或私有子组件共用的尺寸和样式，集中在该组件自己的 `tokens.scss` 或按职责命名的 CSS/SCSS 文件中。按需在组件及其私有视图导入，使用局部 Sass 变量或带组件前缀的单类，避免污染全局。只有脚本计算或原生属性需要的值，放在同目录的 `tokens.ts` 或现有尺寸模块。CSS 和 JS 都要消费时保持同一来源或校验镜像一致。
3. **最后才用局部字面量**。只用一次、含义明确且没有合适公共或组件内规则的值可以就近写在组件中。后续出现相同用途的重复取值时再提取。避免为单个控件的特殊几何尺寸增加全局 token。

阴影按方向和强度选择 `--mio-shadow-sm/md/lg` 或 `--mio-shadow-up-sm`。在 `utils/mio/components/color.ts` 中维护亮暗值，执行 `npm run theme` 更新产物。Android 需要分离透明阴影时，先放阴影层，再放同一父节点下的实体。引入 `styles/mio/shadow.scss` 并在阴影层使用 `@include mio-shadow-layer`，圆角和阴影档位由组件选择。

## 尺度基准（2026-11-24 定，iOS 式：高度不进全局 token）

- 文本排版沿用 CSS 工具类，避免小程序在高频列表里为每个文本节点创建组件实例。
- **独立文本节点默认挂标准类**：`mio-t-2xs|sm|base|lg|xl|2xl|3xl`（字号+行高配对原子，
  项目跨端统一字号/行高：11/13、13/17、15/20、17/22、22/27、28/33、34/39；Mio 层行高为**绝对值成对制**，改字号必连行高=改 tokens/
  typography 单点，勿在使用处单覆写一边）+
  `mio-c-emphasis|secondary|tertiary|fourth|primary|danger|disabled`（语义色，暗色自动）+
  `mio-w-bold`；行内富文本片段（一段话内变色词）仍裸 text+组件本地类（text 子节点不能是
  组件）。**组件内使用须在 style 头 @import typography.scss**（样式隔离 2.0，全局类进不了
  组件，press.scss 同款纪律）。
- **间距**使用 `--mio-gap-*`（xs 4 / sm 8 / md 12 / lg 16 / xl 20 / 2xl 24 / 3xl 32）。
  通用布局保留 `page-margin-x` 16、`section-gap` 32、`row-pad-y` 15 和
  `control-pad-y` 三档 6.5 / 11 / 14。多方向间距在组件内组合，公共变量值避免嵌套 var。
- **高度档位表（2026-11-24 统一轮落地，同日两次按 Apple 真机截图实测修正）**：
  高度 = 行盒 + 纵向留白×2（带边框件再+边框×2）。Apple 实测三档（iPhone 402pt 机型，
  原生截图 px/3）：**小号 32 / 默认 44 / 列表行 52**，每档=行盒+对称留白——
  **紧凑档 32**（App Store「获取」胶囊 20+6×2；input small=17+6.5×2+边框2）；
  **控件档 44**（App Store 搜索框 44.0pt=HIG 默认控件 44×44；按钮/卡片头 22+11×2、带边框
  input/选择行 20+11×2+边框2，内距走 --mio-control-pad-y）。
  **列表行 52**（list-item 内容区最小 28 + 12×2，能放下默认开关，长标题可换行。tree 节点和 swipe 收起首档按 22+15×2；
  input large 同高 22+14×2+边框2）。**普通分段器以 iOS 系统分段器为默认尺寸参考**：
  横向小、中、大三档的段位高 28/32/36，字号 11/13/15，滑块距轨道外缘 2px。
  单行标签使用对应字号的全局行高，由段位垂直居中。
  系统分段器使用 UIKit 返回的固有尺寸。
  **行≠控件**：早先按 UIKit 默认行高 44 推的
  「行=控件 46」已作废。按钮/列表行=padding 直构不设 height；档位内距是语义 token 自带值
  （Apple 实测，不要求落在 4pt 刻度上）。卡片头 44（2026-11-26 归控件档，内距走
  --mio-control-pad-y，卡片体和卡片脚内距用 --mio-gap-md 12）。
- **三档字号（2026-12-08 统一）**：带 size 三档的组件（按钮、输入框、复选框、标签、
  实验室滚轮 v2）小、中、大一律挂文本档 sm/base/lg=13/15/17、行盒 17/20/22，三档
  字号各不同；纵向留白按各组件的高度档位取值，图标随档 16/18/20；标签整体上移
  一档（原 11/13/15），内距不变。
- 新建或已迁移的公共三档尺寸用 `MioSize`（small/medium/large）。存量组件随接入迁移旧中档名
  `default`，保留原有尺度和旧值的运行时回退。数值尺寸和自适应组件沿用自身语义。
- 档位做在组件 size prop（留白见高度档位表），高度数字由公式长出
  （iOS 原生同型：档位是组件枚举，高度是 intrinsic 产物，无公开高度 token）。组件专用的
  非典型尺寸（如 checkbox 方块）按「样式取值顺序」留在组件目录内。list-item 不设 size 档
  （行高单一；带描述的行到时由内容撑高）。
- HIG 明文仅字号阶梯/控件 44×44pt/带边框控件间距 12pt；行高等无官方数值，按本公式自定。
- **公共尺度与脚本镜像**。样式取 `styles/mio/tokens.scss`，原生属性与布局算式取
  `utils/mio/tokens.ts` 的同名同值常量。44px/32px 常规和紧凑触区分别取
  `--mio-hit-size` 和 `--mio-hit-size-compact`，同值的组件专属尺寸仍留在组件目录。
  24px 的大图标取 `--mio-icon-xl`，同值的间距取 `--mio-gap-2xl`。
- **交编译前一致性自查**。改动公共尺度、行高或大范围样式后，执行 `npm run mio:test`
  核对样式与脚本镜像。其余检查用临时脚本完成，不在项目里留临时文件。
  1. `MIO_ROW_HEIGHT` 按 `MIO_LEADING_LG + MIO_ROW_PAD_Y * 2` 推导。
     tree-bake.ts 的空态高度按 `MIO_LEADING_SM + MIO_GAP_SM * 2` 推导。
  2. 关键帧不支持 var()，树的收起起点和展开终点共用
     `styles/mio/metrics.scss` 的 `$mio-row-height`，核对编译值与脚本行高一致。
     侧滑移除由 `mio-collapse` 按实测行高收起。
     树的 node、hit、arrow 都使用 `--mio-row-height`。按压底色由独立层延伸一条分隔线的高度。
  3. 检查块注释提前结束、剥注释后样式括号配平、旧变量 `--lh-text-*`、`--lh-leading-*`
     和 `--lh-button-height` 无残留。
- 存量已统一（2026-11-24 统一轮）：全局正文 17px、list/tree 行 52、input 44（small 32/
  large 52）、checkbox 三档（方块 16/20/24、
  文字档 sm/base/lg，组件专用尺寸按局部规则维护；2026-11-26 落地待真机验）、按钮 44、
  卡片头 44、表单间距 12、手写 45/38/13px 清零；老 `--lh-text-*/leading-*/button-height/
  segmented-height*` 已退役删除。残留暂不动：index
  尖峰页（S2-09 重做时按 Mio 规范写）、页面级锚（auth 80px/向导 48·24px）。

## 暗色模式

- 组件内**零硬编码色**、不写 @media 双段——全走 token（亮暗自动）。
- 仅两类例外：①精调组件双值场景（如验证码红绿结果色）组件内 @media 双段；
  ②**hover 按压类必须字面量**（见下节）。

## 动态取色（可自定义色组件标准，2026-11-30 定）

- **唯一出口 `resolveColors(input, isDark)`**（utils/mio/components/color.ts）：输入 = 语义名（primary/success/warning/danger/error/processing）/ antd 预设名 / hex / 八向渐变串；返回全量命名槽位 `ColorSet`（tintBg/tintBorder/hover/base/press/text 三态/solidText/backgroundImage），字段注释即取色规范（档位 + 推荐落位）。
- **可自定义色组件只留一个 `color` prop**：组件内 `resolveColors(props.color ?? 'primary', themeStore.isDark)` 取槽位（底色=base、底上图标/文字=solidText）；**禁止第二套颜色 props**（hoverColor/borderColor/textColor 等）——派生是引擎的事，挑选是组件的事。首例 = captcha。
- **中性灰组件（无主色身份）不设 color prop**：一律静态灰阶令牌。
- `isDark` = **要哪套输出**而非输入标记：输入一律按亮色锚点解读；语义名在暗色下自动换暗锚点（MIO_XXX_DARK），hex/预设经暗管道整组混底适配（canvas = 自家 #242628，非 antd #141414，唯一刻意分叉）。
- 禁用态不进动态色，走灰阶令牌（--mio-disabled-*）；`generate()` 十档原始数组仅限调试/测试页（我的 → 实验室 → 颜色测试），业务组件不得消费原始档位。
- 未识别输入（含 'default'）返回 null。组件按自身的默认配色回退，使用主色的组件回退到当前主题主色，中性样式回退到静态灰阶。
- 按钮和标签的实底与文字由 `solidLabelColors` 配对，淡底文字用 `tintTextOn`。其他实底图形可用 `solidText`。黑白字和透明底文字使用 `color.ts` 的 `pickTextOn` 或 `pickTextOnTint`。需要保留色相并提高对比度时用 `readableColorOn`，传入实际底色。

## 按压反馈与分隔线

- 统一用 [usePressFeedback](../utils/mio/components/press-feedback.ts)。普通触区按用途传入 `type`，例如 `usePressFeedback({ type: 'row', disabled: () => !props.hover })`。将返回的 `pressedClass` 绑定到触区的 `:class`，将 `start`、`move`、`end`、`cancelTouch` 依次绑定到四个触摸事件。关闭反馈不拦截点击。
- [卡片](../components/mio-card/parts/card-surface.uvue)用 `block`，把 `pressedClass` 放在封面上、正文下的独立层。右侧独立操作用 `#action` 拦截按下和点击。灰底内嵌控件用 `inset`，文字压淡用 `text`。使用按压类时在组件样式内导入 `@/styles/mio/press.scss`。
- 普通结构线复用 [mio-horizontal-hairline](../styles/mio/hairline.scss)。Card、List 与 Tree 的默认线宽为 0.5px，App 端用 [hairlineSize](../utils/mio/components/style.ts) 对齐物理像素。卡片只在首次需要分隔线时读取倍率，同一张的头尾共用。
- 连续行用 [useRowPress](../utils/mio/components/row-press.ts) 和 [row-press.scss](../styles/mio/row-press.scss)。分隔线默认 0.5px。分组容器用 `useRowSurfaceStyle` 合并根样式，在 App 端统一将线宽和按压边界对齐到物理像素。每组只读取一次屏幕倍率。
- 行组件控制分隔线位置与显隐。优先像 [ListItem](../components/mio-list-item/mio-list-item.uvue) 一样画顶线，传 `dividerSide: 'top'`，用 `class="mio-row-line" :class="lineColor"`。[Tree](../components/mio-tree/mio-tree.uvue) 画底线，传 `dividerSide: 'bottom'` 并加 `mio-row-line-bottom`。独立行省略 `dividerSide`。
- Web 的整卡和行按压共用 [usePointerPress](../utils/mio/components/pointer-press.ts)。只在鼠标或笔按住期间跟踪失焦。离开、取消、超出轻点容差、失焦或卸载时释放，触屏继续走原有触摸事件。
- `hasTopDivider`、`hasBottomDivider` 描述已知的可见边界。ListItem 高亮停在行内，不读邻行也不统计整组分隔线。实底 Tree 沿用向上延伸一条线的效果。透底或自定义底色传 `background`，按压层在行内避开本行的线，防止叠色。
- `overlay` 为真时把 `overlayClass` 绑定在内容下方的 `mio-drawable-ripple-layer`。行内有开关时只裁剪反馈层，保留控件的拉伸空间。把 `hoverClass`、`hoverStayTime` 绑定在触区，仅在没有独立层时将 `pressedClass` 绑定在触区。Web 同时接入 `pointerDown` 与 `pointerChange`，鼠标、笔与触摸共用可撤销的按压态，避免原生 hover 残留。
- [按钮](../components/mio-button/mio-button.uvue)和 [Tag](../components/mio-tag/mio-tag.uvue)用 `surface`，由组件根据 `pressed` 画自己的普通按压态。Android 成功启动波纹后 `pressed` 保持为 false，避免叠加。省略 `type` 可只跟踪触摸和滚动取消。选择、提交和专属手势仍由组件处理。
- `row`、`block`、`surface` 默认单指。Android 在内容下方放置 `<view ref="rippleEl" :flatten="false" class="mio-drawable-ripple-layer" />`，导入 [drawable-ripple.scss](../styles/mio/drawable-ripple.scss)。有圆角的可见外壳负责 `overflow: hidden`，无需计算或传递半径。需要自绘回退时传 `waves: true`，在同一层内挂载 `<mio-ripple v-if="waves && waves.length" :waves="waves" />`。
- 普通表面沿用主题。彩色表面用 `background: () => fill.value` 提供当前可见底色或渐变，由 [color.ts](../utils/mio/components/color.ts) 按对比度选择深浅。Android 默认波纹透明度 0.2。仅特殊场景用 `color`、`opacity` 覆盖，`opacity: 0` 表示全透明。
- [多行共用实例](../components/mio-tree/mio-tree.uvue)在 Android 绘制层绑定 `:id="layerId(key)"`，用 `start(event, key)`，仅命中行绑定反馈类。直接用 `usePressFeedback` 时可用第三个参数指定底色，关闭图标等独立子操作用 `start(event, false)` 跳过波纹。
- **hover 类不能走 var/@media**（原生驱动不重算，主题切换停旧色）——必须字面量双类。
- **滑动/滚动自动抑制按压**：默认任一轴位移超过 5 px 即清除按压或波纹。行级预设在滚动时保持原生 hover 类稳定，用 `pressedClass` 叠加 `mio-pressed-none` 直到下次触摸开始，避免松手瞬间闪回。原生 hover 的保留时间统一取 `MIO_HOVER_STAY_MS`。
- 独立分隔线使用 mio-divider 与 `--mio-row-divider-color`。
- **例外：高亮须与另一个元素同形同位、且层序在它之下**——hover-class 只能给被触元素
  自身上底色，做不到；改 JS 态驱动「影子层」：触摸落在哪段哪段现，位移 >5px 或松手
  即收，底色仍挂同一套按压类。开关用 `hover` prop（默认开，经 withDefaults）。
  先例=mio-segmented。

## 动画

- **单属性**过渡可靠；**App 端 transition 不支持多效果/多时长**（官方文档），一条过渡
  驱动多个属性（如 `transition-property: transform, opacity`）不可靠——内容淡出/位移勿
  依赖它；**height 与 max-height 的 transition 在 Vapor 全灭**（Web/微信生效）。
- keyframes 宽高动画可行（5.31+）但**只支持固定值**（动态目标高度做不了，改 JS 显式
  计算高度）。
- **keyframes 收展动画四规则**（mio-tree 收起/展开真机实证，2026-11-24/25；先例=
  swipe remove）：
  ① 动画类的**静态值取起始值**，终值靠 `animation-fill-mode: forwards` 保持（Vapor 仅支持
  forwards，backwards/both 标 ×）——静态值取终值时，起播前的间隙帧先落终值=先塌后弹
  （眨眼）；
  ② forwards 只动**每个状态类都显式声明**的属性（如 max-height）——只被动画写过的属性
  （opacity）类切换后无值还原，展开后内容全白；
  ③ 高度收展加 `justify-content: flex-end`（内容贴底随底边滑动）——顶对齐时首行内容
  原地被裁=「第一个子节点不动、其他节点收到它上面」。收展与稳态的触区都保持同一行高。
  ④ 展开与收起同构成对（ease-out / ease-in 互为时间镜像、时长一致），两个方向都播完
  重烘焙。
- **动画瞬态化**：稳态不挂 animation（后台切换系统重置渲染层动画，常驻动画被打回起始帧
  撑空白，触摸才复原）——用前后状态快照判定「刚变化」挂变体类，播完由 JS 定时触发
  重烘焙切回稳态类（forwards 同理不可常驻）。
- 容器高度显式静态可算（不靠内容自然撑——测量链在后台恢复会陈旧）。
- v-if 无法过渡→常驻+opacity/pointer-events；同 class 复挂 animation 不重触发→双 class
  交替或 :key 重建。
- **滑块类到头不越界=自身压缩**：弹簧照常过冲（不给弹簧设墙），渲染时把越界量转成自身
  压缩——外缘钉在端点，宽度按「越界量×比例」变窄（封顶段宽 1/4）：
  `translateX(端点+压缩量/2) scaleX(剩余宽/段宽)`（缩放原点取默认居中），随弹簧恢复；
  拖过尽头同理（越界量先按阻尼计入）。先例=mio-segmented。**「轨道整体位移的弹簧垫」
  「撞墙反弹」两个方案都试过被否**（2026-11-25 用户：外轨道动画去掉、撞墙生硬），勿重提。

## 结构与响应性

- **临时隐藏和收展保留元素**。批量行销毁有触发 Element::Dispose 崩溃（SIGSEGV）的记录，
  临时显隐用 class（max-height/opacity）或 `v-show`。数据实际增删按稳定 key 更新并清理相关状态。
- **烘焙字段+纯属性读**：class/显隐逻辑在 watchEffect 里写进 state 字段，模板只读属性；
  `:class="fn()"` 函数调用形态不追踪依赖（死路）。
- **命令式写层不与 `:style` 载体共管一键**：载体里有的键，重渲染会按载体重贴、盖掉
  setProperty 的同键写入；其常驻值须经载体落下（cross-platform-pitfalls 坑⑩）。
- **隐藏态不留贴边的被绘制元素**：收起/藏起用宽度 0 或不绘制，勿靠「平移出裁切区
  贴边」——小数宽度下露发丝线（cross-platform-pitfalls 坑⑨）。
- **业务身份与元素寻址一致**。`v-for` 的 ref 数组按补丁收集，动态插入和重排后可能与模板顺序
  不同。按稳定 key 渲染时，量测和命令式写入也按该 key 找元素。只有无独立状态、按位置复用的
  渲染槽才用序号 key 配合序号 ref。确认、loading 和事件仍按业务身份判断（跨端坑点⑪）。
- **动态数据共用结构来源**。树的拍平、可见集合、节点数和高度基于同一份当前结构。支持原地增删时
  追踪嵌套结构变化，按稳定 key 保留有效展开态、清除失效缓存。要求替换数据引用时，在公开契约和
  demo 中明确更新方式。全量常驻用于保留状态和收展动画，大数据场景先量测，再决定渲染范围。
- **业务集合与交互状态同步**。操作集合更新后，复核当前确认和 loading 绑定的动作身份。动作被
  删掉、换侧或被新动作替换时，清理对应状态和在途任务。二次确认发事件前再校验身份。
- import 统一写 script 顶部。
- **布尔属性先区分是否继承**。Vue 会把没有默认值的可选 Boolean 在省略时转为 `false`。
  可继承项在 `withDefaults` 中显式写 `disabled: undefined`，用
  `computed(() => props.disabled ?? config.get('disabled') ?? false)` 让显式 false 覆盖上层，撤销后恢复继承。
  仅实例控制且默认开启的项继续在 `withDefaults` 中设 `true`，不能靠 `props.xxx !== false` 推断省略。
  保留 mio-segmented 的 `block`、mio-list-item 的 `divider`/`hover`、mio-swipe-action 的 `divider`
  默认开启。`mio-list` 自动隐藏首行顶线。组外的独立行按需传 `:divider="false"`，不可点的行传 `:hover="false"`。
  核对编译后的 Props。测试优先使用真实 Vue 挂载，脚本桩需复现省略、默认值和显式 false 的区别。

## 平台分叉组件（多端策略五级阶梯——自上而下尝试，降级须拍板）

**外观可以忽略，业务语义要一致。** 同一组件提供自绘和 UIKit 两种实现时，原生控件无法表达的外观属性可静默忽略。切换实现后，值映射、只读与禁用、有效范围、异步确认和事件次数都要遵守同一份 API 约定。

- **Switch** 可以忽略轨道文字和滑钮形状。`readonly` 必须拦住用户修改；`before-change` 拒绝时，滑钮回到已提交的值，不触发 `change`；成功切换只触发一次 `change`。
- **日期组件** 必须遵守业务设置的可选范围。切到 UIKit 后，用户仍只能选择范围内的日期。

命令式能力（`el.style.setProperty` / `el.getBoundingClientRect`）随平台、渲染模式和取节点方式变化。
微信小程序的 `v-for` 模板 ref 已有能力缺失的实证。遇到平台分歧按阶梯**自上而下**尝试，
每降一级都是维护成本的取舍，**落哪级须在组件头注释标明级位与原因**：

1. **天然多端兼容（最优）**：选天然全端可用的实现——响应式 :style/烘焙 class/token/
   computed 派生（mio-card/list-item 形态）。设计期优先往这级靠。
2. **多端兼容且不伤体验的替代实现**：换全端受支持且 UX 无损的机制（如逐帧 setProperty
   直驱改全端响应式 :style——各端帧率观感可接受时；量测改全端字符估算）。降级条件=
   兼容做法在某端有可感知体验损失。
3. **组件内零星条件编译**：单核（各平台共用同一份逻辑），只在个别分歧点 #ifdef（写层
   适配器/单条 API 分支）。模板优先共享，属性级 #ifdef 不可用时只分叉受影响的最小节点。
   「单核」说的是逻辑不分份，与文件拆不拆无关——文件按职责拆见下节。
4. **核心组件分叉**：状态机抽共享模块（engine.ts）单源，仅模板+写层壳按平台分文件；
   薄入口条件 import 选核心（见下「薄入口形态」）。
5. **完全分叉（最下策）**：按平台独立完整实现（状态机也双份）——仅当交互模型被迫
   根本分歧（如 MP setData 撑不起逐帧跟手、须换 CSS transition 开合模型）；须用户
   明确拍板 + 双核文件头标「改动须双侧同步」纪律，双平台绿后尽快抽 engine 降回第 4 级。

mio-swipe-action 采用第 3 级。共用一份按钮和内容模板，[写入适配](../components/mio-swipe-action/core/swipe-platform.ts)
在 App 与 Web 按稳定 ID 直写节点，微信只绑定响应式样式。旧版微信真机曾因触摸节点的模板引用无法拖动，
开发者工具未复现，因此在属性上隔离 ref。横向运动复用 Motion 数值轨道，整行退场复用 mio-collapse。
mio-sheet 同为第 3 级，且已按职责拆成多文件（见「组件按职责拆分」）。

**薄入口形态**（第 4/5 级共用）：
- 入口 `mio-<name>.uvue`：**script 条件 import** 选核心（`#ifdef MP-WEIXIN` 等），模板单份
  `<Core>`+透传 props/events/slot/expose 代理——原生专属节点可用条件编译隔离。
- `core/` 核心在平台契约一致且验证通过时复用。展开每个受影响端的条件编译，核对关键写口仍能
  执行，尤其是 `APP` 共用文件里仅列出 iOS、Android 或 Web 的分支。只在实际能力分歧处拆开。
- 共享模块是内部实现非契约，平台交互模型被迫分歧时该平台核心可自治。
- 平台差异代码收敛在组件/核心内，业务页面零 #ifdef（铁律不变）。

- 量测优先用 `getBoundingClientRectAsync()`。需要同步反馈时，已验证支持的端可读同步矩形。
  文案宽度取不到时可用字符估算（侧滑按钮先例）。面板或容器几何保留有效旧值或约定初值。

## 公开类型与平台边界

- **公开类型归组件所有**。业务页、其他组件或多个模块会使用的 props、事件负载、插槽参数和
  暴露句柄，在所属组件的 `types.ts` 按需导出，用 `import type` 引用。迁移先查现有调用方，
  同步迁移导入路径。若旧路径已有外部调用，可过渡期只做类型重导出。提取 props 类型后，核对
  宏编译生成的运行时类型与 `withDefaults`，特别是可选布尔值和默认值。
- **内部类型就近定义**。单文件组件的局部类型可留入口，简单样式用推断。共享内部状态留在
  `*-context.ts`，平台契约留在 `*-platform.ts`，单个模块所用的类型留在本文件。父子组件用
  `provide` / `inject` 协作时，共用注入键和值类型，并明确独立使用时的行为。
- 公共能力复用已有模块。`GlassOptions` 继续由 `utils/mio/components/glass.ts` 提供。共享的标签尺寸、
  外观由 `mio-tag` 拥有，组的选项和模型值由 `mio-tag-group` 拥有。`TreeItem`、`SwipeAction`、
  Mask 的 `setProgress` 句柄分别归各自组件。句柄只声明公开方法，ref 显式表达未挂载的 `null`。
- **先写实际值域**。样式为窄对象，平台方法限定可写属性，元素 ref 使用已验证的元素类型。原生事件
  优先用 SDK 类型，跨端形状不一致时在入口提取核心需要的触点字段。选择器结果、平台公开事件等确实
  需要兼容的宽类型留在边界，读取前判断形状和值。业务负载原样回传，组件内部只依赖公开字段。
- 保留编译器确实要求的局部兼容写法，并注明平台和验证条件。`defineSlots` 的返回类型可沿用 `any`，
  参数用具体类型，逐个核对模板 `<slot>` 实际传参。新代码避免 `ref<any>`、`ComputedRef<any>`
  和 `as any` 穿过共享上下文或平台契约。迁移时先覆盖容易收紧的签名，再验证框架边界。

## 组件按职责拆分

单一职责的小组件可只保留同名入口。脚本过长或存在两个以上独立职责时，按职责拆分。
拆分后仍使用同名入口。以 `mio-sheet` 为例，`mio-sheet.uvue` 处理组装，
`sheet-context.ts` 管理状态，`core/sheet-gesture.ts` 处理手势。无需创建空目录。

- **入口只留**：模板、props/emits/slots、样式、模板绑定的别名、watch、生命周期、
  defineExpose、各模块的组装；脚本 200 行以内。
- **共享状态集中在一个 context 工厂**（`<名>-context.ts`）。各职责模块通过明确的状态或小接口协作，
  共享纯函数可直接依赖。把能直接初始化的 ref 和句柄先建好，按依赖顺序组装模块，再启动依赖其他
  模块的 watcher、量测和回调。用已验证的延迟访问处理循环依赖，避免用 `null as any as …` 冒充
  已就绪实例，尤其留意 `watchEffect`、`immediate` watcher 和 computed 的首次读取。
- **普通可变状态只经 `ctx.xxx` 读写**（数字/字符串/布尔/相位——解构成局部变量就是陈旧
  副本）；ref、computed、函数可以解构。入口只别名模板要用的绑定。
- **平台写层分支收进 `platform/<平台>.ts`**，契约类型写在 `<名>-platform.ts`。入口保留选择适配器
  或模板节点所需的条件编译。可选能力允许显式空实现或 `null`，必要能力要提供可用写口或回退。
- **setup 专属调用留在入口**：`getCurrentInstance`、`useSlots`、各宏只能在入口 setup
  里调，结果以参数传入。`.ts` 里 Vue API 显式 `import { ref, computed, watch, nextTick }
  from 'vue'`（先例=utils/mio/theme.ts）；`uni.*` 可直接用。事件参数按「公开类型与平台边界」处理。
- **纯结构拆分时原样搬运**：函数体、常量、注释照搬，只把自由变量换成 `ctx.xxx`；不顺手改行为、
  调参数、重命名。结构改动与行为改动分开提交。
- **模板与样式逐字节不变**：用脚本拼接（保留原文件的模板段与样式段，只替换 script 段），
  不手抄。

**纯结构拆分存量组件的验证三件套（数字写进汇报）**：

1. **类型检查**：APP-ANDROID / APP-IOS / WEB / MP-WEIXIN 各自展开条件编译后，把入口
   脚本与全部 `.ts` 放进同一个 TypeScript 程序（入口的宏与自动导入给声明桩；编译器用
   HBuilder 自带的 `uni-uts-v1/lib/typescript`），0 诊断；再故意删一个契约成员，确认
   会报错。
2. **等价性对数**：`git show HEAD:旧路径` 的单文件版与新模块版放进同一个假时钟、假
   定时器、假响应式，跑同一批场景（每个公开行为至少一个：开关、拖动、慢放与快甩、点按、
   属性变化、生命周期、各平台分支），逐帧比对每一次样式写入、对外事件、关键状态与
   终态，必须完全一致；再做一次故意改动（时长改 10ms，或只交换两行语句）确认比对能
   抓到。桩的要点：假时钟要全局 patch `Date/setTimeout/uni`；属性对象做成响应式代理；
   `withDefaults` 不能把代理摊平；Web 给按 id 前缀识别的最小 `document` 桩。
3. **模板、样式、props 声明与拆分前逐字节一致**（拼接前后比对）。

有条件时运行受影响端的实际构建，核对 sourcemap、模板事件和平台写口。发布产物中的位移、
测量和回退分支都要有可执行语句（跨端坑点⑯）。语法解析、带桩语义检查、发布构建和真机验证
分别记录，未运行的项目标明状态。
拆 captcha 之前先出方案给用户确认。多窗口并行拆分时各窗只动自己的组件目录与引用它的
import 行，skills/docs 不改。

## 异步量测、数值和生命周期

- 页级显隐优先复用[页面显隐状态](../shared/mio/page-hidden.ts)，多实例播放优先复用 [Motion 共享时钟](../shared/mio/motion/core/clock.ts)。每个实例单独取消自己的任务，避免重复挂卸累积回调或影响同页其他实例。
- **量测的每条路径都要收尾**。处理元素未挂载、API 返回 `null`、同步抛错、Promise 拒绝和无效矩形。
  成功或失败都释放在途标记，按当前状态消费待量请求。组件隐藏、卸载或启动新一轮后，使旧回调失效。
  查询节点和解包使用同一份请求配置，尤其是 Sheet 的自动高度开关和分段器的选项变更。
- **尺寸以实际容器和首帧状态为准**。位移等命令式样式在元素可用时写入初值，容器变化后重新计算。
  `current`、`count`、高度、duration 和 progress 按各自的单位和值域处理，进除法、定时器和样式前
  过滤非有限值，并为零、越界和空集合定义行为。
- 隐藏、卸载或交互反向时，清理随旧状态失效的计时器、观察器和动画帧。不可取消的回调用请求代次
  或可见性状态守卫。堆叠浮层的相对约束变化和撤销都重算，包括底层关闭后新一层成为首层。

## 交互

- **一次手势只跟踪一个触点**。用 `number | null` 存 `identifier`，保留负 id。用当前触点的 end
  提交，其他手指的 end 保持当前手势。cancel 走取消/回位路径，清理手势状态。受控值在拖动期间
  从外部变化时，明确即时接管或结束后同步，并验证外部最后一次更新能落地。
- **禁用、只读和 loading 在行为入口生效**。核对触摸、点击、键盘输入和暴露方法，按公开约定决定
  允许的操作。只读在输入事件处守住值，压暗和取消按压另由样式负责。侧滑互斥策略要覆盖旧行 loading
  时收到新行展开请求，并明确互斥范围。
- 触区意识（Apple 官方 accessibility 条文，2026-11-24 对齐）：控件**默认 44×44、最小
  28×28**——常规按 44 设计、紧凑件下限 28（旧口径 ≥32 作废）；**热区可大于视觉**
  （icon 居中留缓冲）。相邻按钮热区紧贴零死区（系统 toolbar 同款），视觉间距用盒内
  非对称偏移收窄。
- 独立小控件可用内距和同值负外距扩大热区，注意祖先裁切。组内相邻项各自占用完整触区，避免负外距导致重叠。参考 mio-checkbox 和 mio-radio 的纵向常规项 44px、小号与横向项 32px。
- 触感反馈：统一走 `utils/mio/haptic.ts`（`haptic(type, onText?)`，type=light/medium/heavy；
  try/catch 包住、接口缺失不抛出；安卓/iOS/鸿蒙与微信支持，Web 无此 API 已在工具内挡）。
  鸿蒙自检显示「成功」时，仍需[检查运行包权限和系统振动记录](cross-platform-pitfalls/references/harmony.md#拖动分段器没有轻震)。
  **iOS 排查「不震」用 demo 页触感自检，按显示分三种**：①「调用异常」=运行时里没有这个接口
  （`vibrate` 是 HBuilderX 5.14 才加的 API，iOS 基座比它旧就没有）→用当前 HBuilderX 重打
  基座；②「失败 system not support」=原生判定设备/系统不支持；③「成功」却没震=系统设置
  （iOS 静音模式需开「静音时播放触感」、低电量）。iOS 原生实现=先判 `supportsHaptics`
  再调系统 `impactOccurred`，**成功失败都会回调**——「回调没来」只可能是调用没到原生，
  不能归因为系统设置（2026-11-25 我先误判，被用户「两个按钮都显示未测试」纠正；次日
  自检显示调用异常、重打基座后正常，①已被证实）。定位手法可复用：蒸汽模式 `uni.*` 的原生实现在
  `HBuilderX.app/Contents/HBuilderX/plugins/uts-development-ios/.../DCloudUTSExtAPI.framework`
  （Swift 接口），JS 侧代理在同目录 `DCloudUniappRuntime.bundle/uni-app-x-framework-vapor.js`；
  二进制用 `strings` 看返回文案。先例=mio-segmented 拖动到位轻震。
- **按下不冻结在途动画**：要支持「抓住飞行中的元素」的组件，冻结放在方向判定成立
  （确认横滑）那一刻，冻结位即起拖点；轻点/纵滚让位时动画照常走完。否则按下即冻结，
  一旦那次触摸走不到松手复位（手势被页面抢走等），元素就停在半路（mio-segmented 先例，
  待真机验）。震动等附属调用排在手势主流程之后。
- **只允许从滑块上起拖**（用户 2026-11-25 定：拖动整个轨道不应带动滑块）：按下时判触点
  是否落在滑块范围（组左缘 + 滑块位置，`Touch.clientX` 与矩形 `left` 同为「页面可显示
  区域」口径，左右各放宽 4px），是才允许接管横滑；其余位置只响应点选。位置未知时不
  限制。先例=mio-segmented（待真机验）。
- **开态起拖不接盘对侧**（侧滑类）：一侧已展开时起拖，压向对侧的位移自中线起整段
  阻尼、松手复原到收起，勿让对侧线性滑出；拖拽中的原始位移（阻尼/橡皮筋段）在开/收
  入口须先折回有效位移，补间不从原始值起跳。先例=mio-swipe-action（待真机验）。

## 注释规范（全仓适用：组件/页面/工具/样式）

注释只回答「这段代码做什么用」，一两行为上限。读者是改代码的人，不是在追溯这行代码的
来历；来历写进注释会随设计演进烂在原地。

- **覆盖范围**：每个具名函数和作为函数使用的具名变量都要补一句用途说明。组件的每个 prop 和 emit
  都应有对应注释。关键逻辑就近注明作用、约束或坐标单位。
- **写**：用途；关键参数与取值含义（单位、阈值、方向约定）；改这段代码必须知道的一句话
  禁忌（如「内距必须挂段位，不挂轨道/组」「勿换 requestAnimationFrame」「idle 须沿用 mp-in」）。
- **不写（背景一律不留，用户明确要求时才写）**：
  - 日期、轮次、「某日用户反馈/拍板」这类经过；
  - 真机实测数值与量法、诊断结论（「实测 52.3pt」「诊断卡实锤」）；
  - 被否的备选方案与取舍推理（「曾用 X，因 Y 改 Z」「根因」「教训」「坑①」）；
  - 改动原因与新旧对比（「X 有滞后，所以不用它」「不吃掉动画头段」「该值恒为 0，故改取
    Y」）——只描述当前代码做什么；禁忌也写成现在的做法（「承接速度取最近两段位移」），
    不写成对另一种做法的否定；
  - 计划阶段编号（S2-03、A2/B 阶段）；
  - 出处与对标（Apple/HIG/iOS 对齐、sard 复刻、「对标组件库」「官方姿势」）；
  - 会过期的数字——尺寸档位这类以代码为准的值不在注释里重复（prop 注释写「三档」不写
    具体高度，数字只留在样式与 token 里）。
- **去向**：设计决策链与否决理由→commit message；标准出处与演进史→本 skill 与记忆；
  平台实证写入[对应分册](cross-platform-pitfalls/SKILL.md)，不放组件文件尾（档案式长注释不进代码）。
- 文件头注释同样从简；模板 `<!-- -->`、script、style 三处一视同仁。组件头仍按「平台分叉
  组件」节标明分叉级位与原因（一句话）。改写旧代码时顺手把碰到的背景注释按本规范清掉。

## 收尾自查

新建或打磨时，每个组件交付前主动使用 `$component-final-review`，按[组件收尾检查清单](component-final-review/SKILL.md)复查可读性、性能、发热与功耗、Bug。用户要求收尾复查时同样执行。下列工程检查按改动范围执行。

- 涉及配置时核对[类型、覆盖和撤销](mio-config/SKILL.md#按风险验证)，检查模板、交互与原生回退用的是同一份计算结果。
- 改动样式时检查公共 token 的复用、组件局部样式的作用域和剩余字面量的用途，避免同一数值在模板、样式和脚本中分别维护。
- 标签配对校验（模板改动必做）；pages/ 零 #ifdef；注释按「注释规范」节。
- 发布前在 `scripts/mio-components.json` 追加组件标签，运行 `npm run mio:check` 和 `npm run mio:build`。在空白工程独立验证，不能依赖宿主环境。
- 新组件在 `pages/component/` 建独立 demo 页（@import `styles/demo.scss`），加入 `pages.json`，
  并在 `pages/component/menu.uvue` 对应分组登记。
- 在对应 Demo 放两个独立开关，分别用调用页的样式类和内联样式展示可见效果。核对单独开启、同时开启和关闭恢复；不同模式或平台使用不同落点时逐一验证，并记录尚待真机核对的分支。
- 按本次改动选回归场景。集合覆盖头插、移除、重排、确认中替换。异步覆盖失败后刷新、旧结果晚回和
  卸载。手势覆盖第二触点、取消和中途禁用。公开接口覆盖初始非默认值、插槽作用域和事件顺序。
- 纯结构拆分按「组件按职责拆分」核对三项验证。新组件按公开契约验证，行为修复先复现旧问题，
  再验证新行为。汇报具体通过的场景、平台及未运行的检查。
