# Mio Motion 实施计划

2026-12-17 · [API 及安装](./mio-motion-api.md) · [当前专项](./todo.md#当前专项-mio-motion) · [动效清单](#现有动效可以怎样拆) · [调试页](#独立调试页) · [开发记录](#开发记录)

**组件只描述一次动效。Motion 负责让它在每个目标端完整运行，并在效果等价的方案中选实测开销最低的实现。** 先从现有动效提取共性，在独立页面逐项调试，再回到组件验证手感。重点关注自绘 Slider 与 iOS 系统滑块的持续跟手差距，以及低端 Android 上复杂动效的开销。

## 先做什么

| 顺序 | 交付物 | 何时可以进入下一步 |
| --- | --- | --- |
| 1 · 拆解存量 | 按驱动、输出、编排和中断整理[动效清单](#现有动效可以怎样拆) | 28 个直接实现动效的组件都有对应能力，能区分同一组件里的多种运动 |
| 2 · 建立对照 | 单独建[调试页](#独立调试页)，复用现有实现演示八组场景 | 每次只挂一组，能反复触发、改条件、复位。原组件和发布包保持原样 |
| 3 · iOS 打样 | 在独立调试页从透明度、缩放、反向与取消开始，随后验证编排、循环、跟手与松手、追值、收展和绘制 | 对照同一组输入，记录实际执行路径与回退原因。iOS 打样后已接入 Web 和微信，Android 与鸿蒙另行安排 |
| 4 · 组件对照与迁移 | 先做[真实组件试接](#真实组件试接建议)，再按[迁移顺序](#存量动效与迁移顺序)分批接入。每组先补行为测试，再替换，最后清理旧路径 | 核对效果、交互、事件和成本。遇到缺口先补 Motion 能力，原组件在验证通过前保持原样 |
| 5 · 发布回归 | 核对两版依赖和五端结果，补齐接入说明与示例 | 达到[专项完成条件](#专项完成条件)，回到[基础组件](./todo.md#第一阶段基础组件)的头像开发 |

## 动效组件的公开范围

**Mio UI 只保留 `mio-motion-transition` 作为公开的通用动效预设组件。** 它处理插槽挂载、进退场、中断和卸载。独立的 `mio-motion` 继续提供时间线、手势、插值和平台执行能力。

- 组件在自己的实现中编排专属动效。Slider 负责滑块与色条联动，Switch 负责越界形变，Tree 负责展开和嵌套高度通知。它们共用 Motion 的时钟、中断与回退机制。页面按原有组件 API 使用，无需另套拖动或布局组件。
- 微信小程序的模板事件由 Mio UI 私有组件适配，详见[插槽作用域验证](#2026-12-17--微信拖动容器与插槽作用域)。其他端沿用各自的节点与手势入口。
- 旧版 `mio-transition` 和 `mio-resize-transition` 暂时保留。前者待显隐调用方迁移并回归，后者待 Menu、Tree 等在各自内部接管收展并通过联测后再退役。

## 真实组件试接建议

**[正式 Modal](../components/mio-modal/mio-modal.uvue)、[Calendar](../components/mio-calendar/mio-calendar.uvue) 和 [ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 已接入 Motion。** 维护者确认入场闪帧已修复。iOS 继续做组件对照，Web 和微信已完成[执行层接入与调试](#web-和微信小程序验证)。Android 和鸿蒙专项暂缓。

**建议先用 ImageCropper 打样[连续动画接管](#连续动画接管)，再随 Slider 试接提取[微信私有拖动容器](#微信拖动接入安排)。** 裁剪器已能复现连点跳变。先用通用时钟验证从当前画面接续、同向续速、反向制动和旧回调失效。Slider 松手回弹时再次按下，也要从眼前的位置跟手，旧动画不能再改写滑块。微信模板接线可以独立开发，无需等 iOS 原生接管完成。验证码过渡迁移可并行收尾。

| 试接顺序 | 重点验证 |
| --- | --- |
| 1 · `mio-motion-transition` 与 [Modal](../components/mio-modal/mio-modal.uvue) | [对照页](../pages/component/motion-transition.uvue)已在 iOS 模拟器跑通。面板起播通知 `enter`，退场中重开保留插槽，过期的 `after-leave` 不再触发关闭。下一步在重编的真机基座上对照遮罩、玻璃、抽屉和快速折返 |
| 2 · [Slider](#slider-基线与真机对照) | 先在真实单把手滑块上对照滑块与色条，再带上读数、变形、惯性和受控回写。对比原版自绘、Motion 原生、强制兼容与系统滑块，记录折返和重抓时的指尖延迟 |

两处试接用于找出 API 的缺口。先在 Motion 内修正，再让其他平台复用同一套场景和测试。批量迁移前要核对各目标端表现、Lite 和标准版依赖。下面的迁移清单按现有源码目录统计，仍沿用旧组件名。

## 弹窗与显隐过渡

2026-12-17 · 在「组件 → 基础 → 显隐过渡」切换原版、Motion 和强制兼容。页面分开显示弹窗和插槽的实际执行路径，底部保留最近 8 条事件。首次运行或更新原生插件后需重编 iOS 基座。

- [显隐组件](../components/mio-motion-transition/mio-motion-transition.uvue)统一处理挂载、播放、中断和卸载。一次挂载沿用同一策略，中途修改 `name` 在下次挂载时生效。五个属性和两个事件见[试用说明](./mio-motion-api.md#显隐组件试用)。
- 全部预设共用一个 [`effects/`](../components/mio-motion-transition/effects/) 目录和一张[策略表](../components/mio-motion-transition/presets.ts)。每个动效一个 TS 文件，新增时在 `transitionStrategies` 登记一次。TypeScript 根据策略提供的方法推导可用名称。
- [弹窗](../components/mio-motion-transition/effects/modal.ts)、[淡入淡出](../components/mio-motion-transition/effects/fade.ts)和[底部滑入](../components/mio-motion-transition/effects/slide-bottom.ts)通过 [`append`](../components/mio-motion-transition/effects/strategy.ts) 添加轨道，供显隐组件和动效调试页使用。策略声明进退场时长、跳过入场时的显示状态和量测需求。遮罩时长取自同一份定义。
- [旋转](../components/mio-motion-transition/effects/rotate.ts)、[镜像](../components/mio-motion-transition/effects/mirror.ts)、[移动](../components/mio-motion-transition/effects/move.ts)和[复位](../components/mio-motion-transition/effects/reset.ts)提供时长和 `ease` 曲线。`playMotion(fx, name, render)` 通过 Motion 的数值轨道推进进度，返回本次播放的取消函数。裁剪框、图像位置和复位时的构图切换仍由[裁剪器](../components/mio-image-cropper/core/crop-motion.ts)计算。
- 受控弹窗与 `Modal.show()` 统一使用[正式 Modal](../components/mio-modal/mio-modal.uvue)。对照页选择「原版」时使用[旧版 Modal](../laboratory/motion/legacy-modal.uvue) 和[旧版宿主](../laboratory/motion/legacy-modal-host.uvue)，选择「Motion」或「强制兼容」时使用正式组件和[正式宿主](../components/mio-modal/modal-host.uvue)。两套宿主复用同一个 `Modal` 注册表，同页只挂载其中一套。
- 默认让一个非扁平化节点承载透明度和缩放。面板起播后立即开放交互并触发原版 Mask，面板优先走 iOS 图层。关闭时立即拦截操作并保留加载状态，缩放用 120ms，透明度用 280ms。只有最后一次退场能触发 `closed`。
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

[过渡回归](../scripts/mio-tests/motion-transition.mjs)含 20 项，覆盖挂载期间保持策略、卸载后切换预设、四条曲线逐毫秒对照、并发与取消。[弹窗回归](../scripts/mio-tests/modal.mjs)含 11 项，覆盖原版事件和两套静态队列。正式版联测把宿主、弹窗和过渡组件挂载在同一棵 Vue 树上，验证确认加载、遮罩取消、退场末帧及下一条请求出队。另在临时副本里给裁剪器接入新策略，用模拟时钟对照 12 组操作，9,505 次预览和选区状态一致。

真机仍需核对玻璃的动态效果、键盘和返回手势、导航栏与 tabBar 叠层、两种遮罩路径的成本。

## 日历与日期时间面板

[Calendar](../components/mio-calendar/mio-calendar.uvue) 的年月层、自定义面板都使用 `fade`，淡入 200ms、淡出 180ms。日期网格保持挂载，继续用原样式控制透明度和点击区域，避免切换时改变组件高度。只有自定义面板最终退场才触发 `panelClosed`。[日期时间选择器](../components/mio-datetime-picker/mio-datetime-picker.uvue) 据此释放时间滚轮草稿。

日期主网格和年月层的年份列表都用 [mio-swiper](../components/mio-swiper/mio-swiper.uvue) 翻页。内置 `swiper` 负责手势与滑动，默认时长 260ms。主网格按插槽的 `position` 缓存行数据，按 `index` 校验点击，避免翻页后选中旧页日期。

- [模板联测](../scripts/mio-tests/calendar.mjs)验证两处过渡的起止状态和退场中断。时间滚轮在退场第 179ms 仍挂载，此时重开可继续编辑，最终只提交一次。
- iOS 模拟器分别安装 Lite 和标准版。自定义面板在请求关闭 85ms 后重开，选中日期保留，最终关闭只收到一次 `panelClosed`。标准版另用 XCUITest 点开并收起年月层、时间滚轮，核对截图确认日期网格恢复，日期和时间保持不变。临时宿主需链接 `DCloudUniExtComponent` 以支持内置轮播。
- 在 iOS 模拟器用标准版测试连续翻月、反向翻回、点选日期和年份列表翻页，确认 `#day`、`#month`、`#year` 内容跟随页号更新。关闭手势后，左右滑动不翻页，标题栏箭头仍可翻页。

## 图片裁剪

[ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 用 `slide-bottom` 控制全屏编辑器，用 `fade` 控制复原按钮。关闭入场动画时仍可直接操作，退场完成后再通知取消或交付导出结果。换图时取消旧动作并丢弃迟到的结果。

[四个裁剪动作](../components/mio-image-cropper/core/crop-motion.ts)通过 `playMotion` 使用同一套预设。照片、裁剪框和选区需要同步计算几何数据，裁剪器为此单独创建 `driver: 'script'` 的 Motion 实例。拖动和双指缩放沿用原有手势逻辑。

- 旋转和镜像先让背景淡出 150ms，再分别播放 300ms 和 260ms。镜像后旋转仍沿屏幕顺时针。
- 切换比例和松手归中共用 380ms 的 `move`。连续切比例从当前预览接续。松手后等待 200ms，重新触摸会取消等待。
- 复原用 220ms 的 `reset`，在透明度最低时切回初始构图。所有动作先提交目标构图，动画期间点击「完成」直接按目标导出。

[裁剪联测](../scripts/mio-tests/image-cropper.mjs)覆盖动作中断、连续切比例、松手归中、按钮显隐、旋转中导出、导出或退场时换图。

- iOS 模拟器分别安装标准版和 Lite。标准版用内置样图验证旋转、镜像、复原和 4∶3 裁剪，导出 300 × 225 图片并核对方向。头像模式跳过入场，取消后可再次打开。Lite 另验证拖角归中、切换比例和镜像导出。
- 导出尺寸另有既存偏差。iPhone 17 模拟器的像素倍率为 3，头像设置 `outputSize=512`，原版和迁移版均返回 513 × 513。原版重新读取文件也为 513 × 513。临时改用小数布局尺寸后，画布报告 510 × 510，重新读图为 511 × 511。本次保留原有[画布换算](../components/mio-image-cropper/core/crop-session.ts)，未采用试验改动。

连续点按旋转或翻转仍会跳过部分预览，复现步骤和改进方案见[连续动画接管](#连续动画接管)。正式调用方中仅[验证码](../components/captcha/index.uvue)仍使用 `mio-transition`。原组件保留用于对照。

## 开发记录

### 2026-12-17 · 开始实现独立 API

- 范围为独立 Motion API、iOS 原生插件和调试页。首轮只开发 iOS 专属执行层。随后按维护者确认的顺序继续 Web 和微信，保留 Android 和鸿蒙待办。
- Motion 只处理调用者交给它的目标。自然高度量测、嵌套通知和后续节点联动留在使用它们的组件内部，见[公开范围](#动效组件的公开范围)。
- B 展开时 C 必须连续下移，不能先空出整段空间。优先验证低开销属性动画。高度变化需要真实排版时单独记录开销，不能把图层缩放当成布局高度。
- Motion 可独立安装。UI 的 Lite 和标准版各自带上同版的 `mio-motion`。构建时把引擎的导入统一指向 `@/uni_modules/mio-motion/index`，不在 `mio-ui/shared/` 复制引擎。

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

- 把 iOS 的[关键帧整理](../shared/mio/motion/keyframes.ts)独立出来，保留单轮时长、重复、往返、反播和跳转相位。只有 [iOS 桥接](../shared/mio/motion/bridge.ts)需要将整组序列化。Lite 与标准版都包含 Web 和微信文件。
- [Web 播放](../shared/mio/motion/web.ts)通过 [Element.animate](https://developer.mozilla.org/zh-CN/docs/Web/API/Element/animate) 提交。每个元素的透明度和变换可用不同曲线，全部轨道采用同一个文档时间起点。全部完成后释放填充并在同一轮写入终态。部分提交失败先取消所有已启动的动画。浏览器中途取消时从已过时间接续。
- [Web 拖动](../shared/mio/motion/pointer.ts)捕获主指针。横向区保留纵滚，纵向区保留横滚。失去捕获或窗口失焦按取消处理，注销时释放捕获、事件和临时的 `touch-action`。跟手仍在指针回调里计算位置，松手需要惯性或回弹时才订阅时钟。
- 微信的 [UniElement](https://doc.dcloud.net.cn/uni-app-x/api/dom/unielement.html) 无法像 Web 那样动态注册触摸监听。当前 5.38 编译产物里 `UniAnimation.pause()` 和 `currentTime` 会抛错，取消分支会把末帧写回，生成的 WXS 也没有完成通知。后续升级编译器时重新检查这三处。
- [微信播放](../shared/mio/motion/weixin.ts)用 `UniElement.style` 将过渡送到节点所在组件。首尾同批写入可能合并，首帧后约 16ms 再发终态，通过负延时抵扣等待时间。Motion 按时间线处理轮次、收尾与打断。同一节点的不同播放分别登记透明度和变换，撤销一项保留另一项。
- [微信拖动](../shared/mio/motion/motion-drag.wxs)通过模板接收配置，视图层锁定方向、联动节点、处理惯性与越界回弹。换档按需通知，改值和销毁使排队中的旧请求失效。缺少任一目标或指定兼容时，WXS 转发触点到[共享手势](../shared/mio/motion/touch.ts)。接线只放在提供交互的组件内部，详见[微信拖动接入](./mio-motion-api.md#微信拖动接入)。
- 微信触点位置和业务档位分开传。回归用例与微信开发者工具中，滑块到 42px 时，10px 步长的回调通知 40px。新动画从 42px 接手，最后到达 100px。外部把值改回上一档时，逻辑层可能认为样式相同而跳过写入，WXS 收到新配置后也会重置画面，已验证能回到原来的 20px。
- 复现自动化时，若微信开发者工具直接执行 `cli auto` 报 `APPID_ERROR`，用工程已配置的 AppID 先 `cli open --project <临时工程>`，再对同一路径执行 `cli auto`。本次按此顺序连通。自动化库的 `reLaunch` 会额外等待 3 秒，观察首帧改用 `callWxMethod('reLaunch', ...)` 后尽早取样。

### 2026-12-17 · 微信拖动容器与插槽作用域

用 Lite 独立包、uni-app x 5.38 和微信开发者工具做了临时对照。当前 [WXS](../shared/mio/motion/motion-drag.wxs) 在触下时才会按 ID 查找联动节点。检查 `drag.path` 要等到 `onStart`，仅看绑定结果或画面位移会漏掉回退。

| 触摸区与目标的归属 | 拖动开始后的结果 |
| --- | --- |
| 公共组件自己声明触摸区、把手和色条 | `weixin`。把手和色条同步移动 |
| 公共组件只声明触摸区，父组件通过默认插槽传入目标，或目标位于插槽中的子组件内 | 两种结构都回退到 `script`。仍能联动，但移动中需要逻辑层参与 |
| 公共组件自己声明触摸区和两个负责位移的 `view`，通过具名插槽填充把手和色条的外观 | `weixin`。直接拖动插槽中的圆钮 42px，两层都移动 42px。第二实例独立移动 24px，第一实例反向移动 12px，互不影响 |

已确定只在微信小程序端使用私有拖动容器。容器在自身模板声明触摸事件和运动节点，集中处理配置同步与回调。组件通过插槽提供外观，自行决定行程、联动关系和档位。私有容器放在 `shared/mio/`，由库内组件按需导入，不注册为 easycom 公共标签。复杂布局也可在组件内部直接接入[同一份 WXS](./mio-motion-api.md#微信拖动接入)。目前只验证了结构，正式 Slider、Switch 的接入、嵌套滚动与真机手感仍待验证。

## 现有动效可以怎样拆

先问四个问题。**谁推进进度，进度改变什么，多个目标如何配合，中途换目标怎么办？** 例如一次 Slider 拖动，手指推动连续位置，把手和色条同步移动，读数按档变化。松手后速度接管位置，靠近边界还会压缩回弹。再次按下需要取得当前画面和速度。把这几段分开，才能单测跟手延迟，也能复用同一套能力做开关和分段器。

| 调试场景 | 驱动与输出 | 可以复用的现有行为 | 最容易漏掉的情况 |
| --- | --- | --- | --- |
| 过渡 | 开闭状态和时间 → 透明度、位移、缩放、角度 | [Transition](../components/mio-transition/presets.ts) 的淡入、弹窗缩放、底部滑入，Mask、Tooltip、Menu、Input、Calendar、Steps、PopoverTrigger、WheelPickerView 的显隐或变换，ImageCropper 旋转、镜像与复位 | 退场未完就重开，延迟卸载失效，旧完成事件不能移除新内容 |
| 编排 | 同一时钟 → 多段关键帧、多节点并行或交错、粒子 | Mask 与弹窗并行，[Rate](../components/mio-rate/core/interaction.ts) 加分间隔 70ms、减分 44ms，Reaction 共用[图标轨迹](../shared/mio/icon-motion/trajectory.ts)和[粒子](../shared/mio/icon-motion/particles.ts)，Ripple 按压扩散与淡出 | 第一段还在播时重新触发，未起跳的旧目标和已飞出的粒子都要可取消 |
| 循环 | 时间、路程和速度 → 周期性位置或绘制进度 | [Text](../components/mio-text/mio-text.uvue) 超宽才滚动，Progress 的准备、脉冲与收尾，ProgressCircle 不定进度 | 内容或宽度变化后重算路程，接缝无停顿，隐藏、离屏、卸载停止消耗 |
| 跟手 | 触摸位置、抓取偏移和量测范围 → 多目标同步映射 | [Slider](../components/mio-slider/core/interaction.ts)、Switch、Segmented、Sheet、SwipeAction、Tabs、Popover 滑选，Rate 滑过预览，ImageCropper 平移缩放 | 同档内仍要连续，垂直滚动让位，取消不误提交，联动节点不能各自启动缓动 |
| 弹性 | 起点、速度、阻力与边界 → 惯性、吸附、越界形变、回弹 | [Switch](../components/mio-switch/core/switch-motion.ts) 撞边与回位，[Slider](../components/mio-slider/core/motion.ts) 松手滑行，[Stepper](../components/mio-stepper/core/motion.ts) 按压挤压，Segmented、Sheet、SwipeAction、Popover 等的回位，WheelPicker 微信禁用项回位 | 区分按时间回位与按速度接续。中途重抓不跳，异步拒绝能退回，末帧精确落位 |
| 追值 | 连续输入的新目标 → 插值值、文本、滚动数字列、填充比例 | [Progress 与 ProgressCircle](../shared/mio/progress/value.ts) 共享数值追赶，CountTo 计数与滚字，Slider 与 Progress 共用[读数换边](../shared/mio/track/readout-motion.ts) | 区分实际值和显示值。未结束又改值时从当前画面接续，跨位、反向和旧结束回调分别验证 |
| 收展 | 内容量测或已知尺寸 → 高度、宽度、裁切和邻项位置 | [ResizeTransition](../components/mio-resize-transition/mio-resize-transition.uvue) 自然高度，Tree 级联展开，Stepper 收展，SwipeAction 移除 | 量测和写入分开。内层已逐帧报告高度时外层直接跟随，避免两次补间 |
| 绘制 | 时间或进度 → 图形、遮罩、字形和离散内容 | [ProgressCircle](../components/mio-progress-circle/core/draw.ts) 圆弧、扇形、镂空与退场，Ripple 涟漪，轨内[逐字挤压](../shared/mio/track/readout.ts) | 多实例共存，画布晚就绪，原生绘制不可用，重试不能带回旧画面 |

这些场景允许交叉。底层先抽出**时间、手势、物理运动和外部目标**四种驱动，再组合**样式、布局、数值文本和绘制**四类输出。编排、循环、打断和清理是通用规则。组件继续决定值域、业务状态和事件。

统计组件总数时按直接实现动效的目录去重。Modal 复用 Mask 和 MotionTransition，CountDown 复用数字动效，Button 等控件复用按压反馈和涟漪。这些组合另做回归。框架 Loading、Swiper 和系统滑块自身的运动交给控件，Mio 只处理关联效果，例如 [Tabs 指示器](../components/mio-tabs/core/tabs-marker.ts)跟随翻页进度。倒计时的剩余秒数、请求计时、长按识别无需改造成动画。

## 独立调试页

从「组件 → 基础 → 动效调试」打开 [Mio Motion](../pages/component/motion.uvue)，也可以在组件菜单搜索 `motion`。页面属于开发示例，独立于组件源码和发布清单。一次只挂载[原版](../pages/component/motion/reference.uvue)或 [Motion 示例](../pages/component/motion/stage.uvue)。默认 Motion 自动选路径，「强制兼容」让同一份调用使用通用时钟和手势算法。卡片右上角显示实际路径，回退时附原因。

[场景输入](../pages/component/motion/scenes.ts)的 `sampleFor` 把场景、选项和操作次数转换成一份 `sample`。同一轮内，连续点击只改变目标，保留在途运动。切换场景、改变选项、复位或离页都会卸载当前实例。复位保留所选条件。页面用 `run` 区分轮次，过滤过期的 `signal`，只保留最近五条操作与组件通知。不会在拖动的每一步更新日志。

1. 先选一组场景，固定条件重复操作。过渡中快速反向，编排中再次触发，跟手时缓慢折返并在松手后重抓。切换条件或复位后按相同顺序重试。
2. 第一次只绑定普通 `view` 的透明度，沿用[淡入 200ms、淡出 180ms](../styles/mio/motion.scss)。换成[弹窗预设](../components/mio-transition/effects/modal.scss)叠加缩放，入场 320ms、退场 280ms。勾选「慢放 4 倍」后试暂停、反向、继续、取消和结束。取消停在当前帧，复位重新创建实例。
3. 依次切到原版和强制兼容，重放相同操作。「原版」使用现有实现。Motion 和强制兼容采用简化示例，只验证动效机制。例如开关示例用圆钮验证越界、松手和重抓。迁移正式 Switch 时还要对照[把手拉伸、触壁压缩和形变恢复](../components/mio-switch/core/switch-motion.ts)。Slider 的双把手、变形和逐字挤压，完整树布局与圆环镂空退场仍待专门对照。
4. 最后回到真实组件，恢复嵌套、插槽、手势冲突和受控值回写。用下方[真机对照方法](#slider-基线与真机对照)测开销，分组安排迁移。原有七批组件完善的估算单列。

### 验证记录

2026-12-17，iOS 打样。用 Xcode 及本地 DCloud 运行库建立临时模拟器宿主，独立挂载调试页并用 XCUITest 操作。检查阶段、路径与事件，手势由系统合成。未接入真实手指或低端 Android 设备。

| 范围 | 已核对内容 |
| --- | --- |
| 过渡、编排、循环 | iOS 图层执行淡出再入场、缩放暂停后反向、四星接力与粒子取消、跑马灯。主图标复用现有轨迹，粒子按原发射参数简化成四个姿态 |
| 跟手、弹性 | iOS 手势联动把手与色条，开关越界后回弹。强制兼容可拖动并换档。这里只验证增量拖动，不包含原版的轻点选值、玻璃或双把手 |
| 追值、收展、绘制 | 通用时钟执行计数、滚字和进度联动。进度条用横向缩放，尺寸变化无需重启计数。圆环、扇形复用已有画布绘制器 |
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
| 鸿蒙 | 单独保留调试页及其依赖时编译通过。整包编译在验证码依赖 [lihua-pow](../uni_modules/lihua-pow/utssdk/) 处中断，该插件缺少鸿蒙实现。未做真机验证 |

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

示例只演示位置联动。绑定时把行程和映射交给执行端。触摸期间，同一份位置采样同时驱动把手和色条，连续位置与按步长取整的值分开。拖动不重复启动缓动，不等父级回写。松手从当前位置和速度接续惯性、吸附或回弹。重抓时停止旧运动，保留手指与把手的偏移。一个手势只有一方处理命中、滚动让位与取消。

### 复杂效果怎样接入

下表为迁移目标。组件可用 `motion.effect(initial, render)` 把数值进度映射到自己的输出，滚字和圆环的用例见[调试页](../pages/component/motion/outputs.ts)。

| 需求 | Motion 应提供的能力 | 组件保留的职责 |
| --- | --- | --- |
| 位移、缩放、旋转、透明度、颜色、裁切 | `set`、`to`、`fromTo`、关键帧和时间线，支持多节点同起同停 | 提供目标节点、静态样式和选中、开闭等状态 |
| 跟手、联动、回弹、碰撞 | `bindDrag`、区间映射、弹簧、阻尼、惯性和速度接续。尺寸变化时更新行程 | 定义有效值域、步长、禁用规则、公开事件和插槽 |
| 连续进度、动态高度、计数与滚字 | 数值插值、尺寸补间和运行中改目标 | 量测自然高度、同步嵌套容器、更新数字列位置与可见内容。相同文案不重复提交 |
| 逐字挤压、粒子、自绘圆环 | 关键帧、时间线与 `motion.effect(initial, render)` 的数值进度 | 计算字形、粒子轨迹和圆弧几何，调用对应绘制器，处理触发条件和中断后的显示状态 |

**新效果先在需要它的组件内实现。** 轨迹已知时可预计算关键帧，跟手或自绘时由 Motion 提供位置或进度。只有底层缺少通用能力时才扩充引擎。专用原生实现通过同一组行为用例后再启用。

例如 Slider 读数接近端点时逐字挤压、虚化并从对侧出现。Slider 和 Progress 可在库内复用[字形计算](../shared/mio/track/readout.ts)与[换边规则](../shared/mio/track/readout-motion.ts)，各自决定何时显示读数、怎样跟随位置。

组件不接收用来手写动画的逐帧 `onUpdate`，也不自行拼接 CSS 过渡、关键帧、动画定时器、`requestAnimationFrame` 或平台插件。静态 CSS、用户输入处理、业务倒计时和正常的数据绑定仍由原有代码负责。系统控件自带的跟手和反馈由系统处理，Motion 只协调 Mio 额外提供的动效，避免叠加反馈。

### 中断与回退

1. **一处写入。** 同一时刻同一节点的同一属性只由一个执行端写。位移、旋转和缩放需要组合时，由 Motion 合成一次变换。组件为布局与运动分层，避免模板回写覆盖在途位置。
2. **先看完整能力。** 播放前检查节点、属性、曲线、中断和同步要求。紧密联动的一组效果共享时钟。只支持其中一项时，整组选择能保留行为的实现。禁止静默删除某个效果或让组件为某个平台补动画。
3. **能打断也能收尾。** `cancel()` 停在当前画面，不触发完成。`finish()` 立即落到终态，只完成一次。改目标从当前画面接续，物理运动按规则继承速度。需要暂停、恢复、反向的计划在启动前验证这些能力。
4. **失败可接续。** 节点为空、旧基座、插件拒绝或中途失效时，先撤销旧写入权。用当前显示值或同一时钟的轨迹快照接续。无法可靠接管的路径不用于该效果。开发时可查选中的实现、回退原因与发生阶段。
5. **事件独立。** 组件保留公开事件、受控值和取消语义。执行端只回传必要的状态、值变化和结束原因。重开、换节点或销毁后，旧任务的迟到回调无效。隐藏与离屏按组件约定暂停或同步终态，卸载释放监听、帧回调和节点引用。

### 连续动画接管

**2026-12-17 · 待打样，尚未实现。** 目标是让页面沿用原有调用方式。组件每次提交新的目标，Motion 根据当前画面和运动方向决定如何衔接。业务调用方无需判断播放状态、排队或分平台处理。

**先复现 ImageCropper 的连点问题。** 原版和迁移版都能用模拟时钟复现。[裁剪器](../components/mio-image-cropper/core/crop-motion.ts)立即提交目标构图，连续切比例会沿用当前预览，旋转和镜像则会取消上一次播放，从上一次的目标构图重新等待 150ms。间隔 100ms 连点时，第一次动画还没起播就被取消。旋转到 45° 再点一次，预览会跳到 90°，然后才向 180° 运动。两次输入都已生效。

| 输入 | 期望表现 |
| --- | --- |
| 同向连续旋转 | 每次在目标角度上再加 90°，从当前角度和角速度接续。连续四次保留一整圈，限制最高速度，避免松手后仍排队播放 |
| 中途反向或再次镜像 | 立即开始制动，速度自然经过零点后反向。低速时缩短制动，高速时限制继续前冲的距离。40～80ms 只作为首轮试验范围，计入整体时长 |
| 先旋转再镜像 | 试验在旋转收尾时逐渐加入镜像，从当前画面过渡到按点击顺序算出的最终构图。连续操作期间背景只淡出一次，最后一个动作结束再恢复 |
| 中途复原、完成或换图 | 复原从当前画面接续。完成按已提交的最终构图导出一次。换图、取消和卸载清理旧任务，迟到回调不得覆盖新图 |

**职责与难点。** [Motion 共享层](../shared/mio/motion/)负责跟踪同一目标各属性的当前值、速度、目标值和采样时间。独立属性可并行，涉及同一个变换时仍由一个执行端合成写入。[预设](../components/mio-motion-transition/presets.ts)表达相对增量或绝对目标，裁剪器保留变换中心、操作顺序和最终构图。引擎无法仅凭相同的数值区分“再转 90°”和“转到 90°”。

当前[写入权冲突](../shared/mio/motion/ownership.ts)会取消旧任务整组，`playMotion` 每次新建进度对象、只返回取消函数并跳过零进度。先验证如何识别同一段运动、反向回到零点并正确收尾。保留既有取消和整组回退约定，公开接口等打样后再定。

| 阶段 | 工作与验收 |
| --- | --- |
| 1 · 通用时钟 | 先在[裁剪联测](../scripts/mio-tests/image-cropper.mjs)补上等待期连点、半程同向追加和半程反向。记录接管前后的值、速度和剩余时间，检查位置不跳、同向不重新起速、反向无额外停顿 |
| 2 · iOS 上验证混合 | 用通用执行层对照旋转后镜像、镜像后旋转和快速交替。核对照片、选区、裁剪框同步，最终结果与按顺序逐次完成相同。回归 Modal 和 Calendar 的中途重开 |
| 3 · iOS 原生接管 | 在可由 Core Animation 执行的轨道上核对实际呈现值与速度估算，比较交接帧、输入延迟和结束回调。无法保证整组一致时沿用通用时钟。其他平台专项暂缓 |

## 各端实现

共享层负责把时间线、物理参数、节点绑定和事件约定整理成可提交的计划。标准版的 [UTS 接口](../uni_modules/mio-native-motion/utssdk/interface.uts)已接入 iOS，Web 和微信使用各自的执行层。Android、鸿蒙和 iOS Lite 暂用通用路径。链式方法留在共享层，避免每一段都往返调用插件。遵循 [UTS 插件约定](https://doc.dcloud.net.cn/uni-app-x/plugin/uts-plugin.html)。

| 平台 | 首轮验证 | 已知边界 |
| --- | --- | --- |
| iOS | 从 `getIOSView()` 取得 UIView。预设轨迹试用 Core Animation，跟手阶段直接更新视图，重抓读取当前显示位置 | 目标值和在途显示值可能不同。验证[图层显示状态](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/CoreAnimation_guide/CoreAnimationBasics/CoreAnimationBasics.html)、手势命中、玻璃和插槽同步 |
| Android | 从 `getAndroidView()` 取得 View。比较原生手势与属性更新、框架动画和原生绘制 | 普通 [ValueAnimator](https://developer.android.com/reference/android/animation/ValueAnimator) 更新视图仍要占用 UI 线程。[独立播放的矢量动画](https://developer.android.com/reference/android/graphics/drawable/AnimatedVectorDrawable)只用于合适的内容 |
| 鸿蒙 | 先在真实 `view` 验证 `getHarmonyFrameNode()`、`isModifiable()`、位移与取消。再试 ArkUI [关键帧动画](https://developer.huawei.com/consumer/cn/doc/harmonyOS-references/ts-keyframeanimateto/) | [UniElement](https://doc.dcloud.net.cn/uni-app-x/api/dom/unielement.html) 的节点入口要求 Vapor 5.36+。[FrameNode.createAnimation](https://developer.huawei.com/consumer/cn/doc/harmonyOS-references/js-apis-arkui-framenode/) 要求 API 20+ 且节点可修改。只读或不支持时走兼容实现，必要时验证 [native-view](https://doc.dcloud.net.cn/uni-app-x/component/native-view) |
| Web 两版 | Web Animations 播放合成属性，Pointer Events 接收鼠标、触摸和笔 | 时间线包含高度、颜色、数值效果或无法安全插值的变换时整组回退。浏览器不支持指针捕获时保留触摸路径 |
| 微信小程序两版 | 单段变换和透明度用视图层过渡，拖动用 WXS | 多段轨迹、往返循环、非线性中途接续等走通用时钟。微信侧需静态绑定手势，见[接入示例](./mio-motion-api.md#微信拖动接入) |

独立渲染可用时优先验证。某条路径若要逐帧跨语言回调才能同步关联元素，就把这部分成本一并计入对照。框架已有能力能稳定保留效果且实测成本更低时，Motion 直接复用。已有 [iOS 系统滑块](../uni_modules/mio-native-slider/utssdk/app-ios/MioSlider.swift)、[Android 圆环绘制](../uni_modules/mio-native-progress-circle/utssdk/app-android/ProgressCircle.kt)和[涟漪](../uni_modules/mio-native-ripple/utssdk/app-android/RippleMotion.kt)按职责接入，避免重复开发。

## 存量动效与迁移顺序

迁移前按 56 个组件源码目录核对，包含 5 个尚未发布的菜单与预览组件。Android 分支中，18 个组件自身有脚本逐帧路径，12 个有 CSS 动画路径，含 Lite 与回退实现。ImageCropper、SwipeAction、Tree 两类都有，合计 27 个。另列微信 WheelPicker 的回位动画。下表按主要验收场景各列一次，调用子组件的页面与组合组件另做联动回归。

| 批次 | 组件 | 迁移前后必须一致的行为 |
| --- | --- | --- |
| 1 | Slider | 同档连续跟手、点选中途接管、惯性和吸附、读数换边、交叉不换手、受控值回写、取消和最终提交。详见[滑块真机清单](./todo.md#slider-真机回归) |
| 2 | Mask、Transition、Text、Tooltip、Steps、Calendar、Input | 弹窗与多层遮罩同起同停，快速重开不闪回。跑马灯无缝循环，隐藏停播。输入、日期与步骤切换不丢焦点和状态 |
| 3 | Switch、Segmented、Sheet、SwipeAction、Tabs、Popover、PopoverTrigger、Menu | 吸附、拉伸与压缩、折返、异步拒绝、滚动交接、长按预览与滑选、侧滑确认和移除。联测 Swiper、SheetStack 和两种菜单入口 |
| 4 | Progress、CountTo、Stepper、Tree、ResizeTransition | 连续上报保留速度，进度读数与填充各守语义。逐位滚字中途改值，计步器收展，树和容器高度同步。联测 CountDown |
| 5 | Rate、Reaction、ImageCropper、ProgressCircle、Ripple、WheelPickerView、WheelPicker | 半星接力、粒子轨迹、裁剪旋转与镜像、圆环镂空与退场、按压取消、滚轮禁用项回位。检查多实例、后台恢复与失败重试 |

每批先列出现有效果、触发条件、事件和参考画面。复用[全库分组](./todo.md#分组清单)覆盖其余组合与系统控件。按真实依赖补充清单，组件发布范围仍由[发布清单](../scripts/mio-components.json)决定。

## Slider 基线与真机对照

### 已核对的逻辑

当前自绘 [Slider](../components/mio-slider/mio-slider.uvue) 在 [touchmove](../components/mio-slider/core/interaction.ts) 中根据起点和手指位移更新[连续位置](../components/mio-slider/core/motion.ts)，再由 Vue 绑定滑块和色条的 `transform`。同一档内仍能移动，数值变化才通知父级。轨道按下时重新量测，稳定拖动不需要逐次量测。

2026-12-17 使用[无界面测试宿主](../scripts/mio-tests/runtime.mjs)在内存中分别展开 APP-IOS、APP-ANDROID、APP-HARMONY 条件分支，模拟[音量示例](../pages/component/slider.uvue)及父级回写。有效行程 300px，初值 60，步长 1。按下 x=180，等待按压展开，向左移动 6px 越过起拖阈值。随后每次移动 0.5px，向左 60 次再向右 60 次。每次读取样式和读数，三个分支结果相同。

| 统计项 | 打开轨内读数 | 关闭轨内读数 |
| --- | ---: | ---: |
| 滑块与色条位置变化 | 各 120 次 | 各 120 次 |
| `update:modelValue` | 20 次 | 20 次 |
| 读数数组引用变化 | 120 次 | 0 次 |
| 读数实际内容变化 | 20 次 | 0 次 |
| 拖动段重新量测 | 0 次 | 0 次 |

先试复用内容未变的读数，核对换边时的字形和阴影。上表只反映逻辑层对象与值变化。真实触摸采样率、原生写入次数、提交耗时、屏幕上显示的帧和用户感到的延迟都需要另测。

### 微信拖动接入安排

建议在迁移 Slider 单把手时，按[已验证的插槽结构](#2026-12-17--微信拖动容器与插槽作用域)提取私有容器，用真实的滑块与色条联动确定内部接口，再让 Switch 复用。其他端直接调用 `motion.bindDrag()`，页面用法和节点层级保持不变。

| 工作 | 预计难度 | 验收重点 |
| --- | --- | --- |
| 提取微信私有容器并接入[调试页](../pages/component/motion/stage.uvue) | 低，估计半天以内 | 在 `onStart` 确认 `drag.path` 为 `weixin`，检查多实例互不干扰和强制回退 |
| Slider 单把手与色条 | 中 | 同一档内两者连续同步，换档才更新数值，松手后重抓不跳位 |
| Slider 双把手、形变和读数 | 较高 | 核对把手选择、读数换边、惯性和受控回写 |
| Switch 单把手拖动 | 较低 | 核对拖动、点按切换和松手吸附，越界形变由 Switch 处理 |
| 嵌套滚动与手势冲突 | 较高 | 真机检查纵向滚动让位、横向拖动和系统取消 |

半天仅估算容器封装和调试页接线。连续动画接管、正式组件迁移和真机调优单独评估。

### 真机如何比较

进入组件对照阶段后，从[现有拖动用例](../scripts/mio-tests/slider.mjs)和[松手、重抓用例](../scripts/mio-tests/slider-motion.mjs)提取同一组输入，核对位置、对外事件和结束状态。先让滑块与色条同步，再增加刻度、文字、形变、双把手和插槽。简化场景只用于定位成本，交付时保留原效果。

1. **固定条件。** 同机同构建模式、刷新率与电源设置对照，优先发行包。记录设备、系统、基座、包版本和实际执行路径。首选 iOS 26+、现有骁龙 660 级 Android、鸿蒙真机。复用「音量」，先关读数、渐变和玻璃，再逐项恢复。每种设置重复同一动作，区分冷启动与预热后结果。
2. **比较三条路径。** A 为当前自绘，B 为 Motion 在触摸事件内通过 Element API 更新同一组元素，C 为原生手势驱动同一外观。iOS 额外用「优先原生」的 UISlider 作手感参照。分开记录起拖、匀速慢拖、快速折返和松手滑行。不能接入的路径记录原因与实际回退结果。
3. **跟手看延迟。** 用同步拍到指尖与屏幕的高速录像对齐起拖和折返点，扣除按下时的抓取偏移。记录触摸到可见位移的中位数和 P95、匀速段位置偏差、帧间隔 P95 与超时帧占比。只有输入到样式提交时间时单列，不能替代上屏延迟。
4. **播放看成本。** 使用相同曲线比较跑马灯、弹窗和三枚圆环并发。记录 UI 线程耗时、每帧样式与跨端调用次数、分配、掉帧和离屏后的活动回调。把原生回调与组件对外的必要数值事件分开。
5. **按数据选实现。** 先比效果、事件与中断行为，再比持续跟手、尾部延迟与资源占用。若差异落在同机多轮波动范围内，优先复用维护成本更低的路径。按平台、效果记录结论，不能用一台设备的平均 FPS 替全部场景作决定。

## 专项完成条件

- [ ] 全部存量效果都能通过 Motion 表达，覆盖默认、可选和插槽模式。每个迁移场景都有原版对照、行为测试和实际执行路径。组件专属效果与微信私有容器均不增加公开动效标签。
- [ ] 在 `mio:test` 中为已迁移组件及其共享逻辑补检查，防止重新引入直接调用 `animate()`、脚本帧循环、自行播放的 CSS 或平台动画分支。区分普通计时、静态样式、系统控件与自绘动画，避免误删交互逻辑。
- [ ] 测试无插件、节点不可写、启动失败和中途接管。检查快速反向、取消、重入、离屏、卸载和旧回调，确认无跳变、重复提交、残留监听或后台空转。
- [ ] 保留[交互动效约定](../skills/mio-design/references/motion.md)、字号、行高、触区、明暗主题和已有公开接口。自绘效果与系统反馈各由一方负责。
- [ ] 运行 `npm run mio:test` 和 `npm run mio:check`，按[发布前验收](./mio-ui.md#发布前验收)实测两版独立接入。核对 Lite 无自研原生依赖，标准版登记插件，App 三端、Web 和微信分别记录编译、实测和未覆盖项。
- [ ] 留存同机对照数据、所选实现和取舍理由。逻辑测试、模拟器与真机分开记录，未测项保持待办。
