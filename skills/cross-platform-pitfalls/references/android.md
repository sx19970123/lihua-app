# Android App

## 裁剪照片重复旋转或导出多出一列透明像素

2027-01-02，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，Android 12 真机（API 32，密度 2.5）。方向为 EXIF 6 的 192 × 128 JPEG，`getImageInfo` 报 192 × 128，预览的 `@load` 报 128 × 192。Canvas 已按方向解码，再套 EXIF 会重复旋转或抵消镜像。[方向处理](../../../components/mio-image-cropper/core/platform/image-source.ts)在 Android 沿用预览尺寸，只叠加用户操作。

512 × 341 的目标按整点布局后，画布读数为 512.5 × 340，文件为 513 × 340，右边缘透明。[画布布局](../../../components/mio-image-cropper/core/crop-session.ts)保留除以密度后的小数，铺底、绘制和回传使用目标像素。以合成四色 JPEG 核对八种 EXIF 方向、跨段元数据、511、512、513、1024 和 2048px 镜像输出，回读尺寸与四角均正确。其他 Android 版本、厂商相册格式及超大原图仍需单测。

## 5.41 滚动区的相交边界

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，Android 15 AOSP 模拟器，API 35。将嵌套滚动区的同排节点从窗口下方 148px 移至下方 32px，再移至窗口内 80px，沿原路返回。用节点坐标复核位置。[可见性跟踪](../../../shared/mio/progress/visibility.ts)中，64px 缓冲的旋转 Icon、跑马灯 Text 在下方 32px 处提前启动，零缓冲的 Swiper、ProgressCircle 仍等待进入。移回窗口外 148px 后都暂停。与 [iOS 同场景](ios.md#541-嵌套滚动的相交首报和提前量)有差异。此次只验证通知，不据此推算功耗。

## 5.41 万行列表跨段定位可见空白帧

同一 Android 15 模拟器，展开[数据示例](../../../pages/component/list-data.uvue)首行，反复跳转到中间、末尾和开头，切深色后重复。逐帧看从末尾跳中间，先出现一帧只有底色，下一帧短暂显示旧行，随后显示第 5001 行。从顶部跳中间也有空白，紧接着只画出部分旧行。只统计视口中下部会把局部绘制误判为整帧空白。用相同行模板直接调用内置 `list-view` 也录到了空白和旧行。最终目标行和返回顶部时的展开内容正确。与 [iOS 的复测](ios.md#list-view-跨段定位偶发短暂空白)一起跟踪，真机快速滚动和刷新率变化待测。

## CountTo 单击会滚动，长按时数字直接跳变

2026-12-28，Android 15 AOSP 模拟器（API 35、arm64、60Hz），HBuilderV 5.41.2026122701-alpha，标准基座 5.41.101744，Vapor 字节码。在[数字动效示例](../../../pages/component/count-to.uvue)的未读消息中长按加减键。步进器每 150ms 改值，Motion 在移动段约每 16ms 采样，但多次模板更新可能合到一起，部分档位看不到移出和滚入。仅注入按下和抬起也能复现，去掉文字阴影仍有长间隔。

[数字播放器](../../../components/mio-count-to/core/player.ts)沿用同一条进度轨道。Android 连发时按数位找到复用的文字节点，[同步写入纵向位移](../../../components/mio-count-to/core/platform/android.ts)。换字、柔化和宽度仍由模板负责。未挂载的数位保留模板路径，停播时清理剩余位移。

同一组 ADB 操作先单击，再长按加、减。在两段录屏的 2.30～4.00 秒和 5.50～6.90 秒分别比较相邻帧时间戳，最长间隔从 153ms、150ms 降到 33ms、37ms。录屏帧间隔仅用于同机对照。另测 99 跨百进退位、徽标上限、反向连按、减少动效及恢复。其他基座、厂商真机和高刷新率屏幕仍待复测。

## 5.41 显示 Android 手势，划卡和 Swiper 却拖不动

2026-12-28，Android 15 AOSP 模拟器（API 35、arm64、密度 2），HBuilderV 5.41.2026122701-alpha，标准基座 5.41.101744，Vapor 字节码规则 3。划卡和轮播的触摸区均已挂载、尺寸正常，但 [MotionContact](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionContact.kt) 的 `View.OnTouchListener` 没收到 `ACTION_DOWN`。关闭页面回弹无效。原生侧用 `UniElement.addEventListener` 能收到直接落在触摸区的事件，从海报子节点起拖仍会漏掉。脚本侧在同一触摸区监听能收到冒泡事件。

[原生桥接](../../../shared/mio/motion/platform/native/bridge.ts) 在 Android 运行时 5.41 起改用[元素监听](../../../shared/mio/motion/gesture/contact.ts)，只转发首指的逻辑屏幕坐标。绑定成功就撤下 View 监听，Kotlin 继续判向、测速和写入联动视图。认领移动后才阻止默认滚动，轻点由框架分发。旧插件未提供 `dispatchMotionTouch` 时撤销会话，交给通用手势。5.38 保留[原有 View 输入](#swiper-的原生场景挂载成功拖动却不翻页)。

复测要在基座中从子节点起拖。仅向测试 View 直接派发 MotionEvent 无法覆盖框架分发差异。模拟器验证了划卡三个方向和短拖、轮播双向翻页和侧边指示条、从日期格翻月和轻点选日、Tabs 跳过禁用项、开关轻点与拖动、横向滑块让位和竖向把手拦截。其他基座、厂商真机、高刷下的触摸延迟仍待复测。

## 轮播更换指示器后回退到脚本手势

2026-12-27，HBuilderV 5.38.2026112503-alpha，Android 15 AOSP 模拟器，Vapor。圆点切为数字时，旧指示器的原生节点先卸载，画面和指示器的场景均报告“联动目标节点已卸载”。仍然可以翻页，但之后的拖动走了兼容输入。

[指示器](../../../components/mio-swiper/parts/swiper-indicator.uvue)在视图更新前注销旧刻度，[主场景](../../../components/mio-swiper/core/stage.ts)同步释放旧引用，布局更新后重绑。圆点、数字、短条连续切换后，模拟器分别收到了两路原生手势的按下、锁定和释放。厂商真机与移动中连续切换仍需复测。

## 首次进入页面时海报焦点偏移

2026-12-27，Android 15 AOSP 模拟器，HBuilderV 5.38，Vapor 字节码。[Swiper 示例](../../../pages/component/swiper.uvue) 在 setup 读取 `uni.getWindowInfo()`，窗口宽度为 0、高度为 799。页面就绪时宽度为 412，期间未收到可用于校正的 resize。若按初值定位宽幅海报，右侧露出底色，切回小预览时更明显。

首帧宽度无效时借用 `screenWidth`，在 `onReady` 和 `onResize` 按实际视口校正。复测全屏、翻页和收起后重新展开，海报铺满且焦点正确。分屏和厂商真机待验证。

## 切换全屏后第一次打开转场菜单不可见

2026-12-27，Android 15 AOSP 模拟器，HBuilderV 5.38，Vapor 字节码。[Swiper 示例](../../../pages/component/swiper.uvue) 先收起再全屏，首次点击转场按钮时，嵌在覆盖层的 Popover 已打开且有尺寸，实测顶部坐标约为 -68px，画面中看不到菜单。

覆盖层只保留按钮，将 Popover 放在 Swiper 同级，用 `usePopover().openAt` 在打开时读取按钮位置。复测先切换全屏再打开菜单、先选转场再收起和展开、重开菜单与勾选回显。其他系统版本和厂商真机待验证。

同日同环境，[Menu 示例](../../../pages/component/mio-menu.uvue) 冷启动后首次点「选择片单」也偶发不可见。入场已结束，固定层宽高为 390 × 716，固定层和面板的左上角却都在页面坐标 `(0, -68)`，页面正文距屏幕顶部 68px。无 Mio 依赖的长页动态添加普通 fixed 节点也复现过，提前挂载或关闭扁平化都不能稳定避免。运行时内部原因仍待确认。

[Popover](../../../components/mio-popover/core/popover-window.ts) 在 Android 首次量测时检查固定层是否停在屏幕原点。仅在页面顶部有偏移且坐标吻合时，将定位切到 absolute 再恢复 fixed，沿用[原有量测重试](../../../components/mio-popover/core/popover-visibility.ts)，恢复前不入场。模拟器注入点击后，异常层回到 `(0, 0)`，面板落在按钮下方。[脚本测试](../../../scripts/mio-tests/popover.mjs) 覆盖持续异常时释放遮罩、重试中关闭和其他负偏移。正文顶部为零时无法用该特征识别，沉浸式页面及厂商真机待复测。

## Swiper 的原生场景挂载成功，拖动却不翻页

2026-12-27，Android 15 AOSP 模拟器，HBuilderV 5.38，Vapor 字节码。原生 UTS 通过 `UniElement.addEventListener` 监听轮播触摸区时，挂载成功，按钮能切页，横滑却没有触点通知。同一节点在脚本回退路径动态注册事件可以收到触摸。

[MotionFollow](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt) 在未扁平化的触摸区复用 [MotionContact](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionContact.kt) 的 `View.OnTouchListener`。原生接管时不再同时注册脚本监听。复测从日期格起拖、轻点选日、年份分页、纵向翻月、Tabs 跳过禁用项和脚本回退。其他系统版本、厂商真机以及插槽内自行消费原生触摸的控件仍需分别复测。

## 透明占位边框导致按压层或底色向内缩

2026-12-26，Android 15 AOSP 模拟器，密度 2，HBuilderV 5.38，Vapor 字节码。给 [Button](../../../components/mio-button/mio-button.uvue) 设置 `overflow: hidden` 后，1px 透明边框会把负偏移的子层裁到边框内缘。布局仍是 44px，实底只剩 42px。直接看布局尺寸容易漏掉。

实底和渐变移除透明边框，把等宽留白交给内容层。描边按钮保留边框。让底色和 [UTS 波纹](../../../uni_modules/mio-native-ripple/utssdk/app-android/drawable.uts) 铺满同一外壳，外壳负责圆角。对照静止与按住截图，三档实底和描边的可见高度均为 32、44、52px。复测胶囊、不等圆角、渐变与纯色互换、可选标签和动态改圆角的列表与卡片。其他 Android 版本、密度和厂商真机仍需复测。

## 按压层无法用 inherit 继承圆角

2026-12-29，HBuilderV 5.41.2026122701-alpha，Android Vapor 字节码构建。独立页设置 `border-radius: inherit`，样式编译器对四个角分别报错，构建日志结尾仍显示 `DONE`。Web 可正常继承。

[Card](../../../components/mio-card/parts/card-surface.uvue) 在 App 端让反馈层与外壳共用默认圆角，单独同步调用方设置的圆角，只裁剪波纹所在的层。已复查编译日志。Android 设备上仍需复测按住时的边缘、运行中修改圆角和外层允许溢出时的波纹。

## 横排按钮有文字宽度却看不到短标题

2026-12-26，Android 15 AOSP 模拟器，密度 2，HBuilderV 5.38，Vapor 字节码。把两条长倒计时和一个两字按钮放在同一行，第三个按钮只剩底色。即使布局显示标题宽 30px，保留 `text-overflow: ellipsis` 仍可能把两个字一起省掉。另测 46px 宽的列，短链接的下划线容器可能缩至零宽。

[Button](../../../components/mio-button/mio-button.uvue) 让不带图标的短标题和链接整体按原宽居中，留白不足时先压缩留白。较长的纯文字标题给首字和省略号留位。[布局](../../../components/mio-button/core/button-layout.ts) 使用原有字号，不在点击和倒计时刷新时读布局。复测小、中、大三档的普通、描边、胶囊与链接，短标题可见，长标题单行省略。对照 iOS 27.2 模拟器和 Edge 159。大号按钮开启光学对齐时仍保留 52px 最小宽度，横排需要给每个操作留足位置。其他密度和厂商真机待测。

## 窄列里的按钮菜单超出屏幕

2026-12-26，Android 15 AOSP 模拟器，密度 2，HBuilderV 5.38，Vapor 字节码。把带图标的长标题 [ButtonMenu](../../../components/mio-button-menu/mio-button-menu.uvue) 放进宽度为 31% 的列，不开 `block`。普通按钮能收窄，菜单按钮却伸出屏幕。Edge 159 的同一示例中，375px 窗口里的列宽为 109px，锚点和按钮仍占 263px。

[Popover](../../../components/mio-popover/mio-popover.uvue) 的外层横排，外层和锚点都允许收缩并设置 `min-width: 0`。只改按钮文字的省略规则无法限制父级。Android 复测长标题单行省略，菜单贴齐右侧展开并能选中。在 320、375、414px 的 Web 窗口，长标题按钮的宽度分别为 92、109、121px，每一档都与触区和锚点同宽。纯图标和短标题仍按内容定位。其他密度和厂商真机待测。

## 头像组按住横滑时计数仍然可见

2026-12-29，Android 15 AOSP 模拟器，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，标准基座。用[头像组示例](../../../pages/component/avatar-group.uvue)「展开与收拢」的 6 人配置，在收拢时按住第一人向右滑。临时工程用 ADB 横滑并录屏，默认计数为 `+2`，另用 `#overflow` 显示 `+1`。头像已经抬起时计数仍可见，原先要等 150ms 聚焦动画结束才完全隐藏。单独切换模板的 `display` 仍可能晚一帧。

[聚焦场景](../../../components/mio-avatar-group/core/focus.ts)在 Android 按压预览开始时把计数透明度同步置零，松手后沿用聚焦回弹恢复。正反向快慢横滑首帧均已隐藏，松手恢复，点击计数展开和收拢通过。[逻辑测试](../../../scripts/mio-tests/avatar-group.mjs)另覆盖取消和回位中重按。点击名片和展开后的收拢箭头保留原行为。含原生 Motion 插件的自定义基座与真机待验。

## 头像组收起按钮的阴影在右侧或底部被截断

2026-12-20，Android 12 真机，HBuilderV 5.38，Vapor 字节码，Lite 独立示例。把同一个展开组直接放进卡片，投影完整。包一层与头像组等宽等高的普通 `view` 后，投影右侧和底部消失。外层只增加上下留白时，右侧仍被裁掉。

[头像组示例](../../../pages/component/avatar-group.uvue)在展示区和成员管理的外层 `view` 设置 `overflow: visible`，让投影画到卡片已有的内边距中。保留组件内部轨道的裁切，避免成员从按钮右侧露出。真机复测圆形、圆角矩形，以及滑到队尾后回滑。按钮仍贴齐原位置，投影能完整恢复。其他 Android 版本和基座仍需复测。

## 横滚时仍然出现灰色滚动条

2026-12-20，Android 12 真机，HBuilderV 5.38，Vapor 字节码，Lite 独立示例。并排测试多个 `scroll-view`，固定 `direction="horizontal"` 时 `:show-scrollbar="false"` 生效。方向从 `none` 切到 `horizontal` 时，固定的 `false` 仍会在滑动期间露出灰条。停下后灰条会淡出，需要在手指移动时截屏。

[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)仅在 Android 把开关绑定为 `:show-scrollbar="!nativeScroll"`。禁用滚动期间方向为 `none`，启用横滚时开关随方向变为 `false`，使原生滚动区重新收到隐藏设置。真机复测初始展开、收起再展开，横滑过程中灰条均已消失。其他 Android 版本和基座仍需复测。

## 可展开头像组横拖不够连贯

2026-12-20，Android 12 真机，HBuilderV 5.38，Vapor 字节码，Lite 独立调试工程，聚焦场景走 `script`。400px 宽，48px 头像，展开 12 人并固定收拢按钮。用 ADB 横拖 381 个物理像素，历时 840ms。按每次手势后首个新绘制帧起算，取第 80～720ms 内 `gfxinfo framestats` 的 `IntendedVsync` 记录。热身后的三轮对照中，点击模式收到 37～38 次移动，记录到 18～19 个绘制帧，按压模式为 24～25 帧。7 人紧凑聚焦为 34～39 帧，12 人无收拢按钮的原生横滚为 38 帧。绘制记录不能直接代表屏幕实际呈现帧率。

旧实现通过响应式位移更新轨道样式。临时对照中只将位移改为同步写入轨道节点的 `transform`，其余手势、回弹和聚焦逻辑不变。按压和点击模式分别记录到 37～38 帧和 38 帧。恢复原路径后分别为 26 帧和 19 帧。

[展开横拖](../../../components/mio-avatar-group/core/scroll.ts)现交给横向 `scroll-view`，组件只记录偏移并按需更新阴影和收起按钮。相同设备、行程和采样窗口下，三轮按压模式为 38、37、38 帧，点击模式为 39、39、38 帧，普通横滚三轮均为 39 帧。点击模式横拖期间头像组的 `onBeforeUpdate` 计数为 0，按压模式为 3。队尾实际滚动 352px，固定按钮隐藏，末位按钮无投影。此处测量的是横拖，不涵盖单次抬起和名片动画的显示帧率。其他设备、标准版和高刷屏仍需复测。

## 头像名片关闭时读取空成员

2026-12-20，Android 用户日志中 9 次出现 `Cannot read properties of null (reading 'item')`。对照本地 HBuilderV 5.38 的 Vapor 调试产物，调用栈从[名片退场完成](../../../components/mio-avatar-group/core/detail.ts)后清空 `content`，进入 `#detail` 的 `item` 取值函数。`v-if` 和作用域插槽参数分别生成更新逻辑，即使延迟到 `nextTick` 清空，取值函数仍可能访问已清空的引用。

[头像组模板](../../../components/mio-avatar-group/mio-avatar-group.uvue)把名片和昵称各自转换成零行或一行，用带稳定身份的 `v-for` 局部变量传递参数。核对 Android 字节码构建，取值函数读取所属行。Chrome 和 iOS 26.5 模拟器已检查连续开关、删除成员和重新打开。Android 真机待复测。

## 头像从收拢按钮右侧露出

2026-12-20，坚果 OS105，Android 12，HBuilderV 5.38，Vapor 字节码，Lite 独立示例。给展开的[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)设置 376px 宽度，脚本把成员轨道左移 236px。外层 `scroll-view` 关闭原生滚动，量得宽度为 328px，与预期的箭头中心位置一致。只给它设 `overflow: hidden` 时，真机截图中仍有半个头像露在箭头右侧。相同布局和位移下，iOS 26.5 模拟器没有露出。

保持原来的 24px 右边距和横滚位置，给滚动区外加同宽的普通 `view`，设置 `overflow: hidden` 和 `:flatten="false"`，真机上越界内容消失。收拢按钮和阴影留在裁切层外。[布局](../../../components/mio-avatar-group/core/layout.ts)另按容器右侧定位箭头。去掉组件内的固定留白后，在 346px、376px 两种宽度下，箭头右侧与内容区右侧的差值均为 0px。横滚 236px 后裁切仍然有效。其他 Android 系统和基座版本仍需复测。

## 气泡的百分比最大宽度

百分比 `min-width` 的编译诊断和线段布局见[多端对照](shared.md#app-编译时的百分比最小宽度)。

2026-12-20，HBuilderV 5.38 Alpha，Android Vapor 编译。[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)的昵称气泡使用 `max-width: 100%` 时，`uni:app-uvue-css` 报告该属性仅支持数值和像素。构建仍可能以成功退出，需同时检查样式诊断。改用容器和提示节点共同计算出的像素上限后，主工程和两版独立工程编译均无该诊断。真机仍需核对长昵称省略与首尾边界。

## 点按轨道或松手后滑块闪现

**真机。** 2026-12-18 至 19 日，坚果 OS105，Android 12，60Hz，HBuilderV 5.38 Alpha，Vapor 调试构建，ADB 注入。普通单把手点远处时直接跳到终点，偶尔分两次跳。快甩后也会先停住再跳。[滑块真机对照](../../../docs/mio-motion.md#slider-基线与真机对照)记录了复现和修复结果。

**区分延迟发生在哪一层。** 组件每帧都算出新位置，`flush: 'post'` 的监听有时到布局结束才同步给跟手驱动。先对照组件算出的位置、`driver.sync` 接收的位置和录屏，别看到终点正确就调整曲线。若驱动也连续收到值，继续检查实际写入、布局和绘制。

**适配与复测。** [跟手视图](../../../shared/mio/follow-view.uvue)仅在 Android 的 `thumbOnly` 路径用 `pre`，让把手和色条在渲染前同步，开关仍用 `post`。[滑块](../../../components/mio-slider/mio-slider.uvue)展开前用普通读数，完全展开且仍按住才绑定读数管道，收起时解联动并复用已挂载的字位。复测三次点选，录屏分别看到 11、12、11 个中间位置。另验展开前快甩、长按、惯性中重抓和开关回位。区间和渐变用通用手势，先核对路径。

## 拖动区间左把手，右把手蓝边闪烁

2026-12-19，同机 ADB 慢拖左把手，右值固定在 75。录屏逐帧检查把手中心线上右侧蓝边，白色把手位置稳定，蓝边却在 4–8 个物理像素间变化。旧色条同时改宽度和位移，布局与变换分帧生效时，静止端也会移动。只固定色条两端，移动把手一侧仍会闪。

[滑块](../../../components/mio-slider/mio-slider.uvue)在 Android 区间量测完成后，用左右或上下边距定位色条，两颗把手也用相同的布局坐标移动，变换只负责居中。复测从 25 向右再向左拖，避开展开、交叠和收起，两个稳定拖动区间的 77 帧和 69 帧右边均为 4 个物理像素。另测两端交叉。[样式回归](../../../scripts/mio-tests/slider-motion.mjs)覆盖横竖、反向和交叉，实际闪烁要看真机录像。

## 竖向把手刚按住就拖，页面先滚动

2026-12-19，同机竖向滑块和滚动容器同轴。按中把手立即下拉，页面移动约 207 个物理像素，读数停在 50%。等展开再拖可能正常。父容器可能先拦截第一个 MOVE，留给子节点判断方向的机会已经错过。

[原生跟手](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)只在 DOWN 命中竖向把手时暂时阻止父级拦截。[触点管理](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionContact.kt)将拦截状态和起拖分开，保留方向判断、起拖距离和采样时机。横向让位、松手、取消、重置和销毁都要归还拦截权。不要在整个轨道或所有拖动上锁住滚动。

用包含新原生代码的构建复测，正反两个把手立即下拉分别到 0% 和 98%，页面位置不变。再验长按后拖动、两条轨道间滚动、从横向把手上下滚动。[原生测试](../../../scripts/mio-tests/motion-android.kt)覆盖拦截和释放。通用手势及原生能力不可用时的回退需分开验证。

## 轮播跟手时整排标题滞后一帧

2026-12-28，OS105，Android 12，60 Hz，HBuilderV 5.41。拖动「月份与 Tabs」时，蓝线相对相邻标题插值中心的误差在 0.5 个物理像素内，但整排标题跟随页面时偏离屏幕中心最多 21.62 个物理像素。分别记录页面位移、两个标题的屏幕坐标和蓝线中心，才能把滚动延迟和指示条计算误差区分开。

该环境下写入 `UniElement.scrollLeft` 可能在下一帧才生效。[Motion 场景](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionScene.kt)仅在视图自身可横滚、已布局且单个内容子节点比视口宽时，将逻辑 px 转成物理 px，保留纵向位置并同步滚动。外层宿主仍要通过元素写入，避免把整个容器移走。Android 的渐隐由原生跟随，Tabs 只在交接时读取实测滚动位置。

切换到纯文字时须在 `v-if` 移除指示条前[解除绑定](../../../components/mio-tabs/core/tabs-motion.ts)，否则旧视图的卸载通知会让同一触摸区持续使用脚本手势。复测手动浏览与惯性、首尾限位、换型后再次拖动和外层宿主回退。见[实测记录](../../../docs/mio-component-polish.md#android-低端机对照)。

## 快甩后惯性方向倒转

同机观察到最后一次 MOVE 可能越过 UP。抬手小幅回偏若直接参与测速，会冲掉原方向。与上面的同步停顿分开排查，记录末次 MOVE、UP、速度及采样时间。

[原生跟手](../../../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)和[通用输入](../../../shared/mio/motion/gesture/axis-input.ts)都按 UP 坐标落位。仅已拖动且抬手小幅反向时沿用上次速度和采样时间。容差按当前速度的 8ms 位移，限制在一至两倍起拖距离。主动折返、明显反向和停留仍须分别处理。

普通与渐变两种路径共 72 次交替快甩，最终落点都沿甩出方向越过抬手点。回归还要测停住再松不会重新启动惯性。见[滑块动效测试](../../../scripts/mio-tests/slider-motion.mjs)。

2026-12-28，OS105 的单轴快甩中，末次 MOVE 比 UP 多走约 12～20 个逻辑 px，间隔约 5 ms。仅 Android 单轴位移在 8 ms 内抬手时放宽原有上限，额外回偏不得超过净行程的 10%，仍受 8 ms 预估位移限制。UP 坐标继续参与定位，主动折返的 MOVE 继续参与测速。双向快甩 32 次，错误回页从 3 次降至 0 次。滑块与开关沿用原判定。见[原生手势回归](../../../scripts/mio-tests/motion-android.kt)。

## ④ 同步量测阻塞与 ⑤ 等待更新过久

旧 Android 设备上，换确认文案后立即同步读尺寸，可能等几十毫秒才完成重排。`nextTick` 在该场景常等 30–40ms，偶尔更久。分段记录点击、赋值、属性写入、更新完成和首帧，判断真正依赖布局的步骤。

纯计算和补间可在事件内启动。动态文案只需粗估时，先按中文约 1em、其余约 0.55em 估宽，明确需要精度时在稳定期[异步量测](../../../utils/mio/components/measure.ts)。对照短文案、长文案、连续点击和低性能机。等待节点就绪仍有必要，见 [iOS 冷启动](ios.md)。

## ⑥ 滚动后按压高亮残留

2026-11-22，Android 按住中途把 `hover-class` 换成 `none`，当前反馈没有清掉，松手后原类还可能残留。同次 iOS 对照未见。保持本轮原生 hover 类稳定，由 [usePressFeedback](../../../utils/mio/components/press-feedback.ts)跟踪触点。滑动后用 `suppressed` 恢复底色，透明容器可用 `mio-pressed-none`。轻触、按住转滚动、取消、再次按下都要试。短于 `hover-start-time` 的触摸没有亮起可以是预期行为。

## 自绘文字遮住高光

[Android 真机验证](../../../docs/mio-motion.md#android-真机验证)中，Vapor 自绘文字可能晚于自己的覆盖层画出。对已排版、背景透明的独立文字叶节点，用父视图的独立画层重放，无法隔离时保留原文。暂停对照高光与遮罩位置，再测反向、换字、前后台和释放。60Hz 设备的结果不说明高刷表现。

新节点过渡与首帧闪烁另见[验证码滑切对照](shared.md)。
