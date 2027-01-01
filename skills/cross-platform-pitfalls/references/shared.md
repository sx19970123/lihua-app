# 多端对照

## 控制变量

- 在同一数据、尺寸、主题和交互阶段对比。用 `uni.getWindowInfo()` 记录视口、屏幕与像素比，区分逻辑尺寸和截图像素。
- 先量纯 `view`，逐项去掉最小高度、内边距、拉伸，再单独量文字和图标。可对照显式 `box-sizing` 和 `align-items: flex-start`。比较实测值与目标值，样式面板里有声明并不保证生效。
- 跨端组件常规量测用 `getBoundingClientRectAsync()`。诊断时把同一轮数据放在一起，避免持续同步量测或每帧打印干扰结果。见 [Android ④⑤](android.md) 和[微信 ③](weixin.md)。
- 动效复现同时保留起止与中间帧。先验证输入与执行路径，再比较同一属性是否同时由模板、命令式写入和动画控制。记录最早出现差异的一层。适配放在该层，复测未改的分支。

## 读取包内 SVG 与 Canvas 虚线缩放

2026-12-31，HBuilderV 5.41.2026122701-alpha，Vapor 字节码规则 3，Android 15 API 35（密度 2）和 iPhone 17e / iOS 27.2（密度 3）模拟器，独立安装 Mio UI 的标准基座。

- `uni.getFileSystemManager().readFile` 使用 `encoding: 'utf8'` 在两个 App 上都返回 `Type error. only support base64 / utf-8`。改用 `utf-8` 后能读取 `/static/done.svg`、`/static/security.svg` 和静态对照图。微信开发者工具基础库 3.18.1 也验证了这三份文件，[读取入口](../../../components/mio-illustration/core/platform/source.ts)共用 `utf-8`。
- 标准基座没有插画插件，走 Canvas 2D。给 100 × 16 的视口设置 300 × 48px 的容器，用 `setTransform` 等比放大后，长 80 的线段随之伸长，`setLineDash([80, 80])` 和 `lineDashOffset` 仍按画布物理像素生效。结果是一条线出现多截，1.6 秒时圆环也未画完整。[画布回退](../../../components/mio-illustration/core/platform/paint.ts)在这两个 App 上把虚线和偏移同时乘以比例。0%、25%、50%、75%、100% 与同长实线对照通过，另查了曲线停帧、换源与静态图。Web 使用标准画布单位。未据此修改鸿蒙、微信或原生绘制，其他基座版本和真机需独立复测。

2027-01-02，同版 HBuilderV，Android 12 真机（API 32，密度 2.5）及 iPhone 17 / iOS 27.2 模拟器（密度 3）。两端连续调用六次 `setLineDash([437,437])`，原数组均未改变。将长 60、间距 `15 15` 的竖线横向压至四分之一时，只按横轴换算会从 2 段变成 8 段。直线改用自身方向上的伸缩比，多段路径取较长轴，间距和偏移同步调整。复测两端压缩前后均为 2 段。任意非等比曲线仍共用一种线型，精确描边宜等比缩放。

[解析器](../../../components/mio-illustration/core/svg/dash.ts)按六位小数的提交精度检查虚线周期，整幅图共用展开限制。旧版能通过 100 条长 100、间距 0.005 的路径，估算每帧约 200 万段。复测在原生挂载或 Canvas 绘制前报 `parse`，换回正常文件可继续播放。两端分别用带插件和不带插件的测试基座，覆盖定位、暂停、重播、换源、卸载与静态终值。

Android 和 iOS 的 Canvas 要在[原生布局](../../../components/mio-illustration/core/platform/canvas-layout.ts)上约束位图，再按相同比例放回画框。暂停在 1.6 秒，将宽 340px 的画框从高 1800px 缩到 160px，反复拉高再恢复。两端超长画布的实际长边均为 4095 像素，恢复后分别为 850 × 400 和 1020 × 480，停帧位置不变。短边读数可能因布局取整与预计值相差一个像素。

