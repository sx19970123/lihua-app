# Mio Motion 实施计划

2026-12-21 · [现有 API 及安装](./mio-motion-api.md) · [性能与功耗专项](#性能与功耗专项) · [共享运动值与联动](./mio-motion-scene.md) · [划卡验证](./mio-motion-swipe-deck.md) · [渐变与文字动效](#渐变遮罩与文字拆分) · [数字融合](#液态文字融合) · [当前专项](./todo.md#当前专项-mio-motion) · [动效清单](#现有动效可以怎样拆) · [调试页](#独立调试页) · [开发记录](#开发记录)

**组件只描述一次动效。Motion 负责让它在每个目标端完整运行，并在效果等价的方案中选实测开销最低的实现。** 先从现有动效提取共性，在独立页面逐项调试，再回到组件验证手感。重点关注自绘 Slider 与 iOS 系统滑块的持续跟手差距，以及低端 Android 上复杂动效的开销。

## 源码目录与发布路径

自 2026-12-20 起，Mio Motion 统一交付全部平台实现。下文已完成验证中的 Lite、标准版均指测试当时的构建，当前安装方式见[安装与入口](./mio-motion-api.md#安装与入口)。

[入口](../shared/mio/motion/index.ts)和[公共类型](../shared/mio/motion/types.ts)保留在 `shared/mio/motion/` 根目录。入口按平台选择执行层，组件和页面通过同一套 API 创建动画。

| 源码目录 | 职责 |
| --- | --- |
| [core](../shared/mio/motion/core/) | 引擎、时间线、缓动、帧调度、播放和节点写入权 |
| [scene](../shared/mio/motion/scene/) | 运动值、表达式、多节点联动和连续接管 |
| [gesture](../shared/mio/motion/gesture/) | 单轴拖动、二维手势、方向判定、跟手和回弹 |
| [effects](../shared/mio/motion/effects/) | 渐变、遮罩、数字融合的计划和绘制算法 |
| [platform/web](../shared/mio/motion/platform/web/) | Web Animations、联动预采样和指针事件 |
| [platform/weixin](../shared/mio/motion/platform/weixin/) | 微信小程序的 CSS 过渡、手势通信和 WXS 脚本 |
| [platform/native](../shared/mio/motion/platform/native/) | App 与 [UTS 插件](../uni_modules/mio-native-motion/utssdk/)之间的桥接、Android 和鸿蒙的轨道编译 |
| [platform/shared](../shared/mio/motion/platform/shared/) | Web 与微信共用的 CSS 渐变及 Canvas 2D 绘制，Web、微信和 iOS 共用的关键帧编译 |

[构建脚本](../scripts/build-mio.mjs)把上述模块按原文件名放到 `uni_modules/mio-motion/` 根目录，并同步改写导入和 WXS 引用。各目录的文件名需保持唯一。App 原生桥接和插件与 Web、微信执行层一起交付。独立 Motion 和随 UI 提供的 Motion 使用相同的[安装路径](./mio-motion-api.md#安装与入口)。

## 先做什么

当前处于第 6 步，按[逐组件验收表](./mio-component-polish.md)推进。待补的设备验证见[Motion 专项](./todo.md#当前专项-mio-motion)。下表保留引擎开发顺序。

**Android 已接入，[真机验证记录](#android-真机验证)见下文。** 独立 Motion 和随 UI 分发的 Motion 都已在 Android 12 上运行。高刷机型和 Android 12 以下的绘制仍待验证。鸿蒙已接入 [ArkTS 执行层](#鸿蒙真机验证)。

**5.7 [渐变与遮罩](#渐变遮罩与文字拆分)已在 Android、鸿蒙、iOS、Web 和微信小程序完成实现与首轮回归。** [Slider 与 Switch](#首版联动回归)的自绘手势和动效已全部迁移到 Motion，调试页的[划卡验证](./mio-motion-swipe-deck.md#通过条件)已结束，维护者已确认 [ImageCropper 通用时钟首轮体验](#裁剪器首轮真机验证)。新基座和手机仍需[集中复测](#一次真机复测)。存量动效随[组件打磨](./mio-component-polish.md#逐组件验收表)逐项迁移，拆字和扫光在[第 2 批](./mio-component-polish.md#第二批-标记与文本)检查 Text 时评估。

**5.8 [液态文字融合](#液态文字融合)已在 Android、鸿蒙、iOS、Web 和微信小程序接入。** [绘制 API](./mio-motion-api.md#数字融合与前景虚化)支持固定位数的数字、可编排的中间形态和独立的前景虚化。调试页有十个效果，真机性能与位数变化留待后续验证。

| 顺序 | 交付物 | 何时可以进入下一步 |
| --- | --- | --- |
| 1 · 拆解存量 | 按驱动、输出、编排和中断整理[动效清单](#现有动效可以怎样拆) | 28 个直接实现动效的组件都有对应能力，能区分同一组件里的多种运动 |
| 2 · 建立对照 | 单独建[调试页](#独立调试页)，复用现有实现演示八组场景 | 每次只挂一组，能反复触发、改条件、复位。原组件和发布包保持原样 |
| 3 · iOS 打样 | 在独立调试页从透明度、缩放、反向与取消开始，随后验证编排、循环、跟手与松手、追值、收展和绘制 | 对照同一组输入，记录实际执行路径与回退原因。iOS 打样后已接入 Web、微信、Android 和鸿蒙 |
| 4 · 共享状态与联动 | [通用层已验证](#共享运动值验证)分段映射、条件、阈值事件、改目标和同帧写入 | 一次采样驱动多个节点，可读轨迹快照，替换和销毁后旧任务失效。现有 `timeline` 和 `bindDrag` 回归通过 |
| 5 · 交互验证（待真机对照） | [裁剪器、Slider 和 Switch](#真实组件试接建议)已接入连续接管和单轴跟手，二维联动通过[三项划卡验证](./mio-motion-swipe-deck.md#通过条件)，[扫光](#渐变遮罩与文字拆分)验证单节点文字与透明度遮罩，[融合](#液态文字融合)验证数字轮廓、前景虚化与打断换字 | [首版接口](./mio-motion-api.md#首版接口边界)已确定。真实组件仍需同机对照触摸、滚动和帧间隔 |
| 6 · 逐组件迁移 | 按[15 批顺序](./todo.md#开发顺序与工期)逐个组件补行为测试，再替换，最后清理旧路径 | 每项核对效果、交互、事件和成本。遇到缺口先补 Motion 能力，原组件在验证通过前保持原样 |
| 7 · 发布回归 | 核对 UI 和独立 Motion 的依赖和五端结果，补齐接入说明与示例 | 按[专项完成条件](#专项完成条件)验收，在首发组件就绪后的[全库组合回归](./todo.md#全库组合回归)中核对交付结果 |

## 性能与功耗专项

2026-12-21 完成两轮优化，公开方法、选项、回调和默认刷新率保持不变。第一轮处理等待、交错、手势和离屏开销，[第二轮](#第二轮联动与旋转优化)集中在输入提交、场景调度和微信旋转。组件继续按[现有 API](./mio-motion-api.md#时间与曲线)声明动作。App 需要重新编译含 `mio-native-motion` 的基座，才能使用第一轮的原生调度改动。第二轮未修改插件接口和原生实现。

### 哪些时候需要逐帧工作

- **故障和中断。** [共享时钟](../shared/mio/motion/core/clock.ts)先推进同帧的其他任务，再上报首个异常。脚本拖动在松手后遇到不可写节点会释放手势和写入权，停止重试。旧帧和旧计时器不能重新启动已取消的任务。
- **等待与交错。** [脚本调度](../shared/mio/motion/core/activity.ts)合并实际变化的时间段，把延迟 `set` 和起点跳变作为边界。整组停留至少 16ms 时让出帧时钟，下一次变化或到站时按绝对时间定位。交错播放只采样本帧经过的节点，显式跳转和收尾仍校准全组。恒定的无限脚本任务不请求帧或定时器，仍持有通道，结束使用时必须取消或释放实例。
- **原生路径。** Android 和鸿蒙的时间线在等待时释放连续帧和本轮高刷请求。iOS 普通图层继续用 Core Animation，自绘数字和联动在停留时释放显示时钟。三端联动按最早变化或到站时间唤醒，等待中读取快照仍能取得时间进度。显式采集帧间隔时保留对应回调。普通拖动直接随触摸事件更新，只有高刷请求或跟手统计需要额外的显示回调。
- **重复提交。** 数值轨道同步写一次起点。静止输入重复 `set` 相同值时，避免整组跨桥读回、重复提交和重建浏览器动画。控制在途任务时沿用原有交接语义，见[联动规则](./mio-motion-scene.md#通用执行层用法)。
- **旋转与离屏。** [匀速整圈](../shared/mio/motion/platform/shared/keyframes.ts)在 Web 和 iOS 用 5 个点保留转向，微信单段纯旋转可提交 CSS 过渡。Icon、进度动效和调试页循环共用[视口检查](../shared/mio/progress/visibility.ts)。App 同一批节点共用一次窗口读数，靠近视口时约 250ms 复测，持续远离且位置稳定时约 500ms 复测。Web 和微信使用相交监听。

### 同场景负载对照

下表比较第一轮调整前后的工作量。脚本与鸿蒙用可控时钟，计数从起点提交后开始。浏览器数据来自实际执行的 Chrome。**未测真机耗电量和温升，不能按表内比例推算续航或降温。**

| 场景与计数口径 | 调整前 | 调整后 |
| --- | --- | --- |
| 松手后节点拒绝写入，模拟 2 秒，另一个实例同时淡入 | 120 次失败，淡入停在起点 | 1 次失败，淡入完成，无待执行帧 |
| 100 个节点，60Hz 下观察 2 秒，延迟 3 秒或无限同值播放 | 脚本节点检查和鸿蒙轨道采样各 12,000 次 | 均为 0 次 |
| 同样的节点与观察窗口，每隔 100ms 启动一个 100ms 补间 | 脚本检查和鸿蒙采样各 12,000 次 | 各 140 次，脚本样式写入仍为 124 次 |
| 10 个节点共享 x、y，x 播放中连续 30 次 `y.set(0)`，y 初始为 0 | 每个 App 桥接模拟各 30 次读回、30 次更新，Web 重建 300 个动画 | 读回、重提、重建均为 0 次 |
| App 模拟 100 个稳定远离视口的旋转图标，观察 1 秒 | 400 次布局量测、400 次窗口读取 | 200 次量测、2 次窗口读取，隐藏或卸载后均为 0 |
| Chrome 159，100 个可见节点，匀速 5 秒一圈 | 脚本回退，主线程任务约 96.00ms/s，样式重算 60 次/s | Web Animations，约 1.55ms/s，样式重算 0 次/s |

Chrome 对照在同一个本地空白页交替运行两版代码。100 个 24px 节点均位于视口内，使用 `fromTo`、`rotate: 0 → 360`、`ease: 'linear'`、`repeat: -1`。每组预热 240ms，再采集 1 秒，取 4 轮中位数。主线程任务时间使用 DevTools 的 `TaskDuration` 增量，样式重算使用 `RecalcStyleCount`，不包含 GPU 功耗。这个对照针对直接声明一整圈的调用，Icon 之前已手工分段。

### 专项复测

| 2026-12-21 验证范围 | 第一轮结果 |
| --- | --- |
| 脚本与组件 | `npm run mio:test` 通过 1,340 项，包含[等待、反向、瞬时切换和交错](../scripts/mio-tests/motion-performance.mjs)、同值交接、故障隔离和卸载。另用固定种子对比两版脚本，1,400 组时间线各执行 80 步，状态、时间、样式和记录的回调一致，调度回调从 28,708 次降到 16,447 次。 |
| 发布与编译 | `npm run mio:check`、`npm run mio:build`、`npm run motion:build` 通过。两个包的引擎和插件逐文件一致。HBuilderV 5.38 分别将带 Motion、Icon 示例的工程和只安装独立包的空白工程编译成 H5、微信小程序、Android、iOS、鸿蒙资源。 |
| Web | `npm run motion:test:web` 通过 4 组。Chrome 实际运行 H5 发行产物，确认独立包延迟联动按时到站并清理动画，Icon 和跑马灯离屏暂停、入屏恢复，触摸按钮手动暂停或取消后不会自动续播。 |
| iOS | `npm run motion:test:plan` 的 6,103 个 Swift 与 TypeScript 采样点一致。`npm run motion:test:ios` 在 iPhone 17 模拟器、iOS 26.5 通过 131 项。首次冷启动有一次文字虚化中段断言失败。保留原条件并记录采样时间、进度和虚化值后，旧版通过一次，新版连续三次通过，包含另一次全新模拟器冷启动。原因未确认。 |
| Android | 插件和测试宿主通过 API 36 编译。JVM 对照 6,103 个 Kotlin 采样点，另用模拟 View 和 Choreographer 验证等待、高刷释放、焦点恢复、往返与结束清理。 |
| 鸿蒙 | `npm run motion:test:harmony` 通过 15 项，使用实际 ArkTS 源码与模拟窗口、显示时钟。另用 600 组多层播放计划对照逐点采样，196,044 次输出一致。 |

### 第二轮联动与旋转优化

- **提交与接管**　[Slider 吸附](../components/mio-slider/core/pipe.ts)和 [AvatarGroup 焦点移动](../components/mio-avatar-group/core/motion.ts)在一次操作内合并输入，按同一时间读回并提交。普通静止场景省去命令前的读回，跟手输入和显式快照继续查询平台。公开的 `x.set()` 和 `y.set()` 仍各自同步生效，见[联动用法](./mio-motion-scene.md#通用执行层用法)。
- **脚本与内存**　分开维护[绑定和平台计划](../shared/mio/motion/scene/scene-layers.ts)、[输入状态](../shared/mio/motion/scene/value-source.ts)、[共享调度](../shared/mio/motion/scene/value-scheduler.ts)和[批量提交](../shared/mio/motion/scene/value-batch.ts)。纯脚本场景跳过平台会话和传输计划。观察者不变时复用列表，轨道只在首次交给平台时编码，读取目标值不会触发曲线采样。
- **Web**　[预采样](../shared/mio/motion/platform/web/web-sampling.ts)按递归深度复用中间帧，未越界时复用事件结果。全程静止的层不再各建一条动画。整组都静止且有待完成的任务时，只留一条浏览器时间线。
- **微信**　[平移与透明度联动](../shared/mio/motion/platform/weixin/weixin.ts)和[连续纯旋转](../shared/mio/motion/platform/weixin/weixin-rotation.ts)可以按原端点交给视图层。等速段可合并，变速、停留和反向由[过渡调度器](../shared/mio/motion/platform/weixin/weixin-transition.ts)切段，整组共用一个定时器。支持条件与回退见[播放控制和诊断](./mio-motion-api.md#播放控制和诊断)。

下表以第一轮结束时的代码为基线。双输入测试每组更新 10 个节点，连续操作 30 次。合并只用于组件内部明确属于同一次操作的命令。

| 场景与口径 | 第二轮前 | 第二轮后 |
| --- | --- | --- |
| Chrome 同时设置两个静止输入 | 600 次样式写入，0.85ms | 300 次，0.45ms |
| Chrome 同时更新两个输入的目标 | 创建 600 条动画，3.3ms | 创建 300 条，1.7ms |
| Chrome 仅一个节点随 y 变化，其余 9 个节点静止 | 创建 300 条动画，1.65ms | 创建 30 条，0.5ms |
| Web 模拟 60Hz，y 运动 3 秒，事件只依赖静止的 x | 180 次脚本帧回调 | 0 次 |
| 同上，x 延迟 500ms 后运动 200ms | 180 次脚本帧回调 | 12 次帧回调、1 次定时唤醒，事件顺序相同 |
| 模拟 App 桥接，两个静止输入同时改值 | 60 次读回、60 次提交 | 0 次读回、30 次提交 |
| 模拟 App 桥接，两个输入同时改目标，首组从静止开始 | 60 次读回、60 次提交 | 29 次读回、30 次提交 |
| 微信模拟 60Hz，等速五点整圈 5 秒，观察前 4.8 秒 | 288 次脚本回调、288 次变换写入 | 1 次回调、1 次变换写入，另写 1 次过渡规则 |

Chrome 159 在同一空白页交替执行两版，预热 4 轮，取 20 轮的中位数。表中时间是连续发出 30 组命令的同步耗时，不含后续合成或上屏。微信使用可控时钟，排除起点写入和暂停操作，两版暂停角度均为 345.6°，暂停后无计时器。Node 22.18 另用 100 个独立脚本场景，各绑定一个位移输入，推进 1,600 帧，交替执行各 22 个有效样本。整组中位数从 52.6ms 降至 48.4ms。单场景带 100 个节点的两种输入组合耗时接近基线。

**复查与验证**

- `npm run mio:test` 通过 1,360 项。固定种子对照 112,000 步时间线操作和 108,000 步运动值操作，状态、回调和样式一致。运动值另查 6,300 组快照，所有实例释放后没有残留帧或定时器。
- 300 组 Web 轨迹中，230 组走浏览器动画，其余按原规则回退。移除 40 条全程静止的动画，保留的 118,896 个关键点和 3,039 次事件与基线一致。
- [时钟故障](../scripts/mio-tests/motion-performance.mjs)覆盖等待与连续帧之间切换失败。失去调度的任务各自失败并释放，新任务仍可运行。[平台通知](../scripts/mio-tests/motion-scene-bridge.mjs)覆盖同帧完成回调抛错。[Web 回归](../scripts/mio-tests/motion-web-scene.mjs)覆盖旧动画收尾时重入，以及短轨道完成回调抛错后长轨道继续通知。
- `npm run motion:test:web` 通过 5 组。Chrome 实际运行 H5 发行包，复测独立包到站、Icon 离屏恢复、调试页手动暂停和取消。微信开发者工具基础库 3.18.1 复现并修复了[压缩产物的变量遮蔽](../skills/cross-platform-pitfalls/references/weixin.md#动画合并与快速重进)，复测联动到站、分段换向、零点反播和释放。模拟时钟另覆盖迟到通知和相邻节点同时换段。
- 两次使用全新 iPhone 17 模拟器、iOS 26.5 冷启动，各通过 131 项。正式 Slider 只用一次命令提交从 0.6 到 1 的 80ms 吸附。Swift 与 TypeScript 的 6,103 个采样点一致。Android 插件及测试宿主通过 API 36 编译。鸿蒙用模拟窗口与显示时钟通过 15 项。
- `npm run mio:check` 及两个发布包构建通过，Motion 引擎与插件逐文件一致。HBuilderV 5.38 将示例工程和独立 Motion 工程分别编译成 H5、微信、Android、iOS 和鸿蒙资源。

**真机待测。** 同一设备保持亮度、系统刷新率和初始温度一致，对照静态、持续旋转、交错、滚出视口、切后台和恢复。分别记录帧回调、CPU/GPU、耗电与温升。复测微信整圈方向和接缝、App 长列表重新入屏延迟、不同刷新率下高刷请求的释放，以及 iOS 冷启动时文字与位移的同步。

### 两轮优化与纯 CSS 旋转对照

本阶段代码优化收尾。接入时先读 [Motion 使用指南](../shared/mio/motion/README.md)，组件如何管理循环和可见性可参考 [Icon](../components/mio-icon/README.md#连续旋转)。

Chrome 159 无头模式，在同一空白页轮换三种实现。100 个可见的 24px 节点同时匀速旋转，5 秒一圈。每种运行 6 轮，每轮预热 250ms 后采集 1 秒，取主线程任务时间中位数。与第一轮单独测量的采样轮次不同，以本表内的结果相互比较。

| 实现 | 主线程任务时间 | 每秒样式重算 |
| --- | ---: | ---: |
| 两轮优化前的 Motion（`ecb3d4b`） | 53.17ms/s | 60 次 |
| 两轮优化后的 Motion | 2.52ms/s | 1 次 |
| 纯 CSS 关键帧动画 | 1.93ms/s | 1 次 |

该场景下 Motion 主线程耗时较优化前降低约 95.3%。与纯 CSS 的中位数相差约 0.59ms/s，两者各轮耗时区间重叠。此处只比较旋转执行方式，不能推算所有组件的提速、GPU 开销或手机温升。实际组件可另查 [Slider 原版与 Motion 对照](#首版联动回归)。

## 渐变、遮罩与文字拆分

**5.7 已实现，尚未发布。** 独立 Motion 新增 [`fx.gradient` 与 `fx.mask`](./mio-motion-api.md#渐变与遮罩)。从「组件 → 基础 → 动效调试 → 扫光」打开[示例](../pages/component/motion/stage.uvue)。整句「正在思考下一步」只用一个普通 `<text>`，亮带在 1,800ms 内从左到右扫过字形。勾选「同步显示遮罩光条」后，另一节点固定渐变底色，透明度遮罩和文字在同一轮播放。勾选慢放可用暂停、继续、反向、取消、结束、重播和复位逐项对照。

[绘制层](../shared/mio/motion/effects/gradient.ts)支持线性渐变、十六进制 RGBA、可重复停靠点、方向、相对宽度和中心点。只平移时提交平台轨道。改变颜色、角度、宽度或停靠点时，Android 和鸿蒙使用原生轨道，其他平台使用通用时钟。用 `s.bind(paint, { value: progress })` 联动时，各端整组使用通用时钟。取消和结束保留画面，释放绘制层或实例时还原宿主。离开视口自动暂停，回到视口只恢复之前自动暂停的任务。页面隐藏、切换场景或卸载后解除绑定。

### 5.7 验证记录

2026-12-18 使用 HBuilderV 5.38 编译主工程，并在空白工程分别只装入 Lite 和标准版 Motion。主工程和两版独立工程各通过 Web、微信小程序与 iOS 编译。Android 在[后续真机回归](#android-真机验证)中补测，鸿蒙见[后续实机记录](#鸿蒙真机验证)。

| 环境 | 执行路径与验证结果 |
| --- | --- |
| iOS 标准版 | [渐变图层](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionGradient.swift)复用宿主排版，字形变化时才更新遮罩。Core Animation 播放色标位移。iPhone 17 模拟器 iOS 27.2 通过 UTS 基座验证整句扫光、换文、暂停、反向、重播与释放。暂停后两张捕获画面一致。另用 [UIKit 宿主](../scripts/mio-tests/motion-ios.swift)核对同一帧的位移、字形和遮罩位置，检验宽条 135° 渐变与外部遮罩叠加的像素 |
| Android 标准版 | [渐变绘制](../uni_modules/mio-native-motion/utssdk/app-android/MotionGradient.kt)按 CSS 角度投影。文字复用原节点排版，遮罩只裁切宿主。已在手机验证扫光、反向、暂停、换字与释放 |
| 鸿蒙标准版 | [绘制层](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionGradient.ets)在独立 native-view 内绘制扫光和遮罩，普通背景支持固定横向、纵向渐变。见[宿主要求](./mio-motion-api.md#鸿蒙绘制宿主) |
| iOS、Android、鸿蒙 Lite，缺少绘制能力或强制兼容 | 显示静态原文。调试页显示实际原因。Lite 独立工程验证未安装原生插件时文字和底色保持可见 |
| Web 两版 | [CSS 渐变](../shared/mio/motion/platform/shared/gradient-css.ts)配合 Web Animations。Chrome 和模拟器 WKWebView 核对光带与遮罩位移。Chrome 另在窄屏滚出视口，活动动画从 2 条降到 0 条，回屏恢复 2 条。手动暂停后离屏回屏位置不变 |
| 微信小程序两版 | 微信开发者工具 WebView 中用 CSS 过渡播放单段位移。两版均核对循环、换文、停止还原、重播和运动值联动。压缩构建的变量遮蔽问题已通过分离绑定与遍历修复，重新编译两版验证。多段和强制兼容使用通用时钟 |
| 通用执行层与清理 | [渐变回归](../scripts/mio-tests/motion-gradient.mjs)覆盖参数校验、边界、跳转、曲线回退、同节点多通道、替换和卸载。[调试页回归](../scripts/mio-tests/motion-lab.mjs)覆盖主题与可见性。修复 Vue 代理导致的图层身份变化、释放时取消回调重启循环，以及回调抛错后残留的订阅与写入权 |

**暗色扫光复测。** [调试页](../pages/component/motion.uvue)只在暗色扫光场景使用卡片底色。[普通笔画](../pages/component/motion/stage.uvue)与背景的对比度为 4.54∶1，白色高光与普通笔画的对比度从 1.31∶1 提升到 3.43∶1。保留浅色配色和播放节奏。iOS 模拟器与 Chrome 核对了暂停时切换主题，光带位置保持不变。微信开发者工具模拟明暗主题，并连续重启页面复测「扫光 → 划卡 → 扫光」。

**调试页切换场景。** 微信快速重进时，旧页的 `setData` 可能一直没有回调。[页面复位](../pages/component/motion.uvue)、[舞台量测](../pages/component/motion/stage.uvue)、[划卡绑定](../laboratory/motion/swipe-deck.uvue)和[融合画布准备](../laboratory/motion/morph-stage.uvue)都用 `await (owner?.$nextTick?.() ?? nextTick())`。微信优先等待当前实例，iOS Vapor 5.38 实测实例缺少 `$nextTick` 时使用 Vue 的 `nextTick()`。更新之后还要核对轮次，避免旧回调重新挂载已切走的场景。

5.7 修复后，iPhone 17 模拟器（iOS 27.2）在链接 Motion 插件的临时宿主中切换当时的 10 组场景，复测扫光的遮罩、慢放、暂停、后台返回与复位。未链接插件时，过渡、扫光、划卡分别显示「通用时钟」「静态文字」「通用手势」。微信编译产物用脚本模拟旧页更新未返回，5 次重进均能完成「扫光 → 划卡 → 扫光」。这一轮只验证了微信编译产物。后续在开发者工具中补测了[融合与扫光反复切换](#58-验证记录)。

5.7 修复后 `npm run mio:test` 1,056 项通过，含[调试页回归](../scripts/mio-tests/motion-lab.mjs) 15 项。`npm run mio:check` 通过，独立 Motion 包 Lite 34 个文件、标准版 48 个文件。5.7 首轮另通过两套构建、`npm run motion:test:web` 2 组和 `npm run motion:test:ios -- booted` 78 项。`npm run motion:test:plan` 对照 111 条轨道和 3 个场景，6,103 个采样点一致。

亮暗主题、循环接缝和暂停已在开发环境核对。实际帧率、能耗、移动浏览器和微信真机渲染仍按[真机清单](#一次真机复测)复测。本轮保留 iOS 逐节点注册，启动开销列入[已知优化点](./todo.md#已知优化点)。

### 后续组件接入

[mio-text](../components/mio-text/mio-text.uvue) 已接入[跑马灯和单行整段扫光](./mio-ui.md#跑马灯与整段扫光)。[文案切换](./mio-ui.md#文案切换)通过[同一条时间线](../components/mio-text/core/switch-motion.ts)控制新文的透明度、遮罩与可选光带。打断时保留已绘制的画面，旧层淡出后释放绘制资源。逐字、逐词与自定义分组另行评估。数字与液态文字融合保留在 Motion 的 [`fx.morphText`](./mio-motion-api.md#数字融合与前景虚化)。

| 场景 | Motion 负责 | 组件或其他宿主负责 | 难度 |
| --- | --- | --- | --- |
| 连续扫光 | 线性渐变、颜色停靠点、光带位移和遮罩的播放与释放 | 提供整段文字的轮廓、明暗主题颜色与时机。亮带只经过笔画，背景和空白保持不变 | [组件已接入](./mio-component-polish.md#text-分阶段打磨)，待真机回归 |
| 逐字弹出、波浪 | 用已有的 [keyframes 与 stagger](../shared/mio/motion/core/timeline.ts) 编排有序节点 | 按扩展字素簇拆分，保留原文位置，按顺序挂载片段，维护对齐、裁切与完整朗读 | 短标题较低，复杂字符跨端一致性中等 |
| 逐词与自定义分组 | 复用同一套多节点时间线 | 按语言分词或采用调用方指定的分组，保留空格和标点。例如将「狸花」「番研部」作为两个目标 | 中等，中文词界需允许修正 |

**首版优先单行短文本。** 逐字、逐词动画按原文顺序错开起播，不自动折行。遇到显式换行或宽度不足时，建议停用拆分，交回原有文本展示策略，不丢字、不擅自缩小字号。普通文本仍可换行。若文案已明确分成几行，调用方可用多个单行元素接续播放，Motion 无需测量行界。

**两条路径可独立使用。** 扫光优先让一条渐变穿过整段文字，不依赖逐字节点。拆分只在内容或规则变化时执行。用户可拿到有序目标，用现有时间线将文字与图片、卡片一起编排。组件负责在重排、换文和卸载时取消旧任务，避免旧目标继续写入。Motion 不依赖 Vue 模板或 Mio UI。

**边界与回退。** 字符和词界参考 [Unicode 文本分割规则](https://www.unicode.org/reports/tr29/)。无法可靠拆分或拆分会改变连写、字距和换行时，保留整段排版。连续扫光不可用时保持静态文本，避免为回退临时创建逐字节点。

**组件迁移验证顺序**

1. 在 Mio UI 组件层验证拆分与还原。覆盖空串、重复字、连续空格、换行、中英混排、组合音标、旗帜、肤色和家庭表情。用短标题跑通弹出、波浪和分词。对照整句的字距、基线和总宽，检查首尾字符和波峰是否被文字窗口裁切。
2. 用同一句文字验证连续扫光，检查字内明暗、空白透底、明暗主题、循环接缝与离屏暂停。Android、鸿蒙、iOS、Web、微信分别记录执行路径，分别验证自动选择和强制兼容。
3. 对比静态、扫光、逐字和逐词的节点数、首次排版耗时、持续帧间隔和跨层调用。iOS 分开统计[逐节点注册](../shared/mio/motion/platform/native/bridge.ts)与整组启动的耗时，参见[节点数组传参的实测记录](#2026-12-17--第一条播放链路)。复测换文、容器变窄、旋转、字体变化、取消、重播、卸载、无障碍朗读与现有跑马灯。

2026-12-18 在 Node 中用 `Intl.Segmenter` 和现有 Motion 通用时钟做了可行性试验。`狸👨‍👩‍👧‍👦👍🏽🇨🇳é` 分成 5 个目标，单个波浪 600ms、间隔 150ms，整组 1,200ms 完成。此次使用模拟节点，未验证各端分词器、字体排版或遮罩渲染。

## 液态文字融合

**5.8 已实现，尚未发布。** 从「组件 → 基础 → 动效调试 → 融合」进入[示例](../laboratory/motion/morph-stage.uvue)。点「变为 456」后点「中点」，可以停在相连的轮廓上。开启「慢放 4 倍」或「叠加缩放」，检查播放中暂停、反向、取消和结束的结果。

### 数字融合与虚化的分工

[Motion](../shared/mio/motion/effects/morph.ts) 用独立宿主绘制 1 至 12 位等长数字。排版、目标文案和朗读由调用方维护。挂载失败或遇到 `99 → 100`、中文、符号时，调用方直接显示完整目标。融合由调用方按需使用，`mio-text` 不开放融合属性。
[轮廓计划](../shared/mio/motion/effects/morph-plan.ts)把预设和自定义椭圆转为同一套坐标。液态模式一次生成起止字形的有符号距离场，播放时只混合当前相邻的两个轮廓。端点直接读取原始覆盖率，保留抗锯齿边缘。交叉淡化直接混合覆盖率，跳过距离场。两种模式都可在填色后对前景虚化。切换目标时捕获当前轮廓、颜色和虚化状态，下一段从该画面开始。
### 十种效果

[调试页](../laboratory/motion/morph.ts)的十种效果复用同一套[公开 API](./mio-motion-api.md#数字融合与前景虚化)。

| 效果 | 检查重点 |
| --- | --- |
| 连珠、直接融合、圆点、胶囊 | 中间分别为平滑相连的椭圆、两端字形直接插值、三个独立圆点和一条胶囊 |
| 虚化换字 | 前 180ms 只增加虚化，随后 240ms 交叉淡化，最后 180ms 恢复清晰 |
| 虚化融合、渐变融合 | 虚化半径与融合进度独立编排。渐变随进度移动，只填充前景 |
| 自定义 | 依次经过圆点和高低错开的椭圆组，调用方给出形态、位置、平滑度与途经进度 |
| 手势融合 | 右拖 80px 从 123 到 456，左拖可折返，松手按 40px 阈值吸附。只在松手记录选择 |
| 连续打断 | 重复点击依次切换 123、456、789。上一次的完成回调不能改变新目标 |

### 调试页排查

先看报错发生在进入页面时，还是选择「融合」后。进入「融合」后，卡片右上角会显示实际绘制路径。

| 现象 | 处理方式 |
| --- | --- |
| 进入页面时出现 `page.$nextTick is not a function` | 更新[调试页](../pages/component/motion.uvue)及其示例代码。错误出在页面等待更新的逻辑，修复这处调用无需重编基座 |
| iOS 显示「iOS · Metal」 | 文字层已挂载。切到「强制兼容」后显示「通用时钟 · Metal」，仅切换驱动进度的时钟 |
| Android 显示「Android · Canvas」 | [数字距离场](../uni_modules/mio-native-motion/utssdk/app-android/MotionGlyph.kt)按轨迹混合，Canvas 着色。强制兼容切换为通用时钟，仍使用 Android 绘制 |
| Android 或 iOS 显示「静态文字」 | 先看卡片提示，缺少融合接口时重编包含新版 `mio-native-motion` 的基座。已更新插件时再检查宿主是否完成布局、文案和尺寸是否符合[绘制条件](./mio-motion-api.md#准备宿主) |
| Web 或微信显示「静态文字」 | 预期分别为「Web · Canvas」和「微信 · Canvas」。检查画布 id、组件作用域和 2D 上下文。切换或复位时只允许当前轮次接管画布 |

### 5.8 验证记录

2026-12-18 使用 HBuilderV 5.38。主工程与只安装 Motion 的 Lite、标准版空白工程均编译了 iOS 模拟器、Web 和微信小程序产物。

| 环境 | 实际执行与核对结果 |
| --- | --- |
| iPhone 17 模拟器，iOS 27.2 | [Core Text](../uni_modules/mio-native-motion/utssdk/app-ios/MotionGlyphPlan.swift) 生成灰阶字形，[Metal](../uni_modules/mio-native-motion/utssdk/app-ios/MotionGlyphMetal.swift) 计算轮廓，按需启用前景高斯虚化。时间线、共享运动值和手势均可在原生端驱动，播放时无需逐帧跨桥。XCUITest 核对连珠、圆点、胶囊、虚化、渐变、自定义、手势、缩放、反向与连续打断。独立标准版从中点改到 789，Lite 显示完整的 456 |
| Edge 发布版 | [Canvas 2D](../shared/mio/motion/platform/shared/morph-canvas.ts) 配合通用时钟。320px 深色页面逐组操作并回读像素，核对形态、渐变颜色、反向回到起点、手势松手、连续打断与切换。独立两版在 300ms 读到进度 0.5 和虚化 2px，均完成改目标 |
| 微信开发者工具，基础库 3.18.2 | 本地画布复用像素缓冲，触摸输入经 WXS 转交脚本。不逐帧通过 `setData` 传像素。实测十种效果，手势中点为连珠，松手到 456，连续打断到 789。复位 27 次、与扫光往返 24 次，画布 id 保持不变，未再触发卸载监听器累积或组件枚举警告 |

[绘制回归](../scripts/mio-tests/motion-morph.mjs)、[页面生命周期](../scripts/mio-tests/motion-lab.mjs)、[浏览器像素](../scripts/mio-tests/motion-browser.mjs)和[UIKit 宿主](../scripts/mio-tests/motion-ios.swift)分别覆盖参数校验、缓存、中断、回退和释放。Edge 同一条时间线叠加了数字融合、遮罩和宿主透明度，释放后检查遮罩清除与画布尺寸还原。原生测试读取 GPU 缓冲比对覆盖率。模拟器和桌面开发工具的结果不能代表手机的上屏延迟、内存或功耗。

**本机编译注意事项**　HBuilderV 5.38 仅用 `launch app-ios --compile true` 时曾生成 x86_64 模拟器插件，依赖 arm64 运行库的其他插件报 `unsupported Swift architecture`。单加 `--cleanCache true` 仍会复用旧插件。移走 `unpackage/cache/vapor/uts_standard_simulator/` 下的临时缓存，指定已启动的 arm64 模拟器并实际运行标准基座后，主工程的 11 个插件均生成为 arm64。核对了安装包内的 Motion 二进制，基座安装后可进入调试页并完成融合操作。

### 离屏绘制测量

同一台 Apple M4，每种实际像素尺寸预热 1 轮，再测 12 轮。每轮重新生成两组字形和中间形态，并绘制首帧，随后复用数据绘制 32 帧。首帧取 12 轮中位数，后续单帧耗时取 384 帧的第 95 百分位数（P95）。

| 原型环境 | 像素尺寸 | 准备与首帧中位数 | 后续单帧 P95 |
| --- | ---: | ---: | ---: |
| iOS 27.2 模拟器 · Core Text + Metal | 280 × 119 | 1.90 ms | 1.24 ms |
| Chrome 159 无头模式 · Canvas 2D | 280 × 119 | 3.90 ms | 0.40 ms |
| 微信开发者工具 · 基础库 3.18.2 · 离屏 Canvas 2D | 280 × 119 | 3.98 ms | 1.10 ms |
| iOS 27.2 模拟器 · Core Text + Metal | 560 × 238 | 5.45 ms | 0.72 ms |
| Chrome 159 无头模式 · Canvas 2D | 560 × 238 | 14.50 ms | 1.60 ms |
| 微信开发者工具 · 基础库 3.18.2 · 离屏 Canvas 2D | 560 × 238 | 14.98 ms | 2.02 ms |

Metal 计时到命令缓冲执行完成，Canvas 计时到 `putImageData` 返回。字体、计时精度和等待方式不同。测量未含着色器编译、页面挂载、跨层通信、合成与上屏，不能据此推算手机帧率或功耗。

**准备开销。** 560 × 238 时，两种 Canvas 原型的准备与首帧已接近 60 Hz 下的一帧时间（16.67 ms）。本版按数字、字框、字号、字重及绘制模式缓存字形，Canvas 超过 4 MiB 或 32 项时淘汰最久未使用的字形，两端命中时跳过离屏画布创建。iOS 的 `NSCache` 采用相同的成本与数量限额。播放中复用缓冲区。上表保留原型基线，未计入本版缓存、虚化与实际页面绘制。

**真机待测。** 在 iPhone、移动浏览器和微信真机上分开测首次使用、缓存命中与连续换文。用 `123 → 456` 对照首尾字形，用 `99 → 100` 检查宽度变化，播放中再次换文、暂停、反向和离页时检查旧任务与资源释放。记录首帧上屏延迟、帧间隔 P95、内存和功耗，再决定缓存上限与低性能设备的回退策略。

## 动效组件的公开范围

通用显隐使用 `mio-motion-transition`，由它处理插槽挂载、进退场、中断和卸载。占位高度收展使用 [`mio-collapse`](./mio-ui.md#折叠容器)，支持部分折叠、动态高度和嵌套联动。独立的 `mio-motion` 提供时间线、手势、插值和平台执行能力。

- 组件在自己的实现中编排专属动效。Slider 负责滑块与色条联动，Switch 负责越界形变，Tree 负责展开和嵌套高度通知。它们共用 Motion 的时钟、中断与回退机制。页面按原有组件 API 使用，无需另套拖动或布局组件。
- 微信小程序的模板事件由 Mio UI 私有组件适配，详见[插槽作用域验证](#2026-12-17--微信拖动容器与插槽作用域)。其他端沿用各自的节点与手势入口。
- 旧版 `mio-transition` 和 `mio-resize-transition` 暂时保留。后者继续服务原有调用方，Menu、Tree 等完成迁移与联测后再清理旧路径。

## 真实组件试接建议

**[正式 Modal](../components/mio-modal/mio-modal.uvue)、[Calendar](../components/mio-calendar/mio-calendar.uvue) 和 [ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 已接入 Motion 0.1.0。** 维护者确认入场闪帧已修复。[调试页](#独立调试页)保留六组原版对照。跟手、弹性只提供 Motion 和强制兼容。以下三组用例覆盖连续接管、单轴跟手和二维手势。

| 顺序 | 要回答的问题 | 通过条件 |
| --- | --- | --- |
| 1 · [ImageCropper](#连续动画接管) | 在动画等待期或半程再次点击，怎样保留已提交的目标和当前速度？ | 通用层已通过自动化回归和首轮真机体验验收。iOS 原生接管通过模拟器连续操作和末帧检查，真机复测选区与照片交接、导出次数和最终构图 |
| 2 · [Slider](#slider-基线与真机对照) 与 Switch | 怎样让把手、色条和读数保持同步，又避免按像素通知业务？ | 两者共用 [Motion 跟手与数值轨道](#首版联动回归)，包括双把手、渐变、插槽和异步开关。待真机复测触摸、滚动和重抓 |
| 3 · [狸花番研部划卡示例](./mio-motion-swipe-deck.md) | 一次斜拖能否同步驱动多个节点，并在松手时选出唯一方向？ | 两张占位卡和方向提示同步变化。命中只飞出一次，未命中或取消则回位。验证到此结束 |

**可并行。** iOS、移动 Web 和微信可以集中做一次真机对照。验证码已迁移，待在登录和注册页复核点选、刷新与退场重开。重编 iOS 真机基座，在[显隐对照页](../pages/component/motion-transition.uvue)复核遮罩、玻璃、抽屉和快速折返，保留 Modal、Calendar 中途重开的事件回归。

**平台验证。** Android 已完成[首轮验证](#android-真机验证)。鸿蒙已完成[插件入口、节点写入、取消与恢复验证](#鸿蒙真机验证)。通用规则跑通后，优先用 iOS 和微信检查执行端联动，Web 对照指针输入。用 Slider 的相同输入评估低端 Android 原生增强，并复测鸿蒙的不同系统版本。批量迁移前单列发布依赖、各平台已测能力与未覆盖项。

## 弹窗与显隐过渡

2026-12-17 · 在「组件 → 基础 → 显隐过渡」切换原版、Motion 和强制兼容。页面分开显示弹窗和插槽的实际执行路径，底部保留最近 8 条事件。首次运行或更新原生插件后需重编 iOS 基座。

- [显隐组件](../components/mio-motion-transition/mio-motion-transition.uvue)统一处理挂载、播放、中断和卸载。一次挂载沿用同一策略，中途修改 `name` 在下次挂载时生效。`enter` 用于开放交互，`after-enter` 用于落位后量测，`after-leave` 用于关闭收尾。见[属性、配置与事件](./mio-motion-api.md#显隐组件试用)。
- 全部预设共用一个 [`effects/`](../components/mio-motion-transition/effects/) 目录和一张[策略表](../components/mio-motion-transition/presets.ts)。每个动效一个 TS 文件，新增时在 `transitionStrategies` 登记一次。TypeScript 根据策略提供的方法推导可用名称。
- [弹窗](../components/mio-motion-transition/effects/modal.ts)、[淡入淡出](../components/mio-motion-transition/effects/fade.ts)和[底部滑入](../components/mio-motion-transition/effects/slide-bottom.ts)通过 [`append`](../components/mio-motion-transition/effects/strategy.ts) 添加轨道，供显隐组件和动效调试页使用。策略声明进退场时长、跳过入场时的显示状态和量测需求。遮罩时长取自同一份定义。
- [旋转](../components/mio-motion-transition/effects/rotate.ts)、[镜像](../components/mio-motion-transition/effects/mirror.ts)、[移动](../components/mio-motion-transition/effects/move.ts)和[复位](../components/mio-motion-transition/effects/reset.ts)提供时长和 `ease` 曲线。`playMotion(fx, name, render)` 通过 Motion 的数值轨道推进进度，返回本次播放的取消函数。裁剪框、图像位置和复位时的构图切换仍由[裁剪器](../components/mio-image-cropper/core/crop-motion.ts)计算。
- 受控弹窗与 `Modal.show()` 统一使用[正式 Modal](../components/mio-modal/mio-modal.uvue)。对照页选择「原版」时使用[旧版 Modal](../laboratory/motion/legacy-modal.uvue) 和[旧版宿主](../laboratory/motion/legacy-modal-host.uvue)，选择「Motion」或「强制兼容」时使用正式组件和[正式宿主](../components/mio-modal/modal-host.uvue)。两套宿主复用同一个 `Modal` 注册表，同页只挂载其中一套。
- 默认让一个非扁平化节点承载透明度和缩放。面板起播后立即开放交互并触发 Mask，面板提前落位时同步完成遮罩。关闭时立即拦截操作并保留加载状态，缩放用 120ms，透明度用 280ms。只有最后一次退场能触发 `closed`。
- 可勾选「遮罩加入同一时间线」。这时关闭 Mask 自身的显隐补间，用 `motion.effect` 调用 `setProgress` 驱动页面和原生条带，起点为零时也拦截触摸。数值轨道使整组使用通用时钟。默认先保留面板的原生执行能力，待真机比较帧间隔、同步性和开销后再决定是否合并。

### iOS 验证记录

正式接入后，uni-app x 5.38 Vapor 完整工程 61 页 iOS 编译通过。将 Lite 和标准版分别安装到只包含正式 Modal 和静态宿主的空白工程，在 iPhone 17 模拟器上运行。两版均在请求退场 120ms 后重开，最终只收到一次 `closed`。连续调用两次 `Modal.show()` 并分别调用 `Modal.hide()` 后，两个请求按顺序返回 `cancel`，面板与遮罩均已移除。

下表记录此前对照页的验证。在临时宿主中载入实际页面、组件及 UTS 插件，在 iPhone 17 模拟器（iOS 27.2）用 XCUITest 驱动操作并查看截图和事件。

| 场景 | 结果 |
| --- | --- |
| 入场中关闭、连续开合 | 一次采样中第 120ms 请求关闭，122ms 开始退场，417ms 发出 `closed`，419ms 插槽卸载。连续折返后仅最终关闭时卸载 |
| 退场中重开 | 自动重开和输入框内键入 `Mio` 后点击「中途重开」均保留内容，最终确认后卸载。退场剩 1ms 时折返由可控时钟测试覆盖 |
| 静态队列 | 第一条异步确认时保留加载圈，退场完成后打开第二条，单按钮确认后清空 |
| 预设与路径 | 淡入、弹窗、底部滑入可走 iOS 图层。强制兼容和遮罩同播显示通用时钟。关闭入场与退场动画后，显示和隐藏均为即时 |
| 插槽裁切 | 底部滑入只移动自身高度。示例用与标签等高的静止容器裁切，避免标签退场时仍留在预览区内。模拟器录屏确认原版、Motion 和强制兼容均能滑出边界，弹窗缩放保留溢出 |
| 玻璃与多层遮罩 | 浅色和深色下核对了普通面板和玻璃。原生和强制兼容均能显示玻璃，原生中途重开后材质仍在。抽屉上叠加弹窗后，点击遮罩只关闭弹窗 |

对照时排查了三处运行时差异。

1. Vapor 会枚举动态样式，首次绑定 `null` 会导致节点未挂载。过渡容器默认使用空字符串，仅在无法播放时提供静态终态。
2. 原版在这台模拟器可复现抽屉遮挡弹窗底部和页面遮罩点击无效。正式 Modal 沿用对照中验证过的布局，Mask 使用 `contained`，与面板共用一个固定层，标准版保留原生条带。
3. 直接写 `CALayer.opacity` 时，弹窗文字正常，玻璃面板与按钮材质可能仍透明。[iOS 插件](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotion.swift)在同一无隐式动画事务中通过所属 `UIView.alpha` 交接透明度，保留原有末帧修复。独立图层仍写自身属性。

[过渡回归](../scripts/mio-tests/motion-transition.mjs)覆盖同帧重开、滑入滑出量测、动效偏好切换、四条曲线逐毫秒对照、并发与取消。[弹窗回归](../scripts/mio-tests/modal.mjs)覆盖原版事件和两套静态队列。正式版联测把宿主、弹窗和过渡组件挂载在同一棵 Vue 树上，验证确认加载、遮罩取消、退场末帧及下一条请求出队。另在临时副本里给裁剪器接入新策略，用模拟时钟对照 12 组操作，9,505 次预览和选区状态一致。

[裁剪舞台](../components/mio-image-cropper/core/crop-stage.ts)在 `after-enter` 后校准坐标。最新运行范围见[显隐过渡验收](./mio-component-polish.md#motiontransition-显隐过渡)。

真机仍需核对玻璃的动态效果、键盘和返回手势、导航栏与 tabBar 叠层、两种遮罩路径的成本。

## 日历与日期时间面板

[Calendar](../components/mio-calendar/mio-calendar.uvue) 的年月层、自定义面板都使用 `fade`，淡入 200ms、淡出 180ms。日期网格保持挂载，继续用原样式控制透明度和点击区域，避免切换时改变组件高度。只有自定义面板最终退场才触发 `panelClosed`。[日期时间选择器](../components/mio-datetime-picker/mio-datetime-picker.uvue) 据此释放时间滚轮草稿。

日期主网格和年月层的年份列表都用 [mio-swiper](../components/mio-swiper/mio-swiper.uvue) 翻页。支持[原生跟手](./mio-swiper.md#原生跟手与回退)的基座在主轴确认后直接驱动联动场景，日历无需订阅逐帧进度。松手按剩余距离吸附，默认整页时长 260ms。主网格按插槽的 `position` 缓存行数据，按 `index` 校验点击，避免翻页后选中旧页日期。

- [模板联测](../scripts/mio-tests/calendar.mjs)验证两处过渡的起止状态和退场中断。时间滚轮在退场第 179ms 仍挂载，此时重开可继续编辑，最终只提交一次。
- iOS 模拟器分别安装 Lite 和标准版。自定义面板在请求关闭 85ms 后重开，选中日期保留，最终关闭只收到一次 `panelClosed`。标准版另用 XCUITest 点开并收起年月层、时间滚轮，核对截图确认日期网格恢复，日期和时间保持不变。早期内置轮播测试的临时宿主链接了 `DCloudUniExtComponent`。
- 在 iOS 模拟器用标准版测试连续翻月、反向翻回、点选日期和年份列表翻页，确认 `#day`、`#month`、`#year` 内容跟随页号更新。关闭手势后，左右滑动不翻页，标题栏箭头仍可翻页。

## 图片裁剪

[ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 用 `slide-bottom` 控制全屏编辑器，用 `fade` 控制复原按钮。关闭入场动画时仍可直接操作，退场完成后再通知取消或交付导出结果。换图时取消旧动作并丢弃迟到的结果。

[四个裁剪动作](../components/mio-image-cropper/core/crop-motion.ts)沿用同一张[预设表](../components/mio-motion-transition/presets.ts)。旋转、翻转和移动使用[连续轨道](../shared/mio/motion/scene/continuity.ts)，复原使用 `playMotion`。固定选区的旋转和翻转优先使用 App 原生联动。需要重新布局或原生能力不可用时，照片、裁剪框和选区由同一脚本时钟计算[构图](../components/mio-image-cropper/core/crop-pose.ts)。

[裁剪器配置](./mio-ui.md#图片裁剪)的 `frameRate` 传给显隐过渡，在建立选区原生联动时读取一次。连续改目标复用当前会话。`essential`、系统减少动态效果或离页时，立即结束预览与等待中的归中，恢复时不重播。拖动、捏合和拖边始终跟随触点。

- 连续旋转和翻转共用开头的 150ms 背景淡出。单次旋转 300ms、翻转 260ms。已翻转的照片仍沿屏幕顺时针旋转。
- 切换比例和松手归中共用 380ms 的 `move`。连续切比例从当前预览接续。松手后等待 200ms，重新触摸会取消等待。
- 复原用 220ms 的 `reset`，在透明度最低时切回初始构图。所有动作先提交目标构图，动画期间点击「完成」直接按目标导出。

[裁剪联测](../scripts/mio-tests/image-cropper.mjs)覆盖连续操作、松手归中、按钮显隐、动画中导出、导出或退场时换图，以及减动切换、失败重试和文件校验。最新分端结果见[组件打磨记录](./mio-component-polish.md#imagecropper-图片裁剪)。

- iOS 模拟器分别安装标准版和 Lite。标准版用内置样图验证旋转、镜像、复原和 4∶3 裁剪，导出 300 × 225 图片并核对方向。头像模式跳过入场，取消后可再次打开。Lite 另验证拖角归中、切换比例和镜像导出。
- iPhone 17 三倍屏模拟器上，旧版头像指定 512 时文件为 513 × 513，小数布局的文件为 511 × 511。2026-12-27 复测后改为[校验成品像素](../components/mio-image-cropper/core/export-file.ts)，仅在尺寸有偏差时校正，头像返回值与文件均为 512 × 512。

连点验证和测试入口见[连续动画接管](#连续动画接管)。

## 验证码

应用侧[验证码](../components/captcha/index.uvue)沿用 `mio-motion-transition` 的 `modal` 预设。右上角操作区用 Motion 在 200 毫秒内淡入或淡出，刷新与关闭图标中心相距 32px。

[首次打开和换题](../components/captcha/captcha-flow.ts)共用一段滑入，按[迁移前的 iOS 录屏](../skills/cross-platform-pitfalls/references/ios.md#位移和外观不同步)校准。题面在左侧准备 32 毫秒，由 Motion 用 380 毫秒从 −288px 滑到原位。首次打开纯滑动题时，卡片同时用 300 毫秒收高。换题时旧题向右滑出 300 毫秒，同时请求新题。旧题完全移出后，新题再从左侧滑入。跨题型时先用 100 毫秒调高，保留 20 毫秒间隔。滑出后请求仍未返回才显示加载提示，滑入落位后开放操作。关闭、换题和卸载都会停止原来的手势和动画。

- [POW](../components/captcha/captcha-drag.ts) 用 `scene.pan` 绑定滑块与色带。未到末端松手时用 200 毫秒缓动归位，中途可以从当前帧继续拖动。减少动效时改用 `bindDrag`，松手或取消直接归位。只有拖满后正常松手才开始验证。
- 图形题根据实际触摸或 Web 鼠标事件记录位移和时间，同一运动值驱动滑块、色带和图块。旋转从 0 到 360 度，对应 248px 行程。取消时清空未完成的轨迹，回弹帧不进入校验数据。点选题在面板与题面均落位后量测。
- [轨道提示](../components/captcha/captcha-feedback.uvue)整句随题面滑入，落位后每 1.8 秒扫光一次。点字题的标题直接切换。拖动时暂停扫光，提示固定居中，半透明色带从下方滑过。圆钮和题面各层允许溢出，轨道底色单独裁切。松手后，校验提示留在圆钮较宽的一侧。公共 `motion` 和 `frameRate` 偏好沿用最近的配置。
- 滑动题先用 250 毫秒横向铺满色带，随后文字用 300 毫秒整句淡入。点字题的底色和文字一起从图片底部上移 24px，用时 200 毫秒。成功显示「验证成功」，从收到结果起 1000 毫秒后关闭。失败显示重试提示或接口返回的原因，1200 毫秒后换题。

[验证码示例页](../pages/component/captcha.uvue)默认离线。选拼图、拼接、旋转、点字或滑动后，打开示例即可操作。支持首次失败、慢响应和加载失败，重新打开时恢复初始条件。[本地题面](../pages/component/captcha/demo.ts)按插画位置或点选顺序判断，POW 只演示滑动。离线示例不请求接口、不启动计算、不发业务 `success` 事件。在线联调请点「请求在线验证码」。

2026-12-29，运行 `node --test scripts/test-captcha.mjs` 验证[交互与中断](../scripts/test-captcha.mjs)。HBuilderV 5.41 五端编译通过。用本地数据在 Web 验证鼠标、触控、POW 回弹重抓和减少动效。iPhone 17e / iOS 27.2 模拟器加载工程原生 Motion 插件复测五种题型、不同主题色、明暗模式和异常重试。录屏复核[彩带跟手](../skills/cross-platform-pitfalls/references/ios.md#位移和外观不同步)、[轨道提示和扫光](../skills/cross-platform-pitfalls/references/ios.md#541-嵌套滚动的相交首报和提前量)。缺少渐变能力时保留静态提示。微信完成模板编译、WXS 与脚本回退测试。真机和真实接口上的登录、注册仍需联测。

旧组件只用于[显隐对照](../pages/component/motion-transition.uvue)、[调试页原版](../pages/component/motion/reference.uvue)、[实验弹窗](../laboratory/motion/legacy-modal.uvue)和现有安装兼容。

## 开发记录

### 2026-12-17 · 开始实现独立 API

- 范围为独立 Motion API、iOS 原生插件和调试页。首轮只开发 iOS 专属执行层。随后按维护者确认的顺序继续 Web 和微信，Android 已完成[第一轮接入](#android-真机验证)，鸿蒙已完成[真机验证](#鸿蒙真机验证)。
- Motion 只处理调用者交给它的目标。自然高度量测、嵌套通知和后续节点联动留在使用它们的组件内部，见[公开范围](#动效组件的公开范围)。
- B 展开时 C 必须连续下移，不能先空出整段空间。优先验证低开销属性动画。高度变化需要真实排版时单独记录开销，不能把图层缩放当成布局高度。
- Motion 可独立安装。UI 完整包随附 `mio-motion`。构建时把引擎的导入统一指向 `@/uni_modules/mio-motion/index`，不在 `mio-ui/shared/` 复制引擎。

### 2026-12-17 · 第一条播放链路

- 用可控时钟验证了淡入与位移同播、途中反向和结束清理。iOS 将关键帧、曲线和重复次数整组提交给 Core Animation。真实布局、颜色和数值绘制先用同一套通用时钟。
- 空白工程只引入 Motion 已通过 uni-app x 5.38 的 iOS 转译。检查生成的 Swift 发现 UTS 数组会成为值类型。暂存多个视图时应先 `push` 再写回 Map，否则后续取出的列表可能为空。转译、Swift 编译与实际运行分开验收。
- iPhone 17 模拟器（iOS 27.2）上，独立工程已走通 JS → UTS → UIKit 和回调。另用调试页做 XCUITest。一次拖动中滑块从 60 到 91，色条同步，但直接在有 `box-shadow` 的节点上改图层变换后，阴影停在了原位。调试页改为移动容器，把阴影放到内部子节点。后续组件接入需核对阴影、圆角、裁切和命中范围。
- 修复后用系统合成拖动从 60 到 18，阴影随把手移动。强制兼容时首次拖动不生效，临时探针记录到 29 次 `touchmove`。Vapor 编译把 `event.preventDefault?.()` 变成了 `.call(event)`，该原生方法没有 `.call`。改为直接调用后，左拖落在 19，开启读数后右拖落在 88，开关可以正常换档。
- 在独立探针工程试过把 `UniElement[]` 一次传给 iOS。转译和 Swift 编译均成功，但运行时数组元素是 `__NSDictionaryM`，按 `UniElement` 读取会使应用退出。正式桥接逐节点解析，全部成功后才整组启动。动画每帧无需再传节点。
- 交接时不能拿业务档位代替画面位置。临时示例设置步长 40px，从 80px 拖到下一档并在换档通知中调用 `to`。收到 120 时，原生交回的是 101.33px。新动画从 101.33px 出发，旧手势不再提交松手或结束事件。
- 轨道改宽时，未订阅读数的手势在脚本侧可能还停留在起始值。先解绑再读取最新档位，按新宽度重新绑定。iOS 用局部数值合成图层变换，避免每个触摸事件修改 Swift 数组时触发复制。到达边界后位置未变就跳过写入。
- 短时弹簧可能在指定时限到达时还没有停稳。当前让最后 20% 的时间平滑消除剩余位移。图层矩阵插值可能改变多圈旋转方向，提交时加密角度采样，遇到仍有歧义的角度或负缩放则整组走脚本。

### 2026-12-17 · 入场结束时闪回起始缩放

- 「过渡 → 叠加缩放」在 60fps 真机录屏的 1.133s 和 3.283s 各闪过一次。相邻三帧的缩放约为 1 → 1.18 → 1，透明度保持在终值。第一段 30fps 录屏没有捕捉到这两次单帧变化。
- iPhone 17 模拟器上连续 4 次入场都复现了。临时探针看到，重新挂载内容时，Vapor 的布局更新在 Core Animation 启动后又将模型层的变换改成了起点。动画自动移除到脚本写入终值之间，旧缩放会露出一帧。调试容器还会裁掉放大时的上下边缘。
- [iOS 执行层](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotion.swift)现在让有限动画保留末帧，整组结束时在同一事务内写回各自负责的属性并移除自己的动画，再通知脚本。中断仍停在当前画面。调试页放开了过渡容器的裁切。无需页面延时或逐帧补写。
- 关闭临时图层探针后，模拟器连续 8 次入场均未再观察到放大闪帧。[UIKit 回归](../scripts/mio-tests/motion-ios.swift)主动在动画中途覆盖模型层起始值，按显示时钟检查入场缩放和透明度的连续性、清理、往返及其他通道。更新原生插件后需重新编译 iOS 基座。维护者已确认修复。

### 2026-12-17 · 同一段动画的脚本开销

在临时独立工程给 Motion 帧调度、样式写入和插件提交加计数，iPhone 17 模拟器、iOS 27.2、uni-app x 5.38 Vapor。三个普通 `view` 同时做位移、90 度旋转、缩放和透明度，单段 600ms，相隔 50ms，往返各一次。总时长 1400ms。交替运行自动选择和强制兼容各两次，未在交付包内保留探针。

| 路径 | Motion 脚本帧回调 | Element 样式写入 | 解析节点 / 提交整组 / 完成通知 |
| --- | ---: | ---: | --- |
| iOS 图层，两轮 | 0 / 0 | 12 / 12 | 每轮 3 / 1 / 1 |
| 通用时钟，两轮 | 85 / 84 | 448 / 440 | 每轮 0 / 0 / 0 |

12 次写入来自 3 个节点 × 2 个属性通道 × 起止两帧。位移、缩放和旋转已经合成一个 `transform`。这里只统计 Motion 脚本内的调用，无法推断 GPU 开销、显示帧率或指尖延迟。手势跟随仍在 UIKit 主线程，回弹阶段按需使用显示时钟。

### 2026-12-17 · Web 与微信执行层

- 把 iOS 的[关键帧整理](../shared/mio/motion/platform/shared/keyframes.ts)独立出来，保留单轮时长、重复、往返、反播和跳转相位。只有 [iOS 桥接](../shared/mio/motion/platform/native/bridge.ts)需要将整组序列化。发布包包含 Web 和微信文件。
- [Web 播放](../shared/mio/motion/platform/web/web.ts)通过 [Element.animate](https://developer.mozilla.org/zh-CN/docs/Web/API/Element/animate) 提交。每个元素的透明度和变换可用不同曲线，全部轨道采用同一个文档时间起点。全部完成后释放填充并在同一轮写入终态。部分提交失败先取消所有已启动的动画。浏览器中途取消时从已过时间接续。
- [Web 拖动](../shared/mio/motion/platform/web/pointer.ts)捕获主指针。横向区保留纵滚，纵向区保留横滚。失去捕获或窗口失焦按取消处理，注销时释放捕获、事件和临时的 `touch-action`。跟手仍在指针回调里计算位置，松手需要惯性或回弹时才订阅时钟。
- 微信的 [UniElement](https://doc.dcloud.net.cn/uni-app-x/api/dom/unielement.html) 无法像 Web 那样动态注册触摸监听。当前 5.38 编译产物里 `UniAnimation.pause()` 和 `currentTime` 会抛错，取消分支会把末帧写回，生成的 WXS 也没有完成通知。后续升级编译器时重新检查这三处。
- [微信播放](../shared/mio/motion/platform/weixin/weixin.ts)用 `UniElement.style` 将过渡送到节点所在组件。首尾同批写入可能合并，首帧后约 16ms 再发终态，通过负延时抵扣等待时间。Motion 按时间线处理轮次、收尾与打断。同一节点的不同播放分别登记透明度和变换，撤销一项保留另一项。
- [微信拖动](../shared/mio/motion/platform/weixin/motion-drag.wxs)通过模板接收配置，视图层锁定方向、联动节点、处理惯性与越界回弹。换档按需通知，改值和销毁使排队中的旧请求失效。缺少任一目标或指定兼容时，WXS 转发触点到[共享手势](../shared/mio/motion/gesture/touch.ts)。接线只放在提供交互的组件内部，详见[微信拖动接入](./mio-motion-api.md#微信拖动接入)。
- 微信触点位置和业务档位分开传。回归用例与微信开发者工具中，滑块到 42px 时，10px 步长的回调通知 40px。新动画从 42px 接手，最后到达 100px。外部把值改回上一档时，逻辑层可能认为样式相同而跳过写入，WXS 收到新配置后也会重置画面，已验证能回到原来的 20px。
- 复现自动化时，若微信开发者工具直接执行 `cli auto` 报 `APPID_ERROR`，用工程已配置的 AppID 先 `cli open --project <临时工程>`，再对同一路径执行 `cli auto`。本次按此顺序连通。自动化库的 `reLaunch` 会额外等待 3 秒，观察首帧改用 `callWxMethod('reLaunch', ...)` 后尽早取样。

### 2026-12-17 · 微信拖动容器与插槽作用域

用 Lite 独立包、uni-app x 5.38 和微信开发者工具做了临时对照。当前 [WXS](../shared/mio/motion/platform/weixin/motion-drag.wxs) 在触下时才会按 ID 查找联动节点。检查 `drag.path` 要等到 `onStart`，仅看绑定结果或画面位移会漏掉回退。

| 触摸区与目标的归属 | 拖动开始后的结果 |
| --- | --- |
| 公共组件自己声明触摸区、把手和色条 | `weixin`。把手和色条同步移动 |
| 公共组件只声明触摸区，父组件通过默认插槽传入目标，或目标位于插槽中的子组件内 | 两种结构都回退到 `script`。仍能联动，但移动中需要逻辑层参与 |
| 公共组件自己声明触摸区和两个负责位移的 `view`，通过具名插槽填充把手和色条的外观 | `weixin`。直接拖动插槽中的圆钮 42px，两层都移动 42px。第二实例独立移动 24px，第一实例反向移动 12px，互不影响 |

已确定只在微信小程序端使用私有拖动容器。容器在自身模板声明触摸事件和运动节点，集中处理配置同步与回调。组件通过插槽提供外观，自行决定行程、联动关系和档位。私有容器放在 `shared/mio/`，由库内组件按需导入，不注册为 easycom 公共标签。复杂布局也可在组件内部直接接入[同一份 WXS](./mio-motion-api.md#微信拖动接入)。正式 Slider 和 Switch 的接入结果见[微信拖动接入安排](#微信拖动接入安排)。嵌套滚动和手感留待真机复测。

## 现有动效可以怎样拆

先问四个问题。**谁推进进度，进度改变什么，多个目标如何配合，中途换目标怎么办？** 例如一次 Slider 拖动，手指推动连续位置，把手和色条同步移动，读数按档变化。松手后速度接管位置，靠近边界还会压缩回弹。再次按下需要取得当前画面和速度。把这几段分开，才能单测跟手延迟，也能复用同一套能力做开关和分段器。

| 调试场景 | 驱动与输出 | 可以复用的现有行为 | 最容易漏掉的情况 |
| --- | --- | --- | --- |
| 过渡 | 开闭状态和时间 → 透明度、位移、缩放、角度 | [Transition](../components/mio-transition/presets.ts) 的淡入、弹窗缩放、底部滑入，Mask、Tooltip、Menu、Input、Calendar、Steps、PopoverTrigger、WheelPickerView 的显隐或变换，ImageCropper 旋转、镜像与复位 | 退场未完就重开，延迟卸载失效，旧完成事件不能移除新内容 |
| 编排 | 同一时钟 → 多段关键帧、多节点并行或交错、粒子 | Mask 与弹窗并行，[Rate](../components/mio-rate/core/interaction.ts) 加分间隔 70ms、减分 44ms，Reaction 共用[图标轨迹](../shared/mio/icon-motion/trajectory.ts)和[粒子](../shared/mio/icon-motion/particles.ts)，Ripple 按压扩散与淡出 | 第一段还在播时重新触发，未起跳的旧目标和已飞出的粒子都要可取消 |
| 循环 | 时间、路程和速度 → 周期性位置或绘制进度 | [Text](../components/mio-text/mio-text.uvue) 超宽才滚动，Progress 的准备、脉冲与收尾，ProgressCircle 不定进度 | 内容或宽度变化后重算路程，接缝无停顿，隐藏、离屏、卸载停止消耗 |
| 跟手 | 触摸位置、抓取偏移和量测范围 → 多目标同步映射 | [Slider](../components/mio-slider/core/interaction.ts)、Switch、Segmented、Sheet、SwipeAction、Tabs、Popover 滑选，Rate 滑过预览，ImageCropper 平移缩放 | 同档内仍要连续，垂直滚动让位，取消不误提交，联动节点不能各自启动缓动 |
| 弹性 | 起点、速度、阻力与边界 → 惯性、吸附、越界形变、回弹 | [Switch](../components/mio-switch/core/switch-motion.ts) 撞边与回位，[Slider](../components/mio-slider/core/motion.ts) 松手滑行，[Stepper](../components/mio-stepper/core/motion.ts) 按压挤压，Segmented、Sheet、SwipeAction、Popover 等的回位，WheelPicker 微信禁用项回位 | 区分按时间回位与按速度接续。中途重抓不跳，异步拒绝能退回，末帧精确落位 |
| 追值 | 连续输入的新目标 → 插值值、文本、滚动数字列、填充比例 | [Progress 的填充](../shared/mio/progress/value.ts) 使用 [Motion 数值追随](../shared/mio/motion/core/number-follower.ts)，CountTo 计数与滚字，Slider 的[读数换边](../shared/mio/track/readout-motion.ts)与 Progress 的[按压展开](../components/mio-progress/core/interaction.ts) | 区分实际值和显示值。未结束又改值时从当前画面接续，跨位、反向和旧结束回调分别验证 |
| 收展 | 内容量测或已知尺寸 → 高度、宽度、裁切和邻项位置 | [ResizeTransition](../components/mio-resize-transition/mio-resize-transition.uvue) 自然高度，Tree 级联展开，Stepper 收展，SwipeAction 移除 | 量测和写入分开。内层已逐帧报告高度时外层直接跟随，避免两次补间 |
| 绘制 | 时间或进度 → 图形、遮罩、字形和离散内容 | [ProgressCircle](../components/mio-progress-circle/core/sweep.ts) 用一个运动值联动裁切层和圆头，[独立编排收尾和退场](../components/mio-progress-circle/core/motion.ts)，Ripple 涟漪，轨内[逐字挤压](../shared/mio/track/readout.ts) | 多实例共存，收尾首帧闭合，重试不能带回旧画面 |

这些场景允许交叉。底层先抽出**时间、手势、物理运动和外部目标**四种驱动，再组合**样式、布局、数值文本和绘制**四类输出。编排、循环、打断和清理是通用规则。组件继续决定值域、业务状态和事件。

统计组件总数时按直接实现动效的目录去重。Modal 复用 Mask 和 MotionTransition，CountDown 复用数字动效，Button 等控件复用按压反馈和涟漪。这些组合另做回归。框架 Loading 和系统滑块自身的运动交给控件。[Swiper](./mio-swiper.md) 通过[同一场景](../components/mio-swiper/core/stage.ts)联动页和图层。[Tabs](../components/mio-tabs/core/tabs-motion.ts) 独立点选时用一个场景驱动指示器、标题栏滚动和默认文字颜色。联动时由 [Mio UI 的 `usePagerLink()`](./mio-swiper.md#tabs-联动) 把标题、滚动和指示条登记到轮播场景，Motion 独立包无须引入这两个组件。倒计时的剩余秒数、请求计时、长按识别无需改造成动画。

## 独立调试页

从「组件 → 基础 → 动效调试」打开 [Mio Motion](../pages/component/motion.uvue)，也可以在组件菜单搜索 `motion`。页面属于开发示例，独立于组件源码和发布清单。一次只运行一个场景。默认 Motion 自动选路径，「强制兼容」使用通用时钟和手势算法。卡片右上角显示实际路径。「管道」用固定轨迹回放，顶部单独切换读数接收位置的方式。

**「复杂联动 · 划卡」、[「整段文字扫光」](#渐变遮罩与文字拆分)和[「液态文字融合」](#液态文字融合)均已接入。** 三组只显示 Motion 和强制兼容。划卡默认阈值 52px，可切为 76px。两张占位卡与三个方向提示共用[一份声明](../laboratory/motion/swipe-deck.ts)，按[三项条件](./mio-motion-swipe-deck.md#通过条件)验证后结束。示例独立于组件库和发布包。

[场景输入](../pages/component/motion/scenes.ts)的 `sampleFor` 把场景、选项和操作次数转换成一份 `sample`。同一轮内，连续点击只改变目标，保留在途运动。切换场景、改变选项、复位或离页都会释放当前任务和手势。融合首次打开时创建画布，页面内复用，卸载页面后释放。复位保留所选条件。页面用 `run` 区分轮次，过滤过期的 `signal`，只保留最近五条操作与组件通知。不会在拖动的每一步更新日志。

1. 先选一组场景，固定条件重复操作。过渡中快速反向，编排中再次触发，跟手时缓慢折返并在松手后重抓。切换条件或复位后按相同顺序重试。
2. 第一次只绑定普通 `view` 的透明度，沿用[淡入 200ms、淡出 180ms](../styles/mio/motion.scss)。换成[弹窗预设](../components/mio-transition/effects/modal.scss)叠加缩放，入场 320ms、退场 280ms。勾选「慢放 4 倍」后试暂停、反向、继续、取消和结束。取消停在当前帧，复位重新创建实例。
3. 跟手、弹性、划卡、扫光和融合提供 Motion 和强制兼容。过渡、编排、循环、追值、收展和绘制另有[原版对照](../pages/component/motion/reference.uvue)。跟手与管道的对照方法见下节。实际的双把手、滑钮拉伸和触壁压缩，请分别在 [Slider](../pages/component/slider.uvue) 和 [Switch](../pages/component/switch.uvue) 体验。
4. 最后回到真实组件，恢复嵌套、插槽、手势冲突和受控值回写。用下方[真机对照方法](#slider-基线与真机对照)测开销。组件迁移和全库组合回归的[工期](./mio-component-polish.md#工期与周计划)单独跟踪。

### 跟手与管道对照

在同一台 iPhone 先选「跟手 → Motion」，核对右上角显示 iOS 手势。从 60% 慢拖到左端再折返，分别观察把手、色条和数字。[A 至 F](../pages/component/motion/stage.uvue)共用 `bindDrag`、100 档行程和起落事件。记下从哪一组开始出现明显变化。

| 组别 | 对照内容 |
| --- | --- |
| A 无回调 → B 空回调 | A 不订阅跨档通知。B 打开原生通知、传输和回调分发，回调体为空 |
| C 普通变量 → D 响应式 | 都换算为整数。C 写普通变量，D 写没有界面订阅的 `ref` |
| E 显示读数 → F 父级联动 | E 在把手内显示本地读数，F 在相同位置显示父页面通过 `v-model` 回传的值 |
| G 正式滑块 | 使用正式 Slider，关闭振动。保留「轨内数值」，按住一次后核对路径末尾的「+ 管道」。关闭读数仍更新上方音量。再切换手势路径，比较相同组件的表现 |

G 同时引入正式手势、按压形变和受控更新，无法单靠 F 与 G 的差别定位某一项开销。单独看数字时，选「管道」，点击「播放往返」。三组都在 6.4 秒内从 60% 到 0%、100%，再回到 60%。先保留动态读数，再勾选「固定显示 60%」排除换字的影响。

| 组别 | 位置与文字如何更新 |
| --- | --- |
| [Motion 联动](../laboratory/motion/pipe-motion.ts) | 把手、填充、两端读数、逐字挤压和吸附共用一个时间输入。`onStep` 只在整数变化时换字，固定文字时不注册跨档事件。清晰和带阴影的文字交叉淡化，近似原有的连续柔化效果 |
| [连续位置](../laboratory/motion/pipe-stage.uvue) | Vue 每次收到把手位置都更新读数位置，沿用 Slider 的排字、挤压和吸附 |
| 仅跨档更新 | 在上一组基础上，只在首动、换档和进出端点时向读数传入原始坐标 |

iPhone 上先核对「Motion · iOS 图层」，Android 核对「Motion · Android 图层」，保持文字选项相同，分别打开和关闭「优先高刷」。打开时向系统请求高刷新率，关闭时沿用系统默认值。每次完整往返后，「操作与事件」列出换字次数、显示回调平均频率和最长间隔。统计复用这组联动的原生显示时钟，无需开启跟手日志。其他两组显示把手移动和读数输入次数。这些数字都不能直接代表实际画面上屏帧率。

**管口慢拖复现。** 在 300px 行程上从 60% 起拖，先移至 54px，再从 52px 到 27px 每次移动 0.5px，共 51 个采样。先前把跨档通知的坐标交给读数，把手移动了 51 次，文字只收到 52、49、46 至 28px 共 9 个位置。[固定文字回放](../scripts/mio-tests/motion-lab.mjs)也能复现。文字内容与文字位置需要分开驱动。

**正式拖动。** [滑块 → 音量](../pages/component/slider.uvue)和「跟手 → G」使用同一个 [Slider 管道](../components/mio-slider/core/pipe.ts)。它与固定回放共用[位移、逐字挤压和柔化](../shared/mio/track/pipe.ts)。按压展开后，直接从把手取得连续坐标。推入前六成可以随手指折返，越过六成后自动吸附 80ms。若在吸附时迅速反向推到另一端，触点立即接管。数字和 `v-model` 按档更新。松手后保留上次实际启用的路径标识。

| 执行路径 | 行为与验证 |
| --- | --- |
| iOS | 重新编译含 `mio-native-motion` 的基座，核对「Motion · iOS 手势 + 管道」。[原生手势](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionFollow.swift)同一次移动里更新把手、色条和文字。[UIKit 测试](../scripts/mio-tests/motion-ios.swift)验证 51 个把手位置、51 个文字位置、9 次跨档及 1 次进入管口通知。继续移到 26.5px，仍在同档，越过六成会单独触发吸附 |
| Android | 核对「Motion · Android 手势 + 管道」。[原生跟手](../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)直接写入把手、填充和读数位置。跨档和手势交接时通知组件，实测见 [Android 真机验证](#android-真机验证) |
| Web 指针与通用跟手容器 | [脚本测试](../scripts/mio-tests/slider-follow.mjs)得到相同的 51 个位置和 9 次跨档。另验证竖向、快速折返、吸附期间换位数及挂载失败时的读数回退。浏览器实际页面按 251px 行程测试「音量」和 G，两个入口均得到 51 个位置和 11 个百分比 |
| 微信小程序 | WXS 在管口附近补充同档坐标，组件更新插槽里的读数。中段仍按档通知。路径显示「Motion · 微信 WXS」，不显示「+ 管道」 |

本轮覆盖普通单把手且有足够读数空间的布局。双把手、自定义把手、渐变和带刻度的滑块保留通用手势。Progress 保持左侧读数，不参与滑块换边。高刷 iPhone 的实际显示帧率和开关日志对跟手的影响仍需同机测试。

#### 原生更新频率

本应用默认[跟随系统](./mio-motion-api.md#刷新率策略)。在「滑块 → 音量」或「跟手 → G」用 iOS 或 Android 手势连续往返拖动 2–3 秒再松手。无须开启脚本日志。iOS 18 起，默认策略只被动观测系统更新。iOS 15–17 在请求高刷时才有显示时钟统计。[原生执行层](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionDisplay.swift)在松手通知里带回最近一段连续移动的统计。少于 200ms 的采样不显示。管道回放的「优先高刷」默认关闭，勾选只影响该次联动，全局偏好保持不变。

| 读数 | 含义 |
| --- | --- |
| 屏幕上限 | 当前屏幕报告的最高刷新率 |
| 更新回调 | 原生 UI 更新或显示时钟的平均回调频率 |
| 触摸 | 手势识别器收到的移动事件频率，包含同一业务档内的移动 |

这三项都不能直接测量画面上屏帧率。若更新回调高、触摸频率低，先核对输入交付。两项都高但画面不连贯时，用 Instruments 或高速录像核对渲染与呈现。

#### 跟手日志

「记录拖动日志」只在跟手示例中生效，默认关闭，以免脚本帧采样影响手感。需要分析脚本回调时再勾选，保持调试连接，A 至 G 各做两次速度相近的往返，每次约 3 至 5 秒。G 再关闭「轨内数值」重复一次，然后选「强制兼容」对照。

[记录器](../pages/component/motion/drag-log.ts)从确认起拖开始，在内存中同步采样。手势结束时输出一行 `[MIO-DRAG]` JSON，随后在本机缓存最近 40 条。切组、复位和重新进入页面保留缓存。调试连接断开时可用「复制日志」导出。清空只移除本机缓存，已经输出的控制台记录仍在。日志包含系统版本和机型，不含设备标识、业务数据或原始触摸坐标。

| 字段 | 含义 |
| --- | --- |
| `session`、`id`、`group`、`driver`、`path`、`readout` | 按页面会话和序号去重，再按分组、请求路径、实际路径和读数开关比较 |
| `reason`、`duration`、`from`、`to` | 拖动结束原因、时长和起止值。A 至 F 的 `release` 是松手。G 的 `end` 对应 Slider 的 `drag-end`，包含取消。统计排除松手后的滑行，切换、隐藏等中断记录应单列 |
| `clock`、`frames` | 脚本帧回调或计时器的间隔。仅用于判断脚本调度，无法给出实际屏幕帧率 |
| `changes` | A 未订阅，记录为空。B 至 F 采样已有跨档回调，G 采样 `update:modelValue`。总路程、最大跨档、折返次数和单个脚本帧间最多回调数分别为 `distance`、`maxJump`、`turns`、`maxBatch` |
| `stageUpdates`、`model` | A 至 F 的舞台更新钩子次数。F 和 G 另记父页绑定值完成 Vue 更新队列的次数和等待时间，同一轮多次写入从第一次起算。结束时仍未观察到更新会标记 `pending` |

时间以毫秒计。首尾等待 `first`、`tail` 与完整间隔分开，`p50`、`p95` 为中位数和第 95 百分位，`max` 与 `peakAt` 是最长间隔及其起点，`over25`、`over40` 统计超过相应阈值的次数。超长拖动只用前 4096 个间隔计算分位数，并标记 `capped`。慢拖时连续多帧不换档很常见，分析时要对照脚本帧间隔和手速。

### 验证记录

2026-12-17，iOS 打样。用 Xcode 及本地 DCloud 运行库建立临时模拟器宿主，独立挂载调试页并用 XCUITest 操作。检查阶段、路径与事件，手势由系统合成。未接入真实手指或低端 Android 设备。

| 范围 | 已核对内容 |
| --- | --- |
| 过渡、编排、循环 | iOS 图层执行淡出再入场、缩放暂停后反向、四星接力与粒子取消、跑马灯。主图标复用现有轨迹，粒子按原发射参数简化成四个姿态 |
| 跟手、弹性 | iOS 手势联动把手与色条，开关越界后回弹。强制兼容可拖动并换档。这里只验证增量拖动，完整的轻点选值、玻璃或双把手在 Slider 示例中验证 |
| 追值、收展、绘制 | 通用时钟执行计数、滚字和进度联动。进度条用横向缩放，尺寸变化无需重启计数。调试页把时间线的当前值交给 ProgressCircle，使用暂停阶段避免二次插值 |
| 自然高度 | 准备场景时分别量取折叠和完整内容，动画只改外层的实际高度。iOS 四倍慢放，20 → 80 → 20px，上下行程各 744ms。中间截图中下方横线跟随裁切边界移动。覆盖固定内容，异步内容与嵌套 Tree 待验证 |
| 独立安装 | Lite、标准版各自从生成目录装入空白工程。两版已在模拟器完成两节点暂停反向、手势初始化与改值、弹簧。额外用未链接原生插件的基座运行标准版，播放和手势均回退成功 |
| 自动化 | [共享层](../scripts/mio-tests/motion.mjs) 26 项、[调试页](../scripts/mio-tests/motion-lab.mjs) 8 项、[过渡回归](../scripts/mio-tests/motion-transition.mjs) 20 项、[弹窗](../scripts/mio-tests/modal.mjs) 11 项、[日历、过渡与轮播联测](../scripts/mio-tests/calendar.mjs) 4 项、[裁剪器](../scripts/mio-tests/image-cropper.mjs) 7 项纳入 `mio:test`，裁剪器迁移独立回归 885 项通过。[UIKit 单测](../scripts/mio-tests/motion-ios.mjs)另有 29 项通过，覆盖呈现层同步、玻璃宿主透明度、末帧交接、中断、往返、生命周期、手势联动、惯性与重抓 |
| 编译与交付 | uni-app x 5.38 完整工程 61 页 iOS 编译通过。插件 Swift 通过模拟器和 iPhoneOS SDK 类型检查。显隐组件与实验页脚本在补齐框架声明后通过严格 TS 检查。Motion 两版为 13 / 22 个文件，含 Motion 的 UI 两版为 324 / 405 个文件，`mio:check` 和隔离构建通过 |
| Web 通用路径 | 本地构建通过。Edge 320px 深色和 360px 浅色检查窄屏操作区、暂停反向、数字追值与收展。每隔约 80ms 读取一次下方横线位置，展开时从 374px 经多个中间位置移到 434px。离线检查屏蔽了框架的远程阴影图片 |

2026-12-17，插件接入前。事件时间从本轮开始计算。`enter` 表示内容可交互，`launch` 只通知有延迟的星标起跳，`drag-end` 表示松手，惯性结束后才可能提交 `change`。这些时间不能当作上屏延迟或 FPS。

| 范围 | 结果 |
| --- | --- |
| [自动化用例](../scripts/mio-tests/motion-lab.mjs) | 覆盖场景独立挂载、切换选项、改目标、复位、失效事件、隐藏与卸载、星标接力。全库 819 项通过，两版 `mio:check` 通过 |
| Web | 本地构建通过。在 Edge 以 320px 浅色和 360px 深色检查八组场景，验证菜单搜索、反向、接力、循环启停、模拟触摸、计数完成、收展与绘制。离线检查未加载框架的远程阴影图片 |
| Android、iOS、微信小程序 | 工程编译通过，未做真机验证 |
| 鸿蒙 | 早期只验证了调试页的编译。后续已运行[完整工程和独立包](#鸿蒙真机验证) |

### Web 和微信小程序验证

2026-12-17，HBuilderV 编译器 5.38。主工程单独输出 Web、微信小程序，在 Edge 和微信开发者工具基础库 3.18.2 运行调试页与显隐过渡页。下表记录实际交互与采样，不据此推算真机帧率。

| 场景 | Web | 微信小程序 |
| --- | --- | --- |
| 过渡、编排、循环 | 缩放和淡入淡出独立缓动。四星和粒子共 16 条浏览器动画共用一个起点。测试暂停、反向、继续、滚动与停止。禁用 `Element.animate()` 后退场自动回退并卸载 | 淡出中读到中间透明度，暂停后反向完成。星标与粒子整组走通用时钟。跑马灯 300ms 内向左约 18px，停止后回到起点 |
| 跟手、弹性 | 模拟触摸移动 39px，滑块同步移动 39px。取消复原，纵向起手不改值，鼠标拖出轨道最终到 100。开关越界后回弹 | 合成触点横移 42px，滑块与色条均移动约 42px，逻辑层两节点的样式保持不变，读数从 60 到 75。开关拉到约 35.4px 后落在 28px。强制兼容移动 31px 后落位 49 |
| 追值、收展、绘制 | 320px 深色与 360px 浅色验证反播、计数及展开。下方横线从 374px 连续下移到 434px。另测圆环和强制兼容 | 计数、展开与画布收到完成通知。下方横线从 330px 经约 348px 移到 390px |
| 显隐组件与 Modal | 插槽显隐和面板走 Web 动画。入场中关闭只通知一次，退场中重开保留输入 | 插槽和面板走微信过渡。入场中关闭只通知一次，退场中重开没有旧关闭事件。两端勾选遮罩同播后整组走通用时钟 |
| 独立安装 | 两版独立包装入空白工程，Edge 均报告 `web/web`，验证位移与鼠标拖动 | 两版编译产物逐文件相同，WXML、WXS 均通过微信编译器检查。运行 Lite 空白工程报告 `weixin/weixin`，实测动画中间值及 62px 拖动 |

[跨端回归](../scripts/mio-tests/motion-platform.mjs)新增 12 项，覆盖整组回退、旧回调、暂停与接管、样式和监听清理、真实 WXS 源码的方向判定、重抓及缺失节点。Web 和微信适配单独提交前，按暂存内容回归 890 项全部通过。iOS 端只复核了主工程编译。两套发布物分别通过 `mio:check`、`motion:build` 和 `mio:build`，随 UI 交付的 Motion 与独立包内容一致。

**真机验证仍待完成。** 测试使用合成输入，微信开发者工具注入的事件不能判定滚动是否真的被拦截。还需验证真机滚动冲突、低端设备掉帧与指尖延迟、微信后台恢复及高负载下的首帧和循环接缝。Web 本轮使用本机 Edge，离线屏蔽了框架外部资源与统计。未测试移动 Safari。

### 共享运动值验证

2026-12-17 · [用法和边界](./mio-motion-scene.md#通用执行层用法) · [专项用例](../scripts/mio-tests/motion-scene.mjs)

| 范围 | 结果 |
| --- | --- |
| 通用时钟 | 同一实例的运动值共用一次帧订阅。两条轨迹同时更新时先采样后写入，避免临时组合触发错误阈值。同一表达式每次采样只算一次，同一节点的平移、缩放和旋转合成一次写入 |
| 接管和异常 | 覆盖延时、半程改目标、显式接续弹簧初速、两帧间挂载与复位、末帧反向、销毁时重入、无效表达式和写入失败。与已有数值轨道做 48,000 步操作对照，位置、时间和播放状态一致 |
| 独立安装 | 用 HBuilderV 5.38 在临时空白工程分别装入 Lite 和标准版。两版均通过 Web、微信小程序、iOS、Android、鸿蒙的编译。桌面 Chrome 验证两版暂停后跳到 200ms 时进度为 0.5，立即结束时进度为 1、遮罩透明度为 0.5，越过阈值只通知一次。复位后再用浏览器帧时钟完整播放 120ms，两版均再次越过阈值并完成 |
| 验证边界 | 此处记录通用时钟基线。标准版 iOS 的场景接管见[下一节](#ios-原生联动验证)。微信 WXS 验证范围是单轴跟手，两版的 `fx.scene` 均使用脚本 |

### iOS 原生联动验证

2026-12-17 · 5.2 · [调用方式与快照来源](./mio-motion-scene.md#原生联动如何执行) · [原生执行器](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionScene.swift) · [跨桥回归](../scripts/mio-tests/motion-scene-bridge.mjs)

- 运行 `npm run motion:test:plan`，用 TypeScript 生成 111 条轨道、3 个场景。Swift 对照 6,103 个采样点，覆盖普通曲线、弹簧、分段映射、短路条件、镜像、旋转、续速与制动。无效计划或求值异常不会提交半组结果。另用桥接替身对照 4,000 步双输入交错控制，核对相同时间戳的数值、速度、状态和同帧完成顺序。
- 在 iPhone 17 模拟器、iOS 27.2 上运行 [UIKit 宿主](../scripts/mio-tests/motion-ios.mjs)，39 项通过。400ms 的面板与遮罩联动只回传一次越界和一次完成。暂停后跳到 200ms，实际呈现层为 y 12px、缩放 0.95、遮罩透明度 0.25。复测了过期命令、暂停恢复、重复释放与卸载后无通知。
- 另建 uni-app x 5.38 Vapor 临时宿主，用本次转译出的 UTS 插件运行同一组输入。场景和任务路径均为 `ios`，两种输入快照来源均为 `native-frame`。双输入 60、80 在同一时间戳计算距离和条件缩放，回调内反播与重新定向不会让旧任务完成。普通时间线从联动暂停的 56.5px 接管。跨场景共享输入、涉及布局时整组走 `script`。

**裁剪器对照。** [固定选区](../components/mio-image-cropper/core/crop-motion.ts)由两层变换完成旋转和镜像，原生端采样各条连续轨道。窗口位置、窗口或选区大小、舞台透明度改变时共用脚本帧。复原和换图按原流程处理。完成时由模板同时撤销两层变换并更新内层照片，避免外层先归零造成一帧闪回。

同一临时宿主在 0、315、420、515ms 依次执行旋转、镜像、旋转、镜像。使用正式构图与预览逻辑，内层以应用照片样式的可采样视图测量。自动和强制脚本交替启动，各三轮。每轮调用次数如下。

| 路径 | 脚本绘制 | 预览对象变化 | 原生计划 | 更新轨道 | 读取进度 | 原生完成 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 标准版 iOS 自动 | 0 | 9 | 1 | 4 | 3 | 1 |
| 强制脚本 | 42 | 48 | 0 | 0 | 0 | 0 |

六轮终点的裁剪框均为 (40, 140, 320, 320)，中心 (200, 300)，缩放 0.4，最终无旋转和镜像。另用显示时钟逐帧观察单次旋转、镜像、镜像过零时旋转和旋转中换比例。末两帧的组合矩阵稳定，镜像方向只切换一次。旋转中换比例时从约 33.5° 交给脚本，下一帧仍为约 33.5°。这些数据衡量脚本工作量和画面连续性，真机帧率、触摸延迟和真实照片导出需另测。

**真机入口。** 更新插件后重编 iOS 基座，在[图片裁剪示例](../pages/component/image-cropper.uvue)先选正方形，按[首轮清单](#裁剪器首轮真机验证)复测。着重看连转、镜像过零、末帧、切原比例、半程复原、换图及完成只导出一次。以强制脚本模式对照。

## 接口与执行规则

开发工程从 [shared/mio/motion/index.ts](../shared/mio/motion/index.ts) 调用 Motion。编排方式参考 [GSAP Timeline](https://gsap.com/docs/v3/GSAP/Timeline/)。组件传入节点引用、起止状态与时间关系。时间用毫秒，坐标用 uni-app x 逻辑 px，角度用度，速度用逻辑 px/s。已实现的参数和限制以 [API 说明](./mio-motion-api.md)和[类型](../shared/mio/motion/types.ts)为准，下面同时列出后续接入目标。

### 已知轨迹

```ts
const entrance = motion.timeline()
    .fromTo(mask, { opacity: 0 }, { opacity: 1, duration: 200 }, 0)
    .fromTo(panel, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 320 }, 0)

const playback = entrance.play()
```

两段从时间线的第 0 毫秒开始。链式调用只构建计划，`play()` 时整组提交。执行端按同一时钟处理延时、并行、串行、关键帧、重复与交错。循环在执行端继续，避免每段等一次 JS 回调。组件复用现有时长和曲线，示例数值只用于说明编排。

### 手指控制的轨迹

```ts
const drag = motion.bindDrag(hitArea, {
    axis: 'x',
    range: [0, travel],
    bindings: [
        { target: thumb, property: 'x', output: [0, travel] },
        { target: fill, property: 'x', output: [-travel, 0] }
    ]
})
```

示例只演示单轴位置联动。微信还需[绑定模板事件](./mio-motion-api.md#微信拖动接入)。触摸期间，同一份位置采样同时驱动把手和色条，连续位置与按步长取整的值分开。拖动不重复启动缓动，不等父级回写。松手从当前位置和速度接续惯性、吸附或回弹。重抓时停止旧运动，保留手指与把手的偏移。一个手势只有一方处理命中、滚动让位与取消。

### 复杂效果怎样接入

下表为迁移目标。当前组件可用 `motion.effect(initial, render)` 把数值进度映射到自己的输出，滚字和圆环的用例见[调试页](../pages/component/motion/outputs.ts)。这类回调会让同一次播放使用通用时钟。[声明式联动](./mio-motion-scene.md#通用执行层用法)已可在通用执行层和 iOS 计算表达式，让多个节点使用同一时刻的连续值。

| 需求 | Motion 应提供的能力 | 组件保留的职责 |
| --- | --- | --- |
| 位移、缩放、旋转、透明度、颜色、裁切 | `set`、`to`、`fromTo`、关键帧和时间线，支持多节点同起同停 | 提供目标节点、静态样式和选中、开闭等状态 |
| 单轴跟手、回弹、碰撞 | 保留 `bindDrag`、区间映射、弹簧、阻尼与惯性，补速度接续 | 定义有效值域、步长、禁用规则、公开事件和插槽。尺寸变化时更新行程 |
| 二维跟手与多节点联动 | 双轴位置和速度、派生值、条件触发、松手分支、同帧写入与按需快照 | 定义变换中心、命中几何、平局规则及动作含义。选择记录、撤回与提交由宿主管理 |
| 连续进度、动态高度、计数与滚字 | 数值插值、尺寸补间和运行中改目标 | 量测自然高度、同步嵌套容器、更新数字列位置与可见内容。相同文案不重复提交 |
| 固定位数的数字换字 | [`fx.morphText`](./mio-motion-api.md#数字融合与前景虚化) 插值轮廓或交叉淡化，独立控制虚化，`retarget` 从当前画面接续 | 准备固定字框和独立宿主，保留可朗读的目标文字，绘制不可用时显示完整目标 |
| 逐字挤压、粒子、自绘圆环 | 关键帧、时间线与 `motion.effect(initial, render)` 的数值进度 | 计算字形、粒子轨迹和圆弧几何，调用对应绘制器，处理触发条件和中断后的显示状态 |

**新效果先在需要它的组件内实现。** 轨迹已知时可预计算关键帧，跟手或自绘时由 Motion 提供位置或进度。只有底层缺少通用能力时才扩充引擎。专用原生实现通过同一组行为用例后再启用。

例如 Slider 读数接近端点时逐字挤压、虚化并从对侧出现。Slider 在库内复用[字形计算](../shared/mio/track/readout.ts)与[换边规则](../shared/mio/track/readout-motion.ts)。Progress 使用[左侧读数](../components/mio-progress/core/readout.ts)，按住时只在轨道内外移动。

[Progress](./mio-component-polish.md#progress-进度条) 的填充使用 [Motion 数值追随](../shared/mio/motion/core/number-follower.ts)。同向更新衔接已显示的速度，帧内改值共用一次采样。按压展开和读数移动共用一条 [Motion 数值轨道](../components/mio-progress/core/interaction.ts)。准备、脉冲、收尾和基础扫光共用[关键帧](../components/mio-progress/core/trajectory.ts)，各平台只区分静态纹理和位移单位。

组件不接收用来手写动画的逐帧 `onUpdate`，也不自行拼接 CSS 过渡、关键帧、动画定时器、`requestAnimationFrame` 或平台插件。静态 CSS、用户输入处理、业务倒计时和正常的数据绑定仍由原有代码负责。系统控件自带的跟手和反馈由系统处理，Motion 只协调 Mio 额外提供的动效，避免叠加反馈。

### 中断与回退

1. **一处写入。** 同一时刻同一节点的同一属性只由一个执行端写。位移、旋转和缩放需要组合时，由 Motion 合成一次变换。组件为布局与运动分层，避免模板回写覆盖在途位置。
2. **先看完整能力。** 播放前检查节点、属性、曲线、中断和同步要求。紧密联动的一组效果共享时钟。只支持其中一项时，整组选择能保留行为的实现。禁止静默删除某个效果或让组件为某个平台补动画。
3. **能打断也能收尾。** `cancel()` 停在当前采样位置，不触发完成。`finish()` 立即落到终态，只完成一次。现有[隐式起点重算](../shared/mio/motion/core/timeline.ts)复用旧任务停止时的值。运动值能在改目标时保留位置并显式指定弹簧初速。裁剪器按脚本采样或原生最近一次提交的轨道时间续速。呈现层另行读取，保留矩阵。需要暂停、恢复、反向的计划在启动前验证这些能力。
4. **失败可接续。** 目标未挂载或缺少触摸入口时报告具体原因，节点就绪后再绑定。旧基座或插件拒绝时，若输入与节点仍可用，整组转通用路径。中途失效先撤销旧写入权，再用当前显示值或同一时钟的轨迹快照接续。无法可靠接管的路径不用于该效果。开发时可查选中的实现、回退原因与发生阶段。
5. **事件独立。** 组件保留公开事件、受控值和取消语义。执行端只回传必要的状态、值变化和结束原因。重开、换节点或销毁后，旧任务的迟到回调无效。隐藏与离屏按组件约定暂停或同步终态，卸载释放监听、帧回调和节点引用。

### 连续动画接管

**2026-12-17 · 通用层首轮真机验证通过。** [裁剪器](../components/mio-image-cropper/core/crop-motion.ts)每次点按立即提交目标构图，预览保留最后一帧的位置和轨迹速度。首次旋转或翻转等待 150ms 让背景淡出。期间再次操作会合并目标，沿用原定的起播时间。最后一条轨道结束才恢复背景。

| 输入 | 可控时钟回归结果 |
| --- | --- |
| 间隔 100ms 连点 | 第二次点按时目标已是 180°，预览仍在 0°。首个 150ms 到期后起播，四次同向旋转保留整圈。角速度上限暂取 1,200°/s，待转角度超过 540° 时扣除一圈，保持方向和最终构图 |
| 旋转至 45° 再点 | 单次旋转第 150ms 的角速度约为 471°/s，剩余 150ms。追加后从 45° 和原速度继续，改为 300ms 内到 180° |
| 翻转至正中再翻转 | 从水平缩放 0、约 −14.42/s 开始制动，约 49ms 时降到零速，再回到 +1。制动计入 260ms，低速缩短，高速限制前冲并守住原终点 |
| 旋转与翻转交替 | 保留未改目标的轨道。原选区内层旋转、外层水平镜像。照片中心、框、选区和裁切边界共享时间。按顺序完成的目标与快速交替结果一致 |
| 复原、完成、取消和换图 | 复原保留当前预览，到最淡时切回基线。淡出时再点沿用当帧选区。完成只按最后提交的构图导出一次。取消、换图或卸载会撤销旧任务 |

[连续轨道](../shared/mio/motion/scene/continuity.ts)和 [MotionValue](../shared/mio/motion/scene/value.ts)共用[位置与速度采样](../shared/mio/motion/core/timeline.ts)。改目标时，同向用三次 Hermite 曲线保留初速并以零速结束，反向先匀减速，再从零速折返。每条轨道至多两段。通用路径复用一个 `effect`，iOS 在固定选区时使用[原生轨道](../shared/mio/motion/scene/linked-tracks.ts)，只有变化的属性需要插值。[裁剪器](../components/mio-image-cropper/core/crop-pose.ts)负责构图、旋转中心、选区边界和操作顺序。连续接管目前仅供内部打样，普通 `to`、`spring`、时间线的写入权和取消语义保持不变。

- [轨道测试](../scripts/mio-tests/motion-continuity.mjs)逐毫秒打断翻转，并用 1,000 次改目标验证交接速度、限速和终点。[裁剪联测](../scripts/mio-tests/image-cropper.mjs)包含 48 组横竖比例、偏心贴边与初始镜像组合，核对末帧的图像坐标、裁切覆盖和最终构图。另按五端条件编译分支检查旋转中切比例再翻转的样式。两组可单跑 `node --test scripts/mio-tests/motion-continuity.mjs scripts/mio-tests/image-cropper.mjs`。
- 临时对照接管前后的单次动画。4 种比例、4 个起始方向、2 种镜像状态和 4 个动作共 128 组，逐毫秒核对 37,248 帧。原有预览和选区字段的数值偏差小于 0.000001。新增的选区裁切边界另由贴边联测覆盖。
- HBuilderV 5.38 临时工程分别安装 Lite 和标准版，两版均通过 Web、微信小程序、iOS、Android、鸿蒙编译。桌面 Chrome 验证两版四连转只淡出和恢复一次、翻转折返、旋转中翻转、复原和 4∶3 导出。两版都得到 256 × 192。
- 主工程副本通过 iOS、Android、Web 和微信编译。在 Chrome 打开[实际示例页](../pages/component/image-cropper.uvue)，按 4∶3 导出得到 2048 × 1536，随后验证头像裁剪取消后重开样图恢复初始状态。鸿蒙单独编译该页通过。该轮完整工程编译受验证码插件影响。[鸿蒙真机验证](#鸿蒙真机验证)记录了之后的整包结果。

#### 裁剪器首轮真机验证

**维护者已完成通用层真机测试，确认当时的动效符合预期。** 后续以这版旋转、制动和混合操作的手感为基准。上表数值来自通用时钟轨迹。[iOS 原生接管](#ios-原生联动验证)已在模拟器对照呈现层和末帧。真机仍需对照交接速度、输入延迟和结束通知。

复测时从「组件 → 业务与工具 → [图片裁剪](../pages/component/image-cropper.uvue) → 裁剪内置样图」进入。优先用 iPhone，另选一张带文字的横图检查方向。页面只有顺时针旋转，反向手感用再次翻转检查。

1. 快点两次旋转，再试连续四次。观察起步只等一次、四次转完一圈，松手后很快停稳。
2. 转到一半追加旋转。观察是否突然跳到 90°、停顿或重新慢启动。翻转到一半再次翻转，观察能否先减速再回到原向。
3. 试「旋转 → 翻转」和「翻转 → 旋转」。在 4∶3 下放大后移到边缘，再快速交替。核对最后一帧有无闪动、切边或错位，分别与等每次动画结束再操作的结果比对。
4. 混合操作中分别试复原、完成和取消。复原在最淡时换图，完成只交付一张方向正确的图片，取消后重开不应残留上次的旋转或翻转。

记录机型、系统版本、点按顺序和出现问题的阶段。若能复现，附一段短录屏方便区分等待、制动和末帧交接。

## Android 5.41 手势适配

2026-12-28，在 Android 15 AOSP 模拟器、HBuilderV 5.41.2026122701-alpha、标准基座 5.41.101744 上加载示例与原生插件。原版显示「Android 手势」，右拖 320 个物理像素时划卡停在 01，轮播从海报左拖 620 个物理像素后仍是第 1 页。修复后相同输入下卡片跟手并触发「选择 · 右」，轮播翻到第 2 页，反向可回到第 1 页。详见[触摸分发排查与复测范围](../skills/cross-platform-pitfalls/references/android.md#541-显示-android-手势划卡和-swiper-却拖不动)。

Android 运行时 5.41 起，元素事件逐次将首指坐标传给 Kotlin。手势识别、图层写入和松手动画仍在原生执行。使用自定义基座时需更新 `mio-native-motion` 并重新构建基座。新脚本配旧插件会自动回退到通用手势。下文 5.38 的真机性能数据不适用于这条输入路径。

## Android 真机验证

2026-12-18 · HBuilderV 5.38 Alpha，uni-app x Vapor 字节码，标准调试基座。OS105，Android 12（API 32），骁龙 660，1080 × 2160，屏幕只报告 60 Hz。通过 ADB 合成触摸，未用手指测量触摸延迟。

- [标准版入口](../shared/mio/motion/platform/native/native.ts)通过 UTS 逐个解析宿主，整组下发[原始轨道](../shared/mio/motion/platform/native/native-tracks.ts)或联动计划。[显示时钟](../uni_modules/mio-native-motion/utssdk/app-android/MotionDisplay.kt)使用 [Choreographer](https://developer.android.com/reference/android/view/Choreographer)，在 UI 线程采样，直接写入变换和透明度。普通帧无需往返脚本。布局、圆角、普通颜色、自定义回调和不支持的组合仍使用通用时钟。
- 独立 Motion、含 Slider 和 Switch 的 Mio UI 各用一个空白工程分别装入 Lite 和标准版。四个工程都在手机完成播放。标准版的图层、联动、渐变、遮罩和字形走 `android`，普通开关和滑块的 `motionPath` 也是 `android`。Lite 的播放和跟手走 `script`，文字保留静态回退。标准版绘制层静置 1.5 秒，`gfxinfo` 未记录新增绘制帧。
- [主工程示例](../pages/component/motion.uvue)验证了星标接力与粒子、越界回弹中重抓、滑块纵向让位、划卡三个方向、管道往返和弹窗退场中重开。管道往返换字 200 次，显示回调约 59 Hz，最长间隔 57.2 ms。正式开关另测了点击、拖动、禁用和异步确认。裁剪内置样图连续旋转、翻转时，四次轨道更新都由同一 Android 会话接受。最终预览与导出朝向相同，原图和变换后导出文件均为 2048 × 2048。
- Vapor 自绘文字可能在自身覆盖层之后才画字。使用父视图的独立画层重放叶节点，避免改动原文。暂停后的文字高光和遮罩光条在同一位置，反向后同步移动。切回前台后扫光继续播放，手动暂停后两张截图的扫光区域像素一致，1.4 秒内未记录新增绘制帧。另测了深色背景、换字、释放、连珠、渐变、虚化、连续打断和手势吸附。[数字绘制层](../uni_modules/mio-native-motion/utssdk/app-android/MotionMorph.kt)在 Android 12 及以上硬件画布上单独虚化前景，旧系统使用离屏遮罩。
- `npm run motion:test:android -- <设备序列号>` 在临时 Activity 中运行[原生测试](../scripts/mio-tests/motion-android.kt)，对照[共用样本](../scripts/mio-tests/motion-fixtures.mjs)的 111 条轨道和 3 组表达式，共 6,103 个位置或场景采样点。另测触摸取消、重排、跨阈值通知、读取 View 属性、整组拒绝、绘制、卸载与反向。速度推算仍由共享层负责，原生对照只比较轨道位置、节点属性和事件。

**滑块对照。** 在「动效调试 → 跟手 → G 正式滑块」开启轨内读数，反复切换 Motion 和强制兼容，交替各 8 轮。每次复位后，执行 `adb shell input swipe 616 1031 227 1031 1520`，松手后等 250 ms。每轮重置并读取 `dumpsys gfxinfo io.dcloud.uniappx framestats`。起止截图均为 60% → 9%。以下为调试构建的应用绘制记录，不能直接换算成上屏帧率。

| 路径 | 拖动中段平均绘制帧数/秒 | 中段相邻帧间隔超过 25 ms | 全程系统标记的卡顿帧 |
| --- | ---: | ---: | ---: |
| Android 手势与读数管道 | 59.5 | 5 / 563 | 25 / 805 |
| 强制兼容的模板手势 | 37.6 | 214 / 353 | 3 / 647 |

中段为首个有效帧后 150 至 1,350 ms，间隔用 `Flags == 0` 的 `IntendedVsync` 差值。原生路径在拖动期间绘制更连续，但按下和松手附近仍有超时帧。另在正式「滑块 → 音量」对照迁移前的通用跟手管道和 Android 管道，各 4 轮，拖动中段约 59.6 和 59.8 帧/秒。原有管道已接近这台设备的刷新上限。两组的对照路径不同，不能据此推断迁移后的普遍提速幅度。

`npm run mio:test` 通过 1,120 项，`npm run mio:check` 和两套分版构建通过。独立 Motion 的 Lite / 标准版分别包含 43 / 76 个文件，随 UI 分发的两版均含 52 个组件。共用样本另通过 Swift 对照，浏览器回归通过 3 组。

待测项包括 90 / 120 Hz 设备的实际刷新率与释放、Android 12 以下设备、不同厂商系统、长时间功耗和发布构建。

## 5.41 回归

2026-12-28，HBuilderV 5.41.2026122701-alpha。[独立安装与运行记录](./uniappx-5.41.md)包含标准基座的脚本回退、Kotlin 和 Swift 原生宿主、Web 动画与鸿蒙输出层。鸿蒙只为含变换的图层创建缓存，纯透明度路径经过 ETS 逻辑测试，尚待用此版本签名打包和真机绘制。

## 鸿蒙真机验证

2026-12-18，华为畅享 90m Plus（JUY-AL50），HarmonyOS 7.0.0.130，API 26，HBuilderV 5.38 蒸汽模式。使用工程现有调试签名，本机编译并通过 HDC 安装。验证范围包括完整 App、仅安装 Motion 的两个空工程、安装 Mio UI 的两个空工程。标准版走 `harmony`，Lite 使用通用手势与时钟，未加载 Motion 原生插件。

### 节点、时钟与绘制

- [共享轨道](../shared/mio/motion/platform/native/native-tracks.ts)保留动画分段、弹簧、镜像、相位和播放方向。[ArkTS 播放器](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionPlayback.ets)与[联动场景](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionScene.ets)复用[轨道求值](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionTrack.ets)和 [DisplaySync](https://developer.huawei.com/consumer/cn/doc/harmonyOS-references/js-apis-graphics-displaysync/)。最后一个活动任务退出后释放显示回调。手势直接处理 [UniElement](https://doc.dcloud.net.cn/uni-app-x/api/dom/element.html) 的触摸事件。
- 这台设备的普通 view、text 即使设置 `:flatten="false"` 也没有可直接写入的 FrameNode。[输出层](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionOutput.ets)写入 transform 与 opacity，`presentation()` 读取最近可读的元素样式，可能滞后于当前计算。不能用这个值判断画面已经上屏。
- [独立绘制层](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionSurface.ets)只在调用方提供的空 [native-view](https://doc.dcloud.net.cn/uni-app-x/api/dom/uninativeviewelement.html) 上绑定 FrameNode 和 RenderNode。[扫光和遮罩](./mio-motion-api.md#鸿蒙绘制宿主)与[数字融合](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionMorph.ets)使用 ArkGraphics2D。普通背景只能可靠地指定横向或纵向关键字，任意角度使用独立绘制层。文字层适用于单行系统字体，任意视图子树的遮罩未覆盖。

### 实测范围

| 场景 | 观测结果 |
| --- | --- |
| 数值与事件 | 用同一组 [TS 样本](../scripts/mio-tests/motion-fixtures.mjs)在本地和设备上各核对 6,103 个采样点。设备上的两个并行订阅各收到 80 次相同时间戳的显示回调。跨过中点时收到条件通知，前进和反向均到达目标 |
| 跟手与管道 | 调试页 G 从 60% 拖到 10%，当前值和确认值一致。一次触摸时系统报告 90 Hz，显示回调约 89 Hz。一次开启优先高刷的管道往返换字 200 次，显示回调约 74 Hz，最长间隔 17.5 ms。两组数据均为回调观测 |
| 真实组件 | Slider 区间交叉、拖动、点选、禁用、纵向让位和松手收轨。Switch 轻点、左右拖、禁用、异步通过及拒绝。Progress 按住时读数跳入轨道，松手后回到细轨左下方 |
| 过渡与绘制 | 划卡左、右、下及短拖回弹。弹窗入场中关闭、连续开合、退场折返保留输入。扫光暂停、反向、换字与释放。数字连珠、直接融合、圆点、胶囊、虚化换字、虚化融合、渐变、自定义、手势和连续打断 |
| 裁剪 | 用内置样图旋转、翻转、改比例、拖动并导出。正方形和 4∶3 的结果均与预览方向一致。鸿蒙直接提交画布仿射矩阵，避开逐像素翻转时的局部缺图 |
| 完整工程 `release` 运行包 | 播放中和暂停时分别切换前后台，调试页均按设计重建扫光，返回后光带移动，暂停和继续可用。渐变数字慢放中途暂停、继续至 456。星标接力、弹性开关双向越界回弹和 G 正式滑块 60% → 10% → 81% 均到达预期终点 |

`npm run motion:test:harmony` 在 Node 中执行插件源码。测试替身只提供系统接口，设备显示、窗口调度和触摸需另外实测。复测入口为[动效调试](../pages/component/motion.uvue)、[显隐过渡](../pages/component/motion-transition.uvue)和对应组件页。未覆盖其他系统版本、120 Hz 设备、长时间功耗或 GPU 实际呈现帧率。

## 各端实现

当前[执行层入口](../shared/mio/motion/index.ts)通过 [UTS 插件](../uni_modules/mio-native-motion/utssdk/interface.uts)接入 Android、鸿蒙和 iOS，Web 和微信使用各自的执行层。下表包含后续试验。新场景按[五端执行与回退](./mio-motion-scene.md#五端执行与回退)分别核对输入、规则、节点与中断能力，遵循 [UTS 插件约定](https://doc.dcloud.net.cn/uni-app-x/plugin/uts-plugin.html)。

| 平台 | 首轮验证 | 已知边界 |
| --- | --- | --- |
| iOS | 从 `getIOSView()` 取得 UIView。预设轨迹试用 Core Animation，跟手阶段直接更新视图，重抓读取当前显示位置 | 目标值和在途显示值可能不同。验证[图层显示状态](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/CoreAnimation_guide/CoreAnimationBasics/CoreAnimationBasics.html)、手势命中、玻璃和插槽同步 |
| Android | 从 `getAndroidView()` 取得 View。[Kotlin 执行层](../uni_modules/mio-native-motion/utssdk/app-android/)处理时间线、联动、手势和绘制 | 普通 [ValueAnimator](https://developer.android.com/reference/android/animation/ValueAnimator) 更新视图仍要占用 UI 线程。[独立播放的矢量动画](https://developer.android.com/reference/android/graphics/drawable/AnimatedVectorDrawable)只用于合适的内容 |
| 鸿蒙 | ArkTS 通过 DisplaySync 推进时间线。UniElement 接收触摸并更新样式，native-view 承载自绘图层 | 普通 view、text 在当前真机上取不到可用 FrameNode。详见[实测和边界](#鸿蒙真机验证) |
| Web | Web Animations 同步提交多节点变换和透明度，Pointer Events 接收鼠标、触摸和笔 | 需真实布局、条件跳变和动态除数等情况整组回退。二维手势在指针回调中计算，松手轨迹用浏览器帧时钟 |
| 微信小程序 | 单段变换、多段平移与透明度联动和[连续多段纯旋转](./mio-motion-api.md#播放控制和诊断)用视图层过渡，单轴及二维手势分别由 WXS 执行 | 显式运动值轨迹、多段复合变换、往返循环、不能拆分的曲线接续等走通用时钟。需要同一组件作用域内的[模板接线](./mio-motion-api.md#二维手势与松手决策) |

独立渲染可用时优先验证。某条路径若要逐帧跨语言回调才能同步关联元素，就把这部分成本一并计入对照。框架已有能力能稳定保留效果且实测成本更低时，Motion 直接复用。已有 [iOS 系统滑块](../uni_modules/mio-native-slider/utssdk/app-ios/MioSlider.swift)和 [Android 系统涟漪](../uni_modules/mio-native-ripple/utssdk/app-android/drawable.uts)按职责接入，避免重复开发。

## 存量动效与迁移顺序

组件迁移按[逐组件验收表](./mio-component-polish.md#逐组件验收表)执行。第 8 批检查旧显隐过渡，第 11 批检查旧高度过渡。使用方完成迁移并通过回归后再评估退役。下表保留引擎打样时的五组场景，供核对原有行为。已迁移的 Modal、Calendar、ImageCropper、Slider 和 Switch 在对应批次复测，划卡示例不计入迁移清单。调用子组件的页面与组合组件另做联动回归。

迁移前按 56 个组件源码目录核对，包含 5 个尚未发布的菜单与预览组件。Android 分支中，18 个组件自身有脚本逐帧路径，12 个有 CSS 动画路径，含 Lite 与回退实现。ImageCropper、SwipeAction、Tree 两类都有，合计 27 个。另列微信 WheelPicker 的回位动画。

| 原分组 | 组件 | 迁移前后必须一致的行为 |
| --- | --- | --- |
| 1 | Slider | 同档连续跟手、点选中途接管、惯性和吸附、读数换边、交叉不换手、受控值回写、取消和最终提交。详见[滑块真机清单](./todo.md#slider-真机回归) |
| 2 | Mask、Transition、Text、Tooltip、Steps、Calendar、Input | 弹窗与多层遮罩同起同停，快速重开不闪回。跑马灯无缝循环，隐藏停播。输入、日期与步骤切换不丢焦点和状态 |
| 3 | Switch、Segmented、Sheet、SwipeAction、Tabs、Popover、PopoverTrigger、Menu | 吸附、拉伸与压缩、折返、异步拒绝、滚动交接、长按预览与滑选、侧滑确认和移除。联测 Swiper、SheetStack 和两种菜单入口 |
| 4 | Progress、CountTo、Stepper、Tree、ResizeTransition | 连续上报保留速度，进度读数与填充各守语义。逐位滚字中途改值，计步器收展，树和容器高度同步。联测 CountDown |
| 5 | Rate、Reaction、ImageCropper、ProgressCircle、Ripple、WheelPickerView、WheelPicker | 半星接力、粒子轨迹、裁剪旋转与镜像、圆环旋转与内圆呼吸、按压取消、滚轮禁用项回位。检查多实例、后台恢复与失败重试 |

轮到每个组件时，先列出现有效果、触发条件、事件和参考画面。复用[全库分组](./todo.md#分组清单)覆盖其余组合与系统控件。按真实依赖补充清单，组件发布范围仍由[发布清单](../scripts/mio-components.json)决定。

## Slider 基线与真机对照

### 已核对的逻辑

以下记录接入前的原版自绘基线。[Slider](../components/mio-slider/mio-slider.uvue) 在 [touchmove](../components/mio-slider/core/interaction.ts) 中根据起点和手指位移更新[连续位置](../components/mio-slider/core/motion.ts)，再由 Vue 绑定滑块和色条的 `transform`。同一档内仍能移动，数值变化才通知父级。当前默认路径见[首版联动回归](#首版联动回归)。

2026-12-17 使用[无界面测试宿主](../scripts/mio-tests/runtime.mjs)在内存中分别展开 APP-IOS、APP-ANDROID、APP-HARMONY 条件分支，模拟[音量示例](../pages/component/slider.uvue)及父级回写。有效行程 300px，初值 60，步长 1。按下 x=180，等待按压展开，向左移动 6px 越过起拖阈值。随后每次移动 0.5px，向左 60 次再向右 60 次。每次读取样式和读数，三个分支结果相同。

| 统计项 | 打开轨内读数 | 关闭轨内读数 |
| --- | ---: | ---: |
| 滑块与色条位置变化 | 各 120 次 | 各 120 次 |
| `update:modelValue` | 20 次 | 20 次 |
| 读数数组引用变化 | 120 次 | 0 次 |
| 读数实际内容变化 | 20 次 | 0 次 |
| 拖动段重新量测 | 0 次 | 0 次 |

接入后，稳定跟手时不再将每次半像素位置传给组件。上表只反映逻辑层对象与值变化。真实触摸采样率、原生写入次数、提交耗时、屏幕上显示的帧和用户感到的延迟都需要另测。

### App 端滑块回归（2026-12-18 至 19 日）

HBuilderV 5.38 调试构建，使用[滑块示例](../pages/component/slider.uvue)的「音量」和「区间选择」。普通单把手由[跟手视图](../shared/mio/follow-view.uvue)同步把手和色条，组件负责点选、按压、惯性和最终提交。渐变、区间等布局使用[通用手势](../shared/mio/motion/gesture/axis-input.ts)。排查时同时观察触摸采样、组件计算的位置、驱动收到的位置和实际绘制，单看数值回写会漏掉跳帧。

| 环境 | 复现与原因 | 修复与验证 |
| --- | --- | --- |
| Android 12，坚果 OS105，60Hz，无线 ADB | 点选时组件逐帧算出位置，Vapor 的渲染后监听有时只在结束时同步，或中途仅多同步一次。松手也会出现相同停顿 | 滑块在渲染前同步，开关保持原时序。相同三次点选，修复前录屏都直接跳到目标，修复后分别捕捉到 11、12、11 个中间位置。快甩时先用普通读数，按住至完全展开再绑定[读数联动](../components/mio-slider/parts/value-pipe.uvue)。收起时解除联动并保留可复用的字位 |
| HarmonyOS 7，华为畅享 90m Plus，API 26 | 按住不动时目标和内联高度已到 28px，实际布局仍约 4px，偶尔停在一半。普通 view 用定时器改高度，同时插入子节点也会卡住 | [轨道布局](../components/mio-slider/core/platform/track.ts)先挂读数再展开，收回后再移除，零进度保留透明色条。真机向三个实例交替注入 60 轮按下和松手样本，实测每轮均为 28px → 4px。另用 19 次系统长按复测区间、读数开关、长文案与三种尺寸，展开和回位均符合各自规格 |
| iPhone 17 Pro，iOS 26.5 模拟器 | 冷启动时三个目标节点偶尔晚于 mounted 就绪，导致普通自绘滑块误走通用手势 | 仅缺节点时等一次 nextTick，卸载后放弃连接。XCUITest 覆盖自绘按压、点选、拖动和松手，另查区间交叉、系统滑块回写和切回自绘。尚未在 iPhone 真机验证 |

**鸿蒙区间滑块复测。** 静止按住和松手能到达正确尺寸，仍可能漏掉拖动中的布局停滞。从 0–100 的右端往回拖时，轨道目标高度逐帧变到 28px，实测高度在 4.2px 停留约 150ms 后跳到 28px。向外越界时还能看到把手伸出轨道，读数 100 缺一位。拖动中读数换边、跨位数都会重建节点。[滑块](../components/mio-slider/mio-slider.uvue)在鸿蒙上从按下到回弹结束复用两组固定字位，保留原有运动曲线。用相同手势回拖，分别测到 10 个展开和 19 个收起的中间高度。另以四档速度分别向左右越界，8 次均有收展中间帧并回到 4px。把手交叉后越界停留 850ms，左右两端的轨道都能包住把手。这里统计的是布局采样中不同的高度值。

**松手方向。** Android 快甩时，最后一次 MOVE 可能越过 UP。[原生跟手](../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)和通用手势都以 UP 坐标落位。仅当已经拖动且 UP 小幅反向时，沿用上一次速度与采样时间。容差按当前速度的 8ms 位移估算，限制在一至两倍起拖距离。拖动中主动折返或抬手明显反向仍更新方向，停留会消耗惯性。对普通与渐变滑块分别执行三批 74–142ms 左右交替快甩，每批 12 次。72 次录屏中，最终落点均沿甩出方向越过抬手点。

**同机追加回归。** 下面三个操作分别检查页面节点、组件布局和原生手势。触摸由系统工具注入。排查步骤见[鸿蒙](../skills/cross-platform-pitfalls/references/harmony.md)和 [Android](../skills/cross-platform-pitfalls/references/android.md)。

| 操作 | 观察项 | 复测结果 |
| --- | --- | --- |
| 鸿蒙「音量」拖动松手，等刷新率显示，再按住到展开，原地松手 | 刷新率行消失时，比较目标高度与轨道实际高度 | [示例页](../pages/component/slider.uvue)保留提示节点，用 `v-show` 显隐。收起从 0 个中间高度恢复到每次 20–21 个，共测 5 次 |
| Android 区间左把手往返拖动，右值保持 75 | 沿把手水平中心线量右侧蓝边，避开展开、交叠和收起 | [区间色条与把手](../components/mio-slider/mio-slider.uvue)统一用布局坐标。原来蓝边在 4–8 个物理像素间跳动，修复后两个方向共 146 帧均为 4 个物理像素 |
| Android 从 50% 按中竖向把手后立即下拉 | 同时检查页面位置和读数，再从两条轨道之间滑动 | [原生跟手](../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)在按中竖向把手时暂时阻止父级拦截。正向和反向分别到 0% 和 98%，页面保持原位，空白处仍可滚动 |

**复测方法。** 更新原生插件时，Android 与鸿蒙需重新构建含 `mio-native-motion` 的运行包。冷启动后先确认实际手势路径。在默认 60% 处按住不动，确认展开和松手回位，再连续点选远处、向两侧快甩、停住再松、折返并立即重抓。鸿蒙还需切换尺寸，检查松手后轨道和把手位置。上述结果来自指定设备的调试构建，录屏用于核对中间位置，不能据此推断发行包帧率或指尖延迟。

### 微信拖动接入安排

2026-12-17 · 5.3 · [私有容器](../shared/mio/weixin-drag-view.uvue) · [WXS](../shared/mio/motion/platform/weixin/motion-drag.wxs) · [回归用例](../scripts/mio-tests/weixin-drag-view.mjs)

Slider 和 Switch 共用一个微信私有组件。容器在同一模板内持有触摸区、轨道、把手与色条，插槽只提供外观。页面 API 不变，其他端不挂载这个容器。直接调用独立引擎的 `bindDrag` 仍按[微信模板事件](./mio-motion-api.md#微信拖动接入)接线。

| 入口 | 已接入 | 保留的边界 |
| --- | --- | --- |
| [调试页](../pages/component/motion/stage.uvue)跟手与弹性 | 复用 `bindDrag`，触下后从 `onStart` 报告实际路径。支持同页多实例和强制兼容 | 以触下后的结果为准，目标缺失时整组走通用手势 |
| [Slider](../components/mio-slider/mio-slider.uvue) | 普通单把手由 WXS 连续移动把手与色条。跨档、越界及松手交回组件，显示读数时在两端补充连续位置。组件处理读数、形变、吸附、惯性和受控确认 | 双把手、渐变、停靠点、刻度标记、自定义把手等使用 Motion 通用手势 |
| [Switch](../components/mio-switch/mio-switch.uvue) | 无内容开关复用同一容器。组件处理点按、越界形变、回弹和松手选择 | 带文字、图标、轨道插槽或异步确认时使用 Motion 通用手势。加载、禁用或只读时拒绝触摸 |

**验证记录。** 在微信开发者工具用合成触点拖动插槽内的按钮 42px，把手和色条都移动 42px。音量滑块实际行程 299px，60 拖到 74，连续位置从 179.4px 到 221.4px，松手吸附至 221.26px，只提交一次 74。普通开关验证点按、反拖、未过半回位、越界回弹与纵向让位。外层宽度从 343px 缩到 224px，静止时按百分比定位，下一次触下按实际行程换算像素。

在 Node 中运行模板逻辑与实际 WXS，模拟 120 次半像素往返。稳定段只通知 20 次新档位，逻辑层未逐次下发位置。Lite 独立包在微信开发者工具 3.18.2 重放，120 次的两层位移差都为 299px，页面读数变化 20 次。两版独立包都复测了横向、竖向读数位置和父级改宽。另覆盖同档松手、重抓、受控拒绝、失效回退和销毁。此处统计的是消息与样式变化。

**分版与编译。** 5.2 和 5.3 合并回归后，`npm run mio:test` 的 981 项和 `npm run mio:check` 均通过。Motion 的 Lite / 标准版为 26 / 36 个文件，UI 各含 52 个公开组件，私有容器随 UI 分发。两版装进空白工程后，Web、微信、iOS、Android、鸿蒙共 10 组编译通过。Chrome 验证暂停、跳转、完成和重播，非微信页面没有额外拖动容器。主工程副本通过前四端编译。鸿蒙单独编译动效调试、显隐过渡、Slider、Switch 和 ImageCropper 五页通过，该轮完整工程编译受验证码插件影响。[鸿蒙真机验证](#鸿蒙真机验证)记录了之后的整包结果。

**真机入口。** 在微信「组件 → 基础 → 动效调试」分别用自动和强制兼容拖动跟手与弹性示例。到 [Slider 音量](../pages/component/slider.uvue)和 [Switch](../pages/component/switch.uvue)复测轻点、慢拖不换档、松手立即重抓、纵向滚动、系统取消和切后台恢复。开发者工具的合成事件只能确认方向判定，页面是否实际滚动和指尖延迟要在手机上判断。

### 首版联动回归

2026-12-17 · 5.4–5.6 · [首版 API](./mio-motion-api.md#共享运动值与多节点绑定) · [五端执行与回退](./mio-motion-scene.md#五端执行与回退)

**三项实施结果**

1. [Web 数值联动](../shared/mio/motion/platform/web/web-scene.ts)把同一时间的变换与透明度提交到浏览器。整组共用起点，允许多个输入分时到站。分支跳变、布局、动态除数等走通用时钟。拒绝启动时撤销已提交的部分，运行中取消按可用读数交接。快照区分 `web-animation`、`native-frame`、`trajectory`。
2. [二维手势](../shared/mio/motion/gesture/pan.ts)允许组件声明条件、一次性动作和有优先级的松手分支。Android、iOS 原生与微信 WXS 在执行端完成手势采样、条件判断与收尾。Web 捕获主指针，手势回调更新节点。逻辑端只需处理条件变化和离散结果。[划卡验证](./mio-motion-swipe-deck.md#验证记录)到此结束。
3. [首版接口取舍](./mio-motion-scene.md#首版联动接口取舍)已确定。单轴 `bindDrag` 与二维 `s.pan` 并存。正式 Slider 与 Switch 共用的[跟手接口](../shared/mio/motion/gesture/follow.ts)、[私有容器](../shared/mio/follow-view.uvue)和裁剪器连续轨道保持私有。

**正式 Slider 和 Switch**

[Slider 音量](../pages/component/slider.uvue)与 [Switch 外观与交互](../pages/component/switch.uvue)默认启用 Motion，显示组件的 `motionPath`。普通单把手和无内容开关优先用 Android、iOS 手势、Web 指针或微信 WXS，其他端使用 Motion 通用手势。滑块同步平移把手和色条，开关移动滑钮并调整填充透明度。切换到系统控件的条件见[接入说明](./mio-ui.md#开关)。

双把手、渐变、玻璃、非整档末段、分隔缝、标记、自定义把手，以及带内容或等待业务确认的开关通过 [Motion 单轴输入](../shared/mio/motion/gesture/axis-input.ts)接收触点。组件决定数值、轻震和最终提交。各模式通过 [Motion 数值轨道](../shared/mio/motion/core/number-track.ts)播放按压、点按滑行、吸附、越界、惯性、碰撞、回弹和读数换边。进度条复用数值轨道，左侧读数随按压进出轨道。切换模式、外部写入、系统取消和页面隐藏都要释放旧触点。

**2026-12-18 两版组件回归**

- 在 iOS 27.2 模拟器上用 XCUITest 操作相同的独立工程。Lite 使用通用手势，标准版使用 iOS 手势。两版单值都从 60 拖至 36，开关都从关拖至开，各提交一次。双把手交叉后区间均为 75–92，轻点带文字的开关能同步关闭普通开关。
- 主工程「音量」从 60% 拖到 29%，开启渐变后切换到通用手势，再拖到 51%。「外观与交互」复测拖开、拖关、整轨轻点、带文字反拖与竖向滚动。Vapor 在滑钮变宽时会重置容器的位移，iOS 因此移动内层绘制节点。更新后需重编含 `mio-native-motion` 的基座，缺少透明度联动的旧基座会使用通用手势。
- Web 发行包在 Edge 复测单值、渐变、双把手交叉和开关。两版独立工程均通过 Web、微信和 Android 编译，成功导出鸿蒙资源。主工程通过 Web 和微信编译，成功导出 Android 资源。本机缺少 Android UTS 调试扩展，未运行主工程 Android 调试基座。
- `npm run mio:test` 通过 1,086 项，`npm run mio:check` 与 `npm run mio:build` 均通过。新增[轨道与中断](../scripts/mio-tests/control-motion.mjs)、[指针与通用触摸](../scripts/mio-tests/slider-follow.mjs)和[微信 WXS](../scripts/mio-tests/weixin-drag-view.mjs)覆盖。[UIKit 检查](../scripts/mio-tests/motion-ios.swift)通过 103 项，浏览器专项通过 3 项。真机延迟与手感见[复测清单](#一次真机复测)。

**首版联动历史记录**

| 环境 | 观察结果 |
| --- | --- |
| iOS 27.2 模拟器，Vapor bytecode | XCUITest 在 Lite 与标准版独立工程分别走通用触摸与 UIKit。行程 322px，拖动 39px 后首颗从 60 到 72，提交一次，第二颗保持 20。短划回位，斜向下划后只选中下。迁移前的正式示例行程 278px，切换路径依次操作得到 74、60、74，从把手竖向起拖可滚动页面且音量保持 74。动效调试页验证原生下划、强制兼容左划和切换路径复位 |
| iOS 27.2 模拟器，缺少 Motion 插件的基座 | 标准版自动回退到通用时钟和通用手势。首颗滑块拖动 39px 后从 60 到 72，只提交一次。划卡短划回位、斜拖下划均通过 |
| iOS 27.2 模拟器，WKWebView | 两版 Web 产物均使用浏览器动画和 Web 指针。首颗从 60 到 72，只提交一次，第二颗保持 20。短划回到 01，斜向下划后只选中下并切换到 02 |
| Chrome，独立两版 | 两节点进度保持一致，600ms 线性动画在起始与结束之间无需脚本逐帧写样式。验证暂停、反向、恢复和取消一个节点后整组转回脚本。两颗滑块与划卡同页，首颗从 60 到 72 只确认一次，第二颗保持 20。划卡取消后可重新左划 |
| 微信开发者工具 3.18.2 | 主工程与两版独立工程验证 WXS。独立工程行程 295px，拖动 39px 后首颗从 60 到 73 只提交一次，第二颗保持 20。两版均验证短划回位和斜拖从右转下。主工程在 WXS、强制兼容、WXS 之间切换，每次斜划均只触发一次「选择 · 下」。显式运动值轨迹保留通用时钟 |
| 相同逻辑输入 | 行程 300px 的音量滑块，按下后左移 6px，再以 0.5px 为一步向左 60 次、向右 60 次。UIKit、通用手势、Web 指针及 WXS 的稳定段中，两层均连续移动，只有 20 次换档通知。不同宽度设备按实际行程换算，不直接比较拖动后的数字 |

**Web 短时高亮。** [两段映射相减](../scripts/mio-tests/motion-browser.mjs)能产生很短的高亮。旧采样会漏掉落在两次采样之间的峰值。补齐表达式的分段点后，在 Chrome 和模拟器 WKWebView 的两版独立工程中，将浏览器动画定位到 14、16、18ms，读取的透明度依次为 0、1、0。这项测试检查轨迹精度，实际屏幕能否显示瞬间的高亮还取决于刷新时刻。

**iOS 布局回归。** 模拟器完整页面暴露了 Vapor 在轨道展开或收回时重置填充层变换的问题。[原生跟手](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionFollow.swift)改为只平移专用容器中的填充子层。复测 4px → 28px → 4px 的按压过程和最终落位，并在 [UIKit 测试](../scripts/mio-tests/motion-ios.swift)中模拟外层布局重置。

**迁移前的桌面浏览器计时。** Chrome 无头模式，402 × 874 触摸视口，正式音量示例。保留读数，等按压展开后先左移 18px，再做 120 次半像素往返。按自动、原版、原版、自动顺序各跑一次。用 `pointermove` 捕获与把手行内样式的 `MutationObserver` 时间差估计处理时间，另记 `requestAnimationFrame` 间隔。每轮收到 120 次输入和 120 次样式变化，松手后都确认 54%。

| 路径 | 输入到样式变化中位数 | 输入到样式变化 P95 | 帧间隔 P95 |
| --- | --- | --- | --- |
| 自动两轮 | 0.1 / 0.1ms | 0.2 / 0.2ms | 16.7 / 16.8ms |
| 原版两轮 | 0.5 / 0.5ms | 1.5 / 1.1ms | 16.8 / 16.8ms |

本机处理时间缩短，两条路径的帧间隔接近。数据未包括物理输入、系统排队、合成和显示延迟。移动 Safari、微信真机、低端设备及高刷新率表现仍需同机实测。

**测试与构建**

| 命令 | 结果 |
| --- | --- |
| `npm run mio:test` | 1,033 项全部通过，无跳过。包含 [Web 联动](../scripts/mio-tests/motion-web-scene.mjs)、[二维手势](../scripts/mio-tests/motion-pan.mjs)和 [Slider 跟手](../scripts/mio-tests/slider-follow.mjs) |
| `npm run motion:test:plan` | 111 条轨道、3 个联动场景共 6,103 个采样点，TypeScript 与 Swift 一致 |
| `npm run motion:test:ios -- booted`（也可指定模拟器 UDID） | 63 项 UIKit 回归通过。另在完整 UTS 宿主中核对示例页与独立工程 |
| `npm run motion:test:web` | [Chrome 实测](../scripts/mio-tests/motion-browser.mjs)通过，覆盖浏览器时间线、取消交接与指针输入 |
| `npm run mio:check`、`npm run motion:build`、`npm run mio:build` | Lite 和标准版分别输出 32 和 45 个 Motion 文件、346 和 431 个 UI 文件。UI 均含 52 个公开组件 |

HBuilderV 5.38，Lite 与标准版分别独立安装并通过 Web、微信、iOS、Android、鸿蒙共 10 组编译。主工程副本通过前四端编译。鸿蒙单独编译动效调试、显隐过渡、Slider、Switch 和 ImageCropper 五页通过。该轮完整工程编译受验证码插件影响。[鸿蒙真机验证](#鸿蒙真机验证)记录了之后的整包结果。

### 一次真机复测

本轮补测手机上的手感、系统交互和数字绘制开销。优先在同一台 iPhone 上对照 iOS App、移动 Web 和微信。划卡已达到验证边界，无需重复验收。

1. 重编含新版 `mio-native-motion` 的 iOS 基座。在「滑块 → 音量」和「开关 → 外观与交互」确认显示「Motion · iOS 手势」。快速折返、松手后立即重抓，再从把手竖滑。检查填充与把手同步、页面滚动和松手后的读数。切换渐变与轨道文字，确认两者显示「Motion · 通用手势」，再试双把手交叉和异步拒绝。
2. 在移动浏览器和微信上复用上述动作，拖动中切到后台再回来，检查能否重新拖动。微信另试普通 Switch 的轻点、反拖和竖滑。
3. iOS 原生接管的裁剪器连续镜像、切比例后立即导出。检查最终构图与预览一致且只导出一次。通用时钟的首轮体验已确认。
4. 打开「动效调试 → 扫光」，勾选「同步显示遮罩光条」。深色下检查普通笔画清晰、高光可辨。暂停后切换主题，确认光带位置不变。继续播放并慢放反向，检查两条光带同步、循环无跳色。离页再返回，确认只有一组动画。
5. 切到「融合」，先按[调试页排查](#调试页排查)核对路径。选「胶囊」，开启慢放，依次点「变为 456」「中点」「反向」「继续」，确认横条展开后回到 `123`。再对照「虚化换字」和「虚化融合」，两种效果都只虚化数字，背景保持清晰。
6. 选「连续打断」，在 `456` 尚未成形时点「变为 789」，检查画面连续且只收到最后一次完成通知。换到「手势融合」，分别在 40px 阈值两侧松手，检查回到 `123` 或到达 `456`。复位、离页再进入，确认旧手势和回调已失效。

记录设备、版本、执行路径和触发动作。数字融合分别测首次绘制、缓存命中与连续换文的上屏延迟、帧间隔 P95、内存和功耗，与[离屏原型计时](#离屏绘制测量)分开记录。滑块和开关按下节方法比较。

### 真机如何比较

进入组件对照阶段后，从[现有拖动用例](../scripts/mio-tests/slider.mjs)和[松手、重抓用例](../scripts/mio-tests/slider-motion.mjs)提取同一组输入，核对位置、对外事件和结束状态。先让滑块与色条同步，再增加刻度、文字、形变、双把手和插槽。简化场景只用于定位成本，交付时保留原效果。

1. **固定条件。** 同机同构建模式、刷新率与电源设置对照，优先发行包。记录设备、系统、基座、包版本和实际执行路径。首选 iOS 26+、现有骁龙 660 级 Android、鸿蒙真机。复用「音量」，先关读数、渐变和玻璃，再逐项恢复。每种设置重复同一动作，区分冷启动与预热后结果。
2. **比较 Motion 的执行路径。** 同一滑块以默认自动选择和 `motion-driver="script"` 对照。iOS 额外用 UISlider 和 UISwitch 作手感参照。分开记录起拖、匀速慢拖、快速折返和松手滑行。不能接入的路径记录原因与实际回退结果。
3. **跟手看延迟。** 用同步拍到指尖与屏幕的高速录像对齐起拖和折返点，扣除按下时的抓取偏移。记录触摸到可见位移的中位数和 P95、匀速段位置偏差、帧间隔 P95 与超时帧占比。只有输入到样式提交时间时单列，不能替代上屏延迟。
4. **播放看成本。** 使用相同曲线比较跑马灯、弹窗和三枚圆环并发。记录 UI 线程耗时、每帧样式与跨端调用次数、分配、掉帧和离屏后的活动回调。把原生回调与组件对外的必要数值事件分开。
5. **按数据选实现。** 先比效果、事件与中断行为，再比持续跟手、尾部延迟与资源占用。若差异落在同机多轮波动范围内，优先复用维护成本更低的路径。按平台、效果记录结论，不能用一台设备的平均 FPS 替全部场景作决定。

## 专项完成条件

- [x] 共享运动值、派生计算、条件触发和中断通过[通用用例](./mio-motion-scene.md#第一组用例)及可用执行层对照。快照标明来源，连续位置与业务档位分开，稳定跟手时不依赖业务逐帧回写。
- [x] [简化划卡](./mio-motion-swipe-deck.md#通过条件)验证二维联动和唯一松手分支，验证结束。
- [ ] 裁剪器、Slider 与 Switch 分别完成真机连续接管、单轴跟手对照并记录性能。
- [ ] 全部存量效果都能通过 Motion 表达，覆盖默认、可选和插槽模式。每个迁移场景都有迁移前基线、行为测试和实际执行路径。组件专属效果与微信私有容器均不增加公开动效标签。
- [ ] 在 `mio:test` 中为已迁移组件及其共享逻辑补检查，防止重新引入直接调用 `animate()`、脚本帧循环、自行播放的 CSS 或平台动画分支。区分普通计时、静态样式、系统控件与自绘动画，避免误删交互逻辑。
- [ ] 测试无插件、节点不可写、启动失败和中途接管。检查快速反向、取消、重入、离屏、卸载和旧回调，确认无跳变、重复提交、残留监听或后台空转。
- [ ] 保留[交互动效约定](../skills/mio-design/references/motion.md)、字号、行高、触区、明暗主题和已有公开接口。自绘效果与系统反馈各由一方负责。
- [ ] 运行 `npm run mio:test` 和 `npm run mio:check`，按[发布前验收](./mio-ui.md#发布前验收)实测 UI 完整包和 Motion 独立包。核对插件登记和通用回退，App 三端、Web 和微信分别记录编译、实测和未覆盖项。
- [ ] 留存同机对照数据、所选实现和取舍理由。逻辑测试、模拟器与真机分开记录，未测项保持待办。
