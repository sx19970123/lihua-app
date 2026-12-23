# Mio UI 存量组件逐项打磨

**下一项是第二批 [06 Badge 徽标](#第二批-标记与文本)。** [04 Space 与 05 SpaceItem](#space-与-spaceitem) 已完成开发、五端编译和嵌套配置联测。第一批与 [09 Text](#text-分阶段打磨) 的真机及组合回归仍待补齐。

[执行方法](#每批怎么做) · [15 批总览](./todo.md#开发顺序与工期) · [逐组件验收表](#逐组件验收表) · [全库组合回归](#全库组合回归) · [五端记录](#五端记录) · [已知功能缺口](./todo.md#重点完善) · [配置字段](./mio-config-provider.md#逐组件进度) · [工期估算](#工期与周计划)

## 每批怎么做

按[组件开发规范](../skills/create-component.md)阅读当前组件源码、示例、调用方和测试，复现默认行为。把本轮状态改为「进行中」，注明窗口和日期。涉及 P6 的组件同时按[配置认领约定](./mio-config-provider.md#认领与交接)登记。保留其他窗口的工作。

| 每个组件的三件事 | 具体怎么做 | 这一项写下什么 |
| --- | --- | --- |
| 1. 增强组件能力 | 对照[已知问题](./todo.md#已核对的行为与待办)和真实用法，检查缺失的常用能力、异常恢复、插槽、类型、受控回写和事件次数。只补能复用的缺口，单页业务留给调用方 | 新增或修复的场景、兼容性和测试。能力已足够时写明保留的行为 |
| 2. 把动画迁入 Motion | 找出每段动画由谁驱动。先补行为测试，再按[动效分工](./mio-component-motion.md)迁移，复测后清理重复实现。已接入的检查打断、反向、回位和释放 | 实际执行路径和回退。静态展示、系统接管或由子组件播放时注明归属，避免重复驱动 |
| 3. 接入全局 Config | 按 [mio-config](../skills/mio-config/SKILL.md) 筛选可继承偏好。验证无配置、`createMio` 应用默认值、局部 Provider、显式 Props 和逐层撤销。保留 `false`、`0`、空字符串的语义 | 将实际字段、排除项和依据写进[配置表](./mio-config-provider.md#逐组件进度)。已有试点补测变化，无独立偏好写明原因 |

**每项结束时**，更新示例、用法和回归用例，把页首的下一项移到下一个待核对组件。执行 `npm run mio:test`、`npm run mio:check`，涉及配置类型时加跑 `tsc -p scripts/mio-tests/tsconfig.config-types.json`。按[五端记录](#五端记录)填写环境、结果和未测项。批末只联测这批组件及直接关联的调用方。若修复了公共逻辑，同步复测受影响的其他组件。

### 用第二批的 Badge 示范一次检查

打开 [Badge 示例](../pages/component/badge.uvue)，对照[源码](../components/mio-badge/mio-badge.uvue)与[候选增强项](./todo.md#针对性增强)。

1. 把数字、红点和自定义角标放在不同尺寸的头像上，检查定位、裁切、零值和超限显示，再决定是否需要开放位置或偏移。
2. 当前角标直接显示计数。先判断数字变化是否需要过渡。若新增动画，用 Motion 验证连续改值、切换红点和卸载。保留静态显示时记录原因。
3. 先评估配置候选 `max`，`value` 与 `dot` 留给实例。按[迁移示例](../skills/mio-config/references/migration.md#单字段示例)固定计数为 120，依次设置应用上限 9、局部上限 5、显式上限 0，再逐层撤销。预期显示 `99+ → 9+ → 5+ → 0+ → 5+ → 9+ → 99+`。

## 逐组件验收表

[15 批](./todo.md#开发顺序与工期)共 60 个组件，每批 3～5 个。批内按表中顺序逐个处理。先检查基础能力，再检查组合组件。等调用方迁移并通过回归后，再评估旧过渡组件能否退役。最后单独做[全库组合回归](#全库组合回归)。

名称省略 `mio-`，点击可读源码。标「源码」的 3 项暂未列入[发布清单](../scripts/mio-components.json)，只核对源码和组合使用，避免公共出口依赖包外类型。

中间三列是**待核对的场景**，候选能力和字段经核对后再决定是否开放。处理时将提示改成结论或证据链接。最右列链接到对应平台记录，状态可填「待核对」「进行中」「待验证」「受阻」「已验收」。缺设备时标明待补的平台，可继续下一项。三项都有结论且五端适用场景通过后才标已验收。P4、P5 已有成果按原范围复用。

### 第一批 配置与基础布局

01 ConfigProvider 已完成[配置读取优化](./mio-config-provider.md#配置读取优化)，用法见[组件 README](../components/mio-config-provider/README.md)。02 Icon 与 [Motion 专项](./mio-motion.md#性能与功耗专项) 同步收尾。03 Divider 已复用 Text，04 Space 与 05 SpaceItem 已完成[嵌套配置联测](#space-与-spaceitem)。

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 01 [`config-provider`](../components/mio-config-provider/mio-config-provider.uvue) | 跳过异常节点，纯插槽保留原布局 | 无可见外壳，无需动画 | [共享字段计算、组合字段继承](./mio-config-provider.md#配置读取优化)，已复测卸载、撤销与跨页隔离 | [待验证](#配置入口)（真机回归） · 2026-12-22 |
| 02 [`icon`](../components/mio-icon/mio-icon.uvue) | 光学对齐、角度与镜像 | Mio Motion 连续旋转，离屏暂停，Tree 独立控制展开 | 对齐开关、动效偏好和刷新率 | [待验证](#icon-初评)（真机与组合场景） · Codex-Icon · 2026-12-21 |
| 03 [`divider`](../components/mio-divider/mio-divider.uvue) | [两侧留线、居中换行、省略和滚动](#divider-分割线) | 线段静态绘制，滚动由 Text 驱动 | `type`、`hairline` | [待验证](#内容与布局) · Codex-Divider · 2026-12-22 |
| 04 [`space`](../components/mio-space/mio-space.uvue) | [双轴间距、按内容定宽、分布对齐](#space-与-spaceitem) | 静态 Flex 布局 | `space.gap` 整体继承 | [待验证](#内容与布局) · Codex-Space · 2026-12-22 |
| 05 [`space-item`](../components/mio-space-item/mio-space-item.uvue) | [首尾补偿、长文收缩、权重分配](#space-与-spaceitem) | 静态布局，内容动效由插槽负责 | 只取最近 Space 的布局 | [待验证](#内容与布局) · Codex-Space · 2026-12-22 |

**批末联测**　嵌套 Provider、配置探针、Space 和兄弟组件在 [Web、iOS 与微信模拟器](#space-与-spaceitem)通过切换和撤销。Android 与鸿蒙待运行，App 与微信仍需真机回归。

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

### Space 与 SpaceItem

2026-12-22，Codex-Space。[间距布局](./mio-ui.md#间距布局)保留默认横排、起始对齐和 8px 间距。新增数值、水平与垂直间距对、`inline`、`around`、`evenly` 及子项 `flex`。因 [iOS 模拟器的 Flex gap 未生效](../skills/cross-platform-pitfalls/references/ios.md#flex-容器的-gap-未生效)，继续用 SpaceItem。改由左、上两侧补偿，避免布局层向右、向下多占滚动空间。TagGroup 的普通子项保留固定 8px 间距。

- [回归测试](../scripts/mio-tests/space.mjs)覆盖预设、双轴、增删重排、方向、显式零值、嵌套、样式撤销与复用。全库 1430 项、配置类型及两种包的依赖检查通过。HBuilderV 5.38 Alpha 编译[示例](../pages/component/space.uvue)及独立安装的完整包，五端通过。微信产物核对 57 个组件入口。
- Edge 159、iPhone 17e 模拟器 iOS 27.2 Vapor 字节码、微信开发者工具基础库 3.18.1 对照。两项各宽 50px、间距 12px，容器宽 112px 同行，111px 换行。普通横排宽 220px、间距 10px，等分各 105px，权重 1 和 2 分得 70px 和 140px。竖排内容高 18px 和 26px，间距 5px，总高 49px。见[跨端边界](../skills/cross-platform-pitfalls/references/shared.md#space-的换行与内容尺寸)。
- 三端独立安装后核对八个阶段。显式 0 → 内层 `[11, 5]` → 原地改为 `[0, 6]` → 外层 `lg` → 应用平台值 → 内置 `sm` → 新应用值 9 → 恢复两层配置。平台值分别为 Web `[14, 8]`、iOS `[12, 6]`、微信 `[13, 7]`。兄弟组与嵌套组各自保持预期值。Web 用元素坐标、iOS 用截图、微信用节点坐标核对。
- Web 在 375px 视口的滚动宽度从 379px 恢复至 375px。220px 容器中开启换行后，长文从约 328px 收至 220px。320px 深色预览复测增减至空、恢复、组合外壳样式与撤销。组宽缩至 60% 且单行居中或靠右时，预览内容仍能从首项滚动到末项。两组各 200 项，改一项样式只更新该项，改局部间距仅该组更新，显式 0 后修改配置无子项样式更新。空闲、离屏、卸载与重挂期间未观察到 Space 子树动画或额外布局读取。静态组件没有定时器、观察器或 Motion 播放器。
- 待 Android、鸿蒙运行及 App、微信真机检查长文、窄屏滚动、玻璃按压边界、动态增删、功耗与温升。

### 第二批 标记与文本

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 06 [`badge`](../components/mio-badge/mio-badge.uvue) | 头像角标定位、封顶和零值 | 评估计数变化，静态时不启动 | 上限 `max`，保留 0 | [待核对](#内容与布局) |
| 07 [`tag`](../components/mio-tag/mio-tag.uvue) | 选择、关闭、禁用与触区 | 按压、选择和关闭中断 | 尺寸、圆角和可选反馈 | [待核对](#选择与分组) |
| 08 [`tag-group`](../components/mio-tag-group/mio-tag-group.uvue) | 多选限制、改选只通知一次 | 核对子项反馈，避免重复播放 | 组属性与子项覆盖、撤销 | [待核对](#选择与分组) |
| 09 [`text`](../components/mio-text/mio-text.uvue) | [手机排版、语义色、收展、复制与动效](#text-分阶段打磨) | 收展、跑马灯、扫光与换文已接入 | `motion`、`frameRate` | [待验证](#内容与布局) · Codex-Text · 2026-12-23 |

**批末联测**　对照独立 Tag 和 TagGroup 生成的标签，核对长文本换行、关闭、改选次数和组配置撤销。用现有头像检查 Badge 定位，头像改动后在第 15 批复测。

### Text 分阶段打磨

为让 Divider 复用长文本处理，提前打磨 Text，原批次编号保留。

1. **静态排版已完成开发**（2026-12-22）。[入口](../components/mio-text/mio-text.uvue)只在滚动模式挂载[跑马灯](../components/mio-text/parts/marquee.uvue)。默认换行和普通尾部省略只渲染窗口与文字。仅 Web 多行尾部省略且居中或右对齐时，[监听窗口宽度](../components/mio-text/core/clamp.ts)以防省略号被裁切。保留七档字号与行高，支持[单行和多行尾部省略、下划线、删除线](./mio-ui.md#文本展示)。
2. **内容交互已完成开发**（2026-12-22）。[真实排版量测](../components/mio-text/core/measure.ts)与[按字素截断](../components/mio-text/core/truncate.ts)用于首部、中间省略和[行内展开](../components/mio-text/parts/expandable.uvue)。[收展动效](../components/mio-text/core/expand-motion.ts)用 Motion 改变占位高度，折返沿用当前高度。选择文字和[复制原文](../components/mio-text/parts/copy.uvue)可独立开启。见[用法与事件](./mio-ui.md#行内展开与复制)。
3. **跑马灯与整段扫光已完成开发**（2026-12-22）。[跑马灯](../components/mio-text/parts/marquee.uvue)各端只保留原文和一份滚动副本。用 Motion 匀速移动一段文字加间距。[扫光](../components/mio-text/parts/shimmer.uvue)按整段字形裁切渐变。两者共用[单行量测](../components/mio-text/core/line.ts)和[播放控制](../components/mio-text/core/loop.ts)，离屏与后台暂停，主动关闭时复位。支持[应用与局部动效偏好](./mio-ui.md#应用与局部配置)。逐字与逐词动效另行评估，融合留在 Motion。
4. **文案切换已完成开发**（2026-12-22）。[`transition`](./mio-ui.md#文案切换) 默认关闭。开启后[两层文字](../components/mio-text/parts/switch.uvue)轮流占位，[换文控制](../components/mio-text/core/switch.ts)只保留最新目标。[Motion 时间线](../components/mio-text/core/switch-motion.ts)合并透明度、遮罩与可选的整段扫光。相邻更新间隔短于 130ms 且连续写入四次时直接显示最新值，安静 240ms 后恢复后续过渡。异步量测超过 80ms 时直接淡入。
5. **手机排版预设已完成开发**（2026-12-23）。[同一入口](./mio-ui.md#手机排版预设)增加 `variant`、`italic`、`mark` 和 `code`。[排版解析](../components/mio-text/core/typography.ts)复用七档字号行高、现有加粗和线条装饰。九种文字语义色与两种半透明底色统一由 [color.ts](../utils/mio/components/color.ts) 输出。控件不增加公共配置。

[排版与交互](../scripts/mio-tests/text.mjs)、[循环动效](../scripts/mio-tests/text-motion.mjs)和[文案切换](../scripts/mio-tests/text-switch.mjs)共 50 项通过。全库 1,418 项、配置类型和两包依赖检查通过。HBuilderV 5.38 独立工程使用[实际示例](../pages/component/text.uvue)完成五端发行编译。另用最小工程核对了三个 App 端的[开发编译属性警告](../skills/cross-platform-pitfalls/references/shared.md#app-开发编译提示-view-不支持网页属性)。Edge 159 在 320px、375px 视口和明暗主题下验证了以下场景。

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

**下一步**　Android、鸿蒙和微信仍需运行验证。各端真机重点检查字体替换、玻璃底可读性、末行操作命中、反向收展、长按选择和系统剪贴板。动效还要核对微信衔接、原生字形绘制、遮罩打断、鸿蒙绘制宿主、后台恢复和实际功耗。

### 第三批 加载与滚动

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 10 [`loading`](../components/mio-loading/mio-loading.uvue) | 暂停、恢复与多实例 | 循环启停和系统路径 | 颜色与原生回退 | [待核对](#加载与图片) |
| 11 [`empty`](../components/mio-empty/mio-empty.uvue) | 空结果、插画和操作位 | 核对静态及插槽边界 | 尺寸和默认布局 | [待核对](#加载与图片) |
| 12 [`load-more`](../components/mio-load-more/mio-load-more.uvue) | 失败重试与重复触发 | 核对加载图标的播放归属 | 核对是否有独立偏好 | [待核对](#加载与图片) |
| 13 [`refresh-scroll`](../components/mio-refresh-scroll/mio-refresh-scroll.uvue) | 刷新、分页和滚动冲突 | 下拉跟手、释放与回位 | 滚动条、轻震与动效 | [待核对](#加载与图片) |

**批末联测**　从首次加载切到空结果，再刷新、追加、失败重试，检查重复触发、滚动让位和离页停播。

### 第四批 数字与进度

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 14 [`count-to`](../components/mio-count-to/mio-count-to.uvue) | 精度、重置和完成事件 | 滚字中途改值 | 等宽数字和必要动效 | [待核对](#数值与互动) |
| 15 [`count-down`](../components/mio-count-down/mio-count-down.uvue) | 后台恢复与结束次数 | 显示过渡与计时分离 | 等宽数字与动效降级 | [待核对](#数值与互动) |
| 16 [`progress`](../components/mio-progress/mio-progress.uvue) | 连续上报和进度语义 | 中途改目标和读数同步 | 厚度、轨道色与动效 | [待核对](#加载与图片) |
| 17 [`progress-circle`](../components/mio-progress-circle/mio-progress-circle.uvue) | 环内内容与换图 | 圆环绘制、镂空与退场 | 样式、颜色与动效 | [待核对](#加载与图片) |

**批末联测**　在数字和进度动画中连续改值、置零、切后台再恢复，核对读数、末帧和结束事件。

### 第五批 输入与操作

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 18 [`button`](../components/mio-button/mio-button.uvue) | 长文案、加载与弹层出口 | 按压取消和原生反馈 | [P5a 已接入](./mio-config-provider.md#p5a-验证记录)，不读 motion | [待核对](#输入与操作) |
| 19 [`input`](../components/mio-input/mio-input.uvue) | 键盘、确认、清空后的焦点 | 密码强度切换和失焦 | 尺寸、形状、只读与禁用 | [待核对](#输入与操作) |
| 20 [`code-input`](../components/mio-code-input/mio-code-input.uvue) | 粘贴、提交锁定与重试 | 光标与错误反馈的启停 | 格子样式，位数留给实例 | [待核对](#输入与操作) |
| 21 [`stepper`](../components/mio-stepper/mio-stepper.uvue) | 步长、上下界与连续操作 | 收展和连续改值 | 尺寸、样式与禁用 | [待核对](#数值与互动) |

**批末联测**　串联输入、清空、发送验证码、倒计时和失败重试。检查禁用期间的重复提交、键盘焦点及步进器受控回写。

### 第六批 选择与开关

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 22 [`checkbox`](../components/mio-checkbox/mio-checkbox.uvue) | 缺值、半选及禁用态 | 勾选中途反向 | 尺寸与组禁用约束 | [待核对](#选择与分组) |
| 23 [`checkbox-group`](../components/mio-checkbox-group/mio-checkbox-group.uvue) | 全选、反选、数量限制 | 批量改选时的子项反馈 | 排列方向、只读与子项覆盖 | [待核对](#选择与分组) |
| 24 [`radio`](../components/mio-radio/mio-radio.uvue) | 重复点选和独立只读 | 选中回位与滚动取消 | 独立尺寸与组锁定 | [待核对](#选择与分组) |
| 25 [`radio-group`](../components/mio-radio-group/mio-radio-group.uvue) | 选项变化与选中值回写 | 切换时新旧项交接 | 排列方向、组禁用和只读 | [待核对](#选择与分组) |
| 26 [`switch`](../components/mio-switch/mio-switch.uvue) | 异步拒绝、锁定和解除 | 自绘已接入，复测拖动与震感 | [P5b 已接入](./mio-config-provider.md#p5b-与-p5c-验证记录)，核对跟手偏好 | [待核对](#列表与行内操作) |

**批末联测**　用相同选项对照单项与成组用法，检查缺值、禁用、只读和外部回写。Switch 在等待确认时加锁再解除，旧确认应失效。

### 第七批 列表与行内操作

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 27 [`ripple`](../components/mio-ripple/mio-ripple.uvue) | 边界裁切与触点定位 | 波纹扩散和滚动取消 | 核对绘制参数归属 | [待核对](#动效与反馈) |
| 28 [`list`](../components/mio-list/mio-list.uvue) | 分组说明与内容布局 | 静态容器核对行反馈归属 | 核对偏好是否都归行 | [待核对](#列表与行内操作) |
| 29 [`list-item`](../components/mio-list-item/mio-list-item.uvue) | 长标题、描述和内嵌操作 | 按压转滚动时取消 | 分隔线、缩进与按压开关 | [待核对](#列表与行内操作) |
| 30 [`card`](../components/mio-card/mio-card.uvue) | 封面、内距与右侧操作 | 按压与选中状态分离 | hover 显式关闭与撤销 | [待核对](#输入与操作) |
| 31 [`swipe-action`](../components/mio-swipe-action/mio-swipe-action.uvue) | 确认、加载、取消与移除 | 侧滑、回位和列表补位 | 禁用、分隔线与展开中撤销 | [待核对](#列表与行内操作) |

**批末联测**　在[通知设置](../pages/index/index.uvue)和侧滑示例中交替点整行、操作开关、横滑和竖滚，核对事件归属、按压取消与删除补位。

### 第八批 拖动与评分

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 32 [`slider`](../components/mio-slider/mio-slider.uvue) | 双把手、跨档和受控回写 | 自绘已接入，复测重抓与回位 | 形状、轻震与跟手偏好 | [待核对](#数值与互动) |
| 33 [`rate`](../components/mio-rate/mio-rate.uvue) | 半星、滑动与提交 | 粒子接力和取消 | 步长归实例，核对粒子与轻震 | [待核对](#数值与互动) |
| 34 [`reaction`](../components/mio-reaction/mio-reaction.uvue) | 点赞撤回与快速切换 | 粒子重入和回位 | 颜色、粒子与轻震 | [待核对](#数值与互动) |

**批末联测**　对照慢拖、快速折返、越界、取消和父级拒绝回写，检查跨档或重复点击时有无多余触感，必要动效仍能表达最终值。

### 第九批 导航与翻页

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 35 [`segmented`](../components/mio-segmented/mio-segmented.uvue) | 系统与自绘切换 | 指示器跟手与吸附 | 形状、弹性与轻震 | [待核对](#导航与翻页) |
| 36 [`swiper`](../components/mio-swiper/mio-swiper.uvue) | 有界翻页、循环与 Tabs 联动 | 拖动折返和吸附接管 | 动效偏好不改变逻辑页 | [待核对](#导航与翻页) |
| 37 [`tabs`](../components/mio-tabs/mio-tabs.uvue) | 长标题、禁用页与动态换项 | 指示器与轮播折返同步 | 样式、选中色与边缘渐隐 | [待核对](#导航与翻页) |
| 38 [`steps`](../components/mio-steps/mio-steps.uvue) | 步骤变化与状态表达 | 快速跨步和反向 | 必要动效仍显示当前步骤 | [待核对](#导航与翻页) |

**批末联测**　用 [Tabs 示例](../pages/component/tabs.uvue)验证滑动中反向、禁用页、窗口变宽和动态换项。核对最终页、指示器与事件次数。

### 第十批 显隐与弹窗

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 39 [`motion-transition`](../components/mio-motion-transition/mio-motion-transition.uvue) | 显隐状态与事件顺序 | 复测反向、重入和卸载 | 动效及单次刷新率 | [待核对](#动效与反馈) |
| 40 [`mask`](../components/mio-mask/mio-mask.uvue) | 点击穿透与多层遮挡 | 与面板同进同退 | 必要动效下的遮挡时机 | [待核对](#弹层与提示) |
| 41 [`modal`](../components/mio-modal/mio-modal.uvue) | 单按钮退出与确认加载 | 复测退场中重开 | 按钮布局、顺序与禁用例外 | [待核对](#弹层与提示) |
| 42 [`transition`](../components/mio-transition/mio-transition.uvue) | 盘点剩余调用方 | 迁出旧显隐路径后再评估退役 | 先核对保留范围 | [待核对](#动效与反馈) |

**批末联测**　验证遮罩与弹窗同步、退场中重开及单按钮退出。核对[验证码弹窗](../components/captcha/index.uvue)和[原版动效对照](../pages/component/motion/reference.uvue)的旧引用，迁移并回归前保留 Transition。

### 第十一批 抽屉与提示

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 43 [`sheet`](../components/mio-sheet/mio-sheet.uvue) | 键盘、滚动与关闭入口 | 拖动交接和回弹 | 边距、圆角与关闭按钮 | [待核对](#弹层与提示) |
| 44 [`sheet-stack`](../components/mio-sheet-stack/mio-sheet-stack.uvue) | 多层返回与操作范围 | 层间联动和中断 | 层间偏移及撤销 | [待核对](#弹层与提示) |
| 45 [`tooltip`](../components/mio-tooltip/mio-tooltip.uvue) | 锚点定位和边界避让 | 快速显隐、离页清理 | 位置、偏移与禁用 | [待核对](#弹层与提示) |

**批末联测**　复测抽屉滚动与拖动交接、键盘避让、逐层返回和关闭入口。另测提示锚点移动、边界避让和离页清理。

### 第十二批 滚轮与日期

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 46 [`wheel-picker`](../components/mio-wheel-picker/mio-wheel-picker.uvue) | 定位、联动与空状态 | 多列联动时核对回位归属 | 省略尺寸与显式中档、轻震 | [待核对](#日期与滚轮) |
| 47 [`wheel-picker-view`](../components/mio-wheel-picker-view/mio-wheel-picker-view.uvue) | 禁用项跳过与外部回填 | 滚动中换项和微信回位 | 轻震与父级偏好 | [待核对](#日期与滚轮) |
| 48 [`time-picker`](../components/mio-time-picker/mio-time-picker.uvue) | 时间精度与取消 | 核对滚轮回位 | 尺寸向下传递 | [待核对](#日期与滚轮) |
| 49 [`calendar`](../components/mio-calendar/mio-calendar.uvue) | 日期边界、禁用与翻月 | 复测翻页与选中切换 | 尺寸、选中形状和颜色 | [待核对](#日期与滚轮) |
| 50 [`datetime-picker`](../components/mio-datetime-picker/mio-datetime-picker.uvue) | 日期和时间联动边界 | 切换时保留当前值 | 日期外观与嵌套尺寸 | [待核对](#日期与滚轮) |

**批末联测**　从单列禁用项、联动换列测到跨月边界和时间限制，核对取消、回填和外部改值。分别验证无配置与显式中档。

### 第十三批 树与菜单收展

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 51 [`tree`](../components/mio-tree/mio-tree.uvue) | 重复提交、异步子节点与半选 | 嵌套收展、重入与高度联动 | 只读、搜索框尺寸及动效 | [待核对](#选择与分组) |
| 52 [`menu`](../components/mio-menu/mio-menu.uvue) | 子菜单和滑选 | 收展与选项切换 | 动效与轻震解耦 | [待核对](#菜单与预览) |
| 53 [`resize-transition`](../components/mio-resize-transition/mio-resize-transition.uvue) | 核对 Tree、Menu 等依赖 | 收展迁至使用方后再评估退役 | 先核对保留范围 | [待核对](#动效与反馈) |

**批末联测**　对照 Tree 的外层高度通知与 Menu 的直接引用，验证异步换项、嵌套收展和快速折返。调用方迁移及[高度过渡示例](../pages/component/resize-transition.uvue)回归完成前保留兼容路径。

### 第十四批 浮层与菜单入口

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 54 [`popover`](../components/mio-popover/mio-popover.uvue) | 预览、锚点与异步关闭 | 开合和重定位 | 宽度与自适应恢复 | [待核对](#菜单与预览) |
| 55 [`popover-trigger`](../components/mio-popover-trigger/mio-popover-trigger.uvue)（源码） | 长按与普通点击区分 | 抬升取消和滚动让位 | 长按禁用与轻震 | [待核对](#菜单与预览) |
| 56 [`button-menu`](../components/mio-button-menu/mio-button-menu.uvue)（源码） | 空菜单、加载和原生回退 | 核对内置按钮反馈 | 包装层与 Button 的优先级 | [待核对](#菜单与预览) |
| 57 [`context-menu`](../components/mio-context-menu/mio-context-menu.uvue)（源码） | 预览位置与操作取消 | 核对预览和菜单联动 | 内容宽度与撤销 | [待核对](#菜单与预览) |

**批末联测**　检查锚点重定位、长按转滑选、进入子菜单和异步返回。三项清单外组件在源码工程验证，另查发布包内的 Popover 与 Menu 能独立运行。

### 第十五批 图片与头像

| 组件 | 能力增强 | Motion 迁移 | 全局 Config | 本轮状态 |
| --- | --- | --- | --- | --- |
| 58 [`image-cropper`](../components/mio-image-cropper/mio-image-cropper.uvue) | 裁剪边界、换图与导出 | 复测镜像、旋转和缩放接管 | 核对刷新率的实际执行层 | [待核对](#加载与图片) |
| 59 [`avatar`](../components/mio-avatar/mio-avatar.uvue) | 图片失败、插槽和角标 | 复测圆角和内容切换 | [P5c 已接入](./mio-config-provider.md#p5b-与-p5c-验证记录)，复测尺寸和配色 | [待核对](#内容与布局) |
| 60 [`avatar-group`](../components/mio-avatar-group/mio-avatar-group.uvue) | 溢出计数、成员变更与名片 | 复测聚焦、重排与展开中断 | [P5c 已接入](./mio-config-provider.md#p5b-与-p5c-验证记录)，复测组内继承 | [待核对](#内容与布局) |

**批末联测**　串联裁剪、换图、加载失败和头像回退。复测 Badge 定位、头像组计数配色、展开与成员名片，再核对焦点和触区。

## 全库组合回归

完成 15 批逐项检查后，按[总待办的 11 组清单](./todo.md#全库组合回归)执行跨批联测。每组沿用组件的[五端记录](#五端记录)，补测组合时才能触发的场景。分组进度只在总待办勾选。

- 用同一组应用配置贯穿各组，再局部覆盖、逐层撤销。检查配置入口在跨页、缓存和重新挂载时的表现。
- 选能串起多批组件的操作。例如在抽屉内刷新列表、侧滑后操作开关，再关闭并重开抽屉，核对手势交接、异步回写、动画清理和配置恢复。
- 对照[发布前验收](./mio-ui.md#发布前验收)检查独立工程。只在源码工程验证清单外的三项组件，检查完整包没有引入它们的类型或运行依赖。

## 五端记录

按组合场景查证据。每格记录测试环境、实际操作与结果，长记录附链接。「待」表示本轮尚未验证。分别注明仅编译、浏览器、开发者工具、模拟器或真机。已有证据只覆盖当时的路径，缺失项、受改动影响的场景和原生回退需补测。

用同一组输入检查默认状态、长内容、明暗主题、禁用、失败恢复和连续操作。按[设计规范](../skills/mio-design/SKILL.md)保留字号与行高，检查 320px 和 375px 下的布局与触区。发现问题记入[缺陷记录](#缺陷记录与复测)，修复后回测原场景和相关组合。

### 配置入口

2026-12-22，[配置读取优化](./mio-config-provider.md#配置读取优化)后复测。Vue 3.4.21 和 3.5.45 分别运行 `node --test scripts/mio-tests/config-*.mjs`，均通过 57/57。全库 1368 项测试、配置类型检查、完整包及 Motion 独立包检查通过。

HBuilderV 5.38.2026112503-alpha 发行编译覆盖五组独立工程。分别验证源码示例仅用局部配置、发布包示例叠加应用配置、双页往返、无插件布局、首个读取者卸载。Web VDOM、微信小程序和 Android、iOS、鸿蒙 Vapor 字节码共 25 次编译全部通过。

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `config-provider` | iOS 26.5 模拟器通过，待真机 | 本轮仅编译，[P4](./mio-config-provider.md#p4-验证记录) 曾在 Android 12 真机通过 | 仅编译，待实测 | Chrome 159 通过 | 开发者工具基础库 3.18.1 通过，待真机 |

- Web、微信开发者工具和 iOS 模拟器均验证首个应用及局部读取者卸载后其余实例继续更新、局部撤销、整组替换、区域 B 隔离与连续两次跨页返回。新页只继承应用配置。
- Web 的 375px 浅色与 320px 深色视口均无横向溢出。Web 和微信逐项操作[示例](../pages/component/config-provider.uvue)，共享按钮同步切换尺寸和圆角，显式指定属性的恢复按钮保持小号与标准圆角。微信实测共享按钮高依次为 44、52、32、44px，恢复按钮始终为 32px。
- Web 与 iOS 模拟器另测无插件布局，240px 宽的父容器中，套入 Provider 前后三个子节点尺寸及横坐标一致。真机待按 [P4 步骤](./mio-config-provider.md#p4-验证记录)补测以上场景。动态主题实验使用独立插件，单独记录。

[P5 组合回归](./mio-config-provider.md#p5-回归验证)补测了禁用时的弹层出口、Switch 确认中加锁及 AvatarGroup 计数配色。Web、微信开发者工具、Android 真机和 iOS 模拟器通过，鸿蒙仅编译。Switch 的形变、触感调用与跟手偏好，Avatar 的圆角与内容过渡降级，AvatarGroup 的聚焦、收展、重排和名片锚点均有[P5 专项记录](./mio-config-provider.md#p5b-与-p5c-验证记录)。Modal 和 Sheet 分别在第 10、11 批逐项验收。

### 输入与操作

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `input` | 待 | 待 | 待 | 待 | 待 |
| `code-input` | 待 | 待 | 待 | 待 | 待 |
| `button` | 26.5 模拟器配置通过，待真机 | 12 真机配置通过，待触摸 | 已编译，待实测 | Chrome 159 配置和点击通过 | 开发者工具 3.18.2 配置和点击通过，待真机 |
| `card` | 待 | 待 | 待 | 待 | 待 |

### 列表与行内操作

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `list` | 待 | 待 | 待 | 待 | 待 |
| `list-item` | 待 | 待 | 待 | 待 | 待 |
| [`switch`](../pages/component/switch.uvue) | 26.5 模拟器尺寸通过，待真机 | 12 真机尺寸通过，待拖动 | 已编译，待实测 | Chrome 159 尺寸和异步确认通过 | 开发者工具 3.18.2 尺寸和异步确认通过，待真机 |
| `swipe-action` | 待 | 待 | 待 | 待 | 待 |

### 选择与分组

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `checkbox` | 待 | 待 | 待 | 待 | 待 |
| `checkbox-group` | 待 | 待 | 待 | 待 | 待 |
| `radio` | 待 | 待 | 待 | 待 | 待 |
| `radio-group` | 待 | 待 | 待 | 待 | 待 |
| `tag` | 待 | 待 | 待 | 待 | 待 |
| `tag-group` | 待 | 待 | 待 | 待 | 待 |
| `tree` | 待 | 待 | 待 | 待 | 待 |

### 内容与布局

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `text` | [iOS 27.2 模拟器排版与状态切换](#text-分阶段打磨)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [五个阶段 Edge 159 通过](#text-分阶段打磨) | 发行与模板样式编译通过，待实测 |
| `icon` | 待 | 待 | 待 | 待 | 待 |
| `badge` | 待 | 待 | 待 | 待 | 待 |
| `divider` | [iOS 27.2 模拟器](#divider-分割线)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 通过](#divider-分割线) | 编译与插槽登记通过，待实测 |
| `space` | [iOS 27.2 模拟器](#space-与-spaceitem)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 通过](#space-与-spaceitem) | [开发者工具 3.18.1 通过](#space-与-spaceitem)，待真机 |
| `space-item` | [iOS 27.2 模拟器](#space-与-spaceitem)，待真机 | 字节码编译通过，待实测 | 字节码编译通过，待实测 | [Edge 159 通过](#space-与-spaceitem) | [开发者工具 3.18.1 通过](#space-与-spaceitem)，待真机 |
| [`avatar`](../pages/component/avatar.uvue) | 26.5 模拟器尺寸通过，待真机 | 12 真机尺寸通过 | 已编译，待实测 | Chrome 159 尺寸与圆角通过 | 开发者工具 3.18.2 尺寸通过，待真机 |
| [`avatar-group`](../pages/component/avatar-group.uvue) | 26.5 模拟器两种模式尺寸通过，待真机 | 12 真机两种模式尺寸通过 | 已编译，待实测 | [首轮验证](./mio-avatar-group.md#首轮验证)，Chrome 159 组内形状、间距和展开通过 | 开发者工具 3.18.2 两种模式尺寸通过，待真机 |

### 导航与翻页

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `segmented` | 待 | 待 | 待 | 待 | 待 |
| `tabs` | 待 | 待 | 待 | 待 | 待 |
| `steps` | 待 | 待 | 待 | 待 | 待 |
| `swiper` | 待 | 待 | 待 | 待 | 待 |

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
| `mask` | 待 | 待 | 待 | 待 | 待 |
| `modal` | 待 | 待 | 待 | 待 | 待 |
| `sheet` | 待 | 待 | 待 | 待 | 待 |
| `sheet-stack` | 待 | 待 | 待 | 待 | 待 |
| `tooltip` | 待 | 待 | 待 | 待 | 待 |

### 菜单与预览

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `popover` | 待 | 待 | 待 | 待 | 待 |
| `popover-trigger` | 待 | 待 | 待 | 待 | 待 |
| `menu` | 待 | 待 | 待 | 待 | 待 |
| `button-menu` | 待 | 待 | 待 | 待 | 待 |
| `context-menu` | 待 | 待 | 待 | 待 | 待 |

### 加载与图片

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `loading` | 待 | 待 | 待 | 待 | 待 |
| `load-more` | 待 | 待 | 待 | 待 | 待 |
| `refresh-scroll` | 待 | 待 | 待 | 待 | 待 |
| `empty` | 待 | 待 | 待 | 待 | 待 |
| `progress` | 待 | 待 | 待 | 待 | 待 |
| `progress-circle` | 待 | 待 | 待 | 待 | 待 |
| `image-cropper` | 待 | 待 | 待 | 待 | 待 |

### 数值与互动

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `count-to` | 待 | 待 | 待 | 待 | 待 |
| `count-down` | 待 | 待 | 待 | 待 | 待 |
| `slider` | 待 | 待 | 待 | 待 | 待 |
| `stepper` | 待 | 待 | 待 | 待 | 待 |
| `rate` | 待 | 待 | 待 | 待 | 待 |
| `reaction` | 待 | 待 | 待 | 待 | 待 |

### 动效与反馈

| 组件 | iOS | Android | 鸿蒙 | Web | 微信小程序 |
| --- | --- | --- | --- | --- | --- |
| `ripple` | 待 | 待 | 待 | 待 | 待 |
| `transition` | 待 | 待 | 待 | 待 | 待 |
| `motion-transition` | 待 | 待 | 待 | 待 | 待 |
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
| [375px 视口出现 379px 滚动宽度，长文也超出容器](#space-与-spaceitem) | Space 与 SpaceItem，Edge 159，横排换行 | 双侧负外边距超出右边界，长项不能收缩。改用左、上补偿并在换行时允许收缩 | 375px 视口无额外横向滚动，220px 长文换行，112px 两项临界换行，TagGroup 仍留 8px | 2026-12-22 已修复，待真机 |
| [首个读取者卸载后其他实例停在旧值](../skills/cross-platform-pitfalls/references/shared.md#多个组件共享-computed-时首个读取者卸载后值停在旧状态) | 本轮共享计算初版，Web Vue 3.4.21 的应用与局部配置 | 计算绑定到首个读取者，改由配置提供方管理 | [卸载重挂与跨页](#配置入口)，Vue 3.4.21、3.5.45 回归通过 | 2026-12-22 已修复，真机回归随组件进行 |

## 工期与周计划

原估算为 **18～25 个开发日**。第一批结束后，按三项工作和五端复测的实际耗时重估。按每周 5 个开发日计算，四周约 20 天，必要时延至第五周。Motion 引擎专项、已交付的头像开发和后续 Select 单独估算。设备齐备、已有验证可直接复用时约 15 天，多端原生执行层需要反复修复时约 30～35 天。

每周按实际完成的组件和未测平台更新进度。批次反映依赖顺序，复杂组件可以跨周。全库组合回归单独预留时间。

| 进度 | 本段工作 | 复核重点 |
| --- | --- | --- |
| 第 1～4 批 | 配置、布局、标记、加载、数字与进度 | 确认共用的展示、反馈和数值更新行为，记录首批耗时 |
| 第 5～8 批 | 输入、选择、列表与手势 | 外部回写、滚动取消、状态切换和触感 |
| 第 9～12 批 | 导航、弹层、滚轮与日期 | 页面联动、中断、嵌套滚动与系统回退 |
| 第 13～15 批 | 树与菜单收展、浮层入口、图片与头像 | 旧调用方迁移、菜单层级、换图与名片定位 |
| 全库组合回归 | 11 组跨批场景、配置入口和独立交付 | 汇总五端证据、复测公共缺陷和性能，对照发布包 |

各项工作量初估为功能与 API 5～7 天、视觉与交互 3～4 天、Motion 接入 4～6 天、五端测试与适配 5～7 天、Motion 底层修复 3～5 天、全库回归与交付检查 2～3 天。开发时同步接入和实测，同一次修复可覆盖多个组件，以上估算有重叠。每周根据已验收的组件、剩余平台和阻塞缺陷调整，按验收结果决定何时恢复新增。
