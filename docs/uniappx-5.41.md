# uni-app x 5.41 优化与验证

2026-12-28，依据 [HBuilderV 5.41.2026122701-alpha 更新日志](https://doc.dcloud.net.cn/hbuilderv/changelog/ReleaseNote_alpha.html#_5-41-2026122701-alpha)扫描并按收益逐项改动。**App 优先减少循环动效的离屏量测。Web 已修复 Vapor 下拉刷新和轮播重新订阅，万行列表的已挂载行数明显下降。** 保留宿主原有 Web 渲染配置和旧版回退，升级验收见[待办](./todo.md#uni-app-x-541-适配与复测)。

## 构建和运行范围

| 工程 | Android、iOS、鸿蒙 | 微信 | Web VDOM / Vapor |
| --- | --- | --- | --- |
| 当前源码和示例 | Vapor 字节码、鸿蒙 ArkTS 目标均通过 | 编译通过 | 发行构建通过 |
| 空工程只安装 [Mio UI 完整包](./mio-ui.md#在新项目里使用) | 同上，按平台引入原生插件 | 60 个组件的入口与 JS、WXML、JSON 均解析到模块内 | 两版下拉均只提交一次，Sheet 可打开 |
| 空工程只安装 [Motion 独立包](./mio-motion.md) | 同上，只引入 Motion 原生插件 | 编译通过 | 两版实际播放走 `web` 路径并完成 |

- Node 24.24.0 下 `npm run mio:test` 通过 2,040 项。`mio:check`、`mio:build`、`motion:build`、`theme` 和 `theme:check` 通过。完整包 60 个组件、666 个文件，独立包 106 个文件。
- Android 15 AOSP 模拟器（API 35）、iPhone 17e / iOS 27.2 模拟器分别在 5.41 标准基座实跑临时示例和两个独立包。独立 UI 包切换标签后下拉虚拟列表，打开 Sheet 用关闭按钮退出，重开后点遮罩退出，再下拉普通列表。两端计数均为 0 → 1 → 2。Motion 独立包显示 `script done`。另用仓库的 Android 和 UIKit 原生宿主验证 Kotlin 与 Swift 实现。Swift 与 TypeScript 的 111 条轨道和 6 个联动场景共 6,626 个采样点一致，Web 浏览器 Motion 用例 8 项通过。
- 鸿蒙为编译器生成工程和 UTS 插件产物，另有 19 项 ETS 逻辑测试。未运行 DevEco 的 CompileArkTS、HAP 打包、签名或设备绘制。尚需用[规则版本 3](https://doc.dcloud.net.cn/uni-app-x/app-vapor.html#compiler-rule-version)的自定义基座验证插件加载和冷启动。
- Web 使用 macOS 无头 Edge 159.0.4402.72、390 × 844、DPR 2，模拟触摸和鼠标滚轮。微信使用开发者工具、基础库 3.18.1。均待真机验证，尤其是移动 Safari、原生手势和能耗。

2026-12-29，Space 移除单项组件后，完整包为 59 个组件、664 个文件，Motion 独立包仍为 106 个文件。上表记录首次升级时的安装验证。

## 1　App 离屏检测

[共享可见性逻辑](../shared/mio/progress/visibility.ts)在播放期间优先使用 [uni.createIntersectionObserver](https://doc.dcloud.net.cn/uni-app-x/api/create-intersection-observer.html)。按组件实例观察，首次等待最多 500ms。API 缺失、创建异常、首报超时或比例无效时先断开，再恢复原来的共享量测。换节点、停播和卸载会作废旧回调。[旋转图标用例](../scripts/mio-tests/icon-spin.mjs)覆盖首报、离屏、重入、异常和释放。

用[仓库测试环境](../scripts/mio-tests/runtime.mjs)执行 Android 分支。模拟 375 × 640 窗口、8 个 24 × 24 节点，左边距 10px。初始挂载后推进 40 个 250ms，每轮等待微任务完成。观察路径在挂载时各发一次相交结果，随后保持静止。

| 10 秒内的状态 | 旧路径读节点 / 窗口次数 | 观察路径读节点 / 窗口次数 |
| --- | ---: | ---: |
| 静止可见，top = 70 | 320 / 40 | 0 / 0 |
| 稳定离屏，top = 1400 | 160 / 20 | 0 / 0 |
| 停止跟踪 | 0 / 0 | 0 / 0 |

两个 App 模拟器在嵌套滚动、换节点、卸载场景检查了 Icon、Text、Progress、ProgressCircle、Swiper 和短时的 Badge、CountTo。未观察到有效订阅与脚本轮询并行。零缓冲的 Swiper 和 ProgressCircle 等到入屏才恢复。64px 缓冲在距底部 32px 时，[Android 已提前恢复](../skills/cross-platform-pitfalls/references/android.md#541-滚动区的相交边界)，[iOS 嵌套滚动仍等待入屏](../skills/cross-platform-pitfalls/references/ios.md#541-嵌套滚动的相交首报和提前量)。

表中仅统计可见性判断的周期性脚本读数。进度组件自身的尺寸量测、退场检查仍保留。观察器创建成本、原生判断、真机耗电和高刷表现需要另测。

## 2　Web 万行列表和交互

同一份 5.41 源码，两种模式各 4 轮，交替先后顺序。每次新开[数据列表示例](../pages/component/list-data.uvue)，从默认分页依次点下表四项，不展开行。按 `.mio-list-cell` 计已挂载行。从按下前到松手后 900ms 取 Chromium 的 `TaskDuration` 增量，按住约 55ms。

| 操作 | 两版实际可见行 | 已挂载行数 VDOM → Vapor | 主线程任务耗时中位数 VDOM → Vapor |
| --- | --- | ---: | ---: |
| 一万条 | 1～9 | 136 → 15 | 174 → 40.5 ms |
| 到中间 | 5001～5009 | 172 → 22 | 286 → 20 ms |
| 到末尾 | 9992～10000 | 110 → 15 | 78.5 → 18 ms |
| 回到开头 | 1～9 | 92 → 15 | 62.5 → 9.5 ms |

中间位置的全页元素数从 2,503 降至 399。时间反映观测窗口内主线程累计工作量，包含框架缓存范围差异，不能换算为等待时长、帧率或整站提速倍数。Vapor 入口 JS 单文件 gzip 后约多 21KB。另测展开第一行后两轮跨段跳转，两版均保留展开状态，中间可见范围一致。[远距离跳转修正](../components/mio-list/core/web.ts)继续保留。

- **刷新和分页**　[改前四个场景均未触发](../skills/cross-platform-pitfalls/references/web.md#541-web-vapor-能滚动和分页下拉不触发刷新)。现在 Vapor 的 [RefreshScroll 和 List](../shared/mio/refresh-vapor.ts)共用手势和原有[请求管理](../shared/mio/refresh-request.ts)。两版整页、局部和 Sheet 从第 1 批到第 2 批，虚拟列表只刷新一次。整页分页 24 → 48 条。局部刷新失败可重试，途中换源无旧数据写回，分页失败重试 14 → 28 条。短拉、横滑、回撤、取消、多指、离开窗口和卸载另有[回归测试](../scripts/mio-tests/refresh-request.mjs)。
- **浮层滚动**　滚动边界覆盖直接滚动节点和旧版内部节点。长内容 Modal、Popover、子菜单滚到底后继续滑动和滚轮，背景偏移保持 0。Sheet 内层分页滚到 1,693px 后继续触摸上滑、滚轮下滚，外层仍在 0。内层回顶刷新时外层数据不变。
- **动效和事件**　[Swiper 重新订阅](../components/mio-swiper/core/config.ts)后恢复进度，解绑期间不发回调。Tabs 拖动时指示器跟随，取消后回原位，再左滑和右滑均与内容同步。Collapse 可停发并恢复高度通知。Slider 步长由 10 改为 20，内部刻度 9 → 4，取消不提交。轮播反向和卸载重挂后无残留浏览器动画。禁用 `Element.prototype.animate` 再测取消、反向和卸载重挂，两版均能回退。

## 3　按帧调度、键盘和鸿蒙动画

- **按需申请帧**　[Sheet 开合补间](../shared/mio/sheet/core/sheet-motion.ts)在 Android、iOS 和 Web 有完整帧接口时使用 `requestAnimationFrame`，只保留下一帧，反向或销毁时取消。原有 Motion 原生时钟、弹簧、微信和鸿蒙定时器路径保留。Android 模拟器的 240px 面板连续开合三轮，打开 350～368ms，关闭 215～218ms，写入间隔中位数 17ms。该轮最大采样间隔 20ms，旧定时器对照中出现过 34ms。反向后只落到最后目标，遮罩与面板无不同步记录，静止期无写入。此为样例脚本时间，与屏幕实际呈现和系统 VSync 收益分开看。
- **键盘避让**　Android 和 iOS 系统已有避让，未叠加面板平移。[宽屏 Sheet](../shared/mio/sheet/core/sheet-window-sync.ts)仅在显示期间监听[键盘动画](https://doc.dcloud.net.cn/uni-app-x/api/keyboard.html)。动画中忽略纯高度抖动，保留宽度与转向变化。键盘收起时校准，800ms 没有结束事件则恢复原判断。模拟器上交替聚焦底部输入框，Android 高度通知可早于开始，iOS 可晚于结束。iPad Pro 11 英寸（M5）关闭重开后恢复居中。[自动测试](../scripts/mio-tests/sheet.mjs)覆盖动画中 20 次尺寸通知、结束、丢事件、旋转和关闭重开。
- **鸿蒙 Motion**　[输出层](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionOutput.ets)只为使用变换的层创建缓存，纯透明度层跳过其他通道检查。两相邻拍平节点的 CSS 过渡、`UniElement.animate` 和 Motion 对照工程已过 5.41 前端编译。[逻辑测试](../scripts/mio-tests/motion-harmony.mjs)覆盖写入、反向、取消和释放。未确认中间帧、裁切和独立原生绘制层，继续保留模板的显式分层。

## 4　主题和排版

- [应用级默认值](./mio-ui.md#在新项目里使用)由宿主选择开启。本仓库在 Vapor 用 `:root`，VDOM 继续用 `page`。独立安装默认 `page`，内置 `--uni-*` 配色映射须单独开启。避免在 App 变量里再引用 `var()`。[主题脚本](../scripts/theme.mjs)从同一份明暗色板输出色值。
- 临时工程同时开启两项，Android、iOS 模拟器上局部宽度 120 → 52 → 120px，第二页切暗色后返回，缓存页保持暗色。两种 Web 模式验证明暗主色和覆盖撤销。微信已核对生成的 `page` 规则，尚未验证每种原生控件是否消费映射变量。
- 独立 UI 包在两个 App 模拟器按浅色 → 深色 → 跟随系统 → 深色 → 浅色复测。输入框、验证码和步进器延迟回填后可清空，分别能聚焦，禁用输入框点击不弹键盘。Button、Loading 和内置 WheelPicker 随主题更新，滚轮保持选中「上海」。深色下拉刷新只发 1 次，完成后提示收起。Avatar 在对象式绑定和动态插槽之间切换后恢复原文字。
- [Space](../components/mio-space/README.md) 在 5.41 直接使用 Flex 行列间距。TagGroup 和示例页直接放置子项。2026-12-29 复测 Android 15 与 iOS 27.2 模拟器、微信开发者工具及 Web 两种渲染模式，横排、换行、竖排和分宽通过。鸿蒙已编译，运行待验。详见[实验页](../pages/laboratory/space-gap.uvue)和[跨端记录](../skills/cross-platform-pitfalls/references/shared.md#space-的换行与内容尺寸)。
- 两个 App 模拟器的基础布局对照里，260px 容器的 30% 最小宽度与 50% 最大宽度分别为 78px、130px。Grid 和 Flex 的 16px 间距可量得。暂不批量替换含动态文本、插槽和锚点测量的布局。
- [盒模型对照](../skills/cross-platform-pitfalls/references/shared.md#①-相同行高差出上下内边距之和)中，横排最小高度 38px 加上下各 8px 的总高度从旧记录的 54px 变成 38px。两端 Tabs、组内单选与复选常规触区实测 44px，紧凑单选与复选 32px，近下边缘点击生效。单选组依次添加类、叠加内联样式、撤销类、撤销样式，实测高度 44 → 54 → 65 → 65 → 44px。

## 5　保留的兼容处理

| 复测项 | 本轮观察与决定 |
| --- | --- |
| App 万行跨段定位 | 展开首行，反复跳中间、末尾、开头和切深色。[iOS](../skills/cross-platform-pitfalls/references/ios.md#list-view-跨段定位偶发短暂空白) 和 [Android](../skills/cross-platform-pitfalls/references/android.md#541-万行列表跨段定位可见空白帧) 的 Mio List 和直接使用内置列表均录到短暂空白，Android 还会短暂回到旧行。最终目标内容和展开状态正确。[ScrollViewContext](https://doc.dcloud.net.cn/uni-app-x/api/scrollviewcontext.html) 在 App 定位元素要求目标已渲染，继续沿用原有系统定位和首行复用处理。 |
| [Android 固定浮层](../components/mio-popover/core/popover-window.ts) | 临时示例分别保留和停用重挂，各打开五次。页面起点 68px，浮层相对顶部均为 0，子菜单可滚动选中第 12 集。全屏切换和真机偶发问题仍待验证。 |
| [微信实例 nextTick](../utils/mio/components/render-tick.ts) | 微信开发者工具，基础库 3.18.1。临时分包工程分别用实例和全局等待，各重进八次。标题节点出现即滑或稍后滑，16 次都从「夏日回声」落到「狐火夜行」，选中缩略图同步。两组另各重进三次，嵌套 Collapse 高度 42 → 102 → 42 → 0px。MotionTransition 退场 46ms 后重开，没有过期的退场完成回调。保留实例等待，旧版和真机待复测。 |
| [微信条件插槽](../skills/cross-platform-pitfalls/references/weixin.md#条件默认插槽与图片换源) | 同一实例撤销条件插槽后，默认头像文字与列表标题都未恢复。改为带插槽和无插槽两条组件分支，默认内容均恢复。 |
| [iOS 渐变层](../components/mio-button/mio-button.uvue) | 同一按钮从渐变切纯色，保留和停用独立层的两组最终均与新建实例一致。再用独立 UI 包，Avatar、Tag 和 Button 在浅色和深色下依次切渐变、纯色、默认色，均与右侧新建实例一致。卡片、头像组与弹出菜单未见内容越界。5.38 有旧背景残留记录，继续保留兼容。 |
| [手势坐标与量测](../skills/cross-platform-pitfalls/references/shared.md#541-变换后的布局尺寸与触点) | Android、iOS 模拟器反向轮播记录 1 → 0，滑块到两端仅提交 100 → 0，菜单滑选第三项。iOS 长按预览点选第二项、滑选第三项。轮播检测到两个触点时未换页，恢复单指后只提交 1 次。 |

2026-12-29 手动复测时未观察到万行列表跳转空白或切回单色后渐变残留。另在模拟器上复现并修复了 [iOS Tag 切入渐变时短暂变成小圆角](../skills/cross-platform-pitfalls/references/ios.md#tag-切到渐变时胶囊短暂变成小圆角) 和 [Android 头像组按住横滑时计数延迟隐藏](../skills/cross-platform-pitfalls/references/android.md#头像组按住横滑时计数仍然可见)。

[Tooltip](../components/mio-tooltip/core/position.ts) 的锚点在视口内也会移动，相交事件不足以代替定位。表单和附件能力随首发流程验证。鸿蒙 JSVM、差量更新及 Android R8 仍由宿主发行阶段评估。优先安排自定义基座和真机回归，详见[后续验收](./todo.md#uni-app-x-541-适配与复测)。