## App 原生图层和裁剪画布按物理像素分配

2027-01-02，Android 12 真机与 iPhone 17 / iOS 27.2 模拟器。透明度遮罩、文字渐变按整个宿主隔离或取字形快照，只有一小部分可见也可能建立大图层。[Android](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionGradient.kt)检查像素宽高，[iOS](../../../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionGradient.swift)先乘 `contentsScale` 再向上取整。用脱离窗口的宿主验证初次超限拒绝挂载、短暂折叠恢复、运行中放大释放并还原内容。Android 标签渐隐在预绘制时检查目标图层，尺寸恢复后可重新显示。

[图片裁剪](../../../components/mio-image-cropper/core/export-image.ts)也在原生布局和解码前检查导出目标，单边上限 8192px，总像素上限 4096 × 4096。测试拦截布局请求，覆盖指定 65536px、原图选区 12000 × 12000、单边超限与边界内重试，未实际分配超限位图。该限制控制输出画布，原图解码和文件编码还需额外内存。

## 原生场景交给时间线时颜色起点解析失败

2026-12-28，HBuilderV 5.41.2026122701-alpha。Android 15 与 iPhone 17e 模拟器的 Vapor 字节码应用里，原生场景首次给文字写色，随后直接用 `fx.to` 接管。`style.getPropertyValue('color')` 读到 `rgb(128, 0, 128)`，半透明背景读到 `rgba(0, 255, 0, 0.5)`。微信开发者工具里脚本读到的行内色仍是 `rgba(128,0,128,1)`。样式回读格式和透明度精度都可能变化，不能依赖原始字符串。

原生首帧没有经过脚本写入，时间线预检找不到数值缓存，拿回读字符串去做十六进制校验就会失败。[场景挂载](../../../shared/mio/motion/scene/scene-layers.ts)保留首帧的 RGBA 数值，交接后再按最后一帧更新隐式起点。[桥接回归](../../../scripts/mio-tests/motion-scene-bridge.mjs)覆盖三个 App 分支。Android、iOS 模拟器、H5 和微信开发者工具从上述中点转向黑字白底，新动画走到一半时文字为 `rgb(64, 0, 64)`，背景透明度约为 0.75。鸿蒙设备和手机真机待复测。

## 圆形进度接近满格时出现直径细线

2026-12-25，HBuilderV 5.38.2026112503-alpha，Edge 159 的 Web VDOM 和 iPhone 18 Pro 模拟器的 Vapor 字节码。扇形在 99.8% 时只应在十二点方向留缺口，部分尺寸下两片裁切边在六点方向也会露出底色。父层刚切到收尾时，如果等上一段追值结束再换整圆，画面还会短暂保留缺口。

[圆形进度](../../../components/mio-progress-circle/parts/circle-sweep.uvue)过半后让第二片覆盖第一片，超过四分之三时用连续的下半圆托住接缝。满格或进入收尾直接显示一个完整圆面或圆环，再对内圆做缩放。用 24、33、40、48、63、80px 复测，包含追值中途切阶段和反向重试。见[首帧回归](../../../scripts/mio-tests/progress-circle-draw.mjs)。Android、鸿蒙、微信及真机仍需检查像素边缘。

## App 编译时的百分比最小宽度

2026-12-22，HBuilderV 5.38 Alpha，uni-app x Vapor 字节码。在[分割线](../../../components/mio-divider/mio-divider.uvue)的独立试排中，给标题两侧的线段设置 `min-width: 10%`，Web 能保留线段。Android、iOS 和鸿蒙 App 编译时，`uni:app-uvue-css` 均报告 `min-width` 只支持数值和像素。三端仍返回 0 并显示 `Build complete`，需同时检查样式诊断。

