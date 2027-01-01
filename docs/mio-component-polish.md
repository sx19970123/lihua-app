# Mio UI 存量组件逐项打磨

**[第十批 布局与导航](#第十批-布局与导航)已完成 [42 Steps](#steps-步骤条) 首轮打磨。** [39 Card](#card-卡片)、[40 SwipeAction](#swipeaction-侧滑操作)、[41 Segmented](#segmented-分段器) 和 [Illustration](#illustration-插画播放) 继续复测真机手势、原生播放和组合场景。

**[第八批 弹层与提示](#第八批-弹层与提示)正在联测。** 32 Sheet / FloatingPanel 与 33 SheetStack 一起打磨。[34 Tooltip](#tooltip-文字提示) 已完成首轮打磨，35 Transition 的正式调用方已迁移。[第九批菜单与预览](#第九批-菜单与预览)已完成 [36 PopoverTrigger](#popovertrigger-长按触发器)、[37 ButtonMenu](#buttonmenu-按钮菜单) 和 [38 ContextMenu](#contextmenu-长按菜单) 的代码复查和独立示例回归，继续核对组合场景。各端编译、运行及真机缺口见[五端记录](#五端记录)。

01～17 的动效归属已核对。框架负责 [Loading](#loading-加载指示器) 旋转和 [RefreshScroll](#refreshscroll-刷新与滚动) 滚动回弹，下拉箭头直接跟随手势进度。LoadMore 复用 Loading，Divider 复用 Text，TagGroup 复用 Tag，CountDown 的滚动数字复用 CountTo。

[执行方法](#每批怎么做) · [15 批总览](./todo.md#开发顺序与工期) · [逐组件验收表](#逐组件验收表) · [全库组合回归](#全库组合回归) · [五端记录](#五端记录) · [已知功能缺口](./todo.md#重点完善) · [配置字段](./mio-config-provider.md#逐组件进度) · [工期估算](#工期与周计划)

## 每批怎么做

**每个组件在同一轮完成取舍、实现和精简复查。** 按[打磨与无损精简](../skills/create-component.md#打磨与无损精简)阅读源码、示例、调用方和测试。动手前复现实际场景，明确本轮要解决的问题、要保留的行为与动效，留好对照。下表三项都可以得出「现有实现已满足需求」的结论。

把本轮状态改为「进行中」，注明窗口和日期。涉及 P6 的组件同时按[配置认领约定](./mio-config-provider.md#认领与交接)登记。保留其他窗口的工作。

| 每个组件的三件事 | 具体怎么做 | 这一项写下什么 |
| --- | --- | --- |
| 1. 核对组件能力 | 对照[已知问题](./todo.md#已核对的行为与待办)和真实用法，检查异常恢复、插槽、类型、受控回写和事件次数。先试组合已有能力，只补可复用的缺口 | 解决的场景、兼容性和测试。单页特例留给调用方 |
| 2. 确认动效归属 | 先补行为测试，再按[动效分工](./mio-component-motion.md)将自绘动画迁入 Motion，复测后清理重复实现。已接入的检查打断、反向、回位和释放 | 实际执行路径和回退。静态展示、系统接管或由子组件播放时注明归属，避免重复驱动 |
| 3. 按需接入全局 Config | 按 [mio-config](../skills/mio-config/SKILL.md) 筛选可继承偏好。验证无配置、`createMio` 应用默认值、局部 Provider、显式 Props 和逐层撤销。保留 `false`、`0`、空字符串的语义 | 将实际字段、排除项和依据写进[配置表](./mio-config-provider.md#逐组件进度)。已有试点补测变化，无独立偏好写明原因 |

**转入下一个组件前**，主动用 `$component-final-review` 完成[无损精简验收](../skills/component-final-review/SKILL.md#无损精简验收)。将本轮确认的重复状态、无效任务和兼容性问题一并解决，补上能复现原问题的回归用例。在现有组件记录里简述保留了什么、减少了什么、如何验证。没有明确收益时说明保留理由。需要改变公开行为的取舍单列。

按需更新示例和用法，执行 `npm run mio:test`、`npm run mio:check`，涉及配置类型时加跑 `tsc -p scripts/mio-tests/tsconfig.config-types.json`。按[五端记录](#五端记录)填写环境、结果和未测项，再更新页首下一项。批末联测本批组件及直接关联的调用方。若修复了公共逻辑，同步复测受影响的其他组件。

### 用第二批的 Badge 示范一次检查

1. 对照[示例](../pages/component/badge.uvue)与[接口](./mio-ui.md#徽标)，用不同尺寸的头像核对数字、圆点和自定义内容的位置、轮廓与裁切。
2. 切换数字、圆点、文字和插槽。长按加减验证进位、退位、封顶、清零和中途重新出现。关闭动效后核对即时显示，卸载后检查剩余任务。
3. 按[迁移示例](../skills/mio-config/references/migration.md#单字段示例)固定计数为 120，依次设置应用上限 9、局部上限 5、显式上限 0，再逐层撤销。[回归测试](../scripts/mio-tests/badge.mjs)覆盖 `99+ → 9+ → 5+ → 0+ → 5+ → 9+ → 99+`。
4. 做精简复查时，同页卸载再挂载，检查页面隐藏和显示回调仍各一份。再验证后台挂载不入场、返回不补播，正常改值时数字照常滚动。见[徽标回归用例](../scripts/mio-tests/badge.mjs)和[画面验证](#badge-徽标)。

## 逐组件验收表

[15 批](./todo.md#开发顺序与工期)保留原有 60 个源码组件的编号。原第 05 项 SpaceItem 已并入 Space。其余 59 项和 SwiperLayer、FloatingPanel、Collapse 全部纳入[首发](./todo.md#mio-ui-首发范围)。第 9 批的 [PopoverTrigger](#popovertrigger-长按触发器) 提前与 Popover 联测。批内按表中顺序逐个处理。先检查基础能力，再检查组合组件。旧过渡组件随首发保留，调用方迁移后复测兼容性。最后单独做[全库组合回归](#全库组合回归)。

名称省略 `mio-`，点击可读源码。

中间三列是**待核对的场景**，候选能力和字段经核对后再决定是否开放。处理时将提示改成结论或证据链接。最右列链接到对应平台记录，状态可填「待核对」「进行中」「待验证」「受阻」「已验收」。缺设备时标明待补的平台，保持「待验证」，可继续下一项。三项都有结论、已做精简复查且五端适用场景通过后才标「已验收」。P4、P5 等已有成果按原范围复用，只补测本轮受影响和缺失的场景。

### 第一批 配置与基础布局

01 ConfigProvider 已完成[配置读取优化](./mio-config-provider.md#配置读取优化)，用法见[组件 README](../components/mio-config-provider/README.md)。02 Icon 与 [Motion 专项](./mio-motion.md#性能与功耗专项) 同步收尾。03 Divider 已复用 Text，04 Space 已完成[嵌套配置联测](#space-间距布局)。

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 01 [`config-provider`](../components/mio-config-provider/mio-config-provider.uvue) | 跳过异常节点，纯插槽保留原布局 | 无可见外壳，无需动画 | [共享字段计算、组合字段继承](./mio-config-provider.md#配置读取优化)，已复测卸载、撤销与跨页隔离 | [待验证](#配置入口)（真机回归） · 2026-12-22 |
| 02 [`icon`](../components/mio-icon/mio-icon.uvue) | 光学对齐、角度与镜像 | Mio Motion 连续旋转，离屏暂停，Tree 独立控制展开 | 对齐开关、动效偏好和刷新率 | [待验证](#icon-初评)（真机与组合场景） · Codex-Icon · 2026-12-21 |
| 03 [`divider`](../components/mio-divider/mio-divider.uvue) | [两侧留线、居中换行、省略和滚动](#divider-分割线) | 线段静态绘制，滚动由 Text 驱动 | `type`、`hairline` | [待验证](#内容与布局) · Codex-Divider · 2026-12-22 |
| 04 [`space`](../components/mio-space/mio-space.uvue) | [双轴间距、按内容定宽、分布对齐](#space-间距布局) | 静态 Flex 布局 | `space.gap` 整体继承 | [待验证](#内容与布局) · Codex-Space · 2026-12-22 |

**批末联测**　嵌套 Provider、配置探针、Space 和兄弟组件在 [Web、iOS 与微信模拟器](#space-间距布局)通过切换和撤销。Android 与鸿蒙待运行，App 与微信仍需真机回归。

### Icon 初评

2026-12-21，Codex-Icon。全部 35 个内置字形按面积重心[自动生成偏移](../skills/create-icon/SKILL.md)，28 个有非零位移，7 个保持原位。新增字形自动纳入。默认开启，实例、局部和应用可逐层关闭或撤销，见[配置用法](./mio-ui.md#应用与局部配置)。[示例](../pages/component/icon.uvue)和[对照页](./icon-design/optical-preview.html)保留原始与自动修正两档。

- Icon 支持 [rotate、flip、spin](../components/mio-icon/README.md)。连续旋转由独立容器上的 Mio Motion 驱动，静态角度和镜像保留在字形层。Button 的左留白读取同一字典的 X 值。Tree 将展开旋转移至内层容器，保留外层点击范围。`rootStyle.transform` 与字形位移合并，样式类动画仍由调用方分层。
- [字形测试](../scripts/mio-tests/native-icons.mjs)覆盖 35 个字形的六档字号、CSS 百分比回退、混合字号样式、根样式变换、缺字提示、逐层撤销和示例筛选。自定义库按名称订阅，注册 50 个其他字库不会触发已有图标重新解析。HBuilderV 内置 TypeScript 语言服务对 IconProps.name 返回 35 个名称，未验证编辑器模板弹窗。
- [旋转测试](../scripts/mio-tests/icon-spin.mjs)用可控时钟覆盖跨圈、换图、暂停恢复、关闭和卸载，模拟 App 布局读数和微信相交回调。图标生成校验、增量导出、配置类型检查、全库 1315 项测试和两种发布包检查通过。
- HBuilderV 5.38 独立工程带 Icon 示例通过 Web、微信小程序、iOS、Android、鸿蒙编译。Chrome 159 实测匀速旋转从 121 个关键帧降至 5 个，滚出视口暂停，切后台或打开减少动态效果后无动画。离页开关、返回、连续开关 30 次均恢复正常。375 × 640 视口中，横向放置 100 个旋转图标并在下方另放 1 个，17 个靠近视口的实例播放，101 个共用 1 个系统偏好监听。详见 [Web 复测](../skills/cross-platform-pitfalls/references/web.md#离开页面后切换旋转返回时图标停住)。
- [待真机和组合回归](#内容与布局)。核对图文按钮、列表箭头、Tree 展开、明暗背景、CSS 字号回退和纵向偏移裁切。App [合并位置检查](./mio-motion.md#性能与功耗专项)，近处间隔约 250ms，稳定远离视口时约 500ms。需在长列表中核对快速滚回时的续播延迟，对照静态、播放、离屏和切后台时的功耗及温升。

### Divider 分割线

2026-12-22，Codex-Divider。[文字和默认插槽](./mio-ui.md#分割线)共用两侧线段，每端至少占 10%，中间内容可收缩。保留半透明主题线色和原有字号、行高。纯线与竖线不挂载 Text。[配置](./mio-config-provider.md#逐组件进度)只接入线型和细线开关，卡片、列表、树、滑动操作、菜单、日历与日期时间选择器保留原有内部结构线。

- [回归用例](../scripts/mio-tests/divider.mjs)覆盖空白、方向、文字、插槽、线色、显式 `false` 和逐层撤销。配置类型、全库 1423 项测试及两种包的依赖检查通过。HBuilderV 5.38 Alpha 编译[示例](../pages/component/divider.uvue)和独立安装的完整包，五端均通过。微信产物中 57 个公开标签指向同名入口，只有插槽分支登记默认插槽。
- Edge 159 实测 120 至 768px 七种容器宽度，换行、省略、滚动时两侧线段中点相对文字块中点偏移均为 0。明暗切换、样式撤销、局部配置和应用平台覆盖通过。200 条纯线空闲时未观察到动画、量测或 DOM 更新。滚动离屏和切后台暂停，返回时仅一条轨道播放，关闭动效时静态省略。
- iPhone 17 Pro 模拟器，iOS 27.2，Vapor 字节码。明暗两种主题下核对多行、单行省略、左右定位、竖线、插槽、连续字符、局部点线和实例覆盖。间隔两秒的截图中，滚动文案位移，局部 `text.motion: 'essential'` 保持省略。微信开发者工具要求重新登录，未完成运行验证。待 App 与微信真机检查动态布局、滚动恢复、玻璃背景与功耗。

### Space 间距布局

2026-12-29，HBuilderV 5.41。Space 在一个 Flex 容器上设置行列间距，直接排列插槽子项。原第 05 项已移除。[用法和迁移](../components/mio-space/README.md)涵盖条件渲染、换行、按比例分宽和配置继承。TagGroup 直接渲染 Tag。按钮、标签在混合尺寸下跟随父级对齐。模拟器、开发者工具及浏览器的实际读数见[跨端记录](../skills/cross-platform-pitfalls/references/shared.md#space-的换行与内容尺寸)。

#### 早期间距实现验证

2026-12-22，Codex-Space。[间距布局](./mio-ui.md#间距布局)保留默认横排、起始对齐和 8px 间距。新增数值、水平与垂直间距对、`inline`、`around`、`evenly` 及子项 `flex`。因 [iOS 模拟器的 Flex gap 未生效](../skills/cross-platform-pitfalls/references/ios.md#flex-容器的-gap-未生效)，继续用 SpaceItem。改由左、上两侧补偿，避免布局层向右、向下多占滚动空间。[TagGroup](#taggroup-标签组) 默认间距为 8px，可由 Space 配置覆盖。

- [回归测试](../scripts/mio-tests/space.mjs)覆盖预设、双轴、增删重排、方向、显式零值、嵌套、样式撤销与复用。全库 1430 项、配置类型及两种包的依赖检查通过。HBuilderV 5.38 Alpha 编译[示例](../pages/component/space.uvue)及独立安装的完整包，五端通过。微信产物核对 57 个组件入口。
- Edge 159、iPhone 17e 模拟器 iOS 27.2 Vapor 字节码、微信开发者工具基础库 3.18.1 对照。两项各宽 50px、间距 12px，容器宽 112px 同行，111px 换行。普通横排宽 220px、间距 10px，等分各 105px，权重 1 和 2 分得 70px 和 140px。竖排内容高 18px 和 26px，间距 5px，总高 49px。见[跨端边界](../skills/cross-platform-pitfalls/references/shared.md#space-的换行与内容尺寸)。
- 三端独立安装后核对八个阶段。显式 0 → 内层 `[11, 5]` → 原地改为 `[0, 6]` → 外层 `lg` → 应用平台值 → 内置 `sm` → 新应用值 9 → 恢复两层配置。平台值分别为 Web `[14, 8]`、iOS `[12, 6]`、微信 `[13, 7]`。兄弟组与嵌套组各自保持预期值。Web 用元素坐标、iOS 用截图、微信用节点坐标核对。
- Web 在 375px 视口的滚动宽度从 379px 恢复至 375px。220px 容器中开启换行后，长文从约 328px 收至 220px。320px 深色预览复测增减至空、恢复、组合外壳样式与撤销。组宽缩至 60% 且单行居中或靠右时，预览内容仍能从首项滚动到末项。两组各 200 项，改一项样式只更新该项，改局部间距仅该组更新，显式 0 后修改配置无子项样式更新。空闲、离屏、卸载与重挂期间未观察到 Space 子树动画或额外布局读取。静态组件没有定时器、观察器或 Motion 播放器。
- 待 Android、鸿蒙运行及 App、微信真机检查长文、窄屏滚动、玻璃按压边界、动态增删、功耗与温升。

### 第二批 标记与文本

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 06 [`badge`](../components/mio-badge/mio-badge.uvue) | 文字、圆点、零值、描边和四角偏移 | 首次与再次出现、清零、轮廓过渡、CountTo 滚动 | `motion`、`frameRate`、`max`、`showZero`、`bordered` | [待验证](#badge-徽标) · Codex-Badge · 2026-12-24 |
| 07 [`tag`](../components/mio-tag/mio-tag.uvue) | 禁用、只读、change、换行、插槽与对勾 | 两处按压、选择反向与显隐中断 | 尺寸、圆角、变体、颜色、光学对齐与动效 | [待验证](#tag-标签) · Codex-Tag · 2026-12-24 |
| 08 [`tag-group`](../components/mio-tag-group/mio-tag-group.uvue) | 组与单项禁用和只读、跨页数量限制、改选通知 | 按压与改选均由 Tag 处理 | 复用 Tag 与 Space，逐级覆盖和撤销 | [待验证](#taggroup-标签组) · Codex-TagGroup · 2026-12-24 |
| 09 [`text`](../components/mio-text/mio-text.uvue) | [手机排版、语义色、收展、复制与动效](#text-分阶段打磨) | 行内收展只改变高度，保留跑马灯和独立扫光 | `motion`、`frameRate` | [待验证](#内容与布局) · Codex-Text · 2026-12-23 |

**批末联测**　对照独立 Tag 和 TagGroup 生成的标签，核对长文本换行、关闭、改选次数和组配置撤销。用现有头像检查 Badge 定位，头像改动后在第 5、7 批复测。

### Badge 徽标

2026-12-24，完成[组件](../components/mio-badge/mio-badge.uvue)、[示例](../pages/component/badge.uvue)和[配置接入](./mio-config-provider.md#逐组件进度)。[公开用法](./mio-ui.md#徽标)区分数字、原文、圆点和插槽。描边默认关闭。右上角定位保持原有的 4px 外伸，四角都按屏幕坐标偏移。

- **动效**　有内容时首次挂载和重新出现均缩放 `0.4 → 1.06 → 1`，清零缩小淡出。只变换角标，首个数字直接到位。后续数位由 CountTo 滚动。显隐提交 Motion 节点时间线，圆点和加号的宽度与透明度由 Motion 数值轨道驱动。离屏、后台及减少动态效果时直接落位。
- **复查**　修复了圆点切换途中清零时的宽度跳变、不可写节点的异常和 iOS 独立徽标描边裁切。数字连续更新时复用配置对象。[16 项测试](../scripts/mio-tests/badge.mjs)覆盖显式 0 和 false、局部撤销、动态插槽、快速反向、隐藏、卸载及三端原生桥接。全量 1481 项通过，配置类型、组件核心严格类型及两包依赖检查通过。
- **Web**　Chrome 320px 深色与 400px 浅色实测四角偏移、独立与锚定、两种根样式、长按、减少动效和插槽。右上角 `9 → 10` 宽度 18 → 23px，`99 → 99+` 宽度 23 → 31px，右沿固定。同屏 60 个徽标，连续 30 次改值只更新目标节点。封顶后再更新 120 次，徽标没有新增动画帧或 DOM 变化。静止与卸载后无徽标动画或视口观察器。
- **跨端**　HBuilderV 5.38.2026112503-alpha，源码示例和独立安装发布包均通过 Web、微信小程序、三个 App 端 Vapor 字节码编译。iPhone 17 Pro / iOS 27.2 模拟器用原生 Motion 插件录屏核对首次出现、滚动、清零反向、描边、头像、圆点与封顶。独立与锚定的外层均保留溢出空间，参见[祖先裁切](../skills/cross-platform-pitfalls/references/ios.md#徽标紧贴行边缘时顶部和右侧被切平)与[条件插入](../skills/cross-platform-pitfalls/references/ios.md#在已有兄弟节点之前插入的内容占位但不可见)。待补微信运行时、各端真机触控、刷新率、发热与功耗。

### Tag 标签

2026-12-24，Codex-Tag。完成[独立标签](../components/mio-tag/mio-tag.uvue)、[示例](../pages/component/tag.uvue)、[用法](./mio-ui.md#标签)与[配置接入](./mio-config-provider.md#逐组件进度)。[Radio 自定义选项](../pages/component/radio.uvue)直接传递禁用状态。TagGroup 跟随中档名称改为 `medium`，组级能力留到 08。

- **交互**　普通标签保留点击冒泡。可选主体发出更新请求和一次 `change`，只按父级回写改变选中外观。关闭区立即发出 `close`，受控 `show` 支持退场中重开。禁用和只读同时拦截两处操作。默认单行省略，`wrap` 换行。默认插槽留出一行高度，`show-check` 固定占位。
- **动效**　[Motion 数值轨道](../components/mio-tag/core/motion.ts)按需启动。主体和关闭按钮分别缩至 0.96 和 0.82，按下 80ms、松开 160ms、滚动取消 100ms。单色、描边与对勾共用 180ms 选择进度，实底渐变整体切换。入场 220ms，退场 150ms。交互玻璃保留原生按压。必要动效或系统减少动态效果下直接落位。
- **测试**　[Tag 专项用例](../scripts/mio-tests/tag.mjs)覆盖受控回写、多点取消、切后台、中途禁用、卸载、玻璃、渐变层移除与单色恢复、动态插槽、组内兼容与嵌套配置撤销。测试时钟下 60 个标签首次显示没有播放，改选一项只启动一条轨道。07 完成时全库 1,499 项、配置类型、Tag 核心严格类型和两包依赖检查通过。
- **实底选字**　[配色测试](../scripts/mio-tests/design.mjs)核对 256 级灰、正反向渐变及选择动画中间帧。Web 和 iOS 模拟器同屏对照按钮与标签，成功绿、警告橙及「边界 C」渐变均用白字，浅色主题下的淡蓝紫渐变与浅黄实底用黑字。
- **渐变切换**　[标签示例](../pages/component/tag.uvue)选择渐变时切到普通实底，切回淡底、描边或玻璃时恢复上次单色。iOS 模拟器和 Web 复测渐变与单色连续切换、取消和重新选中，参见[旧背景残留](../skills/cross-platform-pitfalls/references/ios.md#渐变切回单色后仍显示旧背景)。
- **长文本**　修复[竖排长标签超宽](../skills/cross-platform-pitfalls/references/ios.md#竖排中的长标签把关闭按钮挤出容器)。iPhone 17 Pro 模拟器中，带图标的单行和折行标签均收在卡片的 346px 内容区内，右侧保留 28px 关闭区。Web 在 320、375、402、600px 下逐个点按关闭再恢复，宽度与行数均恢复。
- **运行**　HBuilderV 5.38 Alpha 编译 Tag、Radio 示例及独立安装的完整包，五端通过。Edge 159 在 375px 浅色和 320px 深色下检查触摸、鼠标、禁用、只读、关闭、样式撤销、插槽和减少动态效果。预览标签改选前后均宽 117px，关闭触区 28 × 28px。319px 容器中，长文省略与换行分别高 30px 和 50px。iPhone 17e 模拟器 iOS 27.2，Vapor 字节码，独立包核对明暗主题、长中文、连续字符、玻璃、配置撤销及退场 70ms 后重开。微信产物核对组件入口、默认插槽与关闭事件登记。
- **待验证**　Android、鸿蒙、微信运行和 App、微信真机。重点检查滚动取消、相邻触区、原生玻璃回弹、列表连续操作下的耗电与温升。

### TagGroup 标签组

2026-12-24，Codex-TagGroup。[标签组](../components/mio-tag-group/mio-tag-group.uvue) 使用 Space 自动换行，间距沿用 `space.gap`，单项继续由 Tag 处理外观、按压、勾选和玻璃。外观按单项、组、局部和应用逐级回退，无独立配置键。参见[接入说明](./mio-ui.md#标签组)和[跨页多选示例](../pages/component/tag.uvue)。

- **选择**　[选择逻辑](../components/mio-tag-group/core/selection.ts)保留首个同值选项，按全量去重后的已选值判断多选上下限。组与单项锁定叠加。连续操作接续同轮请求，显示等待父级回写。每次有效操作依次通知 `update:modelValue`、`change` 各一次。
- **验证**　[专项测试](../scripts/mio-tests/tag-group.mjs)覆盖同值、取消、跨页、动态选项、连续点按、边界、配置撤销、玻璃及 iOS 恢复外观。HBuilderV 5.38 Alpha 编译 Tag、Radio、Button、Segmented、Space 和 Loading 示例及独立安装完整包的测试页，两套工程均通过五端编译。
- **运行**　Edge 159 在 375px 浅色、320px 深色下检查跨页点按、长选项、禁用、只读和重置。4 次有效改选收到 4 次通知。iPhone 17 Pro / iOS 27.2 模拟器通过定时回写检查选中上限、长文、玻璃和配置撤销，修复[恢复圆角时的旧底色](../skills/cross-platform-pitfalls/references/ios.md#切回圆角或禁用样式时出现旧底色)。
- **待验证**　Android、鸿蒙和微信运行，App 与微信真机的连续触摸、滚动取消和玻璃回弹。

### Tag 与 TagGroup 联合复查

2026-12-24。[Tag 20 项](../scripts/mio-tests/tag.mjs)和 [TagGroup 9 项](../scripts/mio-tests/tag-group.mjs)覆盖本轮回归。未调整公开配置、字号、行高或实底取字规则。

- **交互**　[按压处理](../components/mio-tag/core/press.ts)集中管理主体与关闭区。按下时被锁定、按住时被锁定、失焦或取消后，旧点击不再触发选择和关闭。空文本和短插槽保留一行，Web 三档空文本的可选主体均为 28 × 28px。共享按压工具在松手时复核最后坐标。
- **更新范围**　选项只随列表变化重建，逐项读取选中状态。Vue 测试宿主挂载 250 项，连续单选切换 50 次，SpaceItem 更新从 12,500 次降至 100 次。达到多选上限仍联动禁用未选项。Edge 159 发行构建关闭动效，同样输入每次等待 Vue 更新，四轮分别从 58、52、53、50ms 降至 9、7、7、8ms，不包含绘制时间。
- **空闲负载**　Web 在按住时跳转、隐藏时改值及重新挂载、返回、连续显隐 100 次和开启减少动态效果后，共享帧时钟在稳定状态下均无订阅、无待执行帧。反复卸载九轮后保留一对页面显隐回调。未测设备耗电与温升。
- **平台**　iPhone 17 Pro / iOS 27.2 模拟器对照复用节点和新建节点，覆盖倒序、头插、数字与字符串同名、切换外部类名、撤销外部样式、玻璃及渐变切回普通标签。详见下方[复测记录](#缺陷记录与复测)。Android、鸿蒙和微信仅编译，真机待测。

### Text 分阶段打磨

为让 Divider 复用长文本处理，提前打磨 Text，原批次编号保留。

1. **静态排版已完成开发**（2026-12-22）。[入口](../components/mio-text/mio-text.uvue)只在滚动模式挂载[跑马灯](../components/mio-text/parts/marquee.uvue)。默认换行和普通尾部省略只渲染窗口与文字。仅 Web 多行尾部省略且居中或右对齐时，[监听窗口宽度](../components/mio-text/core/clamp.ts)以防省略号被裁切。保留七档字号与行高，支持[单行和多行尾部省略、下划线、删除线](./mio-ui.md#文本展示)。
2. **内容交互已完成开发**（2026-12-22）。[真实排版量测](../components/mio-text/core/measure.ts)与[按字素截断](../components/mio-text/core/truncate.ts)用于首部、中间省略和[行内展开](../components/mio-text/parts/expandable.uvue)。2026-12-27 将行内收展迁至 [`mio-collapse`](#collapse-折叠容器)。Text 传入省略与全文两种实测高度，收起到位后切换到省略文和操作。选择文字和[复制原文](../components/mio-text/parts/copy.uvue)可独立开启。见[用法与事件](./mio-ui.md#行内展开与复制)。
3. **跑马灯与整段扫光已完成开发**（2026-12-22）。[跑马灯](../components/mio-text/parts/marquee.uvue)各端只保留原文和一份滚动副本。用 Motion 匀速移动一段文字加间距。[扫光](../components/mio-text/parts/shimmer.uvue)按整段字形裁切渐变。两者共用[单行量测](../components/mio-text/core/line.ts)和[播放控制](../components/mio-text/core/loop.ts)，离屏与后台暂停，主动关闭时复位。支持[应用与局部动效偏好](./mio-ui.md#应用与局部配置)。逐字与逐词动效暂缓，融合留在 Motion。
4. **文案切换动效已移除**（2026-12-31）。更新 `text` 直接显示最新值。旧用法的迁移见[文本展示](./mio-ui.md#文本展示)。
5. **手机排版预设已完成开发**（2026-12-23）。[同一入口](./mio-ui.md#手机排版预设)增加 `variant`、`italic`、`mark` 和 `code`。[排版解析](../components/mio-text/core/typography.ts)复用七档字号行高、现有加粗和线条装饰。九种文字语义色与两种半透明底色统一由 [color.ts](../utils/mio/components/color.ts) 输出。控件不增加公共配置。

**精简前的验证记录**（2026-12-22 至 12-27）。首轮 Text 共 50 项通过。全库 1,418 项、配置类型和两包依赖检查通过。HBuilderV 5.38 独立工程使用[实际示例](../pages/component/text.uvue)完成五端发行编译。另用最小工程核对了三个 App 端的[开发编译属性警告](../skills/cross-platform-pitfalls/references/shared.md#app-开发编译提示-view-不支持网页属性)。Edge 159 在 320px、375px 视口和明暗主题下验证了以下场景。

- 第一阶段的中文换行、单行和两行省略高度依次为 60、20、40px。收窄到 60% 后连续英文数字可完整换行，切换滚动、停止、重启和恢复换行通过。另见 [Web 居中省略号复测](../skills/cross-platform-pitfalls/references/web.md#多行居中时省略号被裁切)。
- 第二阶段的三行收起高度为 60px，自定义文案时展开到 140px 和 120px。容器收窄到 72% 再恢复、短文隐藏操作、外部控制、动画折返、减少动态效果和三种省略位置通过。[鼠标拖选](../skills/cross-platform-pitfalls/references/web.md#开启文字选择后仍无法拖选)可选到可见文字，用剪贴板替身核对写入的是完整文件名。
- 第三阶段两种循环均走 Web Animations。默认速度下跑马灯 500ms 移动约 15px，改底色或收窄后仍超宽时沿用原动画。隐藏再等宽显示、离屏、切换标签页、系统减少动态效果与局部配置撤销通过。扫光限于字形，深色切换后重新取色，长文恢复换行。禁用 `Element.animate` 后两种动效均能走通用时钟并复位。
- 第四阶段覆盖直接替换、淡入淡出、渐显、叠加扫光和换行。中途收到新文案时，旧文的遮罩与光带保留在打断位置再淡出。连续更新停在第 12 个文件。切换减少动态效果、离屏恢复、清空后关闭动效再写入、禁用 `Element.animate` 后打断均通过。

**收尾复测**（2026-12-22，Edge 159 独立测试页）。在 256px 窗口中将 45,000 字正文收起到三行，[尾部截断](../components/mio-text/core/truncate.ts)的候选和全文量测合计从 18 次降到 9 次。父级缩放到 60% 后，展开首帧仍为 60px 布局高度。149px 到 157.9px 以 0.1px 递增时，10 字短文的展开入口与实际换行一致。

多实例同时改底色 24 次、切换装饰 12 次，均未重建量测节点或重启动画。切换播放开关 40 次、卸载重挂 15 轮后，每个可见且生效的实例各有一条动画。最终卸载后剩余动画为零。同色扫光在更换主题产生色差后恢复。以上为布局和任务计数，未测设备温度或功耗。

200 个普通实例各渲染一个文字节点，默认换行与单行尾省略各占一半。没有触发文字量宽、动画创建、尺寸观察或视口观察。改动其中一条时只更新一个正文节点。两个屏外换文实例各写入 10 次，提前监听可见性后，读取宽度从 20 次降到 0 次，创建动画从 40 次降到 0 次。另以约 25ms 间隔更新 35 次，进入高频模式后采样的最后 29 次没有读取宽度或创建动画。

**第五阶段收尾复测**（2026-12-23）。Text 57 项、[设计回归](../scripts/mio-tests/design.mjs) 10 项通过，均包含在全库 1,439 项中。主题生成与同步检查、两包依赖检查、整包构建以及 Motion 的 5 项浏览器回归通过。HBuilderV 5.38 在宿主和安装发布包的独立工程中分别完成五端发行编译，三个 App 端为 Vapor 字节码。微信另通过开发者工具的 WXML、WXS 和 WXSS 编译。

- **可读性与行为**　预设集中解析，文案更新沿用同一份排版结果。显式 `size`、`strong` 和 `color` 独立覆盖与撤销。Edge 159 的 320px 视口下，「周末自然观察活动指南」在 288px 内容区保持一行、高 33px。核对了 375px 和 390px 视口、明暗切换、九种语义色、标记与代码优先级、框宽和底色开关、拖选、末行操作与事件顺序。复制用替身核对写入原文和换行。
- **性能与包体**　独立 Web 页各挂载 200 个普通实例和 200 个混合样式实例，换行和单行尾省略各半。两组均未读取文字尺寸、创建动画或注册尺寸和视口观察器。普通组 200 个文字节点，混合组中 67 个标记各多一个行内节点。修改一条只更新一处，连续更新 120 次不触发量测。45,000 字正文收起到三行高 60px，换色和撤销标记不重新量测。沿用改动前的示例和编译选项，Web 产物增加 6,236 字节，逐文件 gzip 后合计约增加 1.2 KB。微信编译目录增加 6,000 字节。
- **持续任务**　Edge 159 同屏运行跑马灯、整段扫光和换文扫光，另放一个屏外换文实例。模拟文档隐藏后运行中的动画归零，多次恢复后仍为三条。停用、卸载后均无残留动画、尺寸或视口观察器。35 次连续换文中，后 29 次没有读取宽度或新建动画。上述数据只反映任务和布局开销，未测设备温度或功耗。
- **跨端问题与复测**　修复 [Web 嵌套文字恢复换行和默认字号](../skills/cross-platform-pitfalls/references/web.md#行内标记破坏单行省略或撑高行距)。iPhone 17 Pro / iOS 27.2 模拟器核对了[代码框和行内标记](../skills/cross-platform-pitfalls/references/ios.md#嵌套文字能标记字形代码底框需要独立排版)、亮暗主题、字重撤销、斜体、换行省略、受控收展、滚动和 Divider 旧用法。

**行内收展迁移复测**（2026-12-27）。仅在正文溢出且需要操作入口时挂载 [Collapse](#collapse-折叠容器)。点击复用两种排版的实测高度，换文或重新排版时直接落位。收展沿用 Collapse 的时长和弹簧参数，保留 Text 的动效偏好。短文、首部或中间省略、极窄时操作比全文更高、外部回写和中途折返见 [Text 测试](../scripts/mio-tests/text.mjs)。

- HBuilderV 5.38 下示例和独立包工程通过五端编译。Edge 159 的 320px 深色和 375px 浅色视口，三行收起均为 60px，展开分别为 140px 和 120px。
- 旧版末行过渡通过 `@resize-frame` 跟随高度，保留截断处之前的文字和标记，距离目标最多半行时切换到省略文案。Edge 逐帧核对正文、标记、行内代码和自定义操作，落位前「…展开」已渐显。iOS 27.2 模拟器验证[行内字色透明度](../skills/cross-platform-pitfalls/references/ios.md#嵌套文字设置透明度后仍然可见)，微信开发者工具基础库 3.18.2 放慢收起后截帧确认末尾渐隐、操作渐显和最终落位。脚本覆盖长文、字素边界、折返、换文与中途关闭动效。
- 独立包中在正文上方保留 24px 标题。Web、iOS 27.2 模拟器和微信开发者工具复测展开、折返、外部收起和仅必要动效，正文为 60 → 140 → 60px，外层为 84 → 164 → 84px。微信点「展开全文」「收起全文」各触发一次 `change`。补充[小数误差和嵌套回归](../scripts/mio-tests/collapse.mjs)，修复 [iOS 尺寸通知滞后导致的重复过渡](../skills/cross-platform-pitfalls/references/ios.md#嵌套展开后外层再次起播)。

**主题切换与混排复测**（2026-12-27）。iPhone 17 / iOS 27.2 模拟器复现并修复[首次收起尾文闪色](../skills/cross-platform-pitfalls/references/ios.md#切换主题后首次收起时尾文闪回旧色)和[混排斜体标记叠色](../skills/cross-platform-pitfalls/references/ios.md#斜体标记在混排交界处出现深色条)。旧版末行渐隐依赖实际截断位置，原文自带省略号时前文也保持稳定。独立包通过五端编译。Edge 159 复测 320px 和 375px 下的明暗切换、折返和减少动效，微信开发者工具 3.18.2 复测行内操作、受控切换和收窄窗口。

**代码装饰线**（2026-12-27）。各端默认使用系统装饰线，仅 [iOS 静态单行代码修正混排线位](../skills/cross-platform-pitfalls/references/ios.md#等宽代码混排时装饰线高低不齐)。自动换行时观察代码框高度，排成多行后恢复系统画线。删除逐行复制正文和裁切逻辑。明暗主题下「周六10:00出发」均连续，并修复了[收起后行内操作残留旧色](../skills/cross-platform-pitfalls/references/ios.md#收起后行内操作残留旧色)。

**精简与复测**（2026-12-31）。删除换文双层、遮罩和专用时间线。收展只使用高度动画，停止订阅逐帧高度和改写末行字色。独立扫光与跑马灯保留。见[排版与交互回归](../scripts/mio-tests/text.mjs)和[动效与页面回归](../scripts/mio-tests/text-motion.mjs)。

- 模拟微信异步布局，首次排版后连续传入 10 次等值窗口样式，跑马灯、扫光和中间省略的额外矩形读取分别从 20、20、10 次降至 0。关闭展开时只修改展开文案也不再量测。窗口改宽保留文字自然宽度，文字或字形改变才重测。
- HBuilderV 5.41 独立包使用[实际示例](../pages/component/text.uvue)通过五端发行编译，三个 App 端使用 Vapor 字节码。微信开发者工具的 WXML、WXS 和 WXSS 编译通过。Chrome 159 下 Web VDOM 与 Vapor 都复测了 375px 浅色和 320px 深色，收展分别为 60 → 120 → 60px 和 60 → 140 → 60px。逐帧检查收起时保留全文，落位时仅切换一次。快速折返、标记正文、自定义操作、扫光和滚动起停、[同页挂卸和后台恢复](../skills/cross-platform-pitfalls/references/web.md#列表卸载后页面显隐回调继续增加)通过。

**下一步**　各端真机重点检查字体替换、玻璃底可读性、末行操作命中、反向收展、长按选择和系统剪贴板。动效还要核对微信衔接、原生字形绘制、鸿蒙绘制宿主、后台恢复和实际功耗。

### 第三批 加载与滚动

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 10 [`loading`](../components/mio-loading/mio-loading.uvue) | 暂停、恢复与多实例 | 内置控件驱动，Web 离屏暂停 | `color` | [待验证](#loading-加载指示器) · Codex-Loading · 2026-12-24 |
| 11 [`empty`](../components/mio-empty/mio-empty.uvue) | 图文层级、四个插槽和图片回退 | 静态展示，按需观察插槽 | `size` | [待验证](#empty-空状态) · Codex-Empty · 2026-12-24 |
| 12 [`load-more`](../components/mio-load-more/mio-load-more.uvue) | 中性提示、窄栏换行与加载中拦截 | 复用 Loading | 无独立配置 | [待验证](#loadmore-加载更多) · Codex-LoadMore · 2026-12-24 |
| 13 [`refresh-scroll`](../components/mio-refresh-scroll/mio-refresh-scroll.uvue) | 取消恢复、换源定位、真实触底与[抽屉示例分组](#各组件的分隔线待办) | 箭头随进度转动，原生回弹 | `showScrollbar`、`haptic`、`motion` | [待验证](#refreshscroll-刷新与滚动) · Codex-RefreshScroll · 2026-12-24 |

**批末联测**　[Loading](#loading-加载指示器)、[Empty](#empty-空状态)、[LoadMore](#loadmore-加载更多) 和 [RefreshScroll](#refreshscroll-刷新与滚动) 已在独立安装包验证空列表下拉、恢复内容、追加、分页失败重试和动画释放。平台范围见[加载与图片](#加载与图片)。

### Loading 加载指示器

2026-12-24，Codex-Loading。[组件](../components/mio-loading/mio-loading.uvue)保留内置加载指示器，旋转交给框架，未增加 Motion 播放器、逐帧脚本和 App 量测轮询。[示例](../pages/component/loading.uvue)支持局部设色和撤销。[加载指示器用法](./mio-ui.md#加载指示器)说明颜色优先级与常驻隐藏的处理。

- **调用方**　Button、Switch、LoadMore 和 RefreshScroll 按加载状态挂载。Tree 随行显隐传入 `paused`，SwipeAction 只播放目标按钮的实例。Web 另处理[离屏后仍推进动画](../skills/cross-platform-pitfalls/references/web.md#内置加载指示器离屏后仍推进动画)，浏览器不接受的新颜色和空白输入回退到默认配色，避免保留旧色。
- **Web**　Edge 159 发行版，1 个和 100 个同时播放的 24px 指示器在 1.1 秒内均合成 66 帧，未观察到 JS 动画帧回调、计时器触发或重复布局。整组离屏、显式暂停、冻结页面或卸载后，合成线程动画推进与绘制均为 0。恢复并切回可见标签页后 100 个继续旋转，再次离屏仍能停播。100 个实例连续开关 100 轮后保持 100 个有效视口订阅，卸载后归零。375px 浅色、320px 深色复测触摸、尺寸、配置撤销、外壳样式组合及返回页面。
- **iOS**　iPhone 17e、iOS 27.2 模拟器，独立包同屏 100 个系统雪花，两轮暂停期间连续截图对比，网格区域像素不变，播放中的对照仍变化。恢复后网格继续旋转。核对局部颜色覆盖与撤销、暂停时换色、尺寸变化、Button 和 LoadMore 状态切换。
- **验证边界**　[5 项专项测试](../scripts/mio-tests/loading.mjs)包含在全库 1,518 项中，配置类型、两包检查和完整包构建通过。HBuilderV 5.38.2026112503-alpha 源码示例、独立安装完整包均通过五端发行编译，App 三端使用 Vapor 字节码。微信另通过 WXML、WXS 和 WXSS 编译。Android、鸿蒙、微信运行和各端真机功耗、温升、后台恢复待测。

### Empty 空状态

2026-12-24，Codex-Empty。[组件](../components/mio-empty/mio-empty.uvue)默认显示收件盒与一句常规字重的提示。增加 `description` 后强调主句，字号和行高沿用现有档位。图形、主句、说明和操作可分别替换，隐藏内容收回相邻间距。图形和操作仍由调用方提供。[示例页](../pages/component/empty.uvue)可切换三张扁平插画，图片留在示例分包。[用法与插槽](./mio-ui.md#空状态)包含局部尺寸和微信条件插槽的注意事项。

- **图片与尺寸**　与 Avatar 共用[图片请求管理](../shared/mio/image-request.ts)。换源、同地址重试及卸载后丢弃旧回调，加载失败且可回退图标时保留图形区高度。实例尺寸优先，随后按作用域读取 `empty.size` 或公共 `size`。旧值 `default` 与 `large` 使用中档布局。
- **静态开销**　组件不启动播放器、定时器或轮询。Edge 159 下同时挂载 100 个默认实例，尺寸观察和主动读取布局均为 0。每个实例挂载四个插槽时，四个区域共用一个尺寸观察器。连续显隐 100 轮仍为 100 个，卸载后为 0。默认与四插槽两组各静置 1.05 秒，均未记录新增布局或脚本运行时间。微信分支在组件更新后核对自定义区域高度。
- **运行**　Web 在 375px 浅色和 320px 深色下检查图文层级、三张插画、窄栏换行、重试、通知筛选、清空搜索、尺寸及样式撤销。独立安装包复测动态插槽、图片失败与换源、Avatar 加载及失败事件。144px 宽的容器中，两个按钮通过 Space 换行后仍居中，行距为 8px。iPhone 17e / iOS 27.2 模拟器检查明暗主题、图文间距、局部尺寸撤销、图片回退和恢复、条件插槽及双按钮组合。
- **验证边界**　[11 项专项测试](../scripts/mio-tests/empty.mjs)随全量 `npm run mio:test` 通过 1,524 项。配置类型、`npm run mio:check` 和完整包构建通过。HBuilderV 5.38.2026112503-alpha 以源码示例和独立安装完整包分别通过五端发行编译，App 三端使用 Vapor 字节码。微信另通过 WXML、WXS 和 WXSS 编译。Android、鸿蒙、微信运行及各端真机功耗、温升待测。

### LoadMore 加载更多

2026-12-24，Codex-LoadMore。[组件](../components/mio-load-more/mio-load-more.uvue)保留中性色和既有字号、行高。加载和重试入口只在按下时压淡。滑动、取消、文案清空或切换状态时清除按压反馈。[示例](../pages/component/load-more.uvue)提供四态与窄栏、长文案和空文案的组合，见[用法与插槽](./mio-ui.md#加载更多)。

- **请求与开销**　加载中和已完成时忽略加载及重试回调，包括已传给插槽的回调。保留受控状态，未增加连点限制。沿用 [RefreshScroll 的分页逻辑](../shared/mio/refresh-request.ts)。默认指示器仅在加载时挂载，旋转和颜色由 Loading 管理。页脚无定时器、逐帧任务和布局量测。
- **运行**　Edge 159 在 375px 浅色和 320px 深色下检查按下、滑动取消、状态切换、插槽和样式恢复。默认单行高 49px，150px 窄栏中的长文案可居中换行，加载图标完整可见。空白操作行从 32px 收至 0，单独显示指示器时水平居中。iPhone 17e / iOS 27.2 模拟器检查四态切换、插槽、图标居中和中英文换行。
- **验证边界**　[4 项专项测试](../scripts/mio-tests/load-more.mjs)随全量 `npm run mio:test` 通过 1,528 项，严格类型检查、`npm run mio:check` 和完整包构建通过。HBuilderV 5.38.2026112503-alpha 源码示例和独立安装包均通过五端发行编译，App 三端使用 Vapor 字节码。微信另通过 WXML、WXS 和 WXSS 编译。Android、鸿蒙、微信运行及真机功耗待测。

### RefreshScroll 刷新与滚动

2026-12-24，Codex-RefreshScroll。[局部示例](../pages/component/refresh-scroll-local.uvue)可以切换数据源、精简配置和失败场景。保留[六个插槽](./mio-ui.md#下拉刷新与分页)、中性色和 13/17px 排版。

- **刷新与分页**　提示、箭头和插槽共用当前进度，修改阈值立即生效。Web 校正首次移动的位移差，处理[触摸取消与回位](../skills/cross-platform-pitfalls/references/web.md#下拉刷新提前提示取消后下次点击误刷新)。切换数据源后，当前手指继续拖动也不会刷新新列表。失败后手动重试，加载中不重复请求。
- **定位与配置**　换源默认回顶，保留外部数值和锚点。按新位置判断底边，追加和重试保留阅读位置。默认显示滚动条，首次过线轻震，精简模式仅切换箭头方向。应用、局部、实例及逐层撤销见[配置回归](../scripts/mio-tests/refresh-request.mjs)和[滚动回归](../scripts/mio-tests/refresh-scroll.mjs)。
- **开销**　滚动和回弹由内置控件驱动，箭头直接读进度，加载时挂载 Loading。Edge 159 的 90 次滚动事件中，重新布局和列表内读取矩形均为 0 次。滚动前后各静置 1.2 秒，未测到持续脚本执行。反复挂载、卸载八轮后无残留加载动画，取消和卸载均释放临时触摸监听。真机功耗未测。
- **验证**　`npm run mio:test` 1,538 项、配置类型检查、`npm run mio:check`、完整包及独立 Motion 构建通过。HBuilderV 5.38.2026112503-alpha 源码示例和空白工程安装包均通过五端编译，微信另过 WXML 和 WXSS。Web 触摸仿真覆盖明暗、窄屏、整页与局部、抽屉、动态阈值、换源、末页和失败恢复。iOS 27.2 模拟器 XCTest 验证刷新、换源、分页失败后重试、抽屉内刷新、空态恢复和自定义提示。Android、鸿蒙、微信运行及真机触感和手势待补。

### 第四批 数字与进度

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 14 [`count-to`](../components/mio-count-to/mio-count-to.uvue) | [精度与事件](../scripts/mio-tests/count-to.mjs) | [连续改值、跨位与前后缀](#通知计数动效) | [方向、格式与动效偏好](./mio-config-provider.md#逐组件进度) | [待验证 · Codex-CountTo · 2026-12-23](#数值与互动) |
| 15 [`count-down`](../components/mio-count-down/mio-count-down.uvue) | [后台恢复、换目标与到期次数](../scripts/mio-tests/count-down.mjs) | 整数滚动复用 CountTo，计时单独调度 | [等宽数字与动效降级](./mio-count-down.md#默认数字的配置) | [待验证 · Codex-CountDown · 2026-12-24](#countdown-倒计时) |
| 16 [`progress`](../components/mio-progress/mio-progress.uvue) | [范围、阶段与读数插槽](./mio-ui.md#进度条) | [连续上报](../scripts/mio-tests/progress-frequency.mjs)、按压折返与分层云雾 | [形态、读数、颜色与动效](./mio-config-provider.md#逐组件进度) | [待验证 · Codex-Progress · 2026-12-25](#progress-进度条) |
| 17 [`progress-circle`](../components/mio-progress-circle/mio-progress-circle.uvue) | [范围、环心、换图与重试](./mio-ui.md#环形进度条) | [动效降级、离屏与退场中断](../scripts/mio-tests/progress-circle-lifecycle.mjs) | [形态、读数、单色与动效](../scripts/mio-tests/progress-circle-config.mjs) | [待验证 · Codex-ProgressCircle · 2026-12-26](#progresscircle-环形进度条) |

**批末联测**　在数字和进度动画中连续改值、置零、切后台再恢复，核对读数、末帧和结束事件。

### 通知计数动效

2026-12-23，14 CountTo 提前完成开发，保留原编号，第四批复用[运行记录](#数值与互动)。[数字动效示例](../pages/component/count-to.uvue)将同一份未读数交给 Stepper、完整读数与 Badge 的 `value`。Input 通过 `#append` 展示当前字数和固定的 `/100`。

- `count` 和 `roll` 都使用 Mio Motion。时长、位移、虚化、回弹和错峰内置，不提供 `duration`。递增从低位开始，递减从高位开始。只有变化的数字会柔化并沿纵轴轻微过冲，字号保持不变。增减位数时原有数字跟随高位宽度移动。连发时每位只保留一个字，在速度最高时换字，居中时恢复清晰。方向和排版可[逐层覆盖和撤销](./mio-ui.md#应用与局部配置)。
- [Stepper](./mio-stepper.md) 保留每 150 毫秒一档，编辑、折叠与关闭动效直接落位。[倒计时](./mio-count-down.md)固定向下滚动，重置、校准及恢复时直接显示。只有最新目标完成时才触发 CountTo 的 `finish`，后台不补发。
- [徽标](#badge-徽标)直接复用逐位滚动。封顶时只处理加号的进出，同一封顶值保持静止。

### CountDown 倒计时

2026-12-24 至 25 日，Codex-CountDown。[倒计时](./mio-count-down.md)和[按钮冷却](../scripts/mio-tests/button-countdown.mjs)共用计时逻辑。整数段由 CountTo 通过 Motion 向下滚动，小数秒直接换字。默认数字支持 `countDown.motion` 和 `countDown.tabularDigits`，已验证应用、平台、局部、显式 false 及逐层撤销。插槽和按钮保留独立展示设置。

- **事件**　返回页面时先处理同一轮传入的新目标。原目标保留且已到期时，只发一次最终 `change` 和 `finish`。已替换、重置或卸载的旧目标不再通知。异步数据在离页后才挂载第一个倒计时，返回前不会结算。固定截止时间在暂停显示期间仍有效，相对时长冻结精确余量。
- **开销**　默认展示按最小显示单位唤醒，插槽保留总秒数更新，按钮加载时只等待到期。可控时钟下 60 个实例切换页面、格式与目标 20 轮，隐藏和卸载后计时器均为 0。以 16 毫秒间隔生成 10 万份 `HH:mm:ss.SSS` 快照，[复用未变化的数字段与分隔符](../scripts/mio-tests/count-down-format.mjs)后，段对象从 70 万个降到 101,633 个。未测真机功耗和温升。
- **运行**　Edge 159 复测 320px、375px、明暗主题、[五个示例场景](../pages/component/count-down.uvue)、标签页切换和路由返回。倒计时与按钮反复卸载再挂载 10 轮，[每页显隐回调](../skills/cross-platform-pitfalls/references/web.md#列表卸载后页面显隐回调继续增加)始终各一个。iPhone 17e / iOS 27.2 模拟器复测暂停、继续、重置、前后台、订单超时和验证码重发。独立安装包在两端核对切页换目标、[动态插槽和加载结束后的读数](../skills/cross-platform-pitfalls/references/ios.md#运行中切换作用域插槽和按钮加载状态)。
- **验证边界**　41 项专项测试随全库 1,555 项通过。配置类型、`npm run mio:check`、完整包及独立 Motion 构建通过。HBuilderV 5.38.2026112503-alpha 源码示例和空白工程安装包均通过五端编译。微信另过 WXML、WXSS 编译，[条件插槽](../skills/cross-platform-pitfalls/references/weixin.md#条件默认插槽与图片换源)需在槽内切换内容。Android、鸿蒙、微信运行及各端真机待测。

### Progress 进度条

2026-12-25，Codex-Progress。[正式组件](../components/mio-progress/mio-progress.uvue)已接入 [Web 原型](./prototypes/progress.html)定版动效。[示例](../pages/component/progress.uvue)提供六个阶段、模拟上传与配置撤销。[接口与迁移说明](./mio-ui.md#进度条)涵盖范围、对象式格式化与读数插槽。

- **Motion 统一播放**　进度填充使用 [Motion 数值追随](../shared/mio/motion/core/number-follower.ts)，按压展开和读数移动共用[一条数值轨道](../components/mio-progress/core/interaction.ts)。各端用[同一份关键帧](../components/mio-progress/core/trajectory.ts)播放准备雾、脉冲、收尾雾和基础扫光，离屏暂停，回到屏内从原位置继续。
- **展开与读数**　默认尺寸从 4px 展开到 28px。读数从左下方沿弧线移入轨道，起点和落点左侧内距均为 12px。单程 270ms，半程向右偏移 10px，随后减速到位。手指滑出触区或折返时保持展开，页面可以滚动。按下的手指抬起或系统取消触摸时，读数从当前位置沿原弧线返回。保留填充分界反色，移除横拖推字。展开不挤动相邻内容，云雾不中断、不重播。
- **准备中**　淡色轨道上两组主题色云雾交替向右，各自周期 2.4s，错开 1.2s。浅色主题下细条和粗条的雾层不透明度分别为 60% 和 43%。
- **进行中**　可选白雾从填充区最左端经过文字下方，向进度末端加速，尾雾延后 90ms 消散。周期 1.65s，细条和粗条的雾层不透明度分别为 88% 和 65%。
- **收尾与结果**　收尾时填满轨道，已开启的脉冲继续播放，叠加一层独立的白雾，放慢并消散。完成后停止云雾，保留主题色，显示「已完成」。六个阶段默认只显示文字，图标可由调用方通过 [`#value` 插槽](./mio-ui.md#进度条)添加。失败时保留实际进度并切换危险色。暂停时保留传入的进度并停止脉冲。示例的 2s 校验仅用于演示，正式组件由调用方指定阶段。
- **动效降级**　基础档只用一层线性扫光，按压直入，仍跟随连续上报。运行时能检测到系统减少动态效果时直接切换位置，停用循环。App 完整档使用[缓存的索引图](../skills/cross-platform-pitfalls/references/ios.md#径向渐变编译通过但原生背景只有底色)，进度变化只缩放外框。
- **收尾复查**　修复鼠标按住时卸载后重新排帧、窄屏阶段文字截断，以及没有尺寸观察器时首次读宽为零导致原生雾层不可见的问题。示例中从「暂停」切回「进行」会从原进度续传，重复点选当前阶段保留计时。在[可控时钟和模拟布局](../scripts/mio-tests/progress-visibility.mjs)下，同页 60 个实例同时更新由 60 个帧请求降至 1 个。20 轮切换脉冲与页面显隐的布局请求从 3,660 次降至 2,460 次。隐藏及卸载后待执行的帧和计时器均为 0。真机功耗和温升未测。
- **运行验证**　Edge 159 复测 320px 与 375px、明暗主题、触摸与键盘展开、降低动效、离屏恢复、暂停续传、失败重试、收尾叠加、局部配置和外壳样式撤销。iPhone 17e / iOS 27.2 模拟器运行独立工程和安装包示例，另用临时测试页触发按压处理函数，检查六阶段切换、插槽增删、渐变和窄轨。两端均验证默认读数只显示文字，文档示例可在暂停时通过插槽添加图标。模拟器未代替真机触控测试。
- **迁移对照**　Edge 159 在 375px 浅色和 320px 深色下对比迁移前后同一时刻的画面，涵盖粗细两种形态和两档动效。120 组截图逐像素相同。按 60、90、120Hz 模拟连续上报、反向改值、暂停和页面显隐，2,427 次采样的填充、读数与待执行帧数均一致。
- **自动化与构建**　横向进度专项 76 项，连同 Motion 核心、平台及控件动效回归共 143 项通过。另通过 Motion 浏览器 5 项、配置类型、依赖检查与完整包、独立 Motion 构建。HBuilderV 5.38.2026112503-alpha 宿主和安装包独立工程均通过五端编译，App 使用 Vapor 字节码。微信另通过 WXML、WXS 与 WXSS 编译。Android、鸿蒙、微信运行和各端真机待测。

### ProgressCircle 环形进度条

2026-12-25，Codex-ProgressCircle。[环形进度条](./mio-ui.md#环形进度条)移除了组件专用的 Android 绘制层和各端 Canvas。入场、旋转、呼吸和退场由 Mio Motion 播放，平台执行层由 Motion 选择。

- **进度与收尾**　[一条进度轨道](../components/mio-progress-circle/core/sweep.ts)联动裁切角度和圆头。切到收尾时立即用完整圆面或圆环替换裁片。扇形只缩放内圆，圆环只在原轨道上旋转短弧。退场中重试会先还原节点再入场。
- **回归**　[首帧与换向](../scripts/mio-tests/progress-circle-draw.mjs)、[阶段与量测](../scripts/mio-tests/progress-circle-lifecycle.mjs)和[属性与读数](../scripts/mio-tests/progress-circle.mjs)覆盖快速折返、隐藏、重试、动态尺寸和卸载。24 个循环实例在兼容路径共用一次帧请求，隐藏和卸载后归零。
- **中断与换图**　Web 动态插入 160 × 112px 图片时，默认 48px 圆环调整为 56px，退场中移除图片后恢复独立圆环、读数或中心插槽。iOS 模拟器一次单帧截图只显示了部分退场圆环，后续用 768 帧录屏复核两种模式的正常退场、150ms 和 260ms 中断重试，未复现局部残留。六种尺寸从进行中切到收尾的首帧均已闭合。
- **运行**　Edge 159 在 24、33、40、48、63、80px 六种尺寸下连续检查收尾前 10 帧，并用独立工程的[图片上传示例](../pages/component/progress-circle.uvue)验证失败重试、改尺寸、明暗主题和退场。iPhone 18 Pro 模拟器检查收尾闭合、内圆呼吸、短弧旋转与重试。HBuilderV 5.38.2026112503-alpha 宿主和独立安装工程通过五端编译，App 使用 Vapor 字节码。微信另通过 WXML、WXS、WXSS 编译。Android、鸿蒙、微信实际运行及各端真机功耗待复测。

2026-12-26，Codex-ProgressCircle，完成首轮打磨和第四批联测。

- **读数与配置**　与 Progress 共用范围换算。`percent` 和格式化函数前两参保持兼容，`#center` 和格式化第三参可读实际值。[配置回归](../scripts/mio-tests/progress-circle-config.mjs)覆盖应用、平台、局部、实例逐层撤销。环心插槽默认保留圆环，图片遮罩保留白色，浅图上的文字补一层环心底色。独立外壳从 48px 缩到 32px 时外径同步收窄，小环按内径缩短或隐藏默认文案。
- **中断与功耗**　修复停报后离屏完成仍散开、减少动效时内圆停在缩小状态、退场中暂停或失败误播入场。App 停报后释放轮询，完成时单次复测，100ms 未返回则直接撤罩。模拟时钟验证连续 12 轮退场后，帧请求和尺寸订阅每轮都归零。初始已完成的图片即使改外壳也不再量测。
- **回归**　环形进度 37 项、全库 `mio:test` 1587 项、配置类型与 `mio:check` 通过。宿主和独立安装工程均通过五端编译，微信另过 WXML、WXS 和 WXSS。Edge 159 实测三图在窗口下方 12px 时直接撤罩，回到屏内正常退场，六种外径收尾前 10 帧闭合。另测暂停续传、换图重试、局部配置撤销、明暗主题与减少动效。
- **第四批联测**　Edge 159 和 iPhone 18 Pro 模拟器同页运行 CountTo、CountDown、Progress 和 ProgressCircle。124/200 页与 62% 对齐，连续改值、收尾、换图、切页期间完成再返回，遮罩没有重播，置零后数字与进度一致，两项计数结束事件各一次。微信开发者工具未登录，Android、鸿蒙及微信运行、真机帧率和功耗仍待测。

### 第五批 基础与显隐

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 18 [`button`](../components/mio-button/mio-button.uvue) | [长文案、加载、表单与弹层出口](#button-按钮) | 按压取消、原生反馈，冷却数字复用 CountTo | [P5a](./mio-config-provider.md#p5a-验证记录) 复测并核对菜单继承，不读 motion | [待验证](#输入与操作) · Codex-Button · 2026-12-26 |
| 19 [`motion-transition`](../components/mio-motion-transition/mio-motion-transition.uvue) | [入场落位通知、退场后重开、异步高度](#motiontransition-显隐过渡) | 折返保持插槽，离页收尾，Web 按当前帧交接 | `motionTransition.motion` 和 `frameRate` 继承与撤销 | [待验证](#动效与反馈) · Codex-MotionTransition · 2026-12-26 |
| 20 [`mask`](../components/mio-mask/mio-mask.uvue) | [按打开顺序命中、零进度拦截、底栏分界](#mask-遮罩) | Motion 数值轨道共用帧时钟，外部进度可直接接管 | `mask.motion` 逐层继承与撤销，面板离场前保留拦截 | [待验证](#弹层与提示) · Codex-Mask · 2026-12-26 |
| 21 [`modal`](../components/mio-modal/mio-modal.uvue) | 屏幕居中、长内容滚动和二次确认 | 退场重开、加载保护与嵌套清理 | 动效、按钮排布、顺序和确认色 | [待验证](#modal-对话框) · Codex-Modal · 2026-12-26 |
| 22 [`avatar`](../components/mio-avatar/mio-avatar.uvue) | [文字宽度、渐变撤销、坏图回退和红点定位](#avatar-头像) | 圆角与装饰同步，插槽恢复时跳过临时内容 | [P5c](./mio-config-provider.md#p5b-与-p5c-验证记录) 尺寸、配色和动效撤销通过 | [待验证](#内容与布局) · Codex-Avatar · 2026-12-26 |

**批末联测**　验证遮罩与弹窗同步、退场中重开、确认加载和单按钮退出。另测 Avatar 的坏图回退与 Badge 定位。

### Button 按钮

2026-12-26，Codex-Button。[示例](../pages/component/button.uvue)新增 112px 长标题、长提示倒计时、保存失败重试和表单加载。保留三档字号行高、六种外观和现有玻璃表面。普通按钮用 `glass`，系统按钮菜单仍由 [ButtonMenu](../pages/component/button-menu.uvue) 的 `use-native` 开启。

- **排版与名称**　图文间距统一为 4px。窄列先让出[纯文字短标题的留白](../skills/cross-platform-pitfalls/references/android.md#横排按钮有文字宽度却看不到短标题)，长标题单行省略。加载时保留原宽度，图文按钮只替换图标。冷却数字默认等宽，优先省略两侧提示语。iOS 的小数点、时间分隔符、CountTo 前后缀和 Stepper 单位共用[自然测宽处理](../skills/cross-platform-pitfalls/references/ios.md#数值旁的单字符单位被裁切标点间距过宽)。完整操作名称和事件值保留原文。
- **交互与表单**　拖动取消组件 `click`，保留平台的滚动和表单判定。仅在禁用、加载或冷却时清空 `form-type` 和微信 `open-type`。从普通、玻璃和表单按钮连续上拉，[iOS 模拟器](../skills/cross-platform-pitfalls/references/ios.md#按钮拖动取消后仍执行表单动作)回弹正常，[Edge 触摸模拟](../skills/cross-platform-pitfalls/references/web.md#取消点击后表单仍提交)惯性正常。两端在按钮内轻拖后仍可能提交或重置。另测键盘焦点、Enter 和空格、纯图标与动态插槽名称。[微信外层表单](../skills/cross-platform-pitfalls/references/weixin.md#自定义按钮有点击但外层表单没响应)保留关联，开放能力用[原事件回归](../scripts/mio-tests/button.mjs)，未发起真实授权。
- **反馈与资源**　轻点和拖动都不启动恢复定时器。Android 复用系统波纹或组件回退，交互玻璃由系统绘制，加载和滚动数字由子组件驱动。Edge 159 上 60 个冷却按钮重复挂载和卸载 4 轮，没有迟到的完成通知。再跑完一轮收到 60 次通知，静止时计时、动画帧和临时失焦监听均归零。独立包切页再返回也只结算一次。
- **配置与组合**　[按钮菜单](../scripts/mio-tests/native-button-menu.mjs)的两条路径共用 Button 的尺寸、圆角、颜色和禁用配置，覆盖显式 false、撤销、空菜单、加载及迟到操作。iOS 对照三档[系统指示器和标题](../skills/cross-platform-pitfalls/references/ios.md#系统按钮切换加载后截短原本放得下的标题)。在 320、375、414px 的 Web 窗口验证非铺满按钮与 Popover 锚点同宽。按钮默认禁用时，Modal 内置操作和 Sheet 关闭按钮仍可用，确认加载中重复点击只提交一次。
- **验证范围**　HBuilderV 5.38.2026112503-alpha 的源码示例和独立安装工程均通过五端编译。ButtonMenu 仅在源码工程验证。各端运行情况见[输入与操作](#输入与操作)。真机读屏、连续滚动和温度功耗待测。

### MotionTransition 显隐过渡

2026-12-26，Codex-MotionTransition。保留三种[插槽预设和默认时长](./mio-motion-api.md#显隐组件试用)，裁剪器四条数值曲线逐毫秒对照通过。

- **显隐与事件**　退场中重开从当前画面折返，继续使用原插槽。退场完成后立即重开会换节点并读取新预设。`enter` 开放交互，`after-enter` 通知落位。[裁剪器](../components/mio-image-cropper/mio-image-cropper.uvue)按落位事件校准触点，[弹窗](../components/mio-modal/mio-modal.uvue)提前结束入场时同步补齐遮罩。
- **量测与清理**　[滑入滑出](../components/mio-motion-transition/core/layout.ts)等待新布局，160ms 无有效高度只跳过当次动画。模拟时钟下三种预设各连续 100 轮开合与折返，底部滑入共读取 300 次高度，其余两种为零。每轮收尾后帧任务和超时均归零。另测 100 轮量测未返回就关闭，卸载后旧结果无效。
- **偏好与回退**　[组件回归](../scripts/mio-tests/motion-transition.mjs)覆盖应用、局部、平台和实例逐层撤销，原生同步完成、迟到回调与兼容回退。减少动效和离页会结束在途动画，恢复不重播。刷新率在下次起播时读取。
- **联测与构建**　Edge 159 的[裁剪页](../pages/component/image-cropper.uvue)用内置样图校验滑入后舞台坐标，取消后改为减少动态效果，头像导出 512 × 512。HBuilderV 5.38.2026112503-alpha 宿主和独立安装工程均通过五端编译。App 使用 Vapor 字节码，微信另过 WXML、WXS 和 WXSS 编译。
- **运行**　Edge 159 复测 375px 浅色、320px 深色、触摸重开、配置撤销和[800px 滑动中断](../skills/cross-platform-pitfalls/references/web.md#底部滑入中断时位置跳动)。iPhone 17e / iOS 27.2 模拟器用独立包的通用时钟验证换预设、跳过入场、折返与[插槽释放](../skills/cross-platform-pitfalls/references/ios.md#插槽卸载后父级没有收到计数事件)。UIKit 原生测试另行通过。微信发行包用 Node 模拟[同步重开的视图提交](../skills/cross-platform-pitfalls/references/weixin.md#完整退场后同步重开隐藏状态没有提交)。Android、鸿蒙及微信实际运行、各端真机刷新率和功耗待测。

### Mask 遮罩

2026-12-26，Codex-Mask。[遮罩示例](../pages/component/mask.uvue)可切换局部配置、实例覆盖、透明背景与零进度拦截。同一宿主内按打开顺序派发点击，底栏只由覆盖它的实例参与。卸载后旧的 `setProgress` 引用失效。[Modal](../components/mio-modal/mio-modal.uvue) 使用 `keep-on`，单独跳过遮罩渐变时仍等待面板卸载再放行。

- **动效与配置**　[Motion 数值轨道](../components/mio-mask/core/mask-motion.ts)保留 200ms 匀速和弹窗的三次缓出。反向从当前暗度继续。外部跟手直接写入，切换 `motion` 不抢回进度。只继承 [`mask.motion`](./mio-config-provider.md#逐组件进度)，脚本轨道不消费刷新率。
- **负载与恢复**　[组件测试](../scripts/mio-tests/mask.mjs)中 6 层同时渐变只保留 1 个待执行帧，静止、转透明、隐藏与卸载后为 0。透明状态跟手 101 次没有额外绘制。新页入栈延迟、悬浮栏未就绪或原生挂载失败时最多重试 3 次，旧回执不能覆盖新登记。帧请求失败立即落位。[鸿蒙窗口替身](../scripts/mio-tests/mask-harmony.mjs)中 3 层旋转时底栏量测从 3 次降为 1 次，悬浮栏从 94px 变为 100px 后，页内底边和窗口条带同时更新。
- **运行**　HBuilderV 5.38.2026112503-alpha，宿主与独立发布包工程五端编译通过。Edge 159 在 320px 和 375px 下均验证了亮暗主题、正反叠开、底栏分区、透明与零进度拦截、减少动态效果和离页恢复。另测弹窗中途重开及 Sheet 叠层。iOS 27.2 模拟器验证[触摸与绘制分层](../skills/cross-platform-pitfalls/references/ios.md#遮罩接近透明时点击穿透)。独立工程连续 17 次点按覆盖手动进度、`keep-on` 撤销、首次显示、反向和配置回退。真实设备功耗和带插件基座的跨页联动待测。

### Modal 对话框

2026-12-26，Codex-Modal。[示例](../pages/component/modal.uvue)覆盖模板表单、底部插槽、单按钮提示、异步提交和二次确认。[静态调用](./mio-ui.md#对话框与二次确认)沿用页面宿主，同层按序出队，确认等待中可叠加子层，取消子层后保留原表单。

- **位置与布局**　微信使用窗口原点换算屏幕中心，Web 按浏览器视口居中，App 读取页面内容区。标题正文一起滚动。自动排布按可用宽度和按钮字号判断，外壳自带内距时才量操作区。[布局回归](../scripts/mio-tests/modal-layout.mjs)覆盖横屏单侧安全区、窄面板、配置撤销与迟到量测。
- **开关与清理**　[宿主测试](../scripts/mio-tests/modal.mjs)覆盖回调失败、取消重试、提前关闭、退场通知和卸载。[页面监听](../scripts/mio-tests/overlay-page.mjs)模拟同页挂卸 30 次，窗口与返回各注册一次。微信只注册窗口事件。
- **运行**　HBuilderV 5.38，iPhone 17e / iOS 27.2 模拟器验证居中、退场中重开、同页二次确认和排队。Edge 验证发布包示例页，含触摸、滚轮、表单插槽和配置切换。320×320 视口叠加 16px 外壳内距，正文滚动到底时页面保持原位。
- **待验证**　独立包五端已编译。微信编译产物用模拟窗口数据核对四组导航栏与底栏组合，待开发者工具及真机确认。App 真机还需复测侧滑返回、键盘弹收与原生玻璃，功耗和温升未测。

### Avatar 头像

2026-12-26，Codex-Avatar。保留公开属性、默认尺寸、字号和行高。[文字布局](../components/mio-avatar/core/avatar-layout.ts)允许文字使用描边内的完整宽度，估算宽度超出内径时才横向收窄。[示例](../pages/component/avatar.uvue)在 48px 圆头像上将红点向内偏移 7px，圆点中心落在轮廓上。

- **内容切换**　插槽与图片地址同时变化时，按更新后的内容判断是否淡入。Vue 挂载测试中，图片已加载或默认插槽占用时，各更新备用文字 200 次，均未调用文字截取函数。回退显示最新文字。
- **渐变与动效**　[渐变单独绘制](../skills/cross-platform-pitfalls/references/ios.md#渐变切回单色后仍显示旧背景)，切换背景保留图片、内容与装饰节点。模拟帧时钟下，33 个实例中连续切换一个头像 100 次，其余实例未重算文字尺寸。动画结束、切换到必要动效或卸载后，帧订阅均归零。
- **验证**　[头像](../scripts/mio-tests/avatar.mjs)、[头像组](../scripts/mio-tests/avatar-group.mjs)、[配置](../scripts/mio-tests/config-avatar.mjs)与 [Badge](../scripts/mio-tests/badge.mjs) 共 110 项通过。配置类型、全库测试、两种包的依赖检查及独立安装包五端编译通过。移除未使用的排版类后，微信头像样式从 2,106 字节降为 986 字节。
- **运行**　HBuilderV 5.38 Alpha，iPhone 17e / iOS 27.2 模拟器核对渐变往返、配置撤销、插槽、图片回退与恢复。Edge 159 在 375px 浅色与 320px 深色下核对红点位置，另测背景切换、坏图恢复、装饰点击、外壳样式撤销和圆角同步。36、48、64、80、96px 五档各测 28 组文本，含组合音标与宽符号，未见超宽。待 App 和微信真机复测字形、动效与功耗。

### 第六批 列表与菜单基础

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 23 [`ripple`](../components/mio-ripple/mio-ripple.uvue) | [宿主裁切、触点定位和明暗选色](#ripple-按压反馈) | Android 系统扩散、松手淡出、滚动取消 | 复用宿主外观，无独立偏好 | [待验证](#动效与反馈) · Codex-Ripple · 2026-12-26 |
| 24 [`list`](../components/mio-list/mio-list.uvue) | [分组、数据与动态高度虚拟滚动](#list-与-listitem) | 框架负责滚动和回弹 | `variant` | [待验证](#列表与行内操作) · Codex-List · 2026-12-27 |
| 25 [`list-item`](../components/mio-list-item/mio-list-item.uvue) | [双列、上下布局和独立操作](#list-与-listitem) | 按压转滚动、禁用与回收时取消 | `motion`、按压、分隔线和缩进 | [待验证](#列表与行内操作) · Codex-List · 2026-12-27 |
| 26 [`menu`](../components/mio-menu/mio-menu.uvue) | 独立菜单原位切换、弹层逐级返回与[分组线反馈](#各组件的分隔线待办) | [Collapse 揭示异步内容并同步面板高度](#menu-异步加载) | `motion` 已接入，轻震待核对 | [待验证](#菜单与预览) · Codex-Menu · 2026-12-27 |
| 27 [`popover`](../components/mio-popover/mio-popover.uvue) | [锚点刷新、原侧展开与异步关闭隔离](#popover-弹出层)、[子菜单返回行底线](#各组件的分隔线待办) | 面板和子层开合、预览归位、拖动回弹 | `motion`、`contentWidth`，0 恢复自适应 | [待验证](#菜单与预览) · Codex-Popover · 2026-12-27 |

**批末联测**　在列表中按下后转为滚动，核对波纹取消。打开多级菜单，检查子面板定位、收展和异步换项。

### Ripple 按压反馈

2026-12-26，Codex-Ripple。由 [usePressFeedback](../utils/mio/components/press-feedback.ts) 跟踪按压和取消。触区外壳裁切内部绘制层，组件只提供当前可见底色或渐变。标签的关闭区、日历标题和文字操作保留局部反馈。独立使用 `mio-ripple` 时仍支持 `clipRadius` 和 `solid`。

- **动效归属**　Android [UTS](../uni_modules/mio-native-ripple/utssdk/app-android/drawable.uts) 驱动系统 RippleDrawable。普通松手保留系统淡出，滑动、禁用和卸载立即取消。原生路径没有脚本逐帧更新。列表和日历可回退到自绘波纹，其他触区可回退到自身按压态。
- **颜色**　[原生对照](../scripts/mio-tests/ripple-android.kt) 在 Android 15 模拟器上测得浅色、深色 Material 按钮高亮分别为 `#33000000`、`#33ffffff`。14 组常规底色按住后中心像素与系统一致。浅色主题纯黑底、深色主题纯白底改用反向高亮，分别得到 `#2a2a2a`、`#d4d4d4`。
- **组合回归**　Android 15 模拟器运行独立安装的 Mio UI 包。实底与描边按钮高度均为 32、44、52px，胶囊与不等圆角无溢色，渐变切回后原色恢复。核对了 Tag 关闭区、列表、卡片、树、分段器、侧滑操作、日历与日期时间选择器。[脚本回归](../scripts/mio-tests/press-feedback.mjs) 覆盖连续点按、透明覆盖、主题切换、禁用、行删除和卸载。
- **其他平台**　用 XCUITest 在 iPhone 17、iOS 27.2 模拟器上核对明暗主题下按钮、Tag、列表与卡片的按压和恢复。关闭反馈的行保持原色，浅色主题纯黑按钮按下变为 `#121212`。Edge 159 另测触摸转鼠标、滑动取消、树节点移除和近黑渐变。微信发行包通过 WXML、WXSS 编译，并在模拟宿主中检查了明暗主题、按下、移动和取消时逻辑层提交的样式。
- **复测入口**　在[按钮](../pages/component/button.uvue)与 [Tag](../pages/component/tag.uvue) 的交互预览中选择 `solid`，让 Tag 保持选中。分别按住黑色和亮黄，切换胶囊圆角、明暗主题，核对高亮方向与边缘裁切。两个示例页已通过五端编译。Edge 159 在 375px 浅色和 320px 深色下核对了选项换行，两种底色按压后均能在取消时恢复。
- **验证边界**　全库 1,684 项测试、主题与发布包检查、独立安装包五端编译通过。Android 原生对照 16 组和 Motion 6,103 个采样点通过。鸿蒙仅编译，微信视图层、各端真机流畅度与功耗待测。旧 Android 自定义基座需按[安装说明](./mio-ui.md#平台能力与回退)重建。

### List 与 ListItem

2026-12-27，Codex-List。从[分组示例](../pages/component/list.uvue)底部进入[数据与虚拟滚动](../pages/component/list-data.uvue)。[接入说明](./mio-ui.md#列表与列表项)包含普通插槽、数组、稳定键与跳转示例。

- **分组与内容**　默认圆角卡片，可选贴边平铺和透明。组标题、右侧操作和组底说明在内容外。行内支持说明、辅助文字、数字 0、必填、禁用、上下布局和箭头方向。自定义头像后的分隔线跟随标题列。`#action` 中的开关单独响应。首页、组件目录、独立菜单和侧滑示例已联测。
- **开关回弹**　默认允许内容溢出，只裁剪按压底色与波纹。2026-12-31，Chrome 159 普通渲染与 Vapor 触摸仿真，复测组标题 `#extra`、行内 `#action`、关闭行反馈的 `#value` 和单行卡片。去掉行右内距后双向拉伸与回弹完整，未触发行点击。iPhone 17 / iOS 26.5 模拟器用 XCUITest 复测默认内距和贴边行，亮暗主题下贴边开关均可完整伸出卡片。虚拟视口、显式裁切或祖先容器裁切时仍需给开关留内距。
- **滚动与复用**　`virtual` 配合 `items` 和 `#item` 使用。App、Web 使用内置列表，微信按[实测高度维护可见窗口](../skills/cross-platform-pitfalls/references/weixin.md#list-view-编译成-scroll-view)。列表与 RefreshScroll 共用[刷新头](../shared/mio/refresh-header.uvue)、[刷新和翻页逻辑](../shared/mio/refresh-request.ts)及 LoadMore 页脚。换源与移除回调会使旧请求失效。数据示例独占纵向滚动，避免外层页面接走下拉。
- **动态内容复测**　微信开发者工具验证[子项独立换高和连续定位](../skills/cross-platform-pitfalls/references/weixin.md#虚拟行独立换高与滚动位置补偿)。Chrome 以一万条数据复测下拉、松手、刷新结果、触底和自绘底色行的鼠标按压。行内展开状态仍由示例页按键维护。
- **交互与配置**　ListItem 和 Tree 共用[行按压逻辑](../utils/mio/components/row-press.ts)和[按压样式](../styles/mio/row-press.scss)。Android 常规模式优先用系统波纹，ListItem 必要动效只保留按压底色。回收、滚动和系统取消时停止反馈。`list.variant` 和 `listItem.motion`、`hover`、`divider`、`dividerInset` 已测配置逐层撤销、显式 false 和 0。数据与交互状态留给实例。
- **按压与分隔线**　[ListItem](../components/mio-list-item/mio-list-item.uvue) 使用通用行按压色，透明和自定义背景按表面明暗选色。普通列表的 [CellGroup](./mio-cell.md) 统一绘制行间线，按压时居中融合，Android 保留分隔线。独立行和虚拟列表仍自行画线。Web 按压由同一份状态控制，移出、取消和禁用时清除，重新开启反馈不会点亮旧行。Android 原生和自绘波纹保持原范围。树节点沿用上沿补色。
- **CellGroup 迁移**　2027-01-01，HBuilderX 5.41 隔离工程编译通过 Web VDOM、Vapor、微信、iOS、Android、鸿蒙。Chrome 375px 浅色三倍屏、320px 深色双倍屏触摸仿真验证按压时头插、移除、换序、显式零缩进、头像槽、普通数组与虚拟分支隔离。此前的原生布局记录对应迁移前版本，迁移后的原生绘制与微信投影需复测。
- **分组圆角**　2026-12-31，iPhone 17 模拟器上用 XCUITest 进入[我的](../pages/mine/mine.uvue)，核对静止、按住首行和末行、滑动取消及切换浅色。独立工程补测关闭分隔线、单行和自定义 10px 圆角。Web VDOM 与 Vapor 实测 320px 深色和 375px 浅色。微信开发者工具 3.18.1 在临时页模拟触摸回调，核对独立反馈层的首行、末行与单行轮廓，原生 hover 仍待真机确认。见 [iOS 复测记录](../skills/cross-platform-pitfalls/references/ios.md#允许列表溢出后首行和按压高亮盖住圆角)。
- **按压边界复测**　2026-12-29，[Chrome VDOM 与 Vapor](../skills/cross-platform-pitfalls/references/web.md#半像素分隔线显示为整像素或按压时加深) 验证 1 至 4 倍屏，[iOS 26.5 模拟器](../skills/cross-platform-pitfalls/references/ios.md#半像素顶线和底线的粗细不一致) 验证 3 倍屏。明暗主题下普通行、图标插槽和树节点的线宽一致，复测带开关行、透明底与单行开关分隔线。Android [脚本回归](../scripts/mio-tests/press-feedback.mjs)覆盖波纹、底色回退、必要动效和虚拟行换源，设备绘制待测。
- **分隔线开销**　[普通列表](../components/mio-list/core/cells.ts) 按插槽顺序关联行与分隔线。内置图标和显式缩进使用已知尺寸，只有需要自动对齐的自定义图标槽读取宽度。每条分隔线增加两个视图，按压复用已有节点。默认文本行省去交互与波纹初始化。普通列表和微信虚拟列表跳过 `item-type`，换源或复用时撤销旧触点。
- **开销**　iPhone 17e 模拟器单独测 1 万条混合高度数据。此测试视口挂载 8 个行实例，连续跳转记录到 40 次回收和 40 次复用，移除列表时 8 个实例全部卸载。Web 只在主动定位时短时修正，微信按窗口和内容更新批量测量。静止时未观察到持续查询。实际实例数随视口和平台变化，真机发热与功耗待测。
- **验证边界**　[列表回归](../scripts/mio-tests/list.mjs)、[按压回归](../scripts/mio-tests/press-feedback.mjs)、配置类型和发布包检查通过。本轮独立工程编译通过 Web 普通渲染、Vapor、微信、iOS、Android 和鸿蒙，另编译了 Android 波纹与 Motion 插件。Web 两种渲染模式和 iOS 模拟器分别在亮暗主题下复测开关与按压。微信的同轮更新与定位、跳过无关量测由脚本模拟验证。iOS 仍需真机核对[远距离定位的短暂空白](../skills/cross-platform-pitfalls/references/ios.md#list-view-跨段定位偶发短暂空白)。Android、鸿蒙与微信需实测拖动、回收、异步增高和下拉交接。

#### 各组件的分隔线待办

以下事项留到各组件下一轮打磨时评估。普通列表优先组合 `mio-list`，特殊布局保留独立行，暂不抽取公共分隔线工具。

| 组件 | 建议与复测场景 |
| --- | --- |
| Sheet、RefreshScroll | [Sheet 示例](../pages/component/sheet.uvue)有 8 组独立行，[刷新抽屉示例](../pages/component/demo-refresh-scroll-sheet.uvue)有 1 组。可在原滚动容器内仅用 `<mio-list variant="transparent">` 包住连续行，去掉按下标判断首线的逻辑。优先检查「选择制作公司」按压时上下线融合，其余行保留 `:hover="false"`。复测玻璃底色、自然高度增删行和刷新分页。 |
| Menu、Popover | [菜单选项](./mio-cell.md#menu-接入)按段接入 CellGroup。真机复测跨段滑选、滚动取消、Android 波纹和异步揭示时的行距。[共享返回行](../shared/mio/menu-return.uvue)保留通栏底线，检查[子菜单](../components/mio-popover/parts/popover-submenu.uvue)固定与随内容滚动两种布局。ButtonMenu、ContextMenu 的自绘分支随 Menu 联测。 |
| SwipeAction | [侧滑示例](../pages/component/swipe-action.uvue)由普通 List 绘制行间线，按压融合、横滑复原，删除后新末行不画线。独立行和虚拟列表保留原底线。真机复测按压转滚动和半像素对齐。 |
| ResizeTransition | [增删行示例](../pages/component/resize-transition.uvue)的[离场行](../styles/demo.scss)依赖绝对定位与溢出显示。先保留现状，调整过渡时检查 List 内容区是否提前裁掉离场行。 |

### 第七批 头像与图片

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 28 [`avatar-group`](../components/mio-avatar-group/mio-avatar-group.uvue) | [计数命中、成员变化与名片](#avatargroup-头像组) | 长队收拢、变径折返与静态锚点。仅网格高度[评估 `mio-collapse`](#收展迁移建议) | [P5c](./mio-config-provider.md#p5b-与-p5c-验证记录) 组内继承、显式零值与动效偏好 | [待验证](#内容与布局) · Codex-AvatarGroup · 2026-12-27 |
| 29 [`swiper`](../components/mio-swiper/mio-swiper.uvue) | [有界翻页、全屏、循环与 Tabs 联动](#swiper-轮播) | 原生跟手、边缘回弹、四边指示器与拖动快选 | `motion` `frameRate` `haptic` `bounce` `indicatorDraggable` | [待验证](#导航与翻页) · Codex-Swiper · 2026-12-27 |
| 30 [`tabs`](../components/mio-tabs/mio-tabs.uvue) | [长标题、换项、禁用页和空态](#tabs-标签栏) | 点选、居中与轮播接管 | `motion`、`disabled`、`variant`、`activeColor`、`edgeFade` | [待验证](#导航与翻页) · Codex-Tabs · 2026-12-27 |
| 31 [`image-cropper`](../components/mio-image-cropper/mio-image-cropper.uvue) | [触摸接管、换图重试与 iOS 导出](#imagecropper-图片裁剪) | 原生选区联动，减动保留直接操作 | `motion` 与 `frameRate` | [待验证](#加载与图片) · Codex-ImageCropper · 2026-12-27 |

**批末联测**　用 [Tabs 示例](../pages/component/tabs.uvue)验证滑动中反向、禁用页、窗口变宽和动态换项。核对最终页、指示器与事件次数。串联裁剪、换图、加载失败和头像回退。复测 Badge 定位、头像组计数配色、展开与成员名片，再核对焦点和触区。

### AvatarGroup 头像组

2026-12-31，[精简回归](./mio-avatar-group.md#精简回归)。取消增删、换序和网格切换动画。点击与滑看保留同一套聚焦，单行收展简化为横移与淡入淡出，队尾保留一个固定入口。

2026-12-27，Codex-AvatarGroup。[用法与分端记录](./mio-avatar-group.md#第七批打磨回归) · [示例](../pages/component/avatar-group.uvue) · [回归用例](../scripts/mio-tests/avatar-group.mjs)。

- **交互与布局**　点淡出的计数区域只收起昵称。长按与轻点按松手时长判定，已命中成员不等待异步量测。非受控组在所有成员能放下时恢复紧凑布局，受控组仍按父级值显示。自动尺寸按实际直径保证最小中心距。动态增删成员和昵称插槽时同步留白与气泡位置。
- **Motion 与配置**　改变 `max` 时按当前头像和箭头的可见帧接续。名片按实际生效的聚焦轮廓定位，系统减少动态效果和局部 `essential` 都能让动效立即落位。沿用组内尺寸、间距、层级和外观继承，未新增配置字段。
- **性能与验证**　先做脚本驱动对照再压缩离屏行程，固定 264px 视口下百人队尾收拢从 100 人参与降至 13 人，完整展开仍保留全部成员。独立安装工程五端编译通过，Web、iOS 模拟器、微信开发者工具完成交互复测。真机手势、帧率和功耗待验。
- **收尾复查**　无效坐标和正在退场的计数项不会触发误选，页面滚动会取消等待量测的手势，旧刷新不会移动新昵称。横滚组在头像回落时收拢，直接复用已绑定的成员。专项 89 项、全库 1799 项、配置类型和两种包依赖检查通过。收尾改动重新验证了五端编译和 Web 触摸交互。

### Swiper 轮播

2026-12-27，Codex-Swiper。[用法](./mio-swiper.md) · [示例](../pages/component/swiper.uvue) · [轮播回归](../scripts/mio-tests/swiper.mjs) · [日历回归](../scripts/mio-tests/calendar.mjs)。

- **交互**　全屏示例沿用 [HTML](./prototypes/swiper.html) 的四张海报，支持平移、视差、叠化、斜切、叠卡。非循环首尾可回弹。平移与视差可设置页间距，静止时内容仍铺满。日历保留有界页号、受控回位和三页缓存。Tabs 可以按连续位置跟随手指，落稳后回到选中值。
- **翻页指示**　内置刻度支持四边和拖动预览。拖动时每换一个预览页轻震一次。越过首尾时指示器整体跟手，远端移动距离为受力端的四分之一。间距拉开，圆点保持正圆，触摸区不动。松手回弹并只提交最后一页。超过完整展示长度后依次使用 7 格、5 格和数字。数字复用 CountTo，预览期间直接更新。自定义插槽优先。
- **Motion 与配置**　Android、iOS 和鸿蒙由[单轴跟手](../shared/mio/motion/gesture/axis-follow.ts)驱动[页与图层](../components/mio-swiper/core/stage.ts)。松手时将累计位移与吸附起点一起提交，保留受控回位和中途折返。旧基座不支持时用脚本采样。应用、平台、局部和实例可覆盖 `motion`、`frameRate`、`haptic`、`bounce`、`indicatorDraggable`。减少动态效果时保留平移，停用回弹、增强转场、图层动画和指示器的装饰动效。
- **性能与功耗**　平移与视差复用三个页位，快速预览时直接移入已预载的相邻页。模拟连续十次相邻翻页及双向折返，页面和指示器的原生场景没有重建。[原生联动测试](../scripts/mio-tests/swiper-native.mjs)未订阅 `progress` 时，按下及连续 150 个移动样本只回传按下和主轴锁定，未重建场景。单页无运动场景，按住或隐藏时停表，卸载后测试时钟无残留帧。在两个模拟器上，拖动中故意占用脚本 820ms，原生触摸采样也出现停顿。进度监听中应避免耗时工作。
- **平台**　iOS 将初始可见性与运动目标分开，微信按真实视图路径补齐作用域插槽的图层登记。Web 验证窗口旋转、指针和触摸、减少动态效果、自动播放、日历和 Tabs。真机需复测首次大图解码、快速折返、滚动交接、刷新率与持续播放功耗。
- **回归**　Swiper 23 组、日历 39 组、全库 1852 项、配置类型和两种包的依赖检查通过。iOS 27.2 和 Android 15 模拟器复测五种转场、全屏切换、横竖翻月、Tabs、日期格起拖与点选、年份分页、12 月上限和脚本回退。iOS 另测窄窗口与指示器，Android 另测含禁用项的 Tabs。仅安装发布包的 Web 宿主和微信开发者工具的覆盖范围见下表。

**2026-12-31 收尾复查**　独立工程通过 Android、iOS、鸿蒙、Web 和微信小程序编译。iPhone 17 模拟器（iOS 27.2）用 XCUITest 检查海报侧边短条、月份圆点、数字、首尾跟手、松手回位和关闭回弹。Chrome 检查四个方向、三种样式和窄窗口。补测画面和指示器分别被两根手指按住的情况，只有先按下的一路接管。四实例共用原生桥的测试中，主轴锁定后连续输入 1000 次同页越界移动，没有新增跨桥回调、量测或场景重建。真机震感、温度和功耗待测。

#### Tabs 标签栏

- **点选**　[指示器、自动居中和默认文字颜色](../components/mio-tabs/core/tabs-motion.ts)共用一个 Motion 场景，180ms 内完成移动、拉伸和换色，指示器保留 100ms 轻微回弹。中途改选从当前画面接续，手动浏览标题栏可单独接管滚动。切到必要动效、系统减少动态效果或离页时直接落位。
- **联动**　[Swiper](./mio-swiper.md#tabs-联动) 的程序翻页动画从起点报告进度。即使接管时页号未变，Tabs 也会取消本地动画，轮播经过整数页时不再触发回弹。跨页中途返回原页会恢复正常邻页，修复下一次拖动跳页。
- **配置**　[五个字段](./mio-ui.md#标签栏动效与轮播联动)均支持应用、局部、平台与实例覆盖和撤销。整组禁用时可以横滑浏览，标题和自定义插槽共用禁用状态。显式传 `false` 可撤销继承的禁用或渐隐。
- **标题与触区**　[布局](../components/mio-tabs/core/tabs-layout.ts)按实际滚动窗口限宽，默认单行省略，两侧各留 20px 渐隐空间。自定义标题按实测宽度定位。轨道先变宽再居中，避免[滚动被旧上限截断](../skills/cross-platform-pitfalls/references/web.md#加长标题后滚动在旧轨道末端停住)。单字、数字和空标题的触区至少 44×44px，双字标题仍为 54×44px。示例按钮在 280～540px 视口下可完整阅读。
- **换项**　按稳定的 `value` 匹配选中项和布局，丢弃过期读数。选中项被禁用或移除后由调用方决定去向。[示例](../pages/component/tabs.uvue)选取相邻可用项，没有可选项时显示空态。等量重排时通过 Swiper 的 `reset-key` 结束[旧触点](../skills/cross-platform-pitfalls/references/weixin.md#等量换项后旧触点继续翻页)和动画。
- **开销**　Chrome 159 同一组 4 个标签栏、31 个标签、含超长标题的首屏，窗口和标题的布局读取从 469 次降到 97 次，尺寸观察器从 35 个降到 4 个。独立包示例连续静置 620ms 未新增布局读取。离页断开观察并停止动画，卸载撤销重试。真机温升和功耗待测。
- **回归**　[24 组组件与示例用例](../scripts/mio-tests/tabs.mjs)、[5 组渐隐用例](../scripts/mio-tests/tabs-edge.mjs)和 [2 组轮播等量换项用例](../scripts/mio-tests/swiper.mjs)通过。Edge 159 的 390px 视口下，独立包联测跨页点选、折返、触摸回位和跨禁用项翻页。204 帧有效 `progress` 中，指示条中心与相邻有效标题中心插值相差小于 0.01px，实际滚动位置与限位后的目标相差小于 0.5px。静置 750ms 未新增 DOM 写入。真机帧间隔、功耗与触摸延迟待测。

#### Swiper 与 Tabs 原生联动

2026-12-27，真机反馈，待同机复测。打开[轮播翻页](../pages/component/swiper.uvue)，全屏 Hero 滑动流畅。点「收起」，在「月份与 Tabs」中来回拖动，标题跟随较慢，蓝线偶尔横跳。录屏 4.18～4.25 秒，月份文字持续左移，蓝线中心在画面中的横坐标约为 295 → 290 → 295 px。

- **现有证据**　用[原生场景测试工具](../scripts/mio-tests/swiper-native.mjs)模拟同一段 150 次移动。松手前，未订阅 `progress` 时只有 2 次手势通知，订阅后另有 145 次进度回传。次数反映通信量，真机上各环节耗时待测。
- **2026-12-28**　Tabs 内部已将指示条、[滚动位置](./mio-motion-scene.md#滚动位置与手动接管)和[文字颜色](./mio-motion-scene.md#文字色与背景色)交给一个场景。iOS 27.2 和 Android 15 模拟器验证原生执行。微信开发者工具验证[节点替换和卸载](../skills/cross-platform-pitfalls/references/weixin.md#标签栏移除节点后动画中断)。鸿蒙完成 HBuilderV 5.41 编译，待设备验证。
- **文字对照**　Edge 159，390px 视口、白底、进度 1.5。在同一测试页把七个默认标题分别叠成两层，起止两色各设 50% 透明度。标题文字节点从 7 个增加到 14 个，「本周排行榜」在无障碍树中出现两次，隐藏副本的朗读后恢复为一次。该标题截图中最深的字色，单层混色为 `#3c579c`，双层叠加为 `#6882c6`。保留单层文字，实际读屏与真机显示待测。
- **滚动对照**　同一窗口宽 312px、内容宽 459px。向右横滑标题栏，原生滚动位置从 58px 回到 0。改为只平移轨道并关闭水平滚动，同一手势下轨道左沿停在 −42px，需要额外处理手势和惯性。保留 `scroll-view` 的滚动能力。

**2026-12-28 联动复测**　两个示例已通过 [`usePagerLink()`](./mio-swiper.md#tabs-联动) 共用轮播场景。相同的 150 次移动下，[原生联动测试](../scripts/mio-tests/pager-link.mjs)中使用默认标题，轮播在松手前只回传按下和主轴锁定两次手势通知，没有逐帧回传进度。手动传入 `progress`、显式订阅以及自定义标题的权重仍可用。该统计只包含 Motion 桥接，不含滚动控件自身的事件。

- **原生与兼容**　Android 15 模拟器实测慢拖、反向滑回、点选、首尾跳转，以及手动浏览标题栏后短拖回位和跨页改选。iOS 模拟器实测快速改选、跨页和胶囊切换。两端均确认原生执行。iOS 同一构建不加载插件时，脚本回退也能到达相同的选中页。鸿蒙通过生产构建和模拟时钟下的 ArkTS 测试。模拟旧基座拒绝颜色、滚动绑定时，轮播和标题共同回退，移除标题后恢复单独原生翻页。
- **Web 与微信**　独立安装包在 Edge 390px 视口慢拖、折返和吸附，139 个运动中的采样帧里，按页位与实测标题中心插值核算，指示条中心最大误差小于 0.01px，滚动最大误差小于 0.5px。微信开发者工具基础库 3.18.1 注入手势，拖动 180px、页距共 366px 时实测标题进度 0.4918，折返和松手定位通过。两端均在示例页复测频道重排、月份跳转、指示器拖动和日历翻月。真机帧率与功耗待验。

##### Android 低端机对照

2026-12-28，OS105，Android 12（API 32），60 Hz，1080 × 2160，密度 2.5，HBuilderV 5.41 调试基座。用独立发布包搭建 12 个月份的对照页，再在仓库原始 Tabs、Swiper 和 Calendar 示例上验证操作。手势通过 ADB 注入。

- **位置**　6、7 月之间双向拖动，每版 8 次，时长约 145～1600 ms。绘制前根据页面实际位移插值相邻标题中心，和蓝线中心对比。修复前后分别取得 397 和 394 个过渡帧，两者相对误差均在 0.5 个物理像素内。改为[同步滚动](../skills/cross-platform-pitfalls/references/android.md#轮播跟手时整排标题滞后一帧)后，插值中心对屏幕中心的最大偏差由 21.62 降至 0.50 个物理像素，蓝线最大单帧横移由 20.35 降至 1.69 个物理像素。首尾受滚动边界限制，单独验证落点。
- **松手和打断**　交替直线快甩 32 次（91、110、145 ms），修复前误回原页 3 次，修复后 0 次。[原生回归](../scripts/mio-tests/motion-android.kt)另测实际折返和延迟抬手。原页验证反向重抓、短拖取消、首尾回弹、连续改选、手动横滑后回中、圆点快选、全屏 Hero、频道禁用和增删重排、日历翻月。横条、胶囊、纯文字轮换两轮，6 次翻页均保留原生跟手。

性能对照关闭逐帧位置日志，保留计数器。三种模式交错执行，各 18 次 1180 ms 滑动，松手后等待 430 ms。显示间隔取 SurfaceFlinger 中应用图层的实际呈现时间。CPU 为每次操作窗口内应用进程累计的用户态和内核态时间均值。

| 模式 | `progress` 次数 | Motion 回传次数 | 显示间隔 P95 / 最长 | 超过 25 ms / 总间隔 | CPU 时间 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `pager` 共享场景 | 0 | 72 | 16.83 / 33.55 ms | 27 / 1501 | 1.19 s |
| 显式 `@progress` 联动 | 1424 | 1491 | 16.85 / 50.13 ms | 27 / 1524 | 1.29 s |
| 仅同步选中值 | 0 | 90 | 16.84 / 33.54 ms | 20 / 1587 | 0.81 s |

共享场景减少了回传，两组联动的长帧数相同。Motion 回传计入手势阶段和场景通知，不含 5.41 从元素向原生转交的触点。Android 渐隐由原生跟随，移除 Tabs 的 `@scroll` 后，相同 6 次共享联动的滚动事件由 460 次降到 0 次。设备在充电，54 次操作期间电池温度 34～35 °C，不能据此推算耗电量。仍需在最初反馈设备上对照手指触控、发热和功耗。

##### 跨端复测范围

同轮 iOS 模拟器三种模式各 16 次程序翻页，48 次落点一致。默认共享场景未回传 `progress`，iOS 渐隐仍使用滚动事件。Edge 另验 320px 窄屏及切页中途切换明暗主题。微信开发者工具复验快选、首尾和日历，鸿蒙通过编译及 18 项 ArkTS 测试。以上结果不代替对应平台的真机触控。

| 项目 | 当前实现 | 下一项验证 |
| --- | --- | --- |
| 独立点选 | 父级确认后一次提交，改选时读取已提交的位置，收到外部进度即停止补间 | 真机连续改选及旧基座回退 |
| 指示条移动、伸缩与回弹 | [布局](../components/mio-tabs/core/tabs-marker.ts)提供实测中心和基础宽度，动画只写 `x`、`scaleX`，独立点选才回弹 | 同机对照居中段与首尾切换 |
| 标题栏自动滚动 | `scrollLeft` 与指示条共用场景，手动横滑只停止滚动，重复点选回中 | 真机惯性与自动居中交接 |
| 标题文字颜色渐变 | [默认标题](../components/mio-tabs/parts/tab-label.uvue)按 `value` 登记，`s.mixColor` 直接写单层文字。自定义插槽保留 `weight` 和 `color` | 对照双层文字的清晰度、节点开销和朗读 |
| Swiper 联动 | [轮播](../components/mio-swiper/core/pager.ts)在同一场景内向[标题栏](../components/mio-tabs/core/tabs-pager.ts)提供连续页位。改选同侧目标或重复点选时从打断帧接续 | 对照新旧联动的真机帧间隔、连续点选和手动滚动交接 |

**验收**　同一真机、同一月份示例对照关闭进度订阅、现有联动和原生联动，记录跨层回调次数和实际帧间隔。慢拖、快甩、反向重抓及首尾切换时指示条不横跳，标题与页面同步。复测连续点选、明暗主题、禁用项、频道重排、全屏 Hero 和日历翻月。

### ImageCropper 图片裁剪

2026-12-27，Codex-ImageCropper。[用法](./mio-ui.md#图片裁剪) · [示例](../pages/component/image-cropper.uvue) · [裁剪回归](../scripts/mio-tests/image-cropper.mjs) · [原生联动回归](../scripts/mio-tests/motion-scene-bridge.mjs)。

- **手势与重试**　按触点编号处理 Web 的 `TouchList`，双指缩放后可继续单指平移。读图或初次量测失败可原地重试，导出失败保留构图。同路径重开也会忽略旧节点的加载回调，退场结束后只交付一次结果。
- **导出**　iOS 按文件实际像素核对宽高，尺寸有偏差时才校正并复核。三倍屏头像从 513 × 513 修正到 512 × 512，两倍屏头像直接交付原文件。旋转、翻转后 4∶3、16∶9、3∶2 分别回读为 2048 × 1536、2048 × 1152、2048 × 1365。App 清理中间文件和放弃的结果，Web 示例更换预览时释放旧地址。
- **鸿蒙导出复测**（2027-01-02）　三倍屏按目标像素排版和绘制，方形与 4∶3 各测 18 个长边，成品尺寸均与返回值一致。超限在分配前提示，保留取景供重试。[缓存图片](../skills/cross-platform-pitfalls/references/harmony.md#缓存图片能预览canvas-导出全白)改用本地路径绘制，JPEG 方向按段读取，8 种方向的四色图均与预览一致。
- **Motion 与配置**　显隐、比例栏和构图使用同一动效偏好。固定选区新建原生联动时读取刷新率，连续改目标复用本次会话。减动保留拖动、捏合和拖边，离页立即结束等待和预览，恢复后无旧帧。已测应用、平台、局部、实例覆盖与撤销。
- **收尾复查**　一次手势沿用按下时的坐标原点，换图、取消和离页后的旧触点不再接管。缩框后立即翻转、旋转或导出失败仍按原取景归中。贴边继续外拖 200 次只提交一次构图，点按和平移松手不安排归中。iPhone 17 模拟器在画布排版、回读尺寸和压缩回调时换图，均未交付旧结果或留下旧文件。
- **验证**　HBuilderV 5.38.2026112503-alpha 源码和独立安装工程五端编译通过。裁剪与联动 75 项、配置类型及两种包的依赖检查通过。Web 已核对[描边和留白的四种组合](../skills/cross-platform-pitfalls/references/web.md#全屏编辑器有外部类名页面描边却没有生效)，双实例并发导出 5 轮，10 份文件尺寸均正确。实测范围见[加载与图片](#加载与图片)。真机待核对相册大图方向、连续操作、原生刷新率与功耗。

### 第八批 弹层与提示

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 32 [`sheet`](../components/mio-sheet/mio-sheet.uvue) · [`floating-panel`](../components/mio-floating-panel/mio-floating-panel.uvue) | 手势仲裁、拖动中改档、头部量测、键盘避让与[示例列表分组](#各组件的分隔线待办) | Motion 轨道、跟手、回弹与必要动效 | 两种面板各自动效，卡片边距与圆角 | [待验证](#弹层与提示) · Codex-Sheet · 2026-12-29 |
| 33 [`sheet-stack`](../components/mio-sheet-stack/mio-sheet-stack.uvue) | 多层返回、触摸拦截和非顺序移除 | 层间联动和中断 | 叠开时改间距、显式 0 与撤销 | [待验证](#弹层与提示) · Codex-Sheet · 2026-12-29 |
| 34 [`tooltip`](../components/mio-tooltip/mio-tooltip.uvue) | 贴边保持外壳位置、滚动回切缓冲、悬停等待、静止量测降频 | [尖端回弹](#tooltip-文字提示)、中途重开和离页清理 | [8 项配置](./mio-tooltip.md#应用与局部配置)，支持动态撤销 | [待验证](#弹层与提示) · Codex-Tooltip · 2026-12-29 |
| 35 [`transition`](../components/mio-transition/mio-transition.uvue) | 正式调用方已迁完，保留原版对照和安装兼容 | [验证码](../components/captcha/index.uvue)改用 MotionTransition、Motion 与 Text | 继承公共动效和刷新率偏好 | [待验证](#动效与反馈) · Codex-Transition · 2026-12-29 |

**[面板配置](./mio-ui.md#应用与局部配置)**　[回归用例](../scripts/mio-tests/sheet.mjs)覆盖应用、平台、局部与实例配置的覆盖和撤销、兄弟隔离、手势中切换动效与单次事件。切换同心卡片边距时，左右与底边在同一次渲染更新，随后再量正文。完整动效保留原有阻尼，必要动效下拖动跟手，开合与松手用 140ms 缓出。各端进度见[五端记录](#弹层与提示)。

**面板收尾**　横划或拖回按下位置不会展开露头。拖动、入场或退场时改档保留当前可见高度，同轮传入新目标只通知最终落位。离页时取消拖动和待执行量测，已提交的开合直接落位。返回后按新窗口复核尺寸。未入栈的 Sheet 不创建拦截层。

**批末联测**　复测抽屉滚动与拖动交接、键盘避让、逐层返回和关闭入口。另测提示锚点移动、边界避让和离页清理。在登录和注册页复测验证码弹窗退场中重开、刷新后旧响应晚到、验证通过与点选位置。

**验证码显隐与反馈**　[弹窗](../components/captcha/index.uvue)使用 `modal` 预设。遮罩在入场时开始渐变，面板落位后补齐进度，完整退场前保留拦截。点选题等待面板和题面都落位再读坐标。[轨道提示](../components/captcha/captcha-feedback.uvue)用 Text 整句显示，题面落位后立即扫光，每轮持续 1.8 秒，间隔 1 秒，按住时文字固定，进度直接更新。滑动题在色带铺满后淡入结果，点字题在图片底部整条上移。[离线示例](../pages/component/captcha.uvue)覆盖五种题型和异常重试。滑块、色带和图片共用位移，[换题与回弹](./mio-motion.md#验证码)由 Motion 驱动。换题与关闭作废旧请求和计时。[专项回归](../scripts/test-captcha.mjs)用 `node --test scripts/test-captcha.mjs` 运行。

2026-12-29，HBuilderV 5.41 通过五端工程编译。Web 用独立示例和本地模拟响应检查五种题型、窄屏深色、刷新、失败重试、减动、窗口变化与快速折返。iOS 27.2 模拟器加载原生 Motion 复测五种离线题型，逐帧核对换题、提示揭示、拖动色带和结果淡入，并用标准基座对照脚本回退。真实接口和真机联测待补。

#### Tooltip 文字提示

2026-12-29，HBuilderV 5.41.2026122701-alpha。[源码示例](../pages/component/tooltip.uvue)和独立安装示例均通过五端工程编译。定位层保留完整尺寸，[气泡层](../components/mio-tooltip/core/motion.ts)用一条时间线从实际尖端展开。无箭头时沿锚点在近边上的投影展开。定位完成后才开始播放，普通平移保持进度，换边时直接落位。退场中重开保留大小与透明度，换边重开时按新尖端校正位移。

- [边界回归](../scripts/mio-tests/tooltip-layout.mjs)覆盖四向贴边、间距、可见矩形、滚动回切和拖动换边。在 Edge 双模式、微信开发者工具和 iOS 27.2 模拟器中，24px 锚点在距左侧 9px 和 10px 之间移动，箭头显隐时 64×30px 的外壳保持原位。临界点来回移动 1px 时方向稳定，首选侧多出 6px 后回切。重建等效外壳样式时保留当前方向。
- [触发回归](../scripts/mio-tests/tooltip-trigger.mjs)覆盖 150ms 悬停等待、聚焦接续、触屏接管、失焦、取消和监听清理。Edge 双模式快速扫过三个按钮，未触发显隐请求。停留后只打开一次，键盘和触屏无需等待。悬停已打开时，触摸取消或未形成点击，指针和焦点都离开后仍能关闭。轻点一次只触发一次按钮点击。
- [配置回归](../scripts/mio-tests/config-tooltip.mjs)覆盖应用、平台、局部与实例的逐项撤销、兄弟隔离、禁用和动效切换，以及三种 App 执行层的提交和过期回调。刷新率在下一次起播时生效。
- [组件回归](../scripts/mio-tests/tooltip.mjs)覆盖首测取消、同轮关开、迟到量测、离屏、页面恢复、卸载和节点不可写。可控时钟下，静止原位气泡 6 秒内的锚点读取由 50 次降至 11 次，期间没有重测气泡。固定定位仍以 120ms 校正内部滚动。真机功耗和温升未测。
- Edge 159 的 Vapor 与 VDOM 发行包都验证了开关、贴边、长文、禁用、减动、动态配置、根样式撤销、长按、键盘和输入框首次点击。四向入场从 0.25 到 1.03 再回到 1，按浏览器关键帧量取的尖端漂移小于 0.01 CSS px。触摸和鼠标拖动均可回到起点，抽屉内滚动 68px 时气泡与锚点同步移动。[修正 Web Button 的重复键盘激活](../skills/cross-platform-pitfalls/references/web.md#541-web-vapor-按一次键切换两次提示)。
- 微信开发者工具基础库 3.18.3，390px 视口。安装版四向均测到缩放、回弹与复位，箭头对准锚点中心。快速开关、禁用恢复、关闭动画、外壳样式撤销、贴边配置覆盖与恢复、固定提示滚动关闭均通过。双目标拖动到两个极值再返回，文字换位数后尖头仍对齐。[工具注入的纵向手势](../skills/cross-platform-pitfalls/references/weixin.md#小程序端自动化实测注意事项)会带动页面，滚动拦截待真机验证。
- iPhone 17e / iOS 27.2 模拟器使用 Vapor 字节码。运行日志确认原生 Motion 处理四向显隐、长文折返、玻璃和无箭头。贴边与换边连续定位 17 次，期间只触发一次 `show`，没有触发 `hide`。另测未加载原生插件时的脚本回退。触摸穿透、抽屉内滚动和连续拖动仍需[真机核对](./mio-tooltip.md#demo-与验收)。

### 第九批 菜单与预览

三项均为首发组件。PopoverTrigger 已提前与 Popover 联测。ButtonMenu 和 ContextMenu 已加入[发布清单](../scripts/mio-components.json)，独立安装结果见[菜单与预览](#菜单与预览)。

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 36 [`popover-trigger`](../components/mio-popover-trigger/mio-popover-trigger.uvue) | 轻点身份、滚动让位、空菜单反馈和 Android 预排版 | 原卡按剩余时间浮起、回落反向和预览接手 | `disabled`、`motion`、`haptic`、`holdDuration` | [待验证](#popovertrigger-长按触发器)（真机与 ContextMenu 联测） · Codex-Popover · 2026-12-29 |
| 37 [`button-menu`](../components/mio-button-menu/mio-button-menu.uvue) | 空菜单、按住清空、连续勾选、子层重试和原生回退 | 自绘复用 Button、Popover 和 Menu，原生由 UIKit 接管 | 复用 Button 配置，显式属性优先 | [待验证](#buttonmenu-按钮菜单)（鸿蒙、微信运行与真机） · Codex-ButtonMenu · 2026-12-29 |
| 38 [`context-menu`](../components/mio-context-menu/mio-context-menu.uvue) | 刷新预览位置、提前取消、撤下插槽与异步重试 | 自绘复用 PopoverTrigger、Popover 和 Menu，原生由 UIKit 接管 | `contentWidth`、自适应和逐层撤销 | [待验证](#contextmenu-长按菜单)（鸿蒙、微信运行与真机） · Codex-ContextMenu · 2026-12-29 |

**批末联测**　用独立发布包组合 PopoverTrigger、Popover 和 Menu，检查锚点重定位、长按转滑选、进入子菜单和异步返回。在同一独立工程验证 ButtonMenu 的空菜单与加载状态、ContextMenu 的预览定位与取消操作，并对照两者的原生实现和自绘回退。

### 第十批 布局与导航

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 39 [`card`](../components/mio-card/mio-card.uvue) | [封面、贴边正文、独立操作与半像素分隔线](#card-卡片) | 按压与选中分离，必要动效保留即时底色 | 六项偏好逐层覆盖与撤销 | [待验证](#输入与操作) · Codex-Card · 2026-12-30 |
| 40 [`swipe-action`](../components/mio-swipe-action/mio-swipe-action.uvue) | [图文混排、全滑、原地确认和移除](#swipeaction-侧滑操作)，普通 List 统一绘制[行间线](./mio-cell.md#list-接入) | [Motion 数值轨道](./mio-component-motion.md#swipeaction-如何从跟手切到回位)驱动回位与确认，Collapse 按实高退场 | `disabled`、`divider`、`motion`、`haptic` 逐项覆盖与撤销 | [待验证](#列表与行内操作)（微信运行和真机） · Codex-SwipeAction · 2026-12-30 |
| 41 [`segmented`](../components/mio-segmented/mio-segmented.uvue) | [按值选中、动态换项与原生回退](#segmented-分段器) | [跟手与弹簧吸附](./mio-component-motion.md#segmented-如何接管滑块)，尺寸变化保留进度 | 七项偏好支持覆盖与撤销 | [待验证](#导航与翻页)（真机） · Codex-Segmented · 2026-12-30 |
| 新增 [`illustration`](../components/mio-illustration/mio-illustration.uvue) | [SVG 文件播放、暂停、定位和重播](#illustration-插画播放) | 画框随容器缩小，素材定义时间轴，离屏暂停 | `size`、`motion` 逐层覆盖与撤销 | [待验证](#加载与图片)（自定义基座与真机） · Codex-Illustration · 2026-12-31 |
| 42 [`steps`](../components/mio-steps/mio-steps.uvue) | [横纵布局、状态与内容插槽](./mio-steps.md) | [纯色填充与快速折返](#steps-步骤条) | `size`、`motion`、`disabled`、`variant` 逐层覆盖与撤销 | [待验证](#导航与翻页)（真机） · Codex-Steps · 2027-01-01 |

**批末联测**　在[通知设置](../pages/index/index.uvue)和侧滑示例中交替点整行、操作开关、横滑和竖滚，核对事件归属、按压取消与删除补位。复测分段切换和步骤快速折返。

### Card 卡片

2026-12-30，HBuilderV 5.41.2026122701-alpha。[用法](./mio-ui.md#卡片里的拖动与裁剪) · [示例](../pages/component/card.uvue) · [配置](./mio-config-provider.md) · [五端记录](#输入与操作)

- **组合**　标题与说明可上下排布，右侧 `#action` 独立响应。封面按内容裁剪两角或四角。正文缺省时移除占位，头尾之间只留一条线。零内距正文可放透明 List。默认卡片圆角 20px，内距 12px，嵌套选项采用 8px 圆角。
- **按压**　按压、点击和选中分别控制。关闭反馈仍识别滑动。禁用整卡时，开关和按钮仍可独立触发。切换表面、失焦或离页会取消未完成的操作。普通和玻璃表面由同一外壳承担[裁剪和描边](../skills/cross-platform-pitfalls/references/ios.md#卡片的原生玻璃描边呈直角)。
- **配置与回归**　[组件用例](../scripts/mio-tests/card.mjs)覆盖六个配置字段、显式 0 与 false、逐层撤销、兄弟隔离和动态插槽。[按压用例](../scripts/mio-tests/press-feedback.mjs)覆盖原生波纹、必要动效、失焦与拖动。微信开发者工具中，切换实例与局部配置后正文内距依次为 16、0、16、12、16px。
- **绘制与空闲**　Web 两种渲染模式在 1 至 4 倍屏、明暗主题下逐像素对照，卡片上下分隔线与 List 和 Tree 的可见厚度一致。100 张带标题、正文和页脚的卡片在 Web 普通渲染下，外壳内的元素总数从 1,400 降至 1,300。只改首张标题时只有该卡写入，随后 700ms 内卡片没有 DOM 变化和运行中的动画。连续挂载与卸载后窗口失焦监听恢复到原数。真机发热、功耗和触控延迟未测。

### SwipeAction 侧滑操作

**跟手与空闲复查**　判定纵滚后跳过后续移动，横滑达到行宽上限时继续判断越线和回拉。按钮数值改变才生成样式，首次播放回位或确认动画时才创建数值轨道。页面隐藏、操作清空和开始移除时释放行宽监听。微信逻辑层模拟中，160px 宽的行往返移动 187 次，按钮样式赋值从 1,122 次降为 290 次。固定时钟下，跟手、确认、回弹和中断合计 311 个采样点与改前一致。

Web 普通渲染和 Vapor 连续挂卸 8 次后，在收起、按住不动、展开和确认落稳时各采样 600ms，均未记录行内布局读取、DOM 更新或运行中的动画。拖动 15 次未读取行内布局，也未更新其他行。以上是运行负载对照，真机温升和耗电量待测。

**普通 List 的分隔线**　2027-01-01，HBuilderV 5.41 隔离工程。Edge 三倍屏，375px 浅色 VDOM 与 320px 深色 Vapor，四行共三条线，按住中间行时相邻两条融合。首行纪要从 52px 展开至约 152px，侧滑确认删除、撤销、行内开关、局部隐藏与实例恢复均通过。iOS、Android、鸿蒙和微信小程序编译通过。Android 用原生绘制替身验证波纹释放，微信用选择器替身验证换序。真机待复测。

2026-12-30，HBuilderV 5.41.2026122701-alpha。[用法](./mio-ui.md#侧滑操作) · [示例](../pages/component/swipe-action.uvue) · [专项用例](../scripts/mio-tests/swipe-action.mjs) · [五端记录](#列表与行内操作)

**整行跟手移动。** 上层任意插槽作为一个整体平移，时间、头像、标题、说明和尾部控件保持相对位置。下层操作独立排列，垂直居中。有图标时用圆钮，仅有文字时用胶囊，同侧可以混排。常态用淡色底，删除用浅红底和红色图标。

**列表外观与行高**　在 Web 普通渲染 375px 亮色和 Vapor 320px 暗色下，展开操作区后切换卡片、平铺、透明，左右两侧按钮都保持居中。勾选「展开纪要」后首行由 52px 增至 152px，按钮高度不变，触区覆盖各自所在列的全部行高。实测点按「延后」上方留白可延后，点按删除图标下方留白进入确认。撤销删除后首行恢复展开高度。

| 手势 | 画面与响应 |
| --- | --- |
| 开始侧滑 | 上层移开，靠屏幕边缘的按钮先从遮挡下露出，其余按钮依次跟上。每个按钮由小到大、由淡到实，略向上归位。进度由滑动距离驱动，停手即停，回拉沿原路径收回。 |
| 按钮全部露出 | 普通展开时松手停在操作区。继续拖动，最外侧按钮的外缘固定，内缘随手指延展。圆钮自然拉成胶囊，文字胶囊继续加宽。图标或文字保持原尺寸并始终居中，其余按钮等距平移。 |
| 继续拉过触发距离 | 最外侧按钮切换为实色，提示松手将执行该操作。松手只触发一次。回拉至恢复淡色即可取消，手势中断也不执行。仅拉长、尚未变色时松手，回到普通展开态。 |
| 轻点删除圆钮 | 其余按钮退场，删除按钮保持外缘位置，原地展开为实色「确认删除」胶囊。上层内容保持当前偏移，再点确认才提交。 |

**点按与全滑**　[示例](../pages/component/swipe-action.uvue)第一行右滑露出「完成」和标星，左滑露出「延后」和删除。最外项可用 `fullSwipe: 'execute'` 松手执行，或用 `'confirm'` 进入二次确认。省略时只展开，禁用的外项不会把全滑让给内项。点按由 `confirm` 独立控制。不可恢复的删除建议两条路径都确认。点正文撤回确认，不触发行点击。删除等待 `remove()` 完成后更新数据，撤销由示例页恢复原位置。

**当前参数**　圆钮直径 40px，双字胶囊 60 × 36px，常规触区至少 44 × 44px，按钮间距和两端留白各 8px。右侧这组展开宽 124px，第二个按钮约从 42px 开始浮现。完整动效下，按钮从 60% 放大到原尺寸并上浮 10px。左滑 34px 和 83px 时，删除与延后分别到达浮起行程的中点。全滑在完全展开后再拉 64px 时生效，额外距离不足 55px 时撤回。同一手势首次越线可轻震一次，真机手感待校准。

**动效与中断**　手指停下时按钮同时停下。回位、越界回弹和确认共用一条 [Motion 轨道](../components/mio-swipe-action/core/swipe-motion.ts)。回弹中重新接管时还原手指行程，避免重复阻尼导致跳动。必要动效保留跟手和越线提示，松手直接落位。换源和松手发生在同一轮更新时，旧触点不能提交新操作。禁用、取消和离页也会废弃未提交的全滑。加载期间同页其他行不能接管。行高退场复用 `mio-collapse`，重复移除共用一个 Promise。

**收尾复查**　展开动画初段反向接手只会收起原侧，手势途中行宽缩小不会降低这次全滑的门槛。切换行或程序化重开会清除未松手的按压。操作数据和宽度分开维护，重排保留当前确认、加载目标和自动收起时间。Web 与 iOS 27.2 模拟器在独立行上验证了自定义正文、渐变确认和异步回写。缩至 166px 时长确认占 122px，剩余 44px 仍可点按取消。

**扩展评估**　现有调用的操作区用图标、文字、颜色和禁用态即可表达。保留内置触区，便于统一处理外侧拉伸、二次确认和加载。三种 List 外观共用跟手展开，完整与必要动效均可用，暂不增加操作插槽或展开样式选项。Web 分别删除卡片首行、平铺中间行和透明末行，补位连续，撤销后位置、行高和底线恢复。继续由调用方使用稳定行键，等待单行 `remove()` 完成后更新数据，无需 List 接管退场。

**回归与空闲**　完整应用与独立安装工程均已五端编译。Edge 159 的 VDOM、Vapor 复测[越线回拉后的样式恢复](../skills/cross-platform-pitfalls/references/web.md#⑩-父级重渲染后位移复原)、行内开关、配置覆盖与撤销、失败重试和同步期间反复禁用。改动前后对首行各发送 15 次移动，均未读取行内布局，其他三行没有 DOM 写入。按住静止、展开和确认落稳后各观察 650ms 以上，行内没有 DOM 变化或运行中的浏览器动画。加载指示离屏暂停，回屏恢复，结束后卸载。真机功耗与发热未测。

### Segmented 分段器

2026-12-30，HBuilderV 5.41 Alpha。[用法](./mio-ui.md#分段器) · [示例](../pages/component/segmented.uvue) · [专项用例](../scripts/mio-tests/segmented.mjs) · [五端记录](#导航与翻页)

**选择与回写**　受控值暂时缺失时取消选中，首项可直接点选。未绑定时按值保留选择，移除或禁用当前项后静默选中首个可用项。空字符串可以作为值。用户确定新值后各发一次 `update:modelValue` 和 `change`。父级拒绝、改写、重排或切换原生与自绘都不会补发。

**跟手与吸附**　横向和纵向都从可见滑块起拖，Web 支持鼠标主键。尺寸变化按段长换算偏移和速度，松手避开禁用项。[Motion](./mio-component-motion.md#segmented-如何接管滑块) 驱动自绘弹簧，原生分支交给 UIKit。必要动效保留跟手，松手直接落位。自动化用例中 12 个实例同时吸附共用一次帧请求，全部静止或卸载后没有待处理帧。

**配置与布局**　[配置](./mio-config-provider.md#逐组件进度)覆盖 `size`、`round`、`disabled`、`motion`、`haptic`、`hover` 和 `elastic`。实例 `shape="default"` 可覆盖胶囊，旧尺寸 `default` 仍指中档。Web 与微信核对三档段高 28、32、36px，局部大档、实例中档再撤销时高度为 36 → 32 → 36px。内容定宽只采用完整量测，等价选项替换保留在途手势。

**收尾复查**　按住期间换项会丢弃旧点击，漏收松手后新单指可再次起拖。后台改标签时清除旧宽度，回到页面再量测。滑块未显示时不接管拖动。[禁用纵向分段器](../skills/cross-platform-pitfalls/references/web.md#纵向分段器禁用后仍挡住页面滚动)后可从选中项滚动页面。[原生桥接组合回归](../scripts/mio-tests/native-segmented.mjs)中首次挂载、接收、拒绝和改写选择各同步一次最终值。

**多实例与静止**　Edge 159 在 VDOM 和 Vapor 下各向预览组发送 15 次移动，拖动和吸附期间其他 12 组均无 DOM 写入。初始静止、按住不动、吸附完成和减弱动效落位后各观察 750ms，分段器没有 DOM 变化或运行中的浏览器动画。Web 与微信分别开关和叠加 `root-class`、`root-style`，左右内距和透明度可以独立撤销。

**验证范围**　完整应用和独立安装完整包的示例均通过五端编译，独立示例的 Web 同时覆盖 VDOM 和 Vapor。iOS 模拟器检查示例明暗外观，另用 UIKit 宿主验证单项与整组禁用、未选中、文字与图标更新、字形失败和销毁。真机仍需核对系统与玻璃切换、滚动抢占、轻震、发热和功耗。

### Illustration 插画播放

2026-12-31，HBuilderV 5.41.2026122701-alpha。[用法与设计稿约定](./mio-illustration.md) · [示例页](../pages/component/illustration.uvue) · [五端记录](#加载与图片)

- **静态降级**　[路径形变示例](../pages/component/static/illustration/done-morph.svg)同时包含对勾形变、圆环描边和光芒淡入。iPhone 17 模拟器 iOS 27.2 标准基座在深色、小号、2 倍速下与静态稿逐像素一致。Web VDOM 375px 浅色一致，Vapor 320px 深色的光芒边缘有少量像素色差。三处切回账号安全均恢复播放。五端入口测试覆盖静态加载、指令不启动播放、换源和损坏文件。Android、微信小程序这次只做了编译和脚本验证。
- **画框尺寸**　独立包在 Web VDOM、Vapor、微信开发者工具 3.18.1 和 iPhone 17 模拟器标准基座检查三档画框。将父容器收窄至 120px 时，画框缩到 120 × 80px。切换档位、缩放父容器、撤销自定义宽高后均保留 0.8 秒暂停位置。Web 和微信在播放中换档未重复加载。Android 的尺寸变化及 iOS、Android 自定义基座仍待实测。
- **指定初始帧与暂停**　独立安装包在 Web VDOM 和 Vapor 中验证。在 `load` 回调里先定位到 0.8 秒再暂停，Canvas 只绘制一次，未发出 `play` 或 `pause`。停帧时切换循环、倍速并重复定位到同一时间，绘制次数不变。切换到另一份 SVG 的同一时间后，新画面绘制一次。原生指令路径由[播放器测试](../scripts/mio-tests/illustration-player.mjs)模拟。
- **素材**　[设置完成](../pages/component/static/illustration/done.svg)在 1.6 秒内按顺序绘制圆环、勾和三笔光芒。末帧与[静态稿](../pages/component/static/illustration/done-static.svg)使用相同的路径。[账号安全](../pages/component/static/illustration/security.svg)用 `pathLength="1"` 归一化盾牌和指纹的描边。路径、起止时间与缓动都来自 SVG。
- **播放与资源**　[SVG 编译](../scripts/mio-tests/illustration-svg.mjs)、[播放控制](../scripts/mio-tests/illustration-player.mjs)和[平台用例](../scripts/mio-tests/illustration-platform.mjs)覆盖循环、定位、倍速、离屏、换源、错误和销毁。Canvas 仅在播放时订阅共享时钟。原生层一次接收绘制数据，脚本只在非循环播放结束时需要定时唤醒。静态文件交给图片控件。
- **构建与运行**　仓库源码和独立安装示例均通过 Android、iOS、鸿蒙、微信、Web VDOM 与 Vapor 编译。Web 检查 375px 浅色与 320px 深色下的播放、暂停、静态对照、配置和样式撤销、错误恢复。微信开发者工具基础库 3.18.1 检查包内文件、分包示例、定位、续播、换源和循环。两台 App 模拟器用标准基座检查 Canvas 回退、末帧和[虚线物理像素](../skills/cross-platform-pitfalls/references/shared.md#读取包内-svg-与-canvas-虚线缩放)。
- **离屏与停帧**　Web 两种模式中将循环播放的插画移出视口，连续 920ms 没有新绘制。回到视口后继续，手动暂停和切换静态文件均无后续绘制。[微信组件实例的相交回调](../skills/cross-platform-pitfalls/references/weixin.md#插画从零高度展开后空白离屏仍在播放)验证初始折叠、展开、移出和返回。Android 原生 View 在自然结束时固定终点，连续两次重绘与直接定位末帧的像素计数相同。
- **鸿蒙真机**　2027-01-01，华为畅享 90m Plus，HarmonyOS 7.0.0.130，API 26。签名调试 HAP 通过系统注入触摸从组件目录连续进入 10 次，复测快速换源、暂停、定位、重播、倍速和循环。页面显示原生绘制，切后台与返回的指令均定位在 1.371 秒，离页释放刷新回调。临时禁用原生挂载后，Canvas 以两倍速循环一分钟并连续换源。[虚线数组与挂载时序修复](../skills/cross-platform-pitfalls/references/harmony.md#进入插画播放或切换-svg-后整机卡住)后，两条路径均未新增应用卡死或系统渲染服务故障记录。
- **鸿蒙画面**　账号安全图停在 0.8 秒，依次切换三档和 120 × 120px 方形画框，撤销后与原中号插画区域逐像素一致。路径形变示例显示静态完成图，与静态稿的圆环边缘有少量像素差异，切回后恢复原生播放。设置完成和账号安全的原生末帧与优化前一致。
- **鸿蒙绘制开销**　[ArkTS 绘制与时钟模拟](../scripts/mio-tests/illustration-harmony.mjs)对两份 1.6 秒素材按每秒 120 次取样，每份共 193 帧（含首尾）。设置完成和账号安全每轮的图形矩阵提交次数分别从 387 和 924 降至 0，省去 5 和 8 组未使用的矩阵与填充画刷。旋转、平移和透明度继续按帧计算。次数仅反映绘制工作量，未测温度与电量。
- **原生验证边界**　[iOS](../scripts/mio-tests/illustration-ios.mjs) 和 [Android](../scripts/mio-tests/illustration-android.mjs) 在独立测试应用中运行了原生视图与绘制测试。这两端仍需在含插件的自定义基座确认 `load.renderer` 为 `native`，复测页面隐藏、长时间循环和频繁换源。

### Steps 步骤条

[示例](../pages/component/steps.uvue)可切换序号、圆点、纵向回复记录和横向纯头像。用 `items` 与 `current` 表达流程，点选请求由父级确认。标题和节点以外的附加操作与内容独立。旧版分页行为移到[设置向导私有容器](../components/user-setup/UserSetupTrack.uvue)，[公开入口迁移](./mio-steps.md#替换旧入口)需同步更换调用方式。

**状态转换**　[一条数值轨道](../components/mio-steps/core/motion.ts)先走连线，抵达后节点原地渐变上色。移除平移填色层，直接在原圆面混色。单步由 380ms 缩至 240ms，跨步上限由 700ms 缩至 420ms。每段连线用纯色填充，独立缓出，回退时沿原路收回。中途换向从现有位置继续，中间节点不补亮外环。页面隐藏、减少动态效果、换序和卸载会取消旧播放。

**线端间距**　对照过延伸到节点下方和两端留白。前者会穿过半透明外环，最终采用留白。Web 375px 明色和 320px 暗色下，序号、圆点、头像和纵向步骤的线端距节点均约 8px。四项收窄至总宽 176px 后，短线长 8px，两侧各留 4px。iOS 模拟器和微信开发者工具复测了同一组布局。

**精简对照**　用[固定时钟](../scripts/mio-tests/steps.mjs)从首项跳到末项，显式传 `process`，每次推进 16ms，共 46 次。提交选择后，4 项普通布局和 60 项滚动布局在播放期间分别重建整组数据 2 次和 43 次。改为按需读取前景并隔离绘制层后均为 0 次。采样只处理这帧跨过的区间，每个播放实例有一个时钟订阅，停稳后为 0。上述数字不代表设备温度或耗电量。

**连续操作复查**　连续改选时线头保持原位置，外环从当前亮度继续变化。全部完成后重新开始，末项外环不再闪回。按下圆点时，连线保持原有亮度。横纵布局下，序号、圆点和头像的前进、回退及折返共对照 798 个采样点。简化绘制层后，连线进度、节点填充、外环亮度和播放时序与修改前一致。

**静止与复用**　对 60 项列表连续做 46 次全量标题样式读取，返回的不同样式对象从 2760 个减少到 2 个。停稳后隐藏和恢复 10 次，动画字段的重复赋值从 2440 次降到 0 次。播放中卸载再挂载 20 轮，每次卸载后时钟订阅均归零。

**定位与组合**　固定列宽直接计算总宽和目标位置。避开[微信跨插槽锚点失效](../skills/cross-platform-pitfalls/references/weixin.md#横向滚动视口通过默认插槽接收列表时锚点未滚入)、[Web 快速返回旧位置](../skills/cross-platform-pitfalls/references/web.md#横向步骤条快速返回后停在旧位置)和 [iOS 未计算横向溢出](../skills/cross-platform-pitfalls/references/ios.md#横向步骤条已选中末项滚动区仍显示开头)。Web 与微信开发者工具实测，昵称、正文、查看或收起回复、展开文字的左边缘均在 80px。展开只增加内容高度，未触发选步。iOS 模拟器复核了对齐和默认蓝底、浅黄底的字色。外部类与行内样式分别启用、叠加和撤销后宽度与底色恢复。真机边界见[导航与翻页](#导航与翻页)。

### 第十一批 其他交互与收展

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 43 [`reaction`](../components/mio-reaction/mio-reaction.uvue) | 点赞撤回与快速切换 | 粒子重入和回位 | 颜色、粒子与轻震 | [待核对](#数值与互动) |
| 44 [`tree`](../components/mio-tree/mio-tree.uvue) | 重复提交、异步子节点与半选 | 第十一批建议将[分支收展迁至 `mio-collapse`](#收展迁移建议)，验证嵌套与滚动区高度联动 | 只读、搜索框尺寸及动效 | [待核对](#选择与分组) |
| 45 [`resize-transition`](../components/mio-resize-transition/mio-resize-transition.uvue) | 核对 Tree、Menu 等依赖与[示例离场行裁切](#各组件的分隔线待办) | [调用方迁至 `mio-collapse`](#收展迁移建议)后复测旧接口兼容性 | 先核对保留范围 | [待核对](#动效与反馈) |
| 新增 [`collapse`](../components/mio-collapse/mio-collapse.uvue) | 完整收展、保留部分高度、动态内容与嵌套 | [等高替换与逐帧通知](./mio-ui.md#内容替换与逐帧通知)，折返从当前高度接续 | `motion`、`duration`、`stiffness`、`damping`、`velocity` | [弹簧配置验证](#collapse-折叠容器) |

**Tree 行按压**　2026-12-29，Chrome VDOM、Vapor 与 iOS 26.5 模拟器复测明暗主题。实底子行的高亮向上延伸一条分隔线的高度，透明和自定义底色与底线交界处没有加深。Web 与 iOS 分别点击父行最后 1px 和子行首个 1px，选中对应节点。筛选到只剩一个节点时，高亮保持 52px。Web 另测层级缩进和收展。[按压测试](../scripts/mio-tests/press-feedback.mjs)覆盖节点移除、只读、加载和 Android 波纹回退。Android、鸿蒙、微信的实际绘制待测。

**批末联测**　检查连续点赞和保存失败回退。对照 Tree 的外层高度通知与 Menu 的直接引用，验证异步换项、嵌套收展和快速折返。调用方迁移及[高度过渡示例](../pages/component/resize-transition.uvue)回归完成前保留兼容路径。

### Collapse 折叠容器

2026-12-27，新增独立的[折叠容器](./mio-ui.md#折叠容器)。[独立示例](../pages/component/collapse.uvue)覆盖容器本身，[Text](#text-分阶段打磨)已接入行内收展。请求、加载状态和触发按钮由使用方控制。

- **弹簧配置**　[配置测试](../scripts/mio-tests/collapse.mjs)和[子菜单测试](../scripts/mio-tests/submenus.mjs)覆盖按字段继承、显式零值和撤销。五端示例编译通过。Web 在 Edge 模拟触摸下验证慢速、恢复默认、关闭动效和共享片单揭示，独立安装包验证 Menu 与 Collapse 的参数继承。新参数在小程序和 App 上的实际效果待验。
- **收尾复查**　修复完全收起途中改为部分保留时内容仍淡出、迟到量测覆盖新目标、嵌套重复过渡、[iOS 初始占位](../skills/cross-platform-pitfalls/references/ios.md#收起的子层看不见却仍然占位)和 [Web 展开落点](../skills/cross-platform-pitfalls/references/web.md#展开结束后高度回到零)。[专项测试](../scripts/mio-tests/collapse.mjs)覆盖配置撤销、折返、减少动效、隐藏后恢复与卸载。模拟时钟下 40 轮开合最多同时运行一条高度轨道，静止后归零。直接写样式时 22 帧内插槽没有重新渲染。
- **验证范围**　HBuilderV 5.38.2026112503-alpha，示例和独立安装工程均通过五端编译。iOS 27.2 模拟器和微信开发者工具验证内容从 80 增至 120px、保留 40px、完全收起、连续折返及嵌套 32 → 112 → 32px。Web VDOM 发行版在 Edge 159 模拟触摸，320px 深色与 375px 浅色下验证局部配置切换、异步加载中收起、嵌套逐帧同步、内距和描边重测。Android、鸿蒙运行及各端真机流畅度和功耗待验。

#### 内容替换复查

2026-12-27，新增实例属性 [`maxRevealHeight`](./mio-ui.md#内容替换与逐帧通知)。[限高揭示示例](../pages/component/collapse.uvue)在 156px 的滚动区将三行换成七行，揭示后恢复 364px 全高。[模拟时钟测试](../scripts/mio-tests/collapse.mjs)覆盖等高换文、自动量测、途中改上限、嵌套同步和中断。源码与独立安装包均通过五端编译。Web 和 iOS 27.2 模拟器使用独立安装包，微信开发者工具使用源码，均已验证滚动到第七行并切回前三行。Android、鸿蒙运行和各端真机待验。

2026-12-27，已开放 [`revealKey` 和 `resize-frame`](./mio-ui.md#内容替换与逐帧通知)。[内容裁切](../components/mio-collapse/core/surface.ts)与外层占位共用一条[动画轨道](../components/mio-collapse/core/motion.ts)，内容仍按自然高度排版。[通知](../components/mio-collapse/core/frames.ts)只在起播时检查订阅。修复了子层中途替换为当前高度时外层仍收到旧目标、强回弹提前到顶后换行直接跳到新高度两个问题。

- [模拟时钟回归](../scripts/mio-tests/collapse.mjs)连续替换 20 次，除初次布局外每次只读一次尺寸，插槽节点保持不变，卸载后帧订阅和尺寸监听均归零。五个编译分支分别连续换文 30 次，全程最多一条轨道。未测真机温度和功耗。
- Web、iOS 27.2 模拟器和微信开发者工具运行独立安装包，核对 52 → 52px、52 → 156px 途中改到 208px、连续替换、自动量测、关闭动效和卸载取消。微信的[订阅识别方式](../skills/cross-platform-pitfalls/references/weixin.md#自定义逐帧事件在子组件参数中不可见)需在更换框架版本后复测。Android 和鸿蒙运行待验。

#### 收展迁移建议

各组件在自己的打磨批次评估接入 `mio-collapse`，只给同一段高度安排一次动画。[Text 行内收展](#text-分阶段打磨)和 [Menu 异步揭示](#menu-异步加载)已迁移。

| 组件 | 迁移范围 | 回归重点 |
| --- | --- | --- |
| [Menu](../components/mio-menu/core/menu-sections.ts) | 加载行和结果复用同一个 Collapse，常驻行和返回行放在外面 | 同高替换、横排换行、相邻和交错返回、微信旧高度通知、Popover 定位、子面板、ButtonMenu 与 ContextMenu |
| [AvatarGroup](../components/mio-avatar-group/core/motion.ts) | [收展与增删](./mio-avatar-group.md#名单变化与收展)共用弹簧驱动，纯换序和网格开合直接更新 | 检查聚焦、昵称和名片锚点，队尾末位能否点到，快速折返后是否归位 |
| [SwipeAction](../components/mio-swipe-action/core/swipe-gear.ts) | 已用 `mio-collapse` 按实高收起删除行，保留横向手势、确认和 `remove()` 的 Promise 接口 | [专项回归](../scripts/mio-tests/swipe-action.mjs)验证 74px 行高、必要动效、重复移除、离页和卸载。Web 与 iOS 模拟器核对相邻行补位 |
| [Tree](../components/mio-tree/core/tree-bake.ts) | 留到第十一批。建议按分支处理收展，统一滚动区高度与外层通知，避免每个节点都启动一条轨道 | 检查筛选、级联与异步增补、快速折返、空态、达到 `maxHeight` 后的滚动和外层嵌套 |

Menu 以 `revealKey` 区分加载行与结果。勾选和换行沿用原来的版本。`contentHeight` 始终传区段行高之和，普通弹层和子菜单通过 `maxRevealHeight` 传入区段的可见上限。Collapse 在同一轮揭示结束时恢复全高，中途换文从当前占位接续。Menu 汇总 `resize-frame` 给出的当前占位，供 [Popover 定位](../components/mio-popover/core/popover-visibility.ts)和子面板使用。长菜单可以滚动，短菜单恢复滑选。微信外层仍使用旧过渡容器时，只通知实际高度增量，时长为零。

保留 `mio-resize-transition`，待 Tree、Menu 的旧高度通知依赖解除，再核对[高度过渡示例](../pages/component/resize-transition.uvue)、[Motion 对照页](../pages/component/motion/reference.uvue)及对应测试。

### 第十二批 滚轮与日期

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 46 [`wheel-picker`](../components/mio-wheel-picker/mio-wheel-picker.uvue) | 定位、联动与空状态 | 多列联动时核对回位归属 | 省略尺寸与显式中档、轻震 | [待核对](#日期与滚轮) |
| 47 [`wheel-picker-view`](../components/mio-wheel-picker-view/mio-wheel-picker-view.uvue) | 禁用项跳过与外部回填 | 滚动中换项和微信回位 | 轻震与父级偏好 | [待核对](#日期与滚轮) |
| 48 [`time-picker`](../components/mio-time-picker/mio-time-picker.uvue) | 时间精度与取消 | 核对滚轮回位 | 尺寸向下传递 | [待核对](#日期与滚轮) |
| 49 [`calendar`](../components/mio-calendar/mio-calendar.uvue) | 日期边界、禁用与翻月 | 复测翻页与选中切换 | 尺寸、选中形状和颜色 | [待核对](#日期与滚轮) |
| 50 [`datetime-picker`](../components/mio-datetime-picker/mio-datetime-picker.uvue) | 日期和时间联动边界 | 切换时保留当前值 | 日期外观与嵌套尺寸 | [待核对](#日期与滚轮) |

**批末联测**　从单列禁用项、联动换列测到跨月边界和时间限制，核对取消、回填和外部改值。分别验证无配置与显式中档。

### 第十三批 开关与数值

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 51 [`switch`](../components/mio-switch/mio-switch.uvue) | 异步拒绝、锁定和解除 | 自绘已接入，复测拖动与震感 | [P5b 已接入](./mio-config-provider.md#p5b-与-p5c-验证记录)，核对跟手偏好 | [待核对](#列表与行内操作) |
| 52 [`slider`](../components/mio-slider/mio-slider.uvue) | 双把手、跨档和受控回写 | 自绘已接入，复测重抓与回位 | 形状、轻震与跟手偏好 | [待核对](#数值与互动) |
| 53 [`rate`](../components/mio-rate/mio-rate.uvue) | 半星、滑动与提交 | 粒子接力和取消 | 步长归实例，核对粒子与轻震 | [待核对](#数值与互动) |

**批末联测**　对照慢拖、快速折返、越界、取消和父级拒绝回写，检查跨档或重复点击时有无多余触感，必要动效仍能表达最终值。Switch 在等待确认时加锁再解除，旧确认应失效。

### 第十四批 单选与复选

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 54 [`checkbox`](../components/mio-checkbox/mio-checkbox.uvue) | 缺值、半选及禁用态 | 勾选中途反向 | 尺寸与组禁用约束 | [待核对](#选择与分组) |
| 55 [`checkbox-group`](../components/mio-checkbox-group/mio-checkbox-group.uvue) | 全选、反选、数量限制 | 批量改选时的子项反馈 | 排列方向、只读与子项覆盖 | [待核对](#选择与分组) |
| 56 [`radio`](../components/mio-radio/mio-radio.uvue) | 重复点选和独立只读 | 选中回位与滚动取消 | 独立尺寸与组锁定 | [待核对](#选择与分组) |
| 57 [`radio-group`](../components/mio-radio-group/mio-radio-group.uvue) | 选项变化与选中值回写 | 切换时新旧项交接 | 排列方向、组禁用和只读 | [待核对](#选择与分组) |

**批末联测**　用相同选项对照单项与成组用法，检查缺值、禁用、只读和外部回写。

### 第十五批 输入与编辑

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 58 [`input`](../components/mio-input/mio-input.uvue) | 键盘、确认、清空后的焦点 | 密码强度切换和失焦 | 尺寸、形状、只读与禁用 | [待核对](#输入与操作) |
| 59 [`code-input`](../components/mio-code-input/mio-code-input.uvue) | 粘贴、提交锁定与重试 | 光标与错误反馈的启停 | 格子样式，位数留给实例 | [待核对](#输入与操作) |
| 60 [`stepper`](../components/mio-stepper/mio-stepper.uvue) | 步长、上下界与连续操作 | 收展和连续改值 | 尺寸、样式与禁用 | [待核对](#数值与互动) |

**批末联测**　串联输入、清空、发送验证码、倒计时和失败重试。检查禁用期间的重复提交、键盘焦点及步进器受控回写。回到 Tree 复测搜索框、清空和筛选。

## 全库组合回归

完成清单内存量检查并补齐[首发组件](./todo.md#mio-ui-首发范围)后，按[总待办的 11 组清单](./todo.md#全库组合回归)执行跨批联测。每组沿用组件的[五端记录](#五端记录)，补测组合时才能触发的场景。分组进度只在总待办勾选。

- 用同一组应用配置贯穿各组，再局部覆盖、逐层撤销。检查配置入口在跨页、缓存和重新挂载时的表现。
- 选能串起多批组件的操作。例如在抽屉内刷新列表、侧滑后操作开关，再关闭并重开抽屉，核对手势交接、异步回写、动画清理和配置恢复。
- 对照[发布前验收](./mio-ui.md#发布前验收)检查独立工程。确认完整包提供 PopoverTrigger、ButtonMenu 和 ContextMenu，分别验证标签解析、公共类型和运行依赖。

## 五端记录

按组合场景查证据。每格记录测试环境、实际操作与结果，长记录附链接。「待」表示本轮尚未验证。分别注明仅编译、浏览器、开发者工具、模拟器或真机。已有证据只覆盖当时的路径，缺失项、受改动影响的场景和原生回退需补测。

用同一组输入检查默认状态、长内容、明暗主题、禁用、失败恢复和连续操作。按[设计规范](../skills/mio-design/SKILL.md)保留字号与行高，检查 320px 和 375px 下的布局与触区。发现问题记入[缺陷记录](#缺陷记录与复测)，修复后回测原场景和相关组合。

### 5.41 跨端回归

2026-12-28，HBuilderV 5.41.2026122701-alpha。[构建、运行与对照记录](./uniappx-5.41.md)覆盖源码、独立 UI 与独立 Motion 三份工程。Android 和 iOS 用模拟器标准基座，微信用开发者工具，Web 用 Edge 对照 VDOM 与 Vapor。鸿蒙只验证到工程生成和 ETS 逻辑。自定义基座、HAP、真机耗电与高刷仍待验证。

### 配置入口

2026-12-22，[配置读取优化](./mio-config-provider.md#配置读取优化)后复测。Vue 3.4.21 和 3.5.45 分别运行 `node --test scripts/mio-tests/config-*.mjs`，均通过 57/57。全库 1368 项测试、配置类型检查、完整包及 Motion 独立包检查通过。

HBuilderV 5.38.2026112503-alpha 发行编译覆盖五组独立工程。分别验证源码示例仅用局部配置、发布包示例叠加应用配置、双页往返、无插件布局、首个读取者卸载。Web VDOM、微信小程序和 Android、iOS、鸿蒙 Vapor 字节码共 25 次编译全部通过。

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `config-provider` | iOS 26.5 模拟器通过，待真机 | 本轮仅编译，[P4](./mio-config-provider.md#p4-验证记录) 曾在 Android 12 真机通过 | 仅编译，待实测 | Chrome 159 通过 | 开发者工具基础库 3.18.1 通过，待真机 |

- Web、微信开发者工具和 iOS 模拟器均验证首个应用及局部读取者卸载后其余实例继续更新、局部撤销、整组替换、区域 B 隔离与连续两次跨页返回。新页只继承应用配置。
- Web 的 375px 浅色与 320px 深色视口均无横向溢出。Web 和微信逐项操作[示例](../pages/component/config-provider.uvue)，共享按钮同步切换尺寸和圆角，显式指定属性的恢复按钮保持小号与标准圆角。微信实测共享按钮高依次为 44、52、32、44px，恢复按钮始终为 32px。
- Web 与 iOS 模拟器另测无插件布局，240px 宽的父容器中，套入 Provider 前后三个子节点尺寸及横坐标一致。真机待按 [P4 步骤](./mio-config-provider.md#p4-验证记录)补测以上场景。动态主题实验使用独立插件，单独记录。

[P5 组合回归](./mio-config-provider.md#p5-回归验证)补测了禁用时的弹层出口、Switch 确认中加锁及 AvatarGroup 计数配色。Web、微信开发者工具、Android 真机和 iOS 模拟器通过，鸿蒙仅编译。Switch 的形变、触感调用与跟手偏好，Avatar 的圆角与内容过渡降级，AvatarGroup 的聚焦、收展、重排和名片锚点均有[P5 专项记录](./mio-config-provider.md#p5b-与-p5c-验证记录)。Modal 和 Sheet 分别在第 5、8 批逐项验收。

### 输入与操作

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `input` | 待 | 待 | 待 | 待 | 待 |
| `code-input` | 待 | 待 | 待 | 待 | 待 |
| `button` | 26.5 模拟器配置通过，27.2 模拟器核对表单、玻璃、拖动取消和窄屏 | 12 真机配置通过，15 模拟器核对点击、加载、禁用、手势取消与表单 | 已编译，待实测 | Chrome 159 配置和点击，Edge 159 键盘、触摸、弹层与切页通过 | 开发者工具 3.18.2 配置和点击，3.18.1 表单、加载、禁用及模拟回调通过，待真机授权 |
| [`card`](#card-卡片) | 26.5 模拟器核对玻璃描边、封面、开关、拖动取消与配置，3 倍屏细线占 2 个物理像素 | 15 模拟器本地插件基座核对原生波纹、必要动效、禁用与独立点击，2 倍屏细线占 1 个物理像素 | 编译通过，待实测 | Chrome 普通渲染与 Vapor 核对 320、375px 明暗主题、鼠标和触屏、动态插槽与配置撤销 | 开发者工具 3.18.3 核对开关、页脚按钮、滑动、正文和分隔线开关、配置撤销，待真机 |

### 列表与行内操作

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| [`list`](#list-与-listitem) | 27.2 模拟器下拉、分页重试、万条跳转和复用通过，跨段偶发空白一帧 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | Edge 159 明暗窄屏、换源、取消下拉和首尾跳转通过 | WXML 编译与发行包逻辑层模拟通过，待真机 |
| [`list-item`](#list-与-listitem) | 27.2 模拟器开关、整行、转滚动、展开及复用通过 | 编译和波纹取消脚本通过，待实测 | 字节码编译通过，待实测 | Edge 159 图标缩进、长文、独立操作与禁用通过 | 发行包模拟展开、收起和索引更新通过，待真机 |
| [`switch`](../pages/component/switch.uvue) | 26.5 模拟器尺寸通过，待真机 | 12 真机尺寸通过，待拖动 | 已编译，待实测 | Chrome 159 尺寸和异步确认通过 | 开发者工具 3.18.2 尺寸和异步确认通过，待真机 |
| [`swipe-action`](#swipeaction-侧滑操作) | 27.2 模拟器点按和全滑确认、取消、同步、窄行文案截断、禁用、全滑完成和删除撤销通过 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | Edge 159 两种渲染模式，375px 亮色、320px 暗色，三种 List 外观、独立行、减动与失败重试通过 | WXML、WXS、WXSS 编译通过，逻辑层模拟覆盖窗口变化、旧量测和手势拦截，待开发者工具与真机 |

### 选择与分组

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `checkbox` | 待 | 待 | 待 | 待 | 待 |
| `checkbox-group` | 待 | 待 | 待 | 待 | 待 |
| `radio` | 待 | 待 | 待 | 待 | 待 |
| `radio-group` | 待 | 待 | 待 | 待 | 待 |
| `tag` | [iOS 27.2 模拟器](#tag-标签)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 明暗与交互通过](#tag-标签) | 编译与插槽登记通过，待实测 |
| `tag-group` | [iOS 27.2 模拟器](#taggroup-标签组)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 明暗与交互通过](#taggroup-标签组) | 编译通过，待实测 |
| `tree` | 待 | 待 | 待 | 待 | 待 |

### 内容与布局

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `text` | [iOS 27.2 模拟器排版、收展和嵌套](#text-分阶段打磨)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [五个阶段 Edge 159 通过](#text-分阶段打磨) | 开发者工具行内收展、折返和嵌套通过，待真机 |
| `icon` | 待 | 待 | 待 | 待 | 待 |
| `badge` | [iOS 27.2 模拟器](#badge-徽标)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Chrome 明暗与连续更新通过](#badge-徽标) | 编译与插槽登记通过，待实测 |
| `divider` | [iOS 27.2 模拟器](#divider-分割线)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 通过](#divider-分割线) | 编译与插槽登记通过，待实测 |
| `space` | [iOS 27.2 模拟器](#space-间距布局)，待真机 | [Android 15 模拟器](#space-间距布局)，待真机 | 字节码编译通过，待实测 | [Edge 159 通过](#space-间距布局) | [开发者工具 3.18.1 通过](#space-间距布局)，待真机 |
| [`avatar`](../pages/component/avatar.uvue) | 26.5 模拟器尺寸、[27.2 模拟器渐变与回退](#avatar-头像)通过，待真机 | 12 真机尺寸通过 | 已编译，待实测 | Chrome 159 尺寸与圆角通过，Edge 159 [文字、渐变、回退与红点通过](#avatar-头像) | 开发者工具 3.18.2 尺寸通过，待真机 |
| [`avatar-group`](../pages/component/avatar-group.uvue) | 26.5 模拟器两种模式尺寸、按压、百人横滑收展及失败重试通过，待真机 | 旧版 12 真机两种模式尺寸通过，本轮仅编译 | 已编译，待实测 | [第七批回归](./mio-avatar-group.md#第七批打磨回归)，Edge 159 队尾折返、窄屏、减弱动效和重试通过 | 开发者工具 3.18.2 两种模式尺寸通过，3.18.1 百人收展、千人计数、名片重测与重试通过，待真机 |

### 导航与翻页

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| [`segmented`](#segmented-分段器) | iOS 27.2 模拟器明暗示例与独立 UIKit 断言通过，待真机切换原生与玻璃 | Vapor 字节码编译通过，待设备 | Vapor 字节码编译通过，待设备 | Edge 159 核对窄屏、明暗、横纵拖动、鼠标点拖、动态换项与配置撤销 | 开发者工具 3.18.3 核对点选、模拟拖动、三档高度、内容定宽、重排与配置撤销，待真机 |
| [`tabs` 边缘渐隐](./mio-ui.md#标签栏边缘渐隐) | iOS 27.2 模拟器核对 App 渐变底图与玻璃胶囊。另用 UIKit 宿主验证原生蒙版，3 倍屏下满宽渐隐最外 11 列与彩条完全一致，第 12 列色差最多 2/255。待真机 | Android 15 模拟器核对渐变底图与长标题两端，待真机 | 未签名 HAP 构建通过，待设备 | Chrome 159 验证[渐进模糊与普通渐隐](./prototypes/tabs.html)、明暗渐变背景、首尾、宽度切换、边缘起拖和点选。2 倍屏下满宽渐隐最外 8 列与底图完全一致，已用实色前景对照。待 Safari 实测 | 开发者工具 3.18.1 核对默认蒙版、局部关闭与撤销，[回退逻辑](../scripts/mio-tests/tabs-edge.mjs)通过，待真机 |
| [`tabs` 动效与轮播](#tabs-标签栏) | iOS 27.2 模拟器用独立包验证玻璃胶囊、加长、头插、反转、移除、禁用、清空与恢复，待真机 | Android 15 模拟器验证点选、拖动、空态。[OS105 真机](#android-低端机对照)验证联动、换型、长标题、增删重排与禁用项 | HBuilderV 5.38 未签名 HAP 构建通过，待设备 | Chrome 159 明暗模式，320～540px 验证点选、反向拖动、跨页打断、手动横滑后居中、长标题、动态换项、配置撤销和减少动态效果。待移动 Safari | 开发者工具 3.18.1，375px 验证长标题、增删重排、配置撤销与触摸事件注入。真机触摸和滚动交接待验 |
| [`steps`](#steps-步骤条) | iOS 27.2 模拟器复测跨步、折返、头像、展开回复与末项定位 | Vapor 字节码编译通过，待设备 | Vapor 字节码编译通过，待设备 | Chrome 159，VDOM 与 Vapor，320、375、768px 覆盖明暗、触摸、鼠标、快速折返、减少动效和配置撤销 | 开发者工具 3.18.1 复测首尾切换、头像、回复撑高及滚动定位，待真机 |
| [`swiper`](#swiper-轮播) | iOS 27.2 模拟器验证五种转场、全屏底栏、原生快选、Tabs 与日历，待真机 | Android 15 模拟器验证原生跟手和指示器换型。[OS105 真机](#android-低端机对照)验证快甩、反向重抓、首尾、快选、Tabs 与日历 | HAP 构建和 ArkTS 逻辑通过，待设备实测 | Chrome 触摸、鼠标、四边快选、边界和 Tabs 联动通过 | 开发者工具 3.18.1 验证重进页面、插槽、图层、注入拖动和短边切换数字，待真机 |

### 日期与滚轮

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `calendar` | 待 | 待 | 待 | 待 | 待 |
| `time-picker` | 待 | 待 | 待 | 待 | 待 |
| `datetime-picker` | 待 | 待 | 待 | 待 | 待 |
| `wheel-picker` | 待 | 待 | 待 | 待 | 待 |
| `wheel-picker-view` | 待 | 待 | 待 | 待 | 待 |

### 弹层与提示

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `mask` | [iOS 27.2 模拟器](#mask-遮罩)，Vapor 页内与 UIKit 条带分开验证，待真机 | Vapor 编译，待真机 | Vapor 编译、UTS 与 ArkTS 窗口替身，待真机 | Edge 159 亮暗主题与叠层通过 | 微信发行及 WXML、WXS、WXSS 编译，待真机 |
| [`modal`](../pages/component/modal.uvue) | 27.2 模拟器居中、重开和二次确认通过 | 已编译，待实测 | 已编译，待实测 | Edge 触摸、滚动与嵌套通过 | 编译产物模拟导航与底栏坐标通过，待实测 |
| [`sheet`](../pages/component/sheet.uvue) | 27.2 模拟器[首次入场](../skills/cross-platform-pitfalls/references/ios.md#541-同心卡片先闪出完整面板再入场)、反向重开、自然高度、边距和顶角切换通过 | 编译通过，待实测 | 编译通过，待实测 | Edge 抽屉、停靠、卡片与堆叠，窄屏及宽屏配置撤销、系统减少动效通过 | 编译通过，待实测 |
| [`floating-panel`](../pages/component/floating-panel.uvue) | 27.2 模拟器快速开合、退场中改档及必要动效通过，脚本模拟松手、回弹和重新抓取 | 编译通过，待实测 | 编译通过，待实测 | Edge 亮暗主题、露出量、横划、标题插槽撤销、遮罩、拖动中改档、切窗与动效切换通过 | 编译通过，待实测 |
| `sheet-stack` | 27.2 模拟器[三层开合与改高重开](../skills/cross-platform-pitfalls/references/ios.md#541-同页多个抽屉首次展开时尺寸为零)、层间距 20、0、10px 切换、先关底层再移除中层通过 | 编译通过，待实测 | 编译通过，待实测 | Edge 三层间距与撤销、逐层关闭、保留浮动面板档位通过 | 编译通过，待实测 |
| [`tooltip`](#tooltip-文字提示) | 27.2 模拟器原生与脚本路径，待真机 | 编译、原生计划测试，待实测 | 编译、原生计划测试，待实测 | Edge 159 两种渲染模式、亮暗主题、四向尖端、配置撤销和抽屉滚动通过 | 开发者工具 3.18.3 四向回弹、贴边配置、拖动对齐通过，待真机 |

2026-12-29，HBuilderV 5.41.2026122701-alpha。三种面板组件的源码工程与独立安装工程均通过五端编译，微信另验 WXML、WXS 和 WXSS。独立安装工程在 Edge 与 iOS 27.2 模拟器核对了应用、局部和实例三组卡片设置的切换与撤销，边距分别为 12、16、0px，顶角分别为 22、28、32px。Android、鸿蒙和微信另有平台配置脚本，真机手势与绘制待测。

[面板脚本](../scripts/mio-tests/sheet.mjs)复测中，宽屏每次完整打开读窗从 3 次降至 1 次，默认把手的 30 次透明度更新不再引起头部量测。另用 4 个常驻浮动面板和 20 个抽屉做压力测试，开关 100 轮后模拟静止 60 秒，没有新增定时任务或帧请求。离页后连续 20 次窗口通知未触发读窗。以上为脚本计数，真机功耗与温度待测。

### 菜单与预览

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| [`popover`](#popover-弹出层) | 27.2 模拟器核对改宽、移位、玻璃预览与原卡恢复 | 字节码编译通过，脚本覆盖原卡交接 | 字节码编译通过，待实测 | Chrome 159 核对明暗窄屏、滚动、逐级返回与延迟关闭 | 编译及 WXML、WXSS 检查通过，待实测 |
| [`popover-trigger`](#popovertrigger-长按触发器) | 27.2 模拟器核对轻点、玻璃预览、选中归位、禁用、必要动效与原卡裁剪 | 字节码编译通过，脚本覆盖慢量测和预排版撤销 | 字节码编译通过，待实测 | Edge 159 核对两种渲染模式的时长、圆角与恢复，Chrome 159 核对滑选、滚动让位、系统减少动效与后台恢复 | 模板与样式编译通过，脚本核对 WXS 拦截与释放，待实测 |
| [`menu`](#menu-异步加载) | 27.2 模拟器核对混排、同高、零时长和中途重载 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | Edge 159 核对独立菜单、混排、子面板和减少动效 | 开发者工具 3.18.1 核对揭示高度、滑选恢复和上方弹层定位 |
| [`button-menu`](#buttonmenu-按钮菜单) | 27.2 模拟器分别核对 UIKit 插件和标准基座自绘回退，含连续勾选、加载与重试 | 15 模拟器核对[窄列锚点](../skills/cross-platform-pitfalls/references/android.md#窄列里的按钮菜单超出屏幕)、清空、禁用、加载、三级重试与回显 | 字节码编译通过，待实测 | Edge 159 VDOM、Vapor 核对明暗窄屏、配置、按住换源、滑选和退场 | WXML、WXSS 离线编译通过，待运行 |
| [`context-menu`](#contextmenu-长按菜单) | 27.2 模拟器核对 UIKit 与自绘、连续勾选、重试、预览点击和后台恢复 | 15 模拟器核对两列浮起、滑选、改宽与撤销、深色重试及空菜单 | 字节码编译通过，待实测 | Edge 159 VDOM、Vapor 核对重定位、滑选、[撤下插槽](../skills/cross-platform-pitfalls/references/web.md#contextmenu-撤下预览插槽后仍有空白浮层)和卸载 | WXML、WXSS 离线编译通过，待运行 |

#### PopoverTrigger 长按触发器

2026-12-27，Codex-Popover。第 9 批提前纳入首发。[长按预览](../pages/component/popover-trigger.uvue)里的 12 张卡片共用一个控制器和预览。滑选和撤回操作集中在[长按菜单](../pages/component/context-menu.uvue)，见[独立安装用法](./mio-ui.md#长按预览)。

**2026-12-29 第九批复测**　自绘长按默认 700ms，支持 [`holdDuration`](./mio-ui.md#长按预览)。[配置回归](../scripts/mio-tests/config-popover-trigger.mjs)核对改档、逐层撤销和预排版交接。浮起前仅询问宿主当前条目能否预览，[空菜单](../scripts/mio-tests/native-context-menu.mjs)保留轻点，长按不启动浮起、量测或轻震。加载占位仍允许打开。选项渲染和长菜单滚动由 Menu 与 Popover 处理。

- **手势与异常**　按下时确定截止时间，浮起、预排版和确认共用该时间。[普通弹层缺少预览插槽](../scripts/mio-tests/popover.mjs)时原卡不浮起，量测从 1 次降至 0 次。宿主检查抛错时放弃本次长按，下次可重试。[iOS 桥接用例](../scripts/mio-tests/native-context-menu.mjs)模拟离页和系统收起菜单后缺少松手事件。清除旧触点后，复用同一触点编号的自绘轻点只触发一次点击，不再误开菜单。
- **Web**　Edge 159 模拟触摸，VDOM 和 Vapor 各在 320px、375px 切换 500、600、700ms，12 次均在设定时间后打开，关闭后原卡恢复。独立示例的[外部类圆角](../skills/cross-platform-pitfalls/references/web.md#外部类设置的圆角在长按浮起时消失)与行内圆角在浮起时均保持 24px。依次开关 3 张卡，其他卡片没有样式写入，回落后再观察 230ms 也没有新增写入。
- **示例外观**　两种 Web 渲染模式均在 320px 暗色与 375px 浅色核对「大圆角」和「淡化原卡」的单开、同时开启与撤销。两项都开时，原卡和预览同为 32px 圆角。预览接手后原卡透明度从 0.85 降至 0，关闭后恢复到 0.85。
- **iOS 与微信**　iPhone 17e / iOS 27.2 模拟器标准基座核对独立包自绘路径。外部类和行内样式均保留圆角，两次长按均打开对应预览并恢复。无预览的卡片长按不增加点击次数，随后轻点正常。微信通过 WXML、WXS 和 WXSS 编译，离线模拟触摸核对长按前放行、确认后拦截，以及松手、取消、量测超时、离页和卸载后的释放。游客 AppID 未通过开发者工具校验，未做工具内运行验证。
- **检查范围**　相关回归 268 项，全库 2139 项、配置类型和两种包的依赖检查通过。HBuilderV 5.41 Alpha 源码工程与独立安装示例均通过 iOS、Android、鸿蒙 Vapor 字节码、微信和 Web VDOM、Vapor 编译。真机滚动让位、原卡交接、触感和 iOS 原生菜单中断恢复留到 ContextMenu 联测。未实测温升与功耗。

**2026-12-27 首轮记录**

- **手势与交接**　[触摸和鼠标回归](../scripts/mio-tests/popover-trigger.mjs)覆盖松手后换卡、禁用时滑动、离页、多指、迟到量测和重按。Android 预读跨过 700ms 时，原卡量测由两次降到一次。预排版已释放时，重新建立滑选，已卸载的菜单无法再操作原卡。
- **动效与配置**　[Motion 数值轨道](../components/mio-popover-trigger/core/trigger-motion.ts)仅负责原卡缩放，复用 Popover 的定位、遮罩、预览、子菜单和滑选。[配置用例](../scripts/mio-tests/config-popover-trigger.mjs)覆盖应用、局部、平台、实例和撤销，系统减少动效也会中断回落。iOS 原生菜单由 UIKit 接管，绑定切换用脚本验证。
- **独立运行**　Chrome 159 验证 320px 暗色、触摸滑入子菜单、桌面鼠标移出、页面切后台和恢复。回落中换卡，新条目首帧为原尺寸。连续按压 4 次再打开一次预览，另外 11 张卡片的内容样式写入均为 0，回落完成后没有继续写入。iPhone 17e / iOS 27.2 模拟器[干净安装](../skills/cross-platform-pitfalls/references/ios.md#模拟器覆盖安装后仍显示旧页面)后，轻点记一集，再分别用点选和按住滑选「撤回一集」，进度 8 → 9 → 8 → 7，每次原卡均恢复。
- **检查范围**　触发器、Popover、配置、手势、原生菜单和子菜单联测 221 项，全库 1784 项，配置类型和两种包的依赖检查通过。HBuilderV 5.38 Alpha 下，安装 Mio UI 的独立示例与单装 Mio Motion 的数值轨道示例均通过五端编译。
- **待补**　Android、鸿蒙与微信仍需运行实测，重点核对列表滚动让位、低帧率时原卡交接与连续滑选。未实测真机触感、温升或功耗。

#### ButtonMenu 按钮菜单

2026-12-29，Codex-ButtonMenu。[独立包用法](./mio-ui.md#按钮菜单)和[示例](../pages/component/button-menu.uvue)增加清空后恢复选择、共享片单首次加载失败和原地重试。加载与重试由页面管理，切换演示条件、隐藏或卸载时取消未完成的请求。

- **操作与动效**　[按住时清空](../skills/cross-platform-pitfalls/references/web.md#按住菜单行时清空选项退场只剩空面板)曾让 156px 高的弹层空白退场。根菜单和子层现在沿用已经显示的布局，反向打开时读取最新选项。[回归](../scripts/mio-tests/submenus.mjs)覆盖换源、禁用、补发点击和退场期间抵达的子项。自绘按压、开合和异步揭示分别由 Button、Popover、Menu 内的 Collapse 驱动，系统路径由 UIKit 接管。
- **配置与开销**　[两条路径](../scripts/mio-tests/native-button-menu.mjs)共用 Button 的尺寸、圆角、颜色与禁用状态。500 项菜单只改标题和加载状态 20 次，脚本侧额外读取选项标题的次数从 10,000 降至 0。回退自绘后释放原生操作表。模拟 60 个宿主隐藏和恢复 10 轮，离页期间的 1,800 次更新合并为 600 次提交，各宿主每轮 1 次。卸载后没有转发迟到的选择。未测真机温升和功耗。
- **离页与恢复**　同页共用显隐状态，隐藏后暂停挂载、重试和菜单映射。离页时替换 20 次各含 500 项的选项，脚本读取标题的次数由 10,000 降到 0，返回时只读最后 500 项。[iOS 模拟器](../skills/cross-platform-pitfalls/references/ios.md#541-切回前台时未改动的原生菜单重新映射)用记录器核对插件调用，隐藏时新建或替换的按钮只在返回后挂载，数据未变时切回前台没有重新映射或提交。
- **独立运行**　Edge 159 的 320px 深色和 375px 浅色窗口验证 112px 长标题、根样式、连续勾选和三级重试。VDOM 与 Vapor 均验证键盘触发、鼠标滑选、移出取消和按住换序。iOS 27.2 标准基座与 Android 15 模拟器都从「加载失败，重试」选到「好友推荐」。另用 Xcode 临时工程加载完整包生成的 Swift 和组件快照，验证 UIKit 的勾选、异步回调路径、加载等宽、动态清空和恢复。
- **验证边界**　相关回归 332 项、全库 2,165 项、源码和发布路径的配置类型、两包依赖检查通过。HBuilderV 5.41 Alpha 下，源码工程和独立包均通过 iOS、Android、鸿蒙、微信及 Web VDOM、Vapor 编译。鸿蒙无运行目标，微信只完成编译及依赖检查。仍需在含插件的 iOS 自定义基座和各端真机核对连续操作、后台切换与系统中断。

#### ContextMenu 长按菜单

2026-12-29，Codex-ContextMenu。[独立包用法](./mio-ui.md#长按菜单)和[示例](../pages/component/context-menu.uvue)覆盖六张卡共用一个菜单。切换默认、异步、重试、空菜单，分别检查滑选、加载时取消、原位重试和轻点。请求与进度由页面管理。

- **取消与定位**　[回归](../scripts/mio-tests/native-context-menu.mjs)覆盖 iOS 长按确认前主动关闭、选项刚清空就收到展示或点击、迟到的原生回调。自绘时原卡上移 62px，调用 `refresh()` 后预览和菜单同步上移 62px。撤下预览插槽时释放原卡，取消预排版不发开关事件。
- **配置与动效**　[自绘宽度](../scripts/mio-tests/submenus.mjs)默认 250px，实测局部 216px、实例 288px 和撤销恢复。Web 在 320px 深色和 375px 浅色窗口核对滑出取消、禁用行和系统减少动效。异步加载行从 52px 展开到 260px，菜单和预览保持 8px 间距。鼠标和触摸各开关 7 次再卸载，检查时没有浮层、待执行的动画帧和计时器。
- **独立运行**　iOS 27.2 模拟器用临时基座加载独立包生成的原生插件，验证系统菜单与自绘回退、切后台后重开和子菜单选集。Android 15 模拟器核对原卡放大时两列外缘不裁切、滑选只撤回一集、深色下重试后选集，以及空菜单只响应轻点。
- **验证边界**　相关回归 276 项、全库 2,158 项、配置类型和两包依赖检查通过。HBuilderV 5.41 Alpha 下，源码示例和独立安装示例都通过 iOS、Android、鸿蒙、微信及 Web VDOM、Vapor 编译。微信离线工程解析完整包 62 个组件标签，WXML、WXSS 和依赖检查通过。鸿蒙与微信未运行，移动 Safari、真机触感、温升与功耗待实测。

#### Popover 弹出层

2026-12-27，Codex-Popover。[配置与重定位示例](../pages/component/popover.uvue)可切换必要动效、自适应宽度和按钮位置。[普通弹出层与动态锚点](./mio-ui.md#普通弹出层与动态锚点)说明插槽、实例引用与控制器的用法。

- **操作与恢复**　[默认插槽](../components/mio-popover/core/popover-visibility.ts)和菜单自动收起只关闭本轮面板。复用同一请求、退场中重开及回调中切换内容均已验证。关闭通知异常仍释放遮罩，原卡恢复时同步取消也只通知一次。
- **离页与重挂**　Chrome 切换标签页后，关闭回调尝试再打开会返回 `false`，返回原标签页仍可手动打开。自动化覆盖离页、卸载后延迟打开和 Android 切换控制器后旧预排版失效。
- **动效**　[Motion 数值轨道](../components/mio-popover/core/popover-motion.ts)驱动根面板、子层、预览与遮罩。面板默认入场 250ms，前 160ms 减速展开，后 90ms 平滑回落。关闭回弹时用完整入场时间展开。普通面板落定后开放点击，退场仍为 110ms。长按菜单延迟 48ms 展开，首指可在入场中滑选。新点击等面板和 300ms 的预览都到位后开放。切换到必要动效会完成当前开合，Android 保留原卡交接的两帧。
- **长短列表回弹**　短菜单保留 1.027 倍峰值。长菜单按缩放原点到上下边缘的较大距离计算峰值，远端最多回弹 8px，避免到达安全边界后停住。Chrome 在 390×844 窗口对照「按需滚动」的 3 集和 24 集。长列表侧向展开时峰顶连续 4 帧缩放相同的问题已消失，按钮上移后列表底边也未超出窗口。
- **定位**　Chrome 159 在 375×640 的窗口里逐帧测量片单由三行增至五行。顶部保持 430px，外框随内容增高到 202px 后启用滚动。与预期可见高度的最大偏差从 25.28px 降至 0。另测 320px 深色窄屏、长列表滚动至最后一集、遮罩拦截、系统减少动态效果与三级菜单。
- **换边与刷新**　同一窗口下，按钮顶边位于 540px 时，下方只够放一行。加载完成换到上方，面板底边保持在 532px，展开到 260px 的过程中采样 50 帧均未覆盖按钮。同一轮调用 10 次 `refresh()` 只读一次锚点。[定位回归](../scripts/mio-tests/popover.mjs)覆盖首次入场和展示期间旧坐标晚回。
- **配置与资源**　[配置回归](../scripts/mio-tests/config-popover.mjs)覆盖应用、平台、局部和实例撤销，[按钮菜单联测](../scripts/mio-tests/submenus.mjs)验证根面板和子菜单继承同一份动效配置。Chrome 实测关闭回弹后峰值为 1，改为 180ms 后可单独恢复回弹。连续 20 轮开关、反向、隐藏与卸载后，动画订阅和尺寸监听均归零。
- **独立安装**　HBuilderV 5.38 Alpha 下，UI 示例与独立 Motion 包均通过五端编译。微信 57 个组件标签都解析到对应入口。iPhone 17e / iOS 27.2 模拟器验证宽度 252 → 自适应 168 → 局部 192px，按钮右移后仍贴边。明暗主题下分别检查玻璃预览、原卡恢复和入场中切换必要动效。各端真机触感、帧稳定性和功耗待复测。

#### Menu 异步加载

2026-12-27，Codex-Menu。[独立菜单与片单示例](../pages/component/mio-menu.uvue)分别展示原位切换和弹层子菜单加载后的默认揭示效果。Menu 内部保持异步段的实例键稳定，通过 [Collapse 公开接口](./mio-ui.md#内容替换与逐帧通知)处理裁切、下滑、渐显和中断。默认与 ListItem 共用 288ms 的展开时长、562.5 的刚度和 47.5 的阻尼。页面仍只需替换 `options` 或 `children`，可用 `reveal` 调整弹簧参数和时长。

子面板逐帧调高时复用父菜单入口，入口换位、禁用或移除时仍按键重新定位。[手势回归](../scripts/mio-tests/menu.mjs)检查按下只取一次选项快照、移出再滑回不重复轻震。[菜单分段回归](../scripts/mio-tests/submenus.mjs)检查纵向滑选跳过无关段、跨段边界仍同步高亮，以及页面隐藏后取消滑选和暂停加载。ButtonMenu 和 ContextMenu 的自绘菜单共用这套处理。

「共享片单」共 12 行、624px。原先按全高揭示时，滚动区越短，面板越早撑满。现在普通弹层按最终落位扣除容器留白，子菜单扣除返回行，再按各段起始位置计算可见高度。Edge 159 下，390 × 640 和 390 × 812 两种窗口中，露出可见区 99% 的时间分别从约 82ms、133ms 变为约 333ms，与可容纳全部内容的 390 × 1112 窗口一致。微信开发者工具中可见区为 312.5px，展开后可滚动 311.5px，末项「动画电影」完整可见。iOS 27.2 模拟器和 Web 均已滚到底部并点选末项，页面回显正确。

[组件树测试](../scripts/mio-tests/submenus.mjs)挂载真实 Collapse，覆盖同键和换键、常驻行复用、横排换行、多段同时或交错返回、子菜单继承与中途返回。Web 触摸复测覆盖[独立菜单进入后立即返回](../skills/cross-platform-pitfalls/references/web.md#轻点独立菜单进入子级后立即返回)。iOS 27.2 模拟器和微信开发者工具均验证混排从 156px 展到 260px、同高替换、零时长和中途重载。微信另测按钮上方的弹层从 156px 展到 364px，列表与面板同步，底边保持贴近按钮。Android、鸿蒙运行及各端真机触摸与流畅度待验。

### 加载与图片

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| [`illustration`](#illustration-插画播放) | iOS 27.2 模拟器，独立 UIKit 绘制与标准基座 Canvas 通过 | Android 15 模拟器，独立 View 绘制、Canvas 与换源通过 | HarmonyOS 7.0.0.130 真机，HAP 原生绘制、Canvas 回退与换源通过 | VDOM 和 Vapor 两套页面交互通过 | 开发者工具 3.18.1 独立包、分包文件和播放控制通过 |
| `loading` | [iOS 27.2 模拟器](#loading-加载指示器)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 离屏、暂停与恢复通过](#loading-加载指示器) | 编译通过，待实测 |
| `load-more` | [iOS 27.2 模拟器](#loadmore-加载更多)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 四态、触摸及插槽通过](#loadmore-加载更多) | 编译通过，待实测 |
| `refresh-scroll` | [iOS 27.2 模拟器](#refreshscroll-刷新与滚动)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 触摸、定位与插槽通过](#refreshscroll-刷新与滚动) | 编译及 WXML、WXSS 通过，待实测 |
| `empty` | [iOS 27.2 模拟器](#empty-空状态)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 图文、插槽和换图通过](#empty-空状态) | 编译通过，待实测 |
| [`progress`](#progress-进度条) | 模拟器六阶段、插槽、窄轨通过，待真机 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Edge 触摸、键盘、离屏与配置撤销通过 | 编译通过，待登录实测 |
| [`progress-circle`](#progresscircle-环形进度条) | 模拟器读数、收尾、重试与同页联测通过，待真机 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Edge 三图换源、离屏、配置撤销和同页联测通过 | 编译及模板、样式检查通过，待登录实测 |
| [`image-cropper`](#imagecropper-图片裁剪) | iOS 27.2 模拟器，iPhone 17 与 iPad A16 核对手势、复原及两种倍率的成品像素，待真机 | 字节码、原生 Motion 的 Kotlin 与 D8 编译通过，待设备 | 畅享 90m Plus，API 26 真机核对缓存 PNG、JPEG 方向、超限重试、512 头像和 4∶3 导出，待相册大图 | Chrome 159 触摸，320px 深色和 375px 浅色验证读图重试、减动、缩放接管、改宽与导出 | 开发者工具 3.18.1 验证双指转单指、旋转翻转、512 头像和 4∶3 导出，待真机 |

### 数值与互动

2026-12-23，使用 HBuilderV 5.38.2026112503-alpha。独立源码工程包含 CountTo、CountDown、Stepper 和 Motion 调试页。另在空白工程安装完整发布包，使用 `createMio`、局部 Provider 和默认 easycom。两个工程都通过五端编译。全库 1459 项测试、配置类型、`mio:check`、完整 UI 与独立 Motion 构建通过。

- [可控时钟](../scripts/mio-tests/count-to.mjs)对照 29 → 30 → 29、40 → 39、999 → 1,000 → 999、中途反向、关闭动画与倒计时校准。两位变化时递增个位早 32 毫秒，递减十位早 32 毫秒，固定滚动方向仍保留该顺序。每 150 毫秒连发时两位相差 15 毫秒，50 毫秒内可读，70 毫秒时恢复清晰，112 毫秒时回稳。未变化的高位保持清晰。
- [播放和资源回归](../scripts/mio-tests/count-to-motion.mjs)验证格式相同的覆盖、撤销、快速输入、离屏、后台、卸载及三端原生桥接模拟。每 8 毫秒改值一次，80 次输入能看到中间变化且最终为 80。12 个实例中 10 个同时播放时共享一个脚本帧请求，隐藏或卸载后归零。未量测真机温度、功耗和物理刷新率。
- iPhone 17 Pro、iOS 27.2 模拟器上，首轮 49 段播放有 39 段由原生接管，10 段涉及布局变化，使用脚本时钟。关闭原生插件后 49 段均回退，末值、完成次数一致。调整字形后逐帧复测了进退位、连发、倒计时、徽标和字数。App 的单次等宽滚动使用[同位的两档柔化字形](../skills/cross-platform-pitfalls/references/ios.md#隐藏文字后同色阴影也消失)，优先提交原生位移和透明度。长按首档和连续改值改用一条 Motion 进度轨道，同一帧在同一节点同步换字、位移与虚化，回稳后释放帧订阅。Web 和微信只对变化的字形使用前景滤镜。微信开发者工具提示重新登录，实际虚化和连发跟手性待验证。
- iOS 模拟器用测试页触发实际步进器的按下与松开，逐帧对照小字号与放大读数。连续增减 28 → 40 → 28，速度峰值换字，旧数字没有叠在新数字上。浅色背景下两处读数均在停稳前恢复清晰。
- iOS 模拟器另用三处读数同步从 29 增至 65，每 150 毫秒一档，位移和换字时刻保持一致。单字虚化开启和关闭各测 4 轮，每轮约 5.95 秒，平均进程 CPU 时间分别为 1.008 秒和 0.755 秒。未测 GPU 和真机能耗。
- Web Chrome 实测浅色、深色和 320px 窄屏，覆盖长按、封顶、输入 0～100 字、格式撤销、系统减少动效和底色与字号分别切换。输入区和 `/100` 的位置在改字数时保持不变。
- Chrome 159 无头模式下，在示例页长按加减键走完 29 → 39 → 29。改动前 247 次帧采样中，64 次出现同一位新旧字同时存在，108 次有数字居中仍虚化。改动后 248 次采样中两项均为 0，两个文字节点全程复用。两次测试的帧回调间隔第 95 百分位均为 16.7 毫秒。

2026-12-24，单独复查 CountTo。[回归用例](../scripts/mio-tests/count-to-motion.mjs)覆盖收展中折返、逐位缓存、快速跨千位、错峰等待、首帧前撤回和整数计数唤醒。全库 1465 项测试、类型检查、`mio:check` 和五端编译通过。

- 连续改值时，原地折返的字沿用当前清晰度。每 8 毫秒改一次个位，千位与分隔符仍在 50 毫秒内完成收展。20 次等宽改值的可控时钟测试中，未变化的高位与窗口样式对象分别从重建 19 次和 243 次降至 0 次。
- `count` 起终点均为安全整数、显示精度为零且差值不超过 10 时，Motion 按原曲线的舍入边界安排换字。用 16 毫秒帧间隔和支持唤醒的可控时钟测试 0 → 1，原先 63 次帧回调改为换字和完成各唤醒一次。中途改值从当前插值接续，完成时间不变。
- iPhone 17 Pro、iOS 27.2 模拟器独立页同屏 9 个实例，启用插件时 4 段普通等宽滚动走原生，另 58 段由 Motion 脚本执行。关闭插件后 62 段全部回退，两轮末值和完成次数一致。Chrome 320px 独立页连续改值 29 → 39 → 29，清晰时逐个读到目标值，稳定后 500 毫秒内数字节点无更新。上述测试未量测真机功耗。

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `count-to` | 模拟器原生与回退通过，待真机 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Chrome 交互通过 | 编译通过，待登录复测 |
| [`count-down`](#countdown-倒计时) | 模拟器交互与后台恢复通过，待真机 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Edge 交互与切页通过 | 编译通过，待登录复测 |
| `slider` | 待 | 待 | 待 | 待 | 待 |
| `stepper` | 字节码编译和示例首屏通过 | 字节码编译通过 | 字节码编译通过 | Chrome 点按、长按和松手通过 | 编译通过 |
| `rate` | 待 | 待 | 待 | 待 | 待 |
| `reaction` | 待 | 待 | 待 | 待 | 待 |

### 动效与反馈

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| [`ripple`](#ripple-按压反馈) | iOS 27.2 模拟器明暗主题按压和恢复通过，待真机 | Android 15 模拟器原生对照和组件按压通过，待真机 | 字节码编译通过，待运行 | Edge 159 触摸、鼠标、滑动取消与明暗切换通过 | 编译和模拟宿主逻辑层检查通过，待视图层实测 |
| [`transition` 迁移](#第八批-弹层与提示) | 编译通过 | 编译通过 | 编译通过 | Edge 模拟响应通过 | 编译通过 |
| [`motion-transition`](#motiontransition-显隐过渡) | 模拟器通用时钟、UIKit 回归通过 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Edge 显隐、折返与偏好切换通过 | 编译和逻辑层提交对照通过，待运行 |
| [`collapse`](#collapse-折叠容器) | 模拟器收展、折返与嵌套通过 | 字节码编译通过，待运行 | 字节码编译通过，待运行 | Edge 159 明暗主题、嵌套与减少动效通过 | 开发者工具动态高度、折返与嵌套通过，待真机 |
| `resize-transition` | 待 | 待 | 待 | 待 | 待 |

## Motion 重点测试

| 场景 | 在组件里怎么触发 | 重点观察 |
| --- | --- | --- |
| 进退场中断 | Sheet、Modal、Calendar 入场中关闭，退场中重开，再切页 | 从当前帧衔接，遮罩与面板同步，旧回调不会卸载新内容 |
| 手势交接 | Slider、Switch、SwipeAction 慢拖、反向、松手再抓，穿插竖滚和第二指 | 主触点稳定，滚动能让位，取消后回位，值与事件一致 |
| 多节点联动 | Tabs 与 Swiper 快速折返，裁剪器缩放后立即拖动 | 指示器、内容、选中值同步，无首帧跳变或末帧残留 |
| 高频改值 | Progress、CountTo、CountDown 动画中改目标、重置、切后台再恢复 | 数字与图形同步，旧任务停止，结束事件次数符合约定 |
| 布局和销毁 | 多实例同时运行，内容变高、换图、旋转、列表复用、卸载再挂载 | 无串动、裁切错误、残影、重复监听或离页后持续更新 |

### 各端优先排查什么

| 平台 | 对照重点 |
| --- | --- |
| iOS | 对照 Core Animation、Swift 显示时钟和通用路径，检查中断时呈现位置、滚动竞争、高刷与低电量模式 |
| Android | 对照 Kotlin 与通用路径，检查首帧、松手停顿、区间闪烁和拖动截获，补测高刷、旧系统与发布构建 |
| 鸿蒙 | 对照 DisplaySync 与通用路径，检查节点就绪、轨道收展、提示消失和遮罩覆盖，结合录屏确认实际上屏结果 |
| Web | 对照 Web Animations 与脚本时钟，检查指针捕获丢失、移动 Safari 滚动和后台恢复 |
| 微信小程序 | 对照 WXS、视图层过渡和通用时钟，检查组件作用域、滚动让位、低端真机与后台恢复 |

### 缺陷记录与复测

先在组件 Demo 复现，再用 [Motion 调试页](../pages/component/motion.uvue)缩小范围。记录设备、系统、基座或浏览器版本、构建模式、插件可用性、实际路径、操作顺序、预期与实际表现。跳帧问题附录屏或帧间隔，事件问题附顺序和次数。已确认的平台差异同步到[跨端排障分册](../.agents/skills/cross-platform-pitfalls/SKILL.md)。

| 问题与复现证据 | 受影响组件、平台和路径 | 原因与修复 | 原场景及关联回归 | 状态 |
| --- | --- | --- | --- | --- |
| [低暗度点击穿透](../skills/cross-platform-pitfalls/references/ios.md#遮罩接近透明时点击穿透) | Mask，iOS 页内与原生合帧 | 命中层不参与渐变，仅更新绘制子层 | 零进度、0.005、透明、叠层、释放后点击下层 | 2026-12-26 模拟器通过，待真机 |
| [倒序后多出标签](../skills/cross-platform-pitfalls/references/ios.md#数字和同名字符串混排时重排后出现重复项) | TagGroup，iOS Vapor | 渲染键区分类型，事件保留渲染时的原始标识 | 同组放入数字零、字符零和空串，倒序、换项后顺序与选中值一致，旧节点不能选择新项 | 2026-12-24 模拟器通过 |
| [切换外部类名或折行后回到旧色](../skills/cross-platform-pitfalls/references/ios.md#切回圆角或禁用样式时出现旧底色) | Tag，iOS Vapor | 正文保持类名稳定，外壳类名变化时清除首次内联属性后回填 | 实底、淡底、描边、渐变和外部覆盖与新建实例对照 | 2026-12-24 模拟器通过 |
| [换页后显隐回调累积](../skills/cross-platform-pitfalls/references/web.md#列表卸载后页面显隐回调继续增加) | Tag、TagGroup，Edge 159 | 每页共享一次登记，回调只更新显隐标记 | 250 项列表重挂、首项卸载、跨页隐藏与恢复 | 2026-12-24 Web 通过 |
| [短滑误关或误改选](../skills/cross-platform-pitfalls/references/web.md#短距离滑动没有收到-touchmove) | Tag、TagGroup，Edge 159 | 移动事件可能缺失，松手时复核位置 | 触摸与鼠标移动 5px 保留点击，6px、10px 和 22px 均取消，关闭区 9px 不误关 | 2026-12-24 Web 通过 |
| [375px 视口出现 379px 滚动宽度，长文也超出容器](#space-间距布局) | Space 与 SpaceItem，Edge 159，横排换行 | 双侧负外边距超出右边界，长项不能收缩。改用左、上补偿并在换行时允许收缩 | 375px 视口无额外横向滚动，220px 长文换行，112px 两项临界换行，TagGroup 仍留 8px | 2026-12-22 已修复，待真机 |
| [首个读取者卸载后其他实例停在旧值](../skills/cross-platform-pitfalls/references/shared.md#多个组件共享-computed-时首个读取者卸载后值停在旧状态) | 本轮共享计算初版，Web Vue 3.4.21 的应用与局部配置 | 计算绑定到首个读取者，改由配置提供方管理 | [卸载重挂与跨页](#配置入口)，Vue 3.4.21、3.5.45 回归通过 | 2026-12-22 已修复，真机回归随组件进行 |

## 工期与周计划

[首发存量](./todo.md#开发顺序与工期)覆盖全部 62 个已有组件。下表沿用原工期估算，第 9 批完成两种菜单的独立安装验证后复估。

| 剩余工作 | 预计开发日 | 复核重点 |
| --- | --- | --- |
| 第 7 批联测复核 | 2～3 | 轮播与 Tabs 的真机跟手、裁剪器和头像组联测 |
| 第 8～11 批 | 4～5 | 多层手势、两种菜单的独立安装与异步返回、树的高度通知与旧过渡兼容 |
| 第 12～15 批 | 6～8 | 日期边界、连续改值、组约束、键盘与提交 |

存量首轮打磨预计还需 **12～16 个开发日**。新增组件和全库回归统一计入[首发工期](./todo.md#首发工期)，含存量真机复测及独立交付检查。
