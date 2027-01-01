# iOS App

iPhone Safari 的触点编号和滚动行为查 [Web](web.md)。以下区分用户真机反馈、录屏和模拟器观察。

百分比 `min-width` 的编译诊断和线段布局见[多端对照](shared.md#app-编译时的百分比最小宽度)。

## 插画退出后仍有 Canvas 图层占用内存

2027-01-02，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器，密度 3。无插画插件的基座连续打开和退出 340pt 宽的测试页 32 次，`heap` 里绘制上下文已销毁，原生桥接层仍持有 32 个 `UniCanvasRenderView`。改写 [App 只读的画布宽高](https://doc.dcloud.net.cn/uni-app-x/api/dom/unicanvaselement.html)、清屏、隐藏节点都不能保证在卸载时释放旧缓冲。

[画布布局](../../../components/mio-illustration/core/platform/canvas-layout.ts)在首次布局前限制物理长边。iOS 连续卸载达到 8 × 1024 × 1024 个像素后，先按一倍屏绘制，持续挂载 750ms 后重绘当前帧。间隔超过 3 秒重新计数。同样进退 32 次，`vmmap -summary` 的 CoreAnimation 驻留量从 168 MiB 降到 71 MiB。反复换图后暂停在 1.6 秒，恢复清晰度后插画区域与直接加载的截图逐像素一致。旧视图仍可能暂留，模拟器数据不能推算真机的内存上限。

带插件时检查[原生插画](../../../uni_modules/mio-native-illustration/utssdk/app-ios/MioIllustration.swift)的 `contentScaleFactor`。6000 × 12pt 测试画框的绘制长边从 18000px 降到 4096px，缩回后恢复屏幕倍率。运行[原生用例](../../../scripts/mio-tests/illustration-ios.swift)时一并核对中途定位、末帧和重播。

## 原生长按时列表下沿阴影中断、预览变直角或圆角外出现灰边

2026-12-30，用户的 iOS 录屏中，[长按菜单示例](../../../pages/component/context-menu.uvue)打开列表和原生菜单后，中间行下方的投影在下一行处中断。后续截图中，52pt 高的行两端还留有一道灰弧。尝试在 touchstart 动态改行容器的 z-index，第二段录屏 3.30 秒按首行时第 2 至 5 行变白，占位仍在。未确认框架内部原因。不要为每次按下重排列表或切换行容器层级。

- [ListItem](../../../components/mio-list-item/mio-list-item.uvue) 将同组的单行登记到最近的 [Trigger](../../../components/mio-popover-trigger/mio-popover-trigger.uvue)。分组提供静止底色，只有当前行浮起时才加独立底色，常规顶线留在原位。六行 UIView 对照中，第五行上下边缘外 5pt 的灰度在末行白底时为 237、255，改透明后均为 237。
- [原生插件](../../../uni_modules/mio-native-menu/utssdk/app-ios/MioContextMenu.swift) 在 UIKit 请求配置时临时调整 [CALayer 绘制顺序](../../../uni_modules/mio-native-menu/utssdk/app-ios/MioMenuActions.swift)，结束或卸载时恢复。整行用内容层作预览源，默认圆角取当前短边的一半。进退场的可见区域和阴影使用同一路径，显式直角也要保留。
- 仅看源视图的图层属性会漏掉底色问题。模拟器上取预览时，源视图已经是白底、26pt 圆角、开启裁剪，`UIPreviewParameters.backgroundColor = .clear` 仍让整行预览透底。单独更改该参数能改变预览底色。整行读源视图的实际底色，普通卡片保留透明边缘。
- 还要核对传给插件的 `previewRadius`。用户在 iOS 27 遇到末行变直角、卡片背后露出矩形。完整 App 能解析 Vue 的 `StyleValue`，编译出的 `rootStyle` 类型包含 Boolean，未传时实测值为 `false`。旧逻辑据此读取透明外壳的默认 `0px`，同时覆盖了两种轮廓。对照工程去掉本地 Vue 依赖后，该属性编译为 `type: null`，只测独立包会漏掉这条路径。
- [原生按压](../../../shared/mio/context-press.ts)和自绘共用触发器归一化后的圆角。只在传入外部类时查询视图样式。未指定圆角的行省略半径，卡片使用 `MIO_RADIUS`。行内明确写的 `0`、`0px` 仍是直角。

HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 26.5 临时模拟器，独立工程安装 Mio UI 并编译实际菜单插件。XCUITest 长按第 1、3、5、6 行，核对抬起、展开、关闭、切换自绘和点击操作区。独立六行页面第五行展开后，上下左右边缘外 5pt 灰度为 181、180、189、190，背景约 206。示例明暗主题下未再看到灰弧或整组空白。[组件回归](../../../scripts/mio-tests/native-context-menu.mjs)覆盖原生接管、旧回调、禁用和回退。真机、其他系统版本和自定义裁剪祖先需另测。改动 Swift 后要重新编译基座。

同版 HBuilderV，完整 App，iPhone 17 / iOS 27.2 和 26.5 模拟器均复现直角。修复后核对右侧卡片、第 3 行和末行，进出场时卡片路径半径为 20pt，52pt 高的行均为 26pt。调试版用 XCUITest 从首页进入组件示例复测。保留完整工程与独立包两种验证环境，真机效果待复测。

## 5.41 切回前台时未改动的原生菜单重新映射

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器。在独立包中用调用记录器替代原生菜单接口，保留实际页面栈和 Vue 组件。同页两个 ButtonMenu，切到系统设置再返回，选项未改动也会执行两次 `mapNativeMenu`。原生提交已经去重，只数提交次数会漏掉脚本侧的遍历。

外层计算在离页时直接返回旧快照，导致内层计算失去最后一个订阅者。该版本的 Vapor 此时移除依赖并标记为待重算。[按钮菜单](../../../components/mio-button-menu/core/native-menu.ts)同步记录页面显隐，只在隐藏期间确有数据更新时订阅下一次显示。复测切回前台映射和提交均为 0 次。另在覆盖页替换选项与按钮，返回时两个按钮各提交一次最新数据。[脚本回归](../../../scripts/mio-tests/native-button-menu.mjs)同时检查快照失效与实际提交。自定义基座、真机和其他运行时版本待测。

## 5.41 同页多个抽屉首次展开时尺寸为零

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器，独立安装 Mio UI。同页先展开浮动面板，开合独立抽屉后再依次打开两层 Sheet。预先创建并用 `display: none` 隐藏的固定层有时收到 `open` 后宽高仍为 0，截图也看不到面板。迁移 Motion 前后均可复现。同轮更新页面文字可能掩盖现象，核对时同时看实际边界和画面。

[Sheet](../../../components/mio-sheet/mio-sheet.uvue) 在首次量窗后用 `mounted` 创建面板，关闭后保留节点与正文。复测三层堆叠连续开合三轮，首轮顶边为 257、267、277px，改低第一层后为 293、303、313px。逐层退出后浮动面板仍露出 256px。独立抽屉自然高度从 279px 增至 364px，重开高度不变。真机和其他基座版本待测。

## 5.41 同心卡片先闪出完整面板再入场

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器。独立工程在首页直接打开高 400px、边距 12px 的同心卡片。用铺到底的纯色正文检查录像，首帧底部已经留出 12px，圆角尚未生效，随后才从屏幕下方入场。首次写位移时模板引用还没就绪，挂载后再补写会错过这一帧。

[平台适配器](../../../shared/mio/sheet/core/platform/app.ts)保留最近一次位移和缩放，首轮布局与样式重算时带上这个值。逐帧移动仍直写原生元素。首次安装和再次启动都从底部入场。面板展开时在 0、12、16px 间切换边距，原生视图布局中的临时半径读数有时不同，录像中正文底角和边距同步。复测要同时核对实际画面，真机与其他基座版本待测。

## 5.41 嵌套滚动的相交首报和提前量

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器。两个相同类名的旋转图标分别位于 160px 高滚动区的首尾。组件内观察时，完全可见的节点也要核对首次通知。[可见性跟踪](../../../shared/mio/progress/visibility.ts) 使用当前组件实例、初始比例 0.5 和包含 0、1 的阈值，500ms 未收到有效首报时断开并改用原量测。滚动 0 → 720 → 0，两个实例分别收到出入屏通知，初始离屏的图标没有先起播。

另将一排节点从窗口下方 148px 移至下方 32px，再移至窗口内 80px，沿原路返回。用实际节点坐标复核位置。在此嵌套滚动区，设置 64px 提前量的 Icon 和 Text 到 32px 处仍未进入，和零缓冲的 Swiper、ProgressCircle 一样，在移入窗口后恢复。[Android 同一用例](android.md#541-滚动区的相交边界)中提前量生效。不要把预热距离当作精确触发位置。真机、多层裁切和其他系统版本待测。

2026-12-29，同版本、同模拟器。[验证码浮层](../../../components/captcha/captcha-feedback.uvue)里的 Text 开始揭示后很快显示整行，扫光同时消失。观察器首报相交比例为 0，目标矩形宽高都为 0，实际节点量到 288 × 17px，位于窗口内。仅保留原生节点或延迟订阅都复现。[可见性跟踪](../../../shared/mio/progress/visibility.ts)在 iOS 收到这类首报时断开观察器，复用现有的节点量测。尺寸正常的离屏首报仍有效。当时加载原生 Motion 的模拟器逐帧确认首开和刷新都有揭示。移除换文动效后，[独立扫光回归](../../../scripts/mio-tests/text-motion.mjs)继续覆盖全零首报、扫光与停播清理。真机待测。

## iPhone Duo 系统栏竖排后内置导航仍在上下两端

2026-12-27，iPhone Duo 模拟器外屏，iOS 27.2，HBuilder V 5.41.2026122701-alpha，Vapor 字节码。最小工程沿用[首页和我的液态玻璃底栏](../../../pages.json)，再用 `uni.navigateTo` 打开详情。省略 `iosVerticalBarBehavior` 时顶部安全区为 82pt。在页面 `style` 设置 `"iosVerticalBarBehavior": "automatic"` 后系统栏移到右侧，右侧安全区为 84pt。首页 TabBar 仍在底部，详情返回按钮仍在左上。

Xcode 显示顶部为 `UniNavBarView`，底部为 `UniJSTabBarHostView` 承载的 `UITabBar`。同一模拟器用 Xcode 27.3 编译 UIKit 对照工程，由 `UINavigationController` 和 `UITabBarController` 管理时，返回按钮和标签自动移到右侧。参见 [Apple 对导航容器的说明](https://developer.apple.com/videos/play/tech-talks/111462/?time=159)。保留内置栏时沿用默认配置。需要侧边布局时按 [DCloud Duo 指南](https://doc.dcloud.net.cn/uni-app-x/tutorial/iphone-duo-adaptation-guide.html)使用自适应组件或自行布局。未验证内屏、分屏和真机。

## 升到 5.41 后普通列表页失去边缘回弹

2026-12-27，iPhone 17e 模拟器，iOS 27.2，Vapor 字节码。用 Xcode 读取首页原生滚动容器的 `bouncesVertically`，HBuilder V 5.38.2026112503-alpha 为开，5.41.2026122701-alpha 为关。[普通列表](../../../pages/component/list.uvue)用页面滚动，5.41 的 [pages.json 页面配置](https://doc.dcloud.net.cn/uni-app-x/collocation/pagesjson.html)中 `bounces` 默认关闭。无 Mio 的测试页也能复现，页内独立的 [scroll-view](https://doc.dcloud.net.cn/uni-app-x/component/scroll-view.html) 和 [list-view](https://doc.dcloud.net.cn/uni-app-x/component/list-view.html) 默认仍开启回弹。

要保留旧版 iOS 手感，在宿主 [pages.json](../../../pages.json) 的 `globalStyle` 内用 `APP-IOS` 条件编译设置 `"bounces": true`，单页可在 `style` 覆盖。用普通列表示例副本对照，视口高 753pt、内容高 1161pt 不变，重新编译后原生纵向回弹开关从关变开。[虚拟列表示例](../../../pages/component/list-data.uvue) 保持 `disableScroll: true`，内层列表仍开启回弹。这里只核对了模拟器原生属性，真机拖动手感、下拉刷新和其他平台未测。

## 模拟器和真机同时编译时多个 UTS 插件交替失败

2026-12-27，HBuilder V 5.41.2026122701-alpha，iOS UTS 扩展 1.6.0-2026122419，macOS 27.2 arm64，Xcode 27.3，Vapor 字节码。模拟器还在编译插件时启动真机调试，两边交替报动态库编译错误。日志提示无法启动 `clang-stat-cache` 或找不到预编译模块，单独运行该工具正常。该版扩展每次编译普通 UTS 插件前会清理两个目标共用的临时工程。在隔离目录编译真机 Motion，途中启动模拟器 Segmented，观察到 Motion 的工作目录消失，随后编译失败。

停止重叠的构建，清理目标的构建缓存，一次只编译一个 iOS 目标。即使提示项目编译成功，也要检查插件失败警告和基座里的动态库。串行复编真机目标的 Motion、Mask、Switch 和模拟器目标的 Slider、Menu、Wheel、Segmented、EdgeFade 均通过。另按[字节码规则](https://doc.dcloud.net.cn/uni-app-x/app-vapor.html#compiler-rule-version)核对自定义基座，5.38 的规则 2 与 5.41 的规则 3 不兼容。新 5.41 真机包已核对全部 10 个 Mio 动态库，未验证安装和运行。

## 首屏的 Tooltip 偶尔翻到锚点下方

2026-12-31，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 Pro / iOS 27.2 模拟器。独立工程带原生导航栏，打开页面即显示靠近顶部的提示。冷启动时 `safeAreaInsets.top` 为 62pt，组件挂载时 `pageBody.top` 偶尔只有 44pt，锚点坐标返回时已是 106pt。沿用挂载时的读数会多扣 18pt，导致上方空间被低估。

[Tooltip 定位](../../../components/mio-tooltip/core/position.ts)等锚点和气泡挂载后再开始量测，首次拿到有效坐标时确认安全区。宽度未变就复用尺寸，宽度变化才重新测量换行后的内容。[回归用例](../../../scripts/mio-tests/tooltip.mjs)覆盖这两种情况。重装临时基座并核对运行脚本后，18 次冷启动均显示在锚点上方，首次布局只报告一次。另已复测快速重开，真机与自定义导航栏待验证。

## 全屏轮播底部被原生标签栏遮住

2026-12-27，HBuilderV 5.38.2026112503-alpha，iPhone 17e 模拟器 iOS 27.2，Vapor。带导航栏和底栏的 390×844 页面，`getWindowInfo().windowHeight` 初始为 844，就绪后为 753。`pageBody` 的起点为 91，高度为 669。用窗口高度铺满时底部的海报缩略图被裁掉。

[页面尺寸](../../../utils/mio/components/page-viewport.ts)优先取有效的 `pageBody.height`，只为页面仍覆盖的安全区留白。轮播和示例使用同一读数。已对照普通页和带底栏的页面，收起再展开后缩略图完整。真机横屏与自定义底栏待验证。

## 裁剪头像指定 512 像素，实际文件为 513

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器，像素倍率 3。离屏画布按 171pt 布局时，画布和文件都是 513 × 513。改用 512 / 3 的小数布局，画布读数为 510 × 510，重新读图为 511 × 511。该基座调用 `toDataURL('image/jpeg', quality)` 得到 PNG。

[画布布局](../../../components/mio-image-cropper/core/crop-session.ts)先向上取整，按实际编码格式保存。[导出流程](../../../components/mio-image-cropper/core/export-file.ts)用 `uni.getImageInfo` 核对两边，偏离目标时用 `uni.compressImage` 指定宽高，再回读成品。不符则报错并清理，尺寸正确时直接交付。[示例页](../../../pages/component/image-cropper.uvue)实测头像 512 × 512、旋转和翻转后 16∶9 为 2048 × 1152，返回尺寸与文件一致。另在两倍屏 iPad A16 / iOS 27.2 模拟器验证头像直接交付原文件、3∶2 校正为 2048 × 1365。相册大图、真机格式与画质待验。

2027-01-02，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器，密度 3。整图回读、逐像素镜像再写回时，合成照片最右列仍保留原来的颜色。[导出流程](../../../components/mio-image-cropper/core/export-image.ts)改用一次 `setTransform` 合成旋转、镜像和位移，保留向上取整和成品复核。iOS Canvas 仍按原始方向解码，包内和缓存 JPEG 均可用 `open/read/close` 分段查 EXIF，跨过 65537 字节后仍能按位置读取。八种方向、跨段样本和 511、512、513、1024、2048px 镜像导出均核对尺寸、四个色块与四角。iOS 真机、旧基座和 HEIC 未覆盖。

## 切换主题后首次收起时尾文闪回旧色

2026-12-27，用户提供的录屏中，切到深色后第一次收起长文，只有第三行截断点以后的字短暂变黑。HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器复现。浅色下先展开、收起，切到深色后再展开、收起。按默认速度录屏，收起初段把尾文写入原先为空的行内 `text` 时，连续 5 帧显示旧字色。下一次收起正常。

旧版完全不透明时保留整段正文，渐隐开始时同步写入尾文和当前主题的 RGBA 字色。源码工程和独立包当时均未再出现黑帧。现在 [Text 收起](../../../components/mio-text/parts/expandable.uvue)只改变高度，落位后一次切换文字。复测仍要检查切换主题后首次收起的正文和操作颜色。

## 斜体标记在混排交界处出现深色条

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。给斜体嵌套文字设置半透明背景，中文与数字、字母、符号和表情相接时，分段底色重叠。去掉空格仍能复现。普通文字、仅加粗和外层代码框均正常。直接改用不透明底色会遮住相邻字形。

[标记底层](../../../components/mio-text/parts/mark-fill.uvue)按前景的字形、对齐和限行排版，用实色绘制标记，整层只合成一次透明度。操作文字只参与换行。复测明暗主题、带空格与无空格混排、换文、多行省略、收展和复制入口占位通过。真机字体、选择及点击命中待复测。

## 等宽代码混排时装饰线高低不齐

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。用 Menlo 显示「周六10:00出发」时，中文使用后备字体。系统按字体分别画线，数字下方的线比中文高，删除线也有轻微错位。关闭斜体仍可复现。

[Text 的静态代码](../../../components/mio-text/parts/native-code.uvue)只排版一份原文，单行时在代码框的左右内距之间画一条线。单行尾省略直接使用内容宽度。默认换行时只观察代码框高度，排成多行或尺寸不可用时恢复原生装饰线。多行省略、首部或中间省略、收展和跑马灯始终由系统画线，混排时仍可能有高低差。

明暗两种主题下，示例页的下划线均连续覆盖 310 个截图像素，厚度为 3 个截图像素。另测七档字号、三种对齐、窗口变窄后恢复、显式换行、单行省略和撤销装饰。真机后备字体、长按选择和触摸命中待验。

## 收起后行内操作残留旧色

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。浅色主题下收起长文，再切回深色并展开，「收起」保留了渐隐末帧的蓝色。普通文字、标记和代码都能复现。只切主题且保持展开或收起时颜色正常。

旧版渐隐结束时显式写回 `var(--mio-primary-text)`。深色 → 浅色 → 深色，同步收展和延迟 400ms 收展均恢复原色。现在[收展操作](../../../components/mio-text/parts/expandable.uvue)始终使用主题色类，已移除逐帧字色写入。真机待验。

## 嵌套文字设置透明度后仍然可见

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。外层 `text` 中嵌入另一段 `text`，给子段静态设 `opacity: 0.1` 或挂载后改为 `opacity: 0`，截图中仍显示原字色。同页对照把子段的 `color` 换成相应透明度的 RGBA，两种场景均生效。

旧版 Text 在 App 上通过调整字色、标记底色和操作色的透明度实现末行渐隐，放慢过渡截帧确认有效。当前[行内收展](../../../components/mio-text/parts/expandable.uvue)仅使用高度动画。

## 轮播首屏出现邻页

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor，iPhone 17e 模拟器 iOS 27.2。[全屏轮播](../../../pages/component/swiper.uvue)首次就绪时切换裁切节点的左右定位，选中页号仍是 0，屏幕却露出下一张海报。Motion 场景已走 iOS 路径，只检查页号与场景状态无法发现错位。

[页位外壳](../../../components/mio-swiper/parts/swiper-page.uvue)管理初始显隐、层级和触摸穿透。裁切层与内容层的四边只随转场几何变化，就绪状态不再改动 Motion 目标的布局。390px 宽时复测三页横坐标为 −390、0、390，首图与选中项一致。模拟器复测切换、折返和收起，真机首帧与高刷新率待验。

## 收起的子层看不见却仍然占位

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。32px 标题下嵌套初始收起的 80px 内容。挂载时直接写入 `height: 0px` 并撤销初始高度类，外层实测仍为 112px，后续展开时又加了一次子层的高度。

[Collapse](../../../components/mio-collapse/core/surface.ts) 保留初始零高度类，实际高度由行内样式覆盖。仅在量测失败需要恢复自然排版时撤销该类。独立包重装复测，初始、展开中、展开后和再次收起分别为 32、68、112、32px。真机待复测。Web 上[持续绑定初始值](web.md#展开结束后高度回到零)也会影响落点。

## 嵌套展开后外层再次起播

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。24px 标题下的 Text 从 60px 展开到 140px。子层提交末帧后，外层已跟随到 164px，`UniResizeObserver` 仍送达前一帧的 163.47px。外层再次起播，紧接着关闭动效并收起时，正文已经缩回 60px，外层仍有约 140px。

[Collapse 的嵌套联动](../../../components/mio-collapse/core/layout.ts)在 iOS 收到最后一个子层的完成通知后，等下一帧再校对自然高度，期间忽略过期尺寸。已知正文能全部放进保留高度时，挂载首帧也保留该高度。独立包连续 12 轮展开、立即收起和切换收起文案，外层均为 164 → 84px，没有额外过渡。未覆盖真机。

## list-view 跨段定位偶发短暂空白

2026-12-28，HBuilderV 5.41.2026122701-alpha，同一 iPhone 17e / iOS 27.2 模拟器。展开第一行后在第 5001 行、末尾、开头间重复定位并切深色。Mio List 和直接使用内置 `list-view` 的相同行模板都录到只有底色的帧。Mio 跳转间的空白画面到下一帧约 5～17ms，排除了冷启动，返回顶部仍保留展开内容。继续保留系统复用和定位，未加延迟补跳。

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17e、iOS 27.2 模拟器。用 1 万条混合高度数据，在开头、中间和末尾之间切换 `scroll-into-view`。逐帧看录屏，部分跳转时视口约有一帧只显示底色（本次约 13～17ms），随后目标行出现。相同行模板直接放进内置 `list-view` 也能复现。

[List](../../../components/mio-list/core/viewport.ts) 保留系统定位和复用，未增加定时补跳或遮罩。复测时用[数据示例](../../../pages/component/list-data.uvue)切到「一万条」，展开一行后交替点「到末尾」「到中间」，分别检查空白帧、定位结果和展开状态。模拟器录屏的帧间隔不能代表真机耗时，仍需真机对照快速拖动与程序定位。

## list-view 复用回调读到旧行的锚点

2026-12-27，HBuilderV 5.38.2026112503-alpha，Vapor 字节码，iPhone 17、iOS 27.2 模拟器。一万条数据从顶部跳到中间，在 `onReuse` 中读取行的父节点 ID，仍为旧下标 6，`nextTick` 后才变为 5000。按旧 ID 决定首线会把隐藏状态带到中间行。

[List](../../../components/mio-list/core/dividers.ts) 在回收时解除旧关联，同批复用合并到下一次提交后检查首行锚点。原地换序可能没有复用回调，数据首键变化时也需核对。模拟器复测换序、中段和返回顶部，真机仍需检查快速拖动时的衔接。

同环境按住「乙」，把「甲乙丙」反转。行和虚拟单元的 `nextElementSibling`、`nextSibling` 都返回了 `undefined`，按挂载顺序查找会漏掉新的下邻行。旧版通过父节点的 `children` 或下一单元锚点定位相邻行。现在 [ListItem](../../../components/mio-list-item/mio-list-item.uvue) 保留分隔线，让按压底色与线色相接，按下时无需查询相邻节点。

## 列表按压下沿用零模糊阴影仍有浅边

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 26.5 模拟器，3 倍屏。XCUITest 按住普通行，用与底色同色的 `box-shadow: 0 1px 0` 补齐下一行的顶线缩进。浅色主题下两端没有完全填实，目标范围外还多出 1 个物理像素的浅边。相同方式在 Edge 上边界清晰。

当时 [ListItem](../../../components/mio-list-item/mio-list-item.uvue) 使用 1px 顶线。把不接收点击的按压层下沿设为 `bottom: -1px` 后，复测明暗主题的普通行、带开关行和平铺行，从下行边界起的 3 行物理像素与按压色完全相同，第 4 行恢复组底色。透明底保留原来的范围。

## 允许列表溢出后首行和按压高亮盖住圆角

2026-12-31，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 27.2 模拟器。用「我的」页的三组列表复现。默认允许溢出时，首行没有顶线，原本用于遮挡上一行按压延伸的整行补色盖住了上圆角。按住末行时，独立矩形反馈层还会盖住下圆角。关闭溢出的对照组正常，但会同时裁掉控件和预览阴影。

[List](../../../components/mio-list/core/dividers.ts) 在原有首行检查时一并识别末行。[ListItem](../../../components/mio-list-item/mio-list-item.uvue) 当时只遮挡行间一条细边，首尾反馈层分别保留上、下圆角。本轮移除了跨行补色和遮挡，仍按首末位置裁剪反馈层。虚拟列表由视口裁切。试用 `--mio-list-radius: var(--mio-radius)` 后再从圆角属性引用该变量，Web 正常，模拟器上四角都变直。嵌套 `var()` 回退也有编译警告。分组改为直接传入具体长度，默认取 `MIO_RADIUS`。

XCUITest 按住首行、末行、单行、关线行和自定义 10px 圆角的行，核对深色冷启动和切换浅色。真机、其他系统版本及 Android 原生波纹需另测。

同环境复测带半透明底色的行。普通 `view` 保持 `overflow: visible`，先画矩形，挂载后再设置上方两个圆角，角外仍有矩形底色，角内颜色加深。改用行内圆角或关闭扁平化仍能复现。首帧已有圆角，再改成只有上方两个圆角时底色正常。

[ListItem](../../../components/mio-list-item/mio-list-item.uvue) 对带外部类或底色的行先保留分组四角，再用[行登记](../../../components/mio-list/core/dividers.ts)得到的首尾位置更新轮廓。模板引用就绪早于行登记，提前切换仍会漏色。行本身允许溢出，裁剪只加在反馈层上。模拟器复测外部类和行内底色，单行、首尾行和中间行均贴合轮廓，操作区和值插槽可以越过边缘。真机待验。

2026-12-31，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，独立安装包与本地编译的 Motion、Switch 插件，iPhone 17 / iOS 26.5 模拟器。移除跨行补色后，XCUITest 分别在浅色、深色按住首行、末行、单行和带操作区的中间行。3 倍屏截图中只有被按住的行变色，四角未越界，滑动取消与松手后恢复。`#action` 去掉右内距，开关轨道向右越过卡片边缘 13 个物理像素，向左伸出原轨道 14 个物理像素。默认内距与贴边两组双向拖动均无行高亮或额外行点击。结果仅覆盖默认自绘开关，真机、系统开关和裁切祖先仍需分别复测。

## 卡片的原生玻璃描边呈直角

2026-12-30，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 26.5 模拟器，3 倍屏。给普通卡片和原生玻璃卡片设置相同的 20px 圆角和 2px 描边。玻璃直接承载描边时，顶边从外壳左端开始，四角呈直角。改用外部类也能复现。原生玻璃引用无法像普通 `view` 一样通过 `style.getPropertyValue` 读出类上的圆角。

[Card 外壳](../../../components/mio-card/parts/card-surface.uvue)统一使用普通 `view` 接收根样式，玻璃放在内部。玻璃、封面和按压层只跟随[轮廓](../../../components/mio-card/core/outline.ts)。切换外部类时，在 `watchPostEffect` 中立即回读曾取得上一次的 20px，封面与 6px 外壳错开。等一次 `nextTick` 再读，复测 6px、12px、默认圆角和恢复，普通与玻璃卡片的封面边缘重合。按住交互玻璃可见系统形变，必要动效只显示即时底色。真机的玻璃回弹和边缘裁切待复验。

## 半像素顶线和底线的粗细不一致

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17 / iOS 26.5 模拟器，3 倍屏。在 List 与 Tree 直接指定 `height: 0.5px`，XCUITest 截图中普通顶线占 2 个物理像素，图标插槽后的顶线和树节点底线只占 1 个。

[useRowSurfaceStyle](../../../utils/mio/components/row-press.ts) 在分组容器读取一次屏幕倍率。将 0.5px 四舍五入到物理像素，至少取 1 个，再换算成布局尺寸。分隔线、实底延伸和透底内缩共用 `--mio-hairline-size`。Card 的两条结构线共用同一份 [hairlineSize](../../../utils/mio/components/style.ts) 结果。复测明暗主题，卡片与分组行的线均占 2 个物理像素。普通行、带开关行和平铺行的按压下沿与线同高，父子节点交界处两侧分别命中对应节点。真机与其他倍率待测。

## list-view 到顶下拉时外层页面先滚动

2026-12-27，同上环境。列表高 320px，放在可以纵向滚动的页面底部。XCUITest 从列表首项向下拖动，外层内容下移，刷新计数保持 0。列表内部上滑、点击和定位正常。

[数据示例](../../../pages/component/list-data.uvue) 改为独立页面，在 [pages.json](../../../pages.json) 上设置 `disableScroll: true`，列表填满剩余空间。相同方向下拉后刷新计数变为 1，触底失败后点页脚能从 12 条增加到 24 条。保持框架的原生滚动行为。需要同向嵌套时另测父子交接、回弹和连续刷新，暂未覆盖真机。

## 插槽卸载后父级没有收到计数事件

2026-12-26，HBuilderV 5.38.2026112503-alpha，iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。独立包的 [MotionTransition](../../../components/mio-motion-transition/mio-motion-transition.uvue) 关闭后重开，在插槽子组件的 `onUnmounted` 内发事件，父级收到 0 次。直接记录生命周期能看到卸载钩子已执行。相同页面在 Edge 159 Web VDOM 能收到该事件。

向父级报告卸载时用 [示例中的 onBeforeUnmount](../../../pages/component/motion/transition-content.uvue)，或在钩子内直接记录。模拟器复测完整退场的三个实例均收到一次卸载前通知，直接记录也各有一次卸载。中途折返的对照实例始终只挂载一次。未测真机和其他基座。

## 遮罩接近透明时点击穿透

2026-12-26，iPhone 17 Pro 模拟器、iOS 27.2。用 UIKit 的 `UIWindow.hitTest` 对照同一块触摸区域。直接修改命中视图的 `alpha` 时，0、0.001、0.005、0.009、0.01 都会点到下层，0.011、0.02、0.5 和 1 能命中。首次淡入、手动零进度拦截和退场末帧都可能遇到这个问题。

[Mask](../../../components/mio-mask/mio-mask.uvue) 保持外层可命中，内层禁用指针事件并单独改变透明度，两层均关闭扁平化。[Swift 合帧](../../../uni_modules/mio-native-mask/utssdk/app-ios/MaskOverlay.swift) 只接收内层引用。UIKit 测试宿主使用实际 Swift 条带实现，用测试窗口替代基座窗口入口。上述各档均命中外层，顶栏和底栏在透明时仍可命中，移除后恢复下层。

HBuilderV 5.38.2026112503-alpha，基座 5.38.101138，Vapor 字节码。独立发布包工程用 XCUITest 连续点按 17 次，覆盖零进度、0.005、全暗、透明、半暗、反向叠开、释放后点击底层、撤销 `keep-on`、初始显示、进退场折返和局部配置恢复。逐步截图与预期一致。基座页内命中与 Swift 条带分开验证，带插件的自定义基座、真机和其他 iOS 版本待复测。

## 按钮拖动取消后仍执行表单动作

2026-12-26，HBuilderV 5.38.2026112503-alpha，iPhone 17 模拟器 iOS 27.2，Vapor 字节码。轻拖后如果原生按钮仍绑定 `form-type`，即使拦下组件 `click`，表单仍会提交或重置。对照实验中，在 `click` 调用 `preventDefault()` 也挡不住原生提交。

用户录屏中，从[按钮示例](../../../pages/component/button.uvue)底部按钮上拉，松手后页底留白，从卡片空白处起手则正常。模拟器复现时，在 `touchend` 调用 `preventDefault()` 会中断页面回弹。仅放行 `touchmove` 仍会卡住。

2026-12-27，[Button](../../../components/mio-button/mio-button.uvue) 放行 `touchend`，拖动取消组件 `click`，不再临时改写 `form-type`。平台独立判断是否提交或重置。XCUITest 对照卡片、普通按钮、静态和交互玻璃、提交和重置按钮，上拉后页底均回到原位。连续上拉和明确横拖到按钮外松手，提交、重置和玻璃按钮点击均为 0。按钮内小幅横拖再松手，原生表单仍有响应，玻璃示例的组件点击计数保持为 0。加载期间不触发表单，解除后轻点正常。真机与系统打断待测。

## 系统按钮切换加载后截短原本放得下的标题

2026-12-26，同一模拟器。[原生按钮菜单](../../../uni_modules/mio-native-menu/utssdk/app-ios/MioButtonMenu.swift)把图标换成系统加载指示器时，固定原宽度可能让两字标题出现省略。先用 `sizeThatFits` 取得普通状态的宽度，图文按钮加载时再量一次，只从两侧内距均分多出的宽度，纯文字按钮仍在原宽度内居中显示指示器。

三档图文按钮分别核对加载、禁用和恢复，标题完整，宿主位置和宽度不变。另用[按钮菜单示例](../../../pages/component/button-menu.uvue)检查 112px 内的超长标题，保留系统的单行省略。其他系统版本与真机待测。

## 数值旁的单字符单位被裁切，标点间距过宽

2026-12-25，HBuilderV 5.38，iPhone 17 Pro 模拟器 iOS 27.2，Vapor 字节码。[步进器](../../../components/mio-stepper/mio-stepper.uvue) 的胶囊示例中，三档尺寸的单独 `%` 都缺少右下角。仅禁止文字和读数行收缩仍会裁切。仅在 iOS 的单字符后缀末尾附加零宽空格，让文字按字符串自然排版，避免给窄字符预留固定字宽。复测 `9%`、`95%`、`100%`、`W`、`s`、`m²` 和中英文混排均完整。其他 iOS 版本和真机待复测。

2026-12-26，HBuilderV 5.38、iPhone 17 模拟器 iOS 27.2、Vapor 字节码。按钮倒计时 `09.13` 的小数点几乎占了一位数字的宽度，关闭等宽小数秒后依旧如此。CountTo 的等宽金额 `¥1,234.56` 也有相同的标点间距问题，独立的 `%` 和 `W` 后缀会被裁切。对照自然测宽后，金额和 `11:09.13` 的分隔符间距收紧，单位完整，`/100` 保持原样。其他系统版本和真机待复测。

[共用测宽工具](../../../shared/mio/number-style.ts) 仅在 iOS 显示层给独立的单字符非数字文本追加零宽空格。[CountTo](../../../components/mio-count-to/mio-count-to.uvue) 的前后缀、[等宽数字](../../../shared/mio/tabular-number.uvue) 的符号、[倒计时标签](../../../shared/mio/count-down/count-down-label.uvue) 和步进器单位共用这个处理。保留已有数字格和滚动列宽，避免把零宽空格带入编辑值、插槽、事件和无障碍文案。

## 径向渐变编译通过但原生背景只有底色

2026-12-25，HBuilderV 5.38.2026112503-alpha、iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。在同一页的四个 30px 高原生视图上分别设置横向线性渐变、带椭圆参数的径向渐变、简写径向渐变和多色标线性渐变。两组线性渐变正常，两个 `radial-gradient` 均只显示原底色，构建无告警。同页 `image` 可以显示内嵌 PNG。

[Progress 的原生雾层](../../../components/mio-progress/parts/progress-plane.uvue)用与 Web 相同的椭圆参数生成[小尺寸索引图](../../../components/mio-progress/core/platform/texture.ts)，复用透明度，换色只更新色表。基础档直接绘制线性渐变。独立示例和安装包在该模拟器上能显示雾层。此结论限于上述原生视图和基座，其他系统、真机和后续基座需分别复测。

## 运行中切换作用域插槽和按钮加载状态

2026-12-24，HBuilderV 5.38.2026112503-alpha、基座 5.38.101138，iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。在同一个实例上通过 `<template v-if="show" #default="{ totalSeconds }">` 增删作用域插槽，使用 `<slot>默认内容</slot>` 时一直显示初始分支。只有一个文字节点的测试组件也能复现。改用 `<slot v-if="slots.default" ... />` 和独立的 `v-else` 默认展示后，[CountDown](../../../components/mio-count-down/mio-count-down.uvue) 可双向切换。分钟格式下，新挂载的插槽和常驻插槽显示相同总秒数，移除后恢复分钟读数。

同一工程中，[按钮](../../../components/mio-button/mio-button.uvue)的 `loading` 从真变假，依赖 `onBeforeUpdate` 恢复计时刷新时，文字会停在初始的 20 秒。让[计时逻辑](../../../shared/mio/count-down/use-count-down.ts)直接监听刷新方式后，结束加载就能显示当前余量并逐秒减少。Web VDOM 仍需在更新前核对非响应式插槽的增删。复测后台到期、切页换目标和恢复。iOS 真机、Android 和鸿蒙运行待测，微信另有[条件插槽限制](weixin.md#条件默认插槽与图片换源)。

2026-12-25，同一模拟器补测离页后异步挂载首个倒计时。注册 `onPageShow` 当场收到回调，此时所属页仍在栈底。改为注册后核对页面栈，返回前不发完成事件，返回后各结算一次。参见[Web 对照](web.md#列表卸载后页面显隐回调继续增加)。

## 数字和同名字符串混排时重排后出现重复项

2026-12-24，HBuilderV 5.38.2026112503-alpha，基座 5.38.101138，iPhone 17 Pro / iOS 27.2 模拟器，Vapor 字节码。在同一页并排显示持续复用和每次新建的 [TagGroup](../../../components/mio-tag-group/mio-tag-group.uvue)。用 `[0, '0', '', 1, 2]` 作为选项标识，直接按原值绑定 `key`。倒序后复用组多出一项数字零，再恢复顺序、删除首项并头插新项时，旧项仍可见。新建组始终为五项。

[选择逻辑](../../../components/mio-tag-group/core/selection.ts)为渲染键加上类型前缀。选中集合和事件保留原值，旧节点提交时使用渲染当时的标识。两组复测倒序、恢复顺序、换项和多选上限，标签数量、顺序和对勾一致。尚未核对 iOS 真机，其他渲染器需分别验证。

## 切回圆角或禁用样式时出现旧底色

2026-12-24，HBuilderV 5.38.2026112503-alpha，基座 5.38.101138，iPhone 17 Pro / iOS 27.2 模拟器，Vapor 字节码。[跨页多选示例](../../../pages/component/tag.uvue)先选中三项，再清除其中两项并改用小圆角，恢复胶囊后已取消项的旧底色和描边重新出现，对勾和选中值正确。单独的 Tag 和普通 `view` 都能复现。

普通 `view` 对照先用圆角类和内联紫色，再移除圆角类并设置灰色，最后仅恢复圆角类。静止后底色变回紫色。切换透明度类也能复现。仅重建同值的样式数组或对象无效。把圆角或透明度与配色一起绑定到内联样式后，恢复时底色保持灰色。

[Tag](../../../components/mio-tag/mio-tag.uvue) 在 iOS 用内联样式处理可变圆角、禁用透明度、默认描边、字号与折行。正文颜色从蓝色改为绿色后单独切换折行也会触发旧色，保持正文类名稳定可避免恢复旧字色。

同环境下，从蓝底改为绿底，再添加或移除外部透明度类，底色会回到蓝色。描边标签改为渐变再切回无色淡底也会带回旧边框。[标签外壳](../../../shared/mio/tag-surface.uvue)记录当前节点首次使用的行内属性名。类名改变时清空这些属性，下一次 Vue 更新按当前值回填，最后应用 `root-style`。换成玻璃或普通节点时重新记录。复测换色、描边、渐变、禁用、外部样式覆盖与撤销、玻璃和拆换选项，与相同参数的新建实例对照。升级基座后要复测类名往返。未验证真机或逐帧闪烁。

## 竖排中的长标签把关闭按钮挤出容器

2026-12-24，HBuilderV 5.38.2026112503-alpha，基座 5.38.101138，iPhone 17 Pro / iOS 27.2 模拟器，Vapor 字节码。[标签示例](../../../pages/component/tag.uvue)中，带星标和关闭按钮的标签在 346px 的卡片内实测宽 394px。单行省略和多行换行都发生在错误的宽度上。换成 250px 的普通竖排仍占 298px，同宽横排则能收缩至 250px。

5.38 App 的 [`max-width` 不支持百分比](shared.md#space-的换行与内容尺寸)。竖排下仅给靠左的标签及正文设置 `flex-shrink: 1` 和 `min-width: 0` 仍会超宽。[Tag](../../../components/mio-tag/mio-tag.uvue) 在 App 上用 `align-self: stretch` 的横向容器承接可用宽度，里面的标签按内容收缩，缩放动效仍以标签自身为中心。复测时卡片内正文宽 290px，关闭区宽 28px，标签总宽 346px。另核对了 156px 窄列、250px 横竖排、连续字母数字、混排和隐藏再恢复。运行结果仅覆盖上述模拟器，其他 App 端和真机仍需复测。

## Tag 切到渐变时胶囊短暂变成小圆角

2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器。在[标签交互预览](../../../pages/component/tag.uvue)保留胶囊和选中态，从「成功」切到「渐变」，再切到「警告」。同屏对比复用和新建的标签，复用项切入渐变时先出现小圆角，切回单色时还可能闪过灰底。两项静止后相同，需逐帧看切换过程。

切换渐变时更换外壳类名，触发了[首帧样式清理和回填](#切回圆角或禁用样式时出现旧底色)，圆角和底色会一起被清空。[Tag](../../../components/mio-tag/mio-tag.uvue) 在 iOS 保持普通外壳类名稳定，把渐变裁切、边框占位和圆角一起写入行内样式。保留渐变独立层和外部类名切换的兼容处理。浅色下对照实底、淡底、描边和自定义圆角，深色下用示例页定时切色、取消和重选，未再看到小圆角或灰底闪帧。旧基座和真机待验。

## 渐变切回单色后仍显示旧背景

2026-12-28，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2 模拟器。Button 在渐变、单色、默认主色间往返并切换深色。分别使用现有独立层和仅复用同一背景层的临时版本，最终绿色与同页新建实例一致。保留独立层兼容下述 5.38 场景。此对照未覆盖 Avatar、Tag 的全部分支和真机。

2026-12-24，HBuilderV 5.38.2026112503-alpha，基座 5.38.101138，iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。用户截图中选中「成功」，实底标签仍显示蓝紫渐变。用[标签示例](../../../pages/component/tag.uvue)定时切换复现，选色值和前景色均已更新。同屏普通 view 对照中，省略 `background-image`、赋空串、设为 `none` 或用 class 恢复 `none` 都留下旧渐变。单独移除绘制渐变的子节点可恢复单色。Web 对照未复现。

[Tag](../../../components/mio-tag/mio-tag.uvue) 只在显示渐变时挂载不接收触摸的背景层，外壳按实际圆角裁切，内容与关闭区保持挂载。先选「成功」「警告」，再选「渐变」并取消选中时，仅用 class 恢复中性色还可能露出先前的绿色，图标也会沿用旧色。[配色逻辑](../../../components/mio-tag/core/appearance.ts)在实底未选中时显式写入主题中性底色与前景色。

模拟器明暗主题复测渐变与单色往返、取消与重选、描边、直角外壳及玻璃。升级基座后需再次比对实际像素，[模板测试](../../../scripts/mio-tests/tag.mjs)只能检查节点生命周期和样式值。修复后尚未复测 iOS 真机、Android、鸿蒙和微信运行时。

2026-12-26，HBuilderV 5.38.2026112503-alpha，iPhone 17e / iOS 27.2 模拟器，Vapor 字节码。[Avatar](../../../components/mio-avatar/mio-avatar.uvue) 从渐变切到纯色或撤销局部配置后，前景色已更新，旧渐变仍在。改为在内裁切层中单独挂载渐变，切换背景时保留内容和图片节点。同屏对照新建头像，复测单色、默认底色、重新添加渐变、描边和坏图回退通过。Web 用 Edge 159 复测，iOS 真机及其他端运行时待验证。

## 嵌套文字能标记字形，代码底框需要独立排版

2026-12-23，HBuilderV 5.38.2026112503-alpha、模拟器基座 5.38.101138、iPhone 17 Pro / iOS 27.2，独立工程 Vapor 字节码。对同一串中英文设置 Menlo、背景、左右内距和圆角，嵌在 `text` 里的 `text` 能显示字形背景和字体，未显示外层文字可以呈现的留白与圆角。

[Text](../../../components/mio-text/mio-text.uvue) 的 `mark` 使用内层文字，让背景在各行末尾截止，保留独立的展开入口。`code` 直接装饰外层文字，按对齐方式设置 `align-self`，横向内距同时参与量测。复测明暗切换、长编号换行、首尾保留的中间省略、受控收展和停播后的短文对齐通过。iOS 真机的字体替换、原生选择和操作命中仍需复测。

## Flex 容器的 gap 未生效

2026-12-22，HBuilderV 5.38.2026112503-alpha、iOS 模拟器基座 5.38.101138、iPhone 17e / iOS 27.2，Vapor bytecode 独立工程。用新包名排除缓存。横向 Flex 容器放两个 50px 宽的 view，内联和 class 设置 `gap: 12px` 均紧贴，动态从 0 改为 24px 也无间隔。改为第二项 `margin-left: 12px` 后间距正常。纵排、112px 宽换行、插槽内自定义组件、嵌套也未出现预期间距。class 中的 `row-gap` 和 `column-gap` 有非标准属性警告。

同日通过 HBuilderV 官方运行界面选择 iPhone 17e 标准基座，在主工程临时页复现。固定父宽 240px、数字样式、运行时 setProperty 写入行列间距均未拉开子项。同一回调写入的左外边距 8px 生效，第二项单独设置 12px 左外边距也生效。IDE 对 gap 简写展开的行列属性同样报警。独立编译脚本无法单独解释此现象，具体原因待查。

2026-12-28，5.41.2026122701-alpha 同设备和 Android 15 模拟器复测。横排换行时 `column-gap` / `row-gap` 从 12 / 9 改为 24 / 16，竖排 18、归零和恢复均生效。内层间距保持 7px，244px 等宽布局的单项由 116px 变为 110px。[Space](../../../components/mio-space/README.md) 现已统一使用容器间距。移除单项组件后的混合尺寸与长文复测见[多端对照](shared.md#space-的换行与内容尺寸)。

## 模拟器覆盖安装后仍显示旧页面

2026-12-22，HBuilderV 5.38 Alpha，Vapor 字节码，iPhone 17 Pro 模拟器，iOS 27.2。独立验证[分割线](../../../pages/component/divider.uvue)时，两份测试基座沿用相同应用标识和版本。入口脚本内容、页面标题与文案均已变化，覆盖安装并重新启动仍显示首次安装的页面。只在新建的临时模拟器上卸载测试基座再安装，两份页面均显示各自的新标题和内容。缓存层级未定位，未验证真机和常规热更新。复测前可先核对独有的页面文案，避免误判代码未生效。

## 隐藏文字后同色阴影也消失

2026-12-23，HBuilderV 5.38.2026112503-alpha，iPhone 17 Pro、iOS 27.2 模拟器，Vapor 字节码。用 51px 字号、76px 行高的数字同屏对照。文字颜色完全透明时，即使 `text-shadow` 指定不透明颜色，阴影也不可见。保留 12.5% 的文字不透明度时，柔化轮廓中仍有清晰的笔画。仅把文字上移、阴影反向下移时，超出文字框的阴影被裁切。

[CountTo 排版](../../../components/mio-count-to/core/layout.ts)在滚动窗口外绘制实字，用等量反向偏移将同色阴影投回原位。把偏移量和模糊半径计入文字框高度与底部内距，保留窗口裁切。录屏逐帧检查浅底黑字、深底橙字、红底白字，轮廓随数字移动，恢复清晰后移除柔化节点。此结论仅覆盖该版本的 iOS 模拟器，iOS 真机、Android 与鸿蒙仍需复测。

## 在已有兄弟节点之前插入的内容占位但不可见

2026-12-24，HBuilderV 5.38.2026112503-alpha，iPhone 17 Pro、iOS 27.2 模拟器，Vapor 字节码独立页。横向容器使用 `justify-content: space-between`，在两个常驻子项之前用 `v-if` 插入普通色块和带徽标的图标。切换后常驻项的位置已变化，前两项留白。移除再插入仍能复现。单独给父容器或条件节点设置 `:flatten="false"` 未解决，直接将条件节点追加到行末时可见。

同页改用常驻外层容器、在容器内切换唯一子项，或改用 `v-show`，反复开关后均可见。消息数量的场景保留 [Badge](../../../components/mio-badge/mio-badge.uvue) 实例，直接更新 `value`，从 0 改为正数时锚定和独立徽标均能入场。未定位到具体渲染环节，不能外推到所有条件分支。升级基座后需复测首项插入、尾部追加和移除重开，真机与其他平台未验证。

2026-12-29，HBuilderV 5.41.2026122701-alpha，iPhone 17、iOS 26.5 模拟器，Vapor 字节码。[Card 外壳](../../../components/mio-card/parts/card-surface.uvue) 允许溢出后，用脚本触发按压，在插槽前用 `v-if` 插入反馈层。按压类已生效，白底取色仍为 `#ffffff`。改用 `v-show` 保留首个节点，运行中开启 `hover` 后按下取色为 `#f0f0f0`，关闭反馈时动态添加的卡头也可见。外部类切换圆角时，当帧可能仍读到旧值，改在按下时读取。真机仍需复测实际触摸、换类和玻璃切换。

## 徽标紧贴行边缘时顶部和右侧被切平

2026-12-23，HBuilderV 5.38.2026112503-alpha，iPhone 17 Pro、iOS 27.2 模拟器，Vapor 字节码，独立安装 Mio UI。把 44px 铃铛放在无内距的行末，使用 [Badge](../../../components/mio-badge/mio-badge.uvue) 的自定义角标显示 11px 字号的 CountTo。Badge 根节点已设置 `overflow: visible`，超出上方和右侧的 4px 仍被外层行裁切。

同屏对照四种布局，只有原始行被裁切。给行设置 `overflow: visible`、加 8px 内距或同时设置均可显示完整轮廓。[CountTo 示例](../../../pages/component/count-to.uvue)给角标周围留出空间后显示完整。保留数字窗口自身的裁切，先排查包含角标的祖先。滚动容器仍应保留自己的裁切范围，必要时在容器内为角标预留空间。待 iOS 真机与其他平台复测。

## 头像装饰圈底部被滚动内容裁切

2026-12-20，HBuilderV 5.38，iPhone 17 Pro、iOS 26.5 模拟器，标准版 Vapor 独立工程。使用[头像组示例](../../../pages/component/avatar-group.uvue)的第二个自定义成员，48px 头像外的 54px 蓝圈底部被切平。外层裁切区高 86px，内部轨道高 70px、下移 8px。虽然外层仍有余量，装饰超出的 3px 在轨道底部消失。

[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)将上下各 8px 的绘制空间计入滚动轨道的高度，在轨道内部下移成员，同时保持裁切区的负偏移。头像和按钮仍同高，整组对外占高仍为 70px。保留横向裁切，防止成员从收拢箭头右侧露出。

同一模拟器截图核对了 48px 折叠、展开和 64px 折叠三种情况，蓝圈底边均完整。Android 12 真机 Lite 独立工程也复测了 48px 的折叠、展开和再次收起。[组件回归](../../../scripts/mio-tests/avatar-group.mjs)检查装饰位置与命中原点。iOS 真机和超出预留范围的自定义装饰仍需另行验证。

## 头像组在开合时先挤到一起再跳位

2026-12-31，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17、iOS 26.5 模拟器。12 人组从 4 个头像和 `+8` 展开时，头像先向中间挤，箭头到最后一帧才跳到右侧。横滑到队尾再收拢，成员几乎全消失。加载项目原生 Motion 后复现，使用脚本回退时未复现。

[模板样式](../../../components/mio-avatar-group/core/styles.ts)曾在终点坐标上预置初始 `translateX`，同一节点又由[原生 Motion](../../../components/mio-avatar-group/core/motion.ts)从相同偏移开始播放。只去掉模板位移，对照录屏中的挤压和末帧跳变就消失了。保留静态坐标与初始透明度，让 Motion 独立写位移和缩放。

用 XCUITest 在同一模拟器点按计数、滑到队尾收起、重新展开、插入和移除。逐帧对照确认位置连续。另验脚本回退和快速折返。复测时要确认基座加载了原生插件，并检查起始帧、收尾帧和队尾回弹期间的按钮。真机手感仍需实测。

## 模板引用已就绪，动画仍直接跳到终点

2026-12-20，HBuilderV 5.38，iOS Vapor。用户反馈真机上头像组展开、收拢和成员增删都没有动画。在 iPhone 17 Pro、iOS 26.5 模拟器的独立工程复现。第一个 `nextTick` 已拿到模板引用，读取 `node.id` 始终为 `undefined`，同一节点的 `node.getAttribute('id')` 能读到模板 ID。继续等待 100ms 也没有改变。旧逻辑因此在创建 Motion 场景前直接落位。

[头像组](../../../components/mio-avatar-group/core/motion.ts)用 `getAttribute('id')` 建表，按成员的稳定 ID 配对。向中间插入第 7 人时，布局顺序是 1、2、7、3、4、5，引用顺序仍为 1、2、3、4、5、7。不要在缺少 ID 时按下标配对。先对照引用、属性与预期 ID，再决定是否需要等待挂载。

模拟器在 Lite 脚本路径和已链接插件的标准版 `ios` 路径均量到四种操作的多个中间位置。标准版缺少插件时也验证了脚本回退。[回归测试](../../../scripts/mio-tests/avatar-group.mjs)使用只提供 `getAttribute` 的模拟节点，检查中途折返与插入项透明度。原真机仍需复测。

## ⑧ 提高 z-index 后内容仍被盖住

2026-11-25，用户真机反馈。iOS Vapor 中，分段器内容在静态父级内部设相对定位和 `z-index: 3`，仍被父级的兄弟滑块（绝对定位、层级 2）遮挡。

[分段器](../../../components/mio-segmented/mio-segmented.uvue)将需要相互压盖的层放到同一父级，按压高亮、滑块、内容依次为 0、1、2。验证滑块移动经过文字和图标时的遮挡关系，先看节点树再调层级。

## 冷启动偶发回退到通用手势

2026-12-18 至 19 日，iPhone 17 Pro、iOS 26.5 模拟器，HBuilderV 5.38 调试构建。自绘单把手量完行程才切到[跟手视图](../../../shared/mio/follow-view.uvue)，触摸区、把手、色条的模板引用偶尔晚于 `mounted` 就绪。先核对基座与组件模式。原生能力不可用、渐变和区间滑块等场景使用通用手势可能完全正常。

仅 iOS 的 `thumbOnly` 在缺节点时等一次 `nextTick`，卸载后放弃连接。再次缺失时走原有回退。冷启动先读 `motionPath`，再测按压、点选、松手、系统控件切回自绘。见[模拟器回归](../../../docs/mio-motion.md#slider-基线与真机对照)，该项尚无 iPhone 真机结论。

## 缩放结束时闪回一帧

2026-12-17，用户 60fps 录屏出现 `1 → 1.18 → 1`，透明度已到终值。30fps 录屏没有捕捉到。iPhone 17 模拟器连续四次复现，图层探针观察到重挂内容时 Vapor 布局把模型层的变换写回起点，动画移除后旧值短暂露出。

[iOS 执行层](../../../uni_modules/mio-native-motion/utssdk/app-ios/MioMotion.swift)让有限动画保留末帧。自然结束时同一事务内写回负责的属性、移除自己的动画，再通知脚本。中断则保留当时画面。关闭探针后模拟器连续八次入场未再闪回。用[原生回归](../../../scripts/mio-tests/motion-ios.swift)复测中途改写、反向和其他通道，录屏逐帧核对尾部。详见[原始排查](../../../docs/mio-motion.md#2026-12-17--入场结束时闪回起始缩放)。

## 位移和外观不同步

以下现象来自 iOS 模拟器，需区分目标层。

- **同一层同时有关键帧和过渡。** 2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2。迁移前验证码的 `transform` 同时有 300ms 的过渡和关键帧。只移植关键帧曲线 `[.16, 1, .3, 1]` 时，100ms 已移过约 260px。用同一张 288px 的离线拼图录制原版，手动刷新和失败换题在滑入 100、150、250、300ms 时分别露出约 89、149、245、265px。[Motion 版](../../../components/captcha/captcha-flow.ts)只用这些读数校准滑入曲线。换题时旧题向右移出，新题从左侧进入。[回归测试](../../../scripts/test-captcha.mjs)对照这些位置并核对首开和刷新。实机仍需复测。
- **平移时切换扫光文字的布局。** 同一环境下，旧题滑出时关闭 `shimmer` 会从字宽切到整行宽，录屏中原生字形被横向拉宽。[提示文字](../../../components/captcha/index.uvue)保留原排版至旧题卸载，新题落位再扫光。检查刷新和关闭的中间帧。

- **静态平移与原生位移重复。** 2026-12-29，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17e / iOS 27.2。验证码拖动时只有圆钮移动，松手才显示色带。样式预置 `translateX(-288px)`，原生 Motion 再从 −288px 起步时，图层实际左缘为 −576px。脚本回退没有重复偏移。[色带与拼接图](../../../components/captcha/index.uvue)改用 `left` 定位，[Motion](../../../components/captcha/captcha-drag.ts)只写和圆钮一致的 0 至 248px。用原生插件录屏复测拼图、拼接、旋转和纯滑动，色带在拖动期间连续跟随。标准基座复测拼图与纯滑动，真机待测。
- **阴影留在原地。** 直接改带 `box-shadow` 的图层变换，内容移动而阴影未跟随。移动外层容器，阴影放在内部。检查大幅移动时的阴影、圆角、裁切和命中区域。见[首轮接入](../../../docs/mio-motion.md#2026-12-17--第一条播放链路)。
- **开关滑钮变宽时回跳。** Vapor 布局可能重置容器位移。此处移动内层绘制节点，外层负责尺寸。普通开关测拖开、拖关和竖滑让位，带文字的开关走通用手势作对照。见[首版联动回归](../../../docs/mio-motion.md#首版联动回归)。

`owner?.$nextTick` 在 iOS Vapor 5.38 可能缺失。需要等待当前组件更新时保留 Vue `nextTick()` 回退，参见[微信重进](weixin.md)。更改原生插件后用含新版插件的基座验证。

## 解锁瞬间扫光提示横向拉宽

iOS App 用户截图中，验证码滑动提示在解锁过渡帧横向铺满轨道，系统与基座版本未提供。[原生渐变](../../../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionGradient.swift)卸载时会恢复字形位图。旧版停播同时把文字从内容宽改为整行宽，可能在重绘前拉伸旧位图。脚本确认了布局切换，未捕获原生图层时序。

[Text 扫光](../../../components/mio-text/parts/shimmer.uvue)在 iOS 上统一用横排容器对齐，正文按内容占宽，超宽可收缩换行。[回归用例](../../../scripts/mio-tests/text-motion.mjs)模拟隐藏同时停播、恢复、缩窄和再次起播。真机需分开复测验证码锁屏和 Text 示例手动停播，逐帧检查字形、居中与靠右对齐、窄屏换行。

## 横向步骤条已选中末项，滚动区仍显示开头

2027-01-01，HBuilderV 5.41.2026122701-alpha，Vapor 字节码，iPhone 17、iOS 27.2 模拟器。[Steps](../../../components/mio-steps/mio-steps.uvue) 的横向 `scroll-view` 中只有一层行容器，内部六项各宽 96px。只设项宽时，写入 `scroll-left` 后选中状态已到末项，画面仍从第一项开始。

给行容器明确设置总宽 576px 后，初始选中末项、先显示第一项再切换第四或第六项都进入可视区。等宽列表可以直接用项宽乘项数，普通自适应布局不设置总宽。变宽项、嵌套横滚和 iOS 真机需独立复测。