给两侧线段设置 `width: 10%` 和 `flex-shrink: 0`，用 `flex-grow: 1` 平分剩余空间。标题偏左时，左线设为 `flex-grow: 0`，右线占用余量。偏右时对调。中间容器允许收缩，设置 `min-width: 0`。调整后五端编译均无此诊断。Web 在 120 至 768px 的七种宽度下保留了两侧线段，短标题位置不变。iPhone 17 Pro 模拟器 iOS 27.2 的独立对照页中，370pt 容器内三行文字两端各为 37pt，明暗截图中线段均对齐文字块中点。App 和微信小程序仍需真机复测。

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，Android 15 API 35 和 iPhone 17e / iOS 27.2 模拟器。260px 容器内分别给 2px 宽的子项设 `min-width: 30%`、给超宽子项设 `max-width: 50%`，实测 78px、130px。Grid 和 Flex 的 16px 间距均生效。[Space](../../../components/mio-space/README.md)使用原生行列间距，移除子项后的数据见下节。未据此更改分割线的长文本处理，鸿蒙和真机待复测。

## Space 的换行与内容尺寸

2026-12-22，HBuilderV 5.38.2026112503-alpha，uni-app x Vapor 字节码。试排 [Space](../../../components/mio-space/mio-space.uvue) 时，iOS、Android 和鸿蒙 App 编译器都对 `max-width: 100%` 和 `align-items: baseline` 报错，进程仍返回 0。前者仅支持数值或像素，后者仅列出 `flex-start`、`center`、`flex-end` 和 `stretch`。检查构建日志中的样式诊断。横排换行时让子项用 `min-width: 0` 和 `flex-shrink: 1`，保留上述四档交叉轴对齐。五端复编无相应诊断。

Edge 159、iPhone 17e 模拟器 iOS 27.2 和微信开发者工具 3.18.1 对照。两个竖排子项内容高 18px 和 26px，间距 5px，权重 1 和 2。自动高度下用 `flex-basis: 0px` 会使内容重叠，改成 `0%` 仍会挤压间距。用 `auto` 先保留内容尺寸后，三端总高均为 49px。换行或按内容定宽同样先让内容占位，仅普通横排用零基准分宽。App 真机、Android 与鸿蒙运行及微信真机待复测。[原生 gap 对照](ios.md#flex-容器的-gap-未生效)另记。

2026-12-29，HBuilderV 5.41.2026122701-alpha，[Space 间距实验](../../../pages/laboratory/space-gap.uvue)。移除子组件后，Web VDOM 和微信开发者工具一度出现原生间距为 12px、Space 为 0px 且首项左移的情况。原因是组件还在这些分支使用外边距补偿。现在直接在 Flex 容器使用 `column-gap` 和 `row-gap`。Android 15 和 iPhone 17e / iOS 27.2 模拟器、Edge 159 两种渲染模式、微信开发者工具 3.18.1 上两组均为 12px。换行、竖排、清零和恢复通过。Android 的 6px 行距两组均读到 6.2px，按 1px 容差核对。

普通横排在直接子项上设置 `flex-grow` 和 `flex-basis: 0px`。216px 宽、20px 间距、权重 1 ∶ 2 ∶ 1 时三项为 44 / 88 / 44px。对整行按钮分宽时把 `block` 按钮放入对应列。

直接混排不同尺寸的 Button 和 Tag 时，固定的 `align-self` 会覆盖 Space 的交叉轴对齐。Edge 上小号按钮偏上 10px。外层改为跟随父容器，App 用 `max-width: 100%` 限制宽度，Web 和微信按内容定宽。Android、iOS 模拟器与微信开发者工具复测居中、靠右、156px 窄列长文，关闭区可见。鸿蒙仅完成编译，App 与微信真机待测。

[Space 示例](../../../pages/component/space.uvue)收窄至 60% 并关闭换行后，靠右排列会把首项挤到滚动起点之前。单行时使用 `inline` 和最小宽度，让内容撑开整组。横向 `scroll-view` 还要明确宽度并设置 `flex-direction: row`，让直接子节点按实际内容延展。两台 App 模拟器和两种 Web 渲染模式均能从第一项滑至第六项。

## 5.41 变换后的布局尺寸与触点

2026-12-28，HBuilderV 5.41.2026122701-alpha，Android 15 API 35 与 iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。对 252 × 46px 的元素设 `scale(0.8)`。两端 `offsetLeft/Top/Width/Height` 取整为 16/298/252/46，`getBoundingClientRectAsync` 取整为 41/303/202/37。布局宽度用前者，触摸命中用实际可见矩形。保留[菜单宽度计算](../../../components/mio-menu/core/menu-width.ts)中的区分。

滑块快速反向至左端时，Android 最后一次移动的横坐标为 33，松手为 17，iOS 本次分别为 16 和 16。不可假设最后一次移动与松手相同。两端边缘松手各提交一次。iOS 长按预览中滑选、双指操作轮播后恢复单指也通过。标准基座只覆盖脚本交互，原生插件接管手势和真机高刷新率另测。

## 5.41 键盘动画与高度通知顺序

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 标准基座。在 Sheet 底部两个输入框间换焦并收起键盘，Android 15 API 35 模拟器的高度通知可先于动画开始，iOS 27.2 模拟器可晚于动画结束。不能用一个事件直接推算另一个事件发生的时间。两个系统已有避让，额外按键盘高度平移会重复移动面板。

[宽屏窗口同步](../../../shared/mio/sheet/core/sheet-window-sync.ts)在面板显示期间监听，动画中只过滤纯高度变化，收起后补量。开始后 800ms 未收到结束则恢复原判断，关闭、卸载时解除监听。iPad Pro 11 英寸（M5）模拟器关闭重开后面板居中。旋转和丢事件另有[逻辑测试](../../../scripts/mio-tests/sheet.mjs)，真机、浮动键盘和鸿蒙需单独验证。

## 动态主题变量的页面边界

2026-12-20，用户在 Android、iOS、鸿蒙和微信小程序手测[动态主题实验](../../../pages/laboratory/theme-vars.uvue)，四端结果一致。App 在已有页面根节点写入 `--lab-accent`，微信用 `page-meta` 的 `page-style`。切绿后开启局部橙色，再恢复蓝色、撤销局部，三条色带依次为全绿、绿橙绿、蓝橙蓝、全蓝。保持绿色打开[只读对照页](../../../pages/laboratory/theme-readback.uvue)，新页仍为蓝色。此次写入仅覆盖当前页，跨页主题需另行同步。

[局部 Provider](../../../pages/laboratory/theme/provider.uvue) 只渲染插槽，由[消费组件](../../../pages/laboratory/theme/sample.uvue)读取注入值并在自身根节点写入或移除变量。该结果仅适用于主动接入的组件。未验证任意插槽内容自动继承局部色、现有 Mio 色板联动或缓存页同步。Web 仅通过独立 Chrome Vue 测试，实际 uni-app x 路由待测。

### 安装实验插件后的跨页同步

2026-12-20，用户手测[跨页对照](../../../pages/laboratory/theme-readback.uvue)。入口只安装一次[实验插件](../../../pages/laboratory/theme/create-mio.ts)。[左侧色带](../../../pages/laboratory/theme/sync-panel.uvue)依赖插件在路由回调及 300ms 后向页面根节点写入变量，右侧由组件读取应用注入并在自身节点绑定变量。

| 平台 | 左侧纯 CSS 继承 | 右侧组件注入 |
| --- | --- | --- |
| iOS、鸿蒙 | 正常，转场未见闪蓝 | 正常 |
| Android | 先蓝后紫 | 正常，未见闪蓝 |
| 微信小程序 | 保持蓝色 | 正常，未见闪蓝 |

组件库可优先验证在已有组件根节点绑定注入值。页面任意 CSS 仍受根节点写入能力和时机限制。Android 尚未区分首次写入与延迟重试，微信结论限于本次根节点写入路径。未单独核实缓存 Tab、完整色板和 Web 实际路由。

## 多个组件共享 computed 时首个读取者卸载后值停在旧状态

2026-12-22，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行编译，Chrome 159。两个子组件依次读取同一个 Provider 的尺寸和应用圆角。共享 `computed` 初次在 A 的 setup 中创建。卸载 A，再将局部尺寸由 large 改为 small、应用圆角由 true 改为 false，B 仍显示 large 和 true。Node 使用相同的 Vue 3.4.21 可复现，Vue 3.5.45 未复现。

在 Vue 3.4.21 中，共享计算会随创建它的组件作用域停止。局部配置用 [Provider 的作用域](../../../shared/mio/config/context.ts)创建[共享计算](../../../shared/mio/config/use-config.ts)。[应用配置](../../../shared/mio/config/create-mio.ts)单独管理作用域，有 `app.onUnmount` 时随应用释放，否则用 `onScopeDispose` 在最后一个读取者离开时释放。只用 WeakMap 缓存无法控制 Vue 订阅的生命周期。

修复后重跑[首个读取者卸载](../../../scripts/mio-tests/config-provider.mjs)及[应用卸载与重挂](../../../scripts/mio-tests/config-install.mjs)，两个 Vue 版本均通过。Web、微信开发者工具基础库 3.18.1、iOS 26.5 模拟器复测通过。[真机和其他平台的验证范围](../../../docs/mio-component-polish.md#配置入口)单列。

## App 开发编译提示 view 不支持网页属性

2026-12-20，HBuilderV 5.38，Android、iOS、鸿蒙 Vapor。用同一份头像组示例开发编译，两个 `view` 上的 `tabindex`、`role` 和 `aria-*` 共触发 10 条 `Property … is not supported on '<view>'` 警告。发行编译未提示，复测需要包含开发模式。

[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)在标签内按属性做条件编译。Web 保留键盘、鼠标和无障碍属性，微信保留成员的 `aria-label`、`aria-hidden`，各端共享触摸和点击。三个 App 端用 Lite 工程重新开发编译后均为 0 条。[五端模板回归](../../../scripts/mio-tests/avatar-group.mjs)检查渲染后的属性和事件，Chrome 验证键盘和指针操作。未验证真机读屏。

2026-12-22，HBuilderV 5.38 Vapor 字节码开发编译确认 `text` 也会提示不支持 `aria-hidden`。[Text](../../../components/mio-text/parts/) 在各端均已移除量测层、跑马灯副本和换文旧层上的该属性，涉及 4 个 `view` 和 1 个 `text`。[模板测试](../../../scripts/mio-tests/text.mjs)保留量测节点与滚动副本的覆盖，换文旧层已移除。

保留 Text 源码、关闭原生 Motion 与 Android 涟漪插件的最小工程开发编译中，Android、iOS、鸿蒙每端均从 5 条降至 0 条。完整示例五端发行编译通过。完整示例的 Android 开发构建缺少 UTS 运行扩展，iOS 命令行开发构建缺少基座路径，未验证真机运行或读屏。

## ① 相同行高差出上下内边距之和

2026-11-22 诊断卡。`min-height: 38px` 加上下各 8px，iOS 和 Android Vapor 实测总高 54px，显式 `box-sizing: border-box` 也未改变结果。微信和 Web 对照为 38px。同组 `max-height: 38px` 的树行两端都为 38px。鸿蒙未参加该轮对照。

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 字节码标准基座，Android 15 API 35 和 iPhone 17e / iOS 27.2 模拟器。同一横向 Flex，文字行高 20px，上下各 8px，`min-height: 38px` 实测总高 38px。显式 `border-box`、用 `max-height: 38px` 限制 54px 高度，以及去除内距只设最小高度三组也都是 38px。Tabs 实测 44px，组内单选和复选常规 44px，紧凑 32px。依次点击五项靠近下边缘的位置，选中状态分别正确更新。上述结果只适用于本轮版本与模拟器，多行、旧版和鸿蒙需另测。

优先用文字行高加上下内边距构造行高，例如 `22 + 16 × 2 = 54px`。最小高度可放到无内边距的一层。复测单行和多行，保留原有字号与行高。详见[组件规范](../../create-component.md)。

## ② 图标行盒撑高

旧记录中 24px 的 uni-icons 图标未设行高时，App 默认行盒约 36px，微信约 26px。图标列按所在行的目标高度固定容器，例如 22px，配合 `overflow: visible` 允许字形伸出。对照有无图标、替换字形及多行换文。

**待查。** 微信 `text` 直接写 `line-height` 与外层继承的差异没有从 ① 中单独分离出来。先剔除最小高度和图标影响，再测试内外层写法。

## ⑦ 中途移除过渡

2026-11-22 对照。在设置 300ms 过渡并写入 `transform` 后立刻设置 `transition: none`，当时的 App 样本继续播放，微信和 Web 立即到终值。该记录没有单独验证鸿蒙。若同一段还要由脚本接管，让同一驱动负责整段位移和收尾。验证立即打断、反向和再次进入。

## 验证码滑切与高度动画

2026-11 [验证码](../../../components/captcha/index.uvue)旧场景。保留当时的边界，其他组件按现用引擎重新验证。这里的时序和尺寸不作为全局动画参数。

- **iOS / Android Vapor。** 当时插入节点的 `backwards` 和 `both` 没能遮住自然终态，使用静态起点配合 `@keyframes` 和 `forwards`。同一动画类复挂可能不重播，重复的高度动画使用两组等价类交替。宽高过渡通过类、样式绑定和 `setProperty` 均曾未触发，显式起止关键帧可用。父层动画期间子层过渡也曾失效，高度变化与滑入串行。
- **Android 新节点。** 首绘后短时间改值可能无过渡，动态类或样式首帧还可能晚到。静态起点避免先闪终态。旧版滑入在换数据和解码图片后延迟挂动画类，历史对照用了 `nextTick` 加 32ms。滑出直接写位移。现用[换题流程](../../../components/captcha/captcha-flow.ts)等待 Motion 完成通知。旧 `dialogPage` 中调用 `uni.requestAnimationFrame` 曾白屏，原因未确认，不外推到普通页面。微信分支见[微信验证码](weixin.md)。
- **只适用于此卡片。** 位移用 288px 内容宽度，裁切层限制可见范围。图形实高 297px，旧 296px 盒曾裁掉轨道，图形和加载态用 298px，POW 用 136px。原叠放顺序为背景、切换加载、内容裁切、交互阻挡、结果、操作。复测快速刷新、切换类型和中途取消，检查旧任务与旧回调。
- **验证边界。** 早期关于鸿蒙关键帧可用性的预测未在此场景得到验证。鸿蒙收展另有[普通视图的真机对照](harmony.md)。

## Grid 内的 ListItem 长文本展开后与下一行重叠

2027-01-01，uni-app x Vapor，用户在 iOS 和鸿蒙真机上对照[实验室展开实验](../../../laboratory/cell/height-comparison.uvue)。独立行、普通 view、显式宽度为 100% 的 ListItem 或外包 view 能撑高。仅修改网格列宽或容器宽度仍会重叠。未确认布局引擎内部原因。

[普通列表行](../../../components/mio-list-item/mio-list-item.uvue) 在 App 端根据直属行登记应用 D 方案。List Demo 已通过 5.41 隔离编译，正式组件在登记后通过类名设置宽度的效果还需真机复测。核对反复展开、收起及切换分割线，保留调用方指定的行宽和外边距。
