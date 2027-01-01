# Web / H5

区分开发版、发行构建、浏览器和渲染器。iPhone Safari 走这里。App 内的原生手势见 [iOS](ios.md) 或 [Android](android.md)。

## 固定行距菜单在 3 倍屏上逐行偏移

2027-01-01，HBuilderV 5.41.2026122701-alpha 独立安装包，macOS 无头 Edge 模拟 3 倍屏。Web VDOM 和 Vapor 下，52px 行距拆成内容和 2/3px 轨道后，实测分别为 51.328125px 和 0.65625px。每条线少 1/64px，80 行连续分隔时末行起点比滑选坐标提前 1.234375px。

[MenuRows](../../../components/mio-menu/parts/menu-rows.uvue) 保留完整行高，用同一线高的负下外边距抵消轨道占位。两种渲染器复测 80 行总高 4160px，末行起点 4108px。移动浏览器和 App 真机待测。

## 列表换序后分隔线缩进仍跟随旧行

2027-01-01，HBuilderX 5.41 隔离工程，Chrome 无头触摸仿真。Web VDOM 和 Vapor 将默认插槽中带稳定键的三行反转后，内容已移动，第二条线仍沿用旧末行的 0px 缩进。仅依赖 List 的更新回调会漏掉插槽独立换序。

[普通列表](../../../components/mio-list/core/cells.ts) 只监听网格直属子节点的增删和移动，离开普通模式时断开观察。两种渲染器在 375px 浅色和 320px 深色下复测，反转后末行缩进恢复到 16px。按住时头插、删除和取消均正常，移动浏览器真机待测。

## 纵向分段器禁用后仍挡住页面滚动

2026-12-30，HBuilderV 5.41.2026122701-alpha，独立安装包，macOS 无头 Edge 159，375 × 844 模拟触摸。Web VDOM 下启用纵向排列再禁用整组，从当前项上滑 70px，页面滚动 0px。触摸回调虽已停止处理，选中项仍带有 `touch-action: pan-x`。

[分段器](../../../components/mio-segmented/mio-segmented.uvue)仅在滑块可见、允许拖动且为纵向时给当前项添加该类。Web VDOM 和 Vapor 复测同样的手势，禁用时页面均滚动 55px，启用后仍能纵向选段。另有[内容宽度未就绪和单项禁用用例](../../../scripts/mio-tests/segmented.mjs)。移动 Safari 和 Android 浏览器真机待测。

## 按住菜单行时清空选项，退场只剩空面板

2026-12-29，HBuilderV 5.41.2026122701-alpha，独立安装包，macOS 无头 Edge 159，375 × 790。打开有 3 行选项的 [ButtonMenu](../../../components/mio-button-menu/mio-button-menu.uvue)，用鼠标按住首行，再用 `splice(0)` 原地清空选项。只保留 `computed` 上一次计算结果时，Vapor 退场仍有 3 行，VDOM 从面板还高 156px、透明度仍为 1 的那一帧开始就只剩 0 行。直接赋值空数组或松开后再测容易漏掉。

[手势监听](../../../components/mio-menu/core/menu-gesture.ts)可能在渲染前同步求值，最近一次计算的布局还未显示。[菜单导航](../../../components/mio-menu/core/navigation.ts)在渲染完成后记录布局引用，退场期间沿用这份布局，重新打开读取当前选项。两种渲染模式逐帧复测，3 行都保留到面板移除，松手没有提交选择。另有[按住时换源并禁用、反向打开和迟到结果回归](../../../scripts/mio-tests/submenus.mjs)。移动浏览器真机待测。

## ContextMenu 撤下预览插槽后仍有空白浮层

2026-12-29，HBuilderV 5.41.2026122701-alpha，独立安装包，macOS 无头 Edge 159，390 × 844 模拟触摸。长按打开 [ContextMenu](../../../components/mio-context-menu/mio-context-menu.uvue)，只切换 `<template v-if="showPreview" #preview>`。通过 `onBeforeUpdate` 判断插槽是否存在时，VDOM 能恢复原卡，Vapor 发行版的预览内容消失后原卡仍隐藏，菜单和遮罩继续显示。

让自绘 Popover 的 `v-if` 直接读取 `slots.preview != null`，由卸载流程释放请求。两种渲染模式均复测撤下插槽、再次长按、恢复插槽后换卡重开。原卡恢复，已展示的菜单只发一次 `close`，无插槽时没有打开。此处判断整个具名插槽是否存在，插槽内的数据为空时由调用方同步清空菜单选项。移动浏览器真机待测。

## Slider 只切换自定义把手时延迟显示

2026-12-31，HBuilderV 5.41.2026122701-alpha，独立安装包，macOS 内置浏览器。只切换 `<template v-if="custom" #thumb>` 时，依赖 `onBeforeUpdate` 的 [Slider](../../../components/mio-slider/mio-slider.uvue) 在 Web Vapor 发行版仍显示默认把手，切换刻度后才更新。Vapor 用 `computed` 直接读取插槽，VDOM 保留更新钩子。两版均复测单独添加、移除把手和拖动到两端，切换即时生效，提交值分别为 0 和 100。[回归用例](../../../scripts/mio-tests/slider-eligibility.mjs)覆盖不触发更新钩子的情况。移动浏览器和 App 真机待测。

## 外部类设置的圆角在长按浮起时消失

2026-12-29，HBuilderV 5.41.2026122701-alpha，Mio UI 独立安装，Web VDOM 和 Vapor 发行版，macOS 无头 Edge 159，375 × 790 模拟触摸。给 [PopoverTrigger](../../../components/mio-popover-trigger/mio-popover-trigger.uvue) 的 `root-class` 设置 `border-radius: 24px` 和 `overflow: hidden`。外壳的默认作用域规则可能覆盖调用方的裁剪。即便静止时已正确裁剪，浮起后内层仍读到 `0px` 和 `visible`。同样的规则改用 `root-style` 则正常。

Web 的 `element.style` 只反映行内声明。降低外壳默认样式的选择器权重，浮起前用 `getComputedStyle` 补齐外部类提供的圆角和裁剪，再放开外壳。两种渲染模式复测，浮起时内层均为 `24px` 和 `hidden`，回落后由外壳恢复裁剪。[回归用例](../../../scripts/mio-tests/popover-trigger.mjs)验证整轮只读取一次，行内样式已给全时跳过读取。移动 Safari 和 Android 浏览器真机待测。

## 5.41 Web Vapor 能滚动和分页，下拉不触发刷新

2026-12-28，HBuilderV 5.41.2026122701-alpha，同一份源码分别构建 Web VDOM 和 Vapor 发行版。macOS 无头 Edge 159.0.4402.72，390 × 844，DPR 2，模拟单指触摸。列表停在顶部，从视口内下拉 280px，分 15 次移动，松手后等 1.35s，读取示例数据。

| 场景 | VDOM | Vapor |
| --- | --- | --- |
| [整页](../../../pages/component/refresh-scroll-full.uvue)、[局部](../../../pages/component/refresh-scroll-local.uvue)、[Sheet 消息列表](../../../pages/component/demo-refresh-scroll-sheet.uvue) | 各从第 1 批变为第 2 批 | 各停在第 1 批 |
| [虚拟列表的分页模式](../../../pages/component/list-data.uvue) | 已刷新 1 次 | 已刷新 0 次 |
| 整页随后上滑到底 | 24 → 48 条 | 24 → 48 条 |

[官方 Web 说明](https://doc.dcloud.net.cn/uni-app-x/web/#vapor)列出了 `scroll-view` 的下拉限制。表中为改前对照，`list-view` 一行只代表本仓实现的实测结果。两个容器在 Vapor 下的 `tagName` 都是 `DIV`，[uniTagName](https://doc.dcloud.net.cn/uni-app-x/api/dom/unielement.html#unitagname) 分别为 `SCROLL-VIEW` 和 `LIST-VIEW`。

[Vapor 手势](../../../shared/mio/refresh-vapor.ts)只在顶部单指纵向下拉时接管，松手仍过线才交给[共享请求](../../../shared/mio/refresh-request.ts)。提示绝对定位，收起后高度为 0。VDOM 继续使用[框架事件](../../../shared/mio/refresh-web.ts)。同一操作复测两种模式，四个场景都只刷新一次。局部换源后旧结果未写回，分页失败重试从 14 条增至 28 条。Vapor 整页和虚拟列表短拉、横滑、过线回撤、系统取消均未提交。整页静止滚动高度从 1506px 回到正文的 1450px。

Sheet 和 Modal 同时给容器本身和内部 `.uni-scroll-view` 设置滚动边界。前者是 Vapor 的实际滚动层，后者适用于 VDOM。Sheet 内刷新后背景停在第 1 批。长内容的 Modal、Popover 和子菜单在底部继续滚轮和触摸滑动，背景滚动量保持 0。移动 Safari 和 Android 浏览器真机待测。

## 5.41 Web Vapor 重新绑定轮播进度后漏报

同一 Edge 环境，通过 `v-on` 对象只增删 `progress` 监听器。翻页、解绑后反向、重绑再翻页。重绑时 `rawValues.onProgress` 已有值，`onBeforeUpdate` 没有执行，直接对原始值使用 `computed` 也不会跟踪变化。[Swiper](../../../components/mio-swiper/mio-swiper.uvue) 在 Web 将 `onProgress` 声明为响应式输入，[订阅](../../../components/mio-swiper/core/config.ts)只读其有无，仍由 `emit` 分发。两种发行包的累计通知在解绑期间保持 21，重绑后增至 43。次数会随帧率变化，回归以解绑期间停发、重绑后恢复和最终页号正确为准。

## 5.41 Web VDOM 的根变量未生效

同一 Edge 环境，App 全局样式直接写 `:root` 时，两种构建都产出带作用域的根选择器。VDOM 未命中，局部刷新区读不到 `--mio-row-height`，宽高由 356 × 503 变为 388 × 611，触底位置也变化。[变量入口](../../../styles/mio/tokens.scss) 默认使用 `page`，仅宿主显式开启并编译到 Vapor 时使用 `:root`。复测两种模式行高均为 52px，明暗主色随系统切换，局部覆盖可撤销。

## 滚到轮播预载内容时可见页与选中页不一致

2026-12-27，HBuilderV 5.38.2026112503-alpha Web VDOM 发行版，macOS 无头 Chrome 159，390×844 模拟触摸。对月份轮播的预载邻页调用 `scrollIntoView` 后，选中值与 Tabs 仍是 6 月，显示的内容已是 7 月。手势轨道的变换值未变。

在[页位外壳](../../../components/mio-swiper/parts/swiper-page.uvue)使用 `overflow: clip`，把预载内容限制在该页的坐标范围内。复测滚到同一预载节点、拖动、边缘回弹和旋转，选中值与可见内容一致。Safari、Firefox 的键盘聚焦与滚动待验证。

## 裁剪时拖动或双指缩放没有反应

2026-12-27，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行版，macOS 无头 Chrome 159 模拟触摸。[裁剪器](../../../components/mio-image-cropper/core/gesture.ts)读取 `event.touches` 时遇到 `touches.some is not a function`。运行时传入浏览器的 `TouchList`，按数组构造的测试数据会漏掉这种情况。

复用 [findTouch](../../../utils/mio/components/touch.ts) 按下标遍历并匹配触点编号，移动时无需复制数组。320px 深色、375px 浅色复测双指放大，松开第一指再将第二指向左移 20px、下移 12px，照片等量平移且缩放不变。[回归测试](../../../scripts/mio-tests/image-cropper.mjs)另覆盖两指换序、重合和缩放上下限。移动 Safari 与 Android 浏览器真机待验。

## 全屏编辑器有外部类名，页面描边却没有生效

2026-12-27，HBuilderV 5.38.2026112503-alpha，样式隔离 2.0，Web VDOM 发行版，Chrome 159。[裁剪示例](../../../pages/component/image-cropper.uvue)传入的 `root-class` 已到达全屏过渡内部的编辑器，但节点没有示例页的作用域标记。将这条规则单独移到不带 `scoped` 的样式块，编译结果仍要求页面标记，实测上边框宽度为 0。

示例只对专用类使用 `:global(.crop-demo-outline)`。源码和独立包实测，描边与底部留白可分别设为 3px 和 24px，同时打开或关闭后读数正确。其他渲染器要分别检查产物里的选择器与实际落点。

2026-12-30，HBuilderV 5.41.2026122701-alpha，独立包的 [SwipeAction 示例](../../../pages/component/swipe-action.uvue)在 Collapse 内部接收 `root-class`。Edge 159 的 VDOM 读到侧边线 0px，Vapor 为 4px。只将示例专用类改为 `:global(.swipe-demo-mark)` 后，两种模式均可在 0px 和 4px 之间切换。叠加 `root-style`、分别撤销和全部关闭均通过。App 与微信端样式效果待实测。

## 标签栏快速折返后跳回旧的滚动位置

2026-12-27，HBuilderV 5.38 Web VDOM 发行版，macOS 无头 Chrome 159，390px 视口。在 [Tabs 示例](../../../pages/component/tabs.uvue)中点远处的标签，约 105ms 后点回首页。点选时启用 `scroll-with-animation`，再用轮播进度直接写 `scroll-left`，曾在回到 0 后又跳到旧目标 119px 一帧。

[Tabs](../../../components/mio-tabs/core/tabs-motion.ts) 独立点选时用同一个 Motion 场景驱动居中和指示器，轮播开始就接管两者。复测快速折返、反向拖动、横滑标题到末端再跨页点选，以及关闭增强动效后的重复点选。移动 Safari 待测。

2026-12-28，HBuilderV 5.41.2026122701-alpha，Web VDOM 独立包，macOS 无头 Edge 159。手动横滑到 54px 后换色，重新绑定场景会把滚动位置改回旧目标 147px。重绑前用滚动事件的最新读数校准，复测换色仍停在 54px，重复点选才回到 147px。滚轮横移到 91px 后换色也保持原位。

同轮从 312px 缩窄至 232px，重新拼接标题的行内样式会写回初始文字色。让[默认标题](../../../components/mio-tabs/parts/tab-label.uvue)只更新限宽，指示条按属性更新几何样式，将颜色和变换交给场景。复测缩窄窗口、改指示条厚度、加长标题和切换明暗主题，选中色与指示条均对应当前项。

## 加长标题后滚动在旧轨道末端停住

2026-12-27，HBuilderV 5.38 Web VDOM 发行版，macOS 无头 Chrome 159，390px 视口。在 [Tabs 示例](../../../pages/component/tabs.uvue)中选「本周排行榜」再加长标题。可视宽度 334px，轨道应从 453px 变为 648px。若同一轮更新轨道宽度和 `scroll-left`，滚动容器收到 142px 的目标时，旧轨道最多只能滚 119px。标题右侧落进了渐隐区。

[定位逻辑](../../../components/mio-tabs/core/tabs-marker.ts)在宽度变化时先停止旧轨道，待布局样式提交后再居中。复测加长、还原、头插、反转和 320～540px 间切换窗口。保留[滚动上限的时序用例](../../../scripts/mio-tests/tabs.mjs)。移动 Safari 待验。

## 展开结束后高度回到零

2026-12-27，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行版，macOS 无头 Edge 159。容器模板持续绑定 `height:0px`，动画通过 `style.setProperty` 写入高度。[示例](../../../pages/component/collapse.uvue)在展开完成时更新标题，内部内容为 136px，外层又变回 0px。

[Collapse](../../../components/mio-collapse/core/surface.ts) 通过稳定的初始类隐藏首帧，让行内高度只由动画写入。375px 浅色和 320px 深色复测，首次展开与连续折返均落在 136px。移动 Safari 待测。另见 [iOS 撤销初始类时的占位问题](ios.md#收起的子层看不见却仍然占位)。

## list-view 远距离跳转和下拉取消

2026-12-27，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行版，macOS 无头 Edge 159 模拟触摸。内置 `list-view` 的屏外项没有可定位的节点。混合高度的一万行首次直接跳末尾时，估算的总高度随实测结果增加，单次设置 `scrollTop` 曾落在第 9694 行附近。

[List 的主动定位](../../../components/mio-list/core/web.ts) 先按当前占位接近目标，再读已经出现的行修正偏移。跳末尾时重新读容器总高。最多修正八帧，用户接管、换源和卸载立即停止。320px 深色与 375px 浅色下，展开中间行后到末尾均能看到第 10000 行，回到中间仍对齐目标。

2027-01-01，HBuilderV 5.41.2026122701-alpha 独立包，macOS 无头 Edge。Web VDOM 首次从顶部跳到 1000 条等高数据中的第 501 行，目标短暂对齐后，框架把总高度从 42508px 更新到 52000px，首个完整可见项回到了第 432 行。跨窗口对齐后在原有八帧限额内再核对一帧，手势仍可立即接管。复测 Web VDOM 与 Vapor，等高样本命中第 501 行，一万条混合高度的[示例](../../../pages/component/list-data.uvue)展开首行后也能跳到第 5001 行、末尾和开头。移动浏览器和延迟加载图片待测。

下拉后发送 `touchcancel` 曾留下 98px 位移，下一次轻点触发刷新。与 RefreshScroll 共用[下拉处理](../../../shared/mio/refresh-web.ts)，第一次移动后暂交给容器控制位移，取消时恢复 `refresher-triggered=false`。两种容器均已复测取消、轻点和正常刷新。移动 Safari、低刷新率设备和图片延迟加载后再次跳转待测。

## 轻点独立菜单进入子级后立即返回

2026-12-27，HBuilderV 5.38 Web VDOM 发行版，macOS 无头 Edge 159 模拟触摸。轻点独立菜单第一行，`touchend` 已提交展开，原位置随即换成了子级返回行。浏览器补发的 `click` 命中新返回行，原列表内部的点击去重拦不到它。

[Menu 手势](../../../components/mio-menu/core/menu-gesture.ts) 在短菜单处理主触点松手时调用 `preventDefault()`。滚动菜单仍依赖普通点击。复测独立菜单进入、异步加载和返回，以及弹层内进入子菜单和返回。[手势测试](../../../scripts/mio-tests/menu.mjs)同时覆盖滚动菜单的轻点路径。移动 Safari 和 Android 浏览器真机待验证。

## 触摸滚动后鼠标点击日历不再响应

2026-12-26，macOS 无头 Edge 159，HBuilderV 5.38 Web 发行构建。按住日历标题区操作按钮，触摸纵移 24px 后松开，随后鼠标单击一直没有提交。滚动取消保留了对合成点击的拦截，鼠标没有下一轮 `touchstart` 来解除它。

[共享按压处理](../../../shared/mio/calendar/press.ts) 在新的鼠标或笔主键 `pointerdown` 时清空旧标题和拦截状态。触摸松手仍保留拦截。复测滑动不提交、紧接的两次鼠标点击各提交一次，之后触摸和鼠标交替点击均正常。触控笔仅测过事件分支，Safari 与触控笔实机待验证。

## 底部滑入中断时位置跳动

2026-12-26，macOS 无头 Edge 159，真实 Web Animations。让 800px 高的 [MotionTransition](../../../components/mio-motion-transition/mio-motion-transition.uvue) 滑入，约 42ms 后关闭，第二次高度读取延后 100ms。连续 7 次在同一文档帧比较取消前后的位移，差值绝对值约 53～89px。浏览器动画从文档帧时间起播，取消时按脚本时钟推算会偏离当前帧。

[Web 执行层](../../../shared/mio/motion/platform/web/web.ts)在取消前提供同组动画的 `currentTime`，[播放器](../../../shared/mio/motion/core/playback.ts)用于暂停、反向和接管，读不到有效时间时仍按原时钟换算。同样 7 次复测最大偏差约 0.001px，等待期间位置不变。另有[浏览器定帧回归](../../../scripts/mio-tests/motion-browser.mjs)和[初始延迟、反向偏移回归](../../../scripts/mio-tests/motion-platform.mjs)。移动浏览器及 Safari 未测。

## 浏览器窗口变矮后弹窗偏下、正文消失

2026-12-26，macOS 无头 Edge，使用 [Modal](../../../components/mio-modal/mio-modal.uvue) 和 Button 的 Web 模板与样式模拟窗口。屏幕高 1080px、视口 844×375 时，按屏幕高度补偿使面板中心落在 Y=269.25，竖排双按钮下正文高度为 0。[固定层](../../../scripts/mio-tests/modal.mjs) 覆盖整个视口，居中高度取 `windowHeight + windowTop + windowBottom`，上下栏另作避让。复测中心 Y=187.5，单行正文恢复到 20px。未测移动浏览器及软键盘弹收。

## 弹窗按钮区滑动带动背景页面

2026-12-26，HBuilderV 5.38 Web VDOM 发行版，macOS 无头 Edge。面板和遮罩是兄弟节点。在操作栏和面板留白处发送滚轮事件，背景页面移动 190px，触摸滑动也能复现。只在遮罩上阻止事件无法覆盖这两个区域。

[Modal](../../../components/mio-modal/mio-modal.uvue) 的整屏固定层在 Web 使用 `overflow: hidden` 和 `overscroll-behavior: contain`，正文滚动容器单独限制纵向滚动传递。复测遮罩、正文、操作栏与面板留白，背景页面位移均为 0。移动 Safari、软键盘与嵌套滚动仍需实机复测。

## ListItem 自绘按压层没有响应鼠标

2026-12-27，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行版，样式隔离 2。指定 `root-class`、`root-style` 或 `#action` 时，行内容使用自绘按压层并关闭原生 `hover-class`。仅处理触摸事件会漏掉鼠标和笔的按压。

[行按压处理](../../../utils/mio/components/row-press.ts)在非触摸指针按下时驱动自绘层，松手、离开或取消后立即还原。无头 Chrome 复测鼠标按住带底色的行，按压层生效。2026-12-29，HBuilderV 5.41.2026122701-alpha，Edge VDOM 和 Vapor 复测 Tree 子行的鼠标按压和选中。笔事件和取消路径由 [List](../../../scripts/mio-tests/list.mjs) 和 [Tree](../../../scripts/mio-tests/press-feedback.mjs) 测试覆盖，真实手写笔待验。

## 按住树行时窗口失焦仍然高亮

2026-12-30，HBuilderV 5.41.2026122701-alpha，无头 Chrome 的 VDOM 和 Vapor 发行版。按住 Tree 子行，向窗口派发 `blur`，两端的反馈层仍为 `rgb(237, 237, 237)`。仅处理指针移出和抬起无法覆盖窗口失焦。

[usePointerPress](../../../utils/mio/components/pointer-press.ts) 在有效按下时绑定窗口失焦监听，松开、取消和卸载时解除。Card、List 与 Tree 共用。复测失焦后树行恢复透明，折返和失焦不会补发点击。触控笔通过脚本验证，实体笔待测。

## ListItem 滑动取消后仍显示按压色

2026-12-29，HBuilderV 5.41.2026122701-alpha，样式隔离 2，macOS 无头 Edge 159，375px 宽触摸仿真。按住普通行，水平移出 16px，在松手前取色。Web VDOM 的原生按压类仍在生效，同优先级的行底色规则若排在 `.mio-pressed-none` 之后，取消时就会继续显示按压色。Web Vapor 同场景未复现。

[行按压样式](../../../styles/mio/row-press.scss)把分组行底色放在取消规则之前。[ListItem](../../../components/mio-list-item/mio-list-item.uvue) 复测 VDOM、Vapor 明暗主题，移出后行底色立即恢复，分隔线全程保留。移动浏览器待测。

2026-12-31，HBuilderV 5.41.2026122701-alpha，macOS 无头 Chrome 159。按住行后移出、拖动或中途关闭再恢复反馈，原生 hover 可能保持到松手，或在恢复时再次点亮。Web 的 [行反馈](../../../utils/mio/components/row-press.ts) 关闭原生按压类，用同一份按压状态处理触摸、鼠标与笔。VDOM 和 Vapor 在亮暗主题下复测移出、失焦、取消、禁用与恢复，反馈均可撤销。移动浏览器与触控笔实机待测。

同一环境，行内开关贴边时，祖先容器的裁切仍会截掉回弹部分。List 默认只裁剪反馈层，独立控件放入 `#action`。若容器必须裁切，在其内部给开关保留间距。两套渲染下复测左右拉伸，带开关行未触发额外点击或按压色。

## 半像素分隔线显示为整像素或按压时加深

2026-12-29，HBuilderV 5.41.2026122701-alpha，macOS 无头 Chrome，Web VDOM 和 Vapor。List 和 Tree 直接用 `height: 0.5px`，布局量测为 0.5px，2 倍屏截图却占 2 个物理像素。改用 1px 高的元素，从顶边或底边用 `clip-path: inset(...)` 裁出 0.5px 后只占 1 个物理像素。

在 1 倍和 3 倍屏，若实底延伸部分也用相同裁切，线和高亮的半透明边缘会叠加。浅色主题下重合处为 `#f1f1f1`，两端为 `#f6f6f6`。[行按压样式](../../../styles/mio/row-press.scss)仅在按下的实底延伸处用同一位置的两个渐变色标生成硬边遮罩。复测 1 至 4 倍屏、明暗主题，分隔线与按压两端衔接一致，滑动取消后恢复原色。目前只有 Tree 向上延伸，ListItem 的反馈停在本行。移动 Safari 与微信真机待测。

## 图形验证码能触摸，鼠标拖动或点字没有反应

2026-12-29，HBuilderV 5.41.2026122701-alpha，Web Vapor 发行版，macOS 无头 Edge 159。[验证码页](../../../pages/component/captcha.uvue)的纯滑动使用 Motion 手势，鼠标可以拖动。图形题为保留原始轨迹只监听触摸，鼠标拖动时位置不变，点字次数始终为 0。

[图形手势](../../../components/captcha/captcha-drag.ts)对鼠标左键使用指针捕获，松手提交，丢失捕获时取消。触屏仍读取原始触点，忽略同一次输入的指针事件。复测鼠标拖动、点字和模拟触屏，四次点字只记录四个点。Safari、Firefox 和触屏电脑的混合输入待实机复测。

## 下拉刷新提前提示，取消后下次点击误刷新

2026-12-24，HBuilderV 5.38.2026112503-alpha，Web VDOM 发行版、样式隔离 2，macOS 无头 Edge 159，375px 宽触摸仿真。80px 阈值下手指移动 84px，实际只拉开约 65px。提示已变成「松开刷新」，松手却不刷新。超过阈值后触发 `touchcancel`，列表停在下拉位置，触底不分页，点页脚反而刷新。只移动一次就取消也可能把旧起点带到下一次下拉。

该版 `scroll-view` 从按下开始报告 `detail.dy`，从首次移动开始计算可见高度，内部监听 `touchend`，取消时可能没有 `refresherabort`。[Web 手势处理](../../../shared/mio/refresh-web.ts)只在列表顶部记录首次移动的差值，松手、取消和卸载时移除监听。[RefreshScroll](../../../components/mio-refresh-scroll/mio-refresh-scroll.uvue) 在拖动时让容器自行控制位移，取消时将 `refresher-triggered` 从 `null` 设回 `false`，使容器复位。换源时等旧手势结束才恢复下拉。

内置提示容器默认按阈值定高，内容靠底。阈值 28px、提示区 56px 时只显示半行。Web 使用实际露出高度居中，刷新停留期间至少保留一行，手势阈值不变。复测短拉、过线、反向、取消、换源、停用再启用、分页与重试。升级运行时后需复核事件位移、复位行为和 `.uni-scroll-view-refresher-container` 结构。移动 Safari 和 Android 真机浏览器待测。

## 内置加载指示器离屏后仍推进动画

2026-12-24，HBuilderV 5.38 Web VDOM 发行版、macOS 无头 Edge 159。100 个 24px 内置加载指示器放在同一容器，移到视口下方或把容器透明度设为 0。稳定后用浏览器跟踪 1.1 秒，两组的 `DrawFrame` 均为 0，`AnimationHost::TickAnimations` 均为 67 次，CSS 动画时间继续增长。显式传 `paused` 后时间不变。这些是页面合成线程的事件数，不能当作每个实例的帧数或设备功耗。

[Loading](../../../components/mio-loading/mio-loading.uvue) 的 Web 分支复用[视口观察](../../../shared/mio/progress/visibility.ts)，接近视口 64px 时恢复，手动暂停和卸载时断开观察。复测离屏后 100 个动画都暂停，合成线程动画推进为 0，滚回后均恢复。相交观察不能判断透明度或上层遮挡，常驻隐藏仍由调用方传 `paused`。其他浏览器和移动设备待测。

## 浮层卸载后窗口和返回回调继续增加

2026-12-26，HBuilderV 5.38 Web Vue 运行时，在同一模拟页面反复挂卸 Modal 30 次，`onResize` 和 `onBackPress` 各累积 30 个回调。页面钩子随页面存活。按页面复用[尺寸监听](../../../utils/mio/form-factor.ts)和[返回入口](../../../utils/mio/components/back-manager.ts)后，各保留 1 个。未显示浮层时放行返回。同优先级由最后打开的浮层处理，按页隔离和 iOS 侧滑恢复另有[脚本回归](../../../scripts/mio-tests/overlay-page.mjs)。移动浏览器和各端原生返回仍需单独验证。

## 列表卸载后页面显隐回调继续增加

2026-12-24，HBuilderV 5.38 Web VDOM 发行版、macOS Edge 159。页面常驻 8 个 Tag，另有 250 项 TagGroup。逐项在 setup 注册 `onPageHide`、`onPageShow` 时，卸载组后页面仍各有 258 个回调，再挂载和卸载三轮后各有 1,008 个。该版本把这些钩子登记到页面，子项卸载后钩子仍在。

[共享页面状态](../../../shared/mio/page-hidden.ts)按页面弱引用共享一个显隐标记，回调只更新标记。Web 使用所在页面对象区分同一应用下的不同页面。Tag 反复卸载九轮后每页各一个回调。复测离页时取消按压、隐藏期间重挂、第二页播放和返回，静止后共享帧时钟没有订阅或待执行帧。

同一环境下，默认 CountDown 和冷却按钮各一个，连同四个 CountTo 反复卸载再挂载 10 轮，原先两种页面回调各从 6 个增至 66 个。三种组件复用上面的标记后始终各一个。复测切换浏览器标签页、跳转、后台挂载和返回时同步更换截止时间，隐藏时不结算，已替换的旧目标不再触发完成。未测移动 Safari 和设备功耗。

2026-12-25，补测页面被覆盖后才挂载第一个实例。Web 和 [iOS 模拟器](ios.md#运行中切换作用域插槽和按钮加载状态)注册 `onPageShow` 都会立即回调一次。先读页面栈再注册会把隐藏标记重置成可见，导致后台提前通知。改为注册后再查一次页面栈，只有所属页在栈内且上方有其他页面时才判定被覆盖。Web 另读 `document.hidden`。页面返回前 `change`、`finish` 和按钮冷却完成次数都为 0，返回后各为 1。

2026-12-31，HBuilderV 5.41、macOS 无界面 Chrome 159。同页反复挂卸跑马灯、独立扫光和中间省略各 30 次，VDOM 卸载后仍有 90 个尺寸回调，隐藏、显示各 60 个。Vapor 会移除随组件登记的回调。Text 将[尺寸通知](../../../utils/mio/components/page-hooks.ts)和[页面显隐](../../../shared/mio/page-hidden.ts)绑定到所在页面，两种运行时复测后每页各保留 1 个，重挂后改宽、停播与恢复均生效。普通文字三项均为 0。

同日同环境复测 AvatarGroup。VDOM 同页挂卸 30 轮后，强制回收两次仍能从弱引用读到 30 个旧根节点。按页共用尺寸通知后，若用 `watch(signal, () => listener())`，两种构建仍各保留第一个旧根节点。堆快照显示页面回调通过同一闭包保留了该组件的监听函数。[直接将监听函数传给 watch](../../../utils/mio/components/page-hooks.ts) 后，两种构建都未再读到旧根节点，页面显示、隐藏和尺寸回调各保留一份。此项只验证了页面仍存活时的视图回收。

后台标签页首次挂载时，浏览器可能只发出 `visibilitychange`，不会同时发出页面显示事件。[文字循环](../../../components/mio-text/core/loop.ts)分别跟踪页面是否被覆盖和标签页是否可见。模拟后台首次挂载、切回和再次隐藏均通过，[回归测试](../../../scripts/mio-tests/text-motion.mjs)另覆盖页面被覆盖时切回标签页仍暂停。移动浏览器和真机功耗待测。

2026-12-31，HBuilderV 5.41.2026122701-alpha，macOS 内置浏览器，独立安装包。同页卸载 30 个 [Slider](../../../components/mio-slider/mio-slider.uvue) 后再挂一个，离页时 VDOM 仍调用 30 个旧实例，Vapor 为 0。按页共享 `usePageVisibility` 后，两版都只登记一次离页回调，往返两次仅当前实例各响应一次。撤销手势订阅 `covered`，避免后台标签页首次挂载后只收到 `visibilitychange` 时漏掉下次离页。[脚本回归](../../../scripts/mio-tests/slider.mjs)覆盖该时序和拖动中离页。移动浏览器与 App 真机待测。

同日同环境，页面同时放置两个 [Switch](../../../components/mio-switch/mio-switch.uvue) 和两个 [Segmented](../../../components/mio-segmented/mio-segmented.uvue)，其中一组反复挂卸 30 轮。离页时 VDOM 仍调用 30 个已卸载的开关，Vapor 为 0。两个组件共用 `covered` 后，两种构建都只注册一次离页钩子。连续离页三次，每次只有两个在用的开关响应。[开关用例](../../../scripts/mio-tests/config-switch.mjs)检查同步撤销拖动和过期量测，[分段器用例](../../../scripts/mio-tests/segmented.mjs)模拟后台标签页首次挂载，切回时只收到 `visibilitychange` 仍能选择。未测移动浏览器。

## Web Vapor 重挂浮层后页面回调失效

2026-12-29，HBuilderV 5.41.2026122701-alpha，样式隔离 2.0，macOS 无头 Edge 159。ButtonMenu、ContextMenu 和 PopoverTrigger 同页，20 个触发器和 3 个浮层反复挂卸 10 轮。VDOM 的隐藏和显示回调各累积到 254 个。Vapor 在首次注册的子组件卸载时移除了回调，页面缓存仍在，重挂后尺寸和返回回调都为 0，按返回无法收起按钮菜单。

Web 端把[页面实例](../../../utils/mio/components/page-hooks.ts)作为钩子注册目标。[显隐](../../../shared/mio/page-hidden.ts)、[尺寸](../../../utils/mio/form-factor.ts)和[返回](../../../utils/mio/components/back-manager.ts)按页面共享，组件作用域销毁时释放各自的交互和返回处理函数。只检查回调数量会漏掉首批节点仍被引用的情况。用弱引用跟踪每轮 20 个触发器和 1 个按钮，卸载后通过浏览器主动回收，修复前 VDOM 仍有 210 个节点存活，只调整钩子归属时两版均有 21 个。

源码和独立包在 VDOM、Vapor 复测，210 个节点均已释放，每页隐藏、显示、尺寸和返回回调各 1 个。重挂后返回能逐层收起菜单，跳页时暂停按压，返回后可再次打开。[脚本回归](../../../scripts/mio-tests/overlay-page.mjs)覆盖独立页面和作用域销毁。节点数只反映本次采样，其他浏览器待测。

## 第二指落在其他元素上时长按仍触发

2026-12-29，同版 Edge 触摸仿真。首指按住长按菜单或普通预览，第二指按到另一张卡、按钮或空白处。第二次 `touchstart` 分发给新目标，首个触发器仍会打开。仅在[跟踪长按](../../../shared/mio/popover/hold.ts)期间用被动捕获监听核对原触点，多指时取消，跟踪结束立即解除监听。

源码和独立包的 Web VDOM、Vapor 各测 9 种落点组合，均未误开、误点或遗留捕获监听。保留[跨目标触摸用例](../../../scripts/mio-tests/popover-trigger.mjs)。移动 Safari 和真机多指待测。

## 短距离滑动没有收到 touchmove

2026-12-24，同版 Edge 触摸仿真。Tag 主体移动 6px、10px，关闭区移动 9px，能收到 `touchstart`、`touchend` 和 `click`，中间没有 `touchmove`。最后的坐标在 `changedTouches` 中。[共享按压工具](../../../utils/mio/components/press-feedback.ts)松手时按当前触点和原有容差复核，缺少结束坐标时保留此前判断。[Tag 鼠标处理](../../../components/mio-tag/core/press.ts)在移动和松手时使用同一阈值。复测 5px 可点、6px 以上取消、下次点击正常，手机浏览器与 App 真机待测。

2027-01-01，HBuilderV 5.41.2026122701-alpha，macOS 无头 Edge 159 触摸仿真，Web VDOM 和 Vapor。普通 Checkbox、Radio 移动 6px 时也会跳过 `touchmove`。按压反馈已取消，组件仍接收补发的点击。[普通选项](../../../shared/mio/choice.ts)在提交前读取同一次触摸的取消状态。复测 5px 可点，6、7、8、12px 均取消，随后鼠标可正常点击。手机浏览器和 App 真机待测。

## 5.41 Web Vapor 按一次键切换两次提示

2026-12-29，HBuilderV 5.41.2026122701-alpha，macOS 无头 Edge 159.0.4402.72。用同一个[铃铛示例](../../../pages/component/tooltip.uvue)分别构建 Web Vapor 和 VDOM。聚焦按钮后按 Esc 收起，再按 Enter 或空格。Vapor 的框架按钮先消费按键并发送 `MouseEvent`，组件随后调用 `click()` 再发送 `PointerEvent`。两次点击冒泡到锚点，提示开关两次回到原状。VDOM 只收到一次。

[Button 的键盘处理](../../../components/mio-button/core/platform/web.ts)检测 `defaultPrevented`，宿主已处理的按键跳过补发。空格松开时仍需释放已登记的按压。两版发行包复测 Enter 按下、空格松开都只切换一次，Esc 后焦点仍在锚点。保留[未消费按键、重复按键和失焦用例](../../../scripts/mio-tests/button.mjs)。Safari 和读屏设备待测。

## 取消点击后表单仍提交

2026-12-26，HBuilderV 5.38.2026112503-alpha Web 发行构建，macOS 无头 Edge 159。轻拖 6～12px 后浏览器仍可能合成 `click`。`uni-button` 自身先处理表单，等组件收到点击再阻止外发，提交已经发生。

2026-12-27，[Button](../../../components/mio-button/mio-button.uvue) 取消拖动后的组件 `click`，不再用外层捕获干预表单。[鼠标和键盘](../../../components/mio-button/core/platform/web.ts)单独处理，触摸交给共享按压工具。框架包装的 `detail` 可能是对象，不能只靠 `detail === 0` 识别键盘激活。

同页原生按钮对照，Edge 159 触摸模拟中移动 6、8、12px 都能触发表单，移动 18px 未触发。两种按钮的表单结果一致。这些距离只描述该次模拟。连续上拉、反向滚动、重新轻点和禁用恢复正常，Enter 和空格各提交一次。手机 Safari 待测。

## 开启文字选择后仍无法拖选

2026-12-22，HBuilderV 5.38 Web VDOM 发行编译，macOS Edge 159。[Text 示例](../../../pages/component/text.uvue)的文件名传入 `user-select` 后，页面生成的 `uni-text` 带有 `user-select="true"`，但计算样式 `user-select` 仍为 `none`。检查时要同时看属性、计算样式和鼠标拖动得到的选区。

[文字样式](../../../components/mio-text/label.scss)在 Web 上给允许选择的可见正文设置 `user-select: text`。量测内容、操作文案和滚动副本不启用选择。320px 深色、375px 浅色下拖选文件名开头均能读到「2026年自」。移动浏览器长按、App 和微信的原生选择仍需单独复测。

## 多行居中时省略号被裁切

2026-12-22，HBuilderV 5.38 Web VDOM 发行编译，macOS Edge 159。打开 [Text 示例](../../../pages/component/text.uvue)，320px 视口、264px 文本宽度、居中显示两行中文。使用 `-webkit-line-clamp: 2` 时高度为 40px，滚动宽度达 269px，末尾省略号只显示两点。只改左对齐后完整，单独改 `text-overflow: clip` 未解决。检查时同时看截图和行高。

固定预留一个字宽会挤掉短文。160px 窗口内 10 个汉字从一行变成两行，20 个字则提前省略。[Text](../../../components/mio-text/core/clamp.ts) 在 Web 多行居中或右对齐时先按全宽排版。只有 `scrollWidth > offsetWidth` 才为居中左右各留半字，右对齐右侧留一字。换文、字形或窗口宽度变化时先撤销留位。复测 160px 下 10 字和 20 字分别高 20px 和 40px，264px 示例的省略号完整。

观察文字节点再改其内边距会收到 `ResizeObserver loop completed with undelivered notifications`。改为观察外层窗口，连续切换 200px 和 264px 共 36 次后未再出现。类似地，[扫光](../../../components/mio-text/parts/shimmer.uvue)从单行变为多行时，先让 CSS 按可用宽度换行，避免在尺寸回调停播后才更新高度。来回切换 100px 和 264px 共 24 次，换行与恢复均正常。移动 Safari、其他字体和微信仍需单独复测。

## 行内标记破坏单行省略或撑高行距

2026-12-23，HBuilderV 5.38 Web VDOM 发行版、macOS Edge 159。375px 视口、343px 正文区，在 `text` 里嵌一层 `text` 绘制行内背景。外层已设 `white-space: nowrap`，内层 `uni-text` 的计算样式仍是 `pre-line`，单行省略的长句占了 60px。另一个居中两行的例子中，外层字号 15px，内层回到 16px，实际高度 42px。

[静态文字](../../../components/mio-text/mio-text.uvue)给标记同步字号、行高、装饰和单行规则。[Web 居中省略](../../../components/mio-text/parts/clamp.uvue)的内层显式继承外层字体。原例恢复到 20px 和 40px，320px 复测可拖选标记文字。移动 Safari 与微信仍需单独检查。

## 缩放时文字收展跳动，临界宽度的展开入口滞后

2026-12-22，HBuilderV 5.38 Web VDOM 发行编译，macOS 26.6、Edge 159 无头浏览器。父容器 `transform: scale(0.6)` 时，三行正文的布局高度为 60px，可视矩形只有 36px。把 36px 写回后首帧再次缩小。另一个边界是窗口从 152.9px 变为 153px 时，10 字正文刚好从两行变为一行，`offsetWidth` 却始终为 153。

[收展量测](../../../components/mio-text/core/measure.ts) 在 Web 使用布局高度，[宽度读取](../../../components/mio-text/core/size.ts) 保留计算样式中的小数像素。复测首帧与未缩放对照组同为 60px，最终恢复自然高度。149px 到 157.9px 以 0.1px 递增，展开入口与普通换行结果一致。见[回归测试](../../../scripts/mio-tests/text.mjs)和[收尾记录](../../../docs/mio-component-polish.md#text-分阶段打磨)。App 与微信保留各自量测路径，尚未真机验证。

## 匀速整圈放慢后切回脚本

2026-12-21，Chrome 159 无头浏览器，本地空白页直接运行 Motion。`fromTo` 从 0° 匀速旋转到 360°，时长设为 5 秒，原实现按每秒 120 次采样，加上起点共 601 个关键点，超过 600 点上限，`path` 变成 `script`。排查慢速旋转时同时记录 `path`、`reason` 与 `getKeyframes()` 的数量。

[共享关键帧编译](../../../shared/mio/motion/platform/shared/keyframes.ts)按角度拆分匀速大角度旋转。一圈只需 5 个点。Chrome 复测顺转、反播、各分段角度和释放，见[负载对照](../../../docs/mio-motion.md#同场景负载对照)。非线性旋转仍需核对采样预算。移动 Safari、Android 浏览器及微信真机需分别复测转向与接缝。

## 离开页面后切换旋转，返回时图标停住

2026-12-21，HBuilderV 5.38，独立工程 Web 发行构建，VDOM、样式隔离 2，Chrome 159，375 × 640、DPR 2。用 `navigateTo` 离开页面，在隐藏页关闭再开启 `spin`，返回时可见图标没有动画。新挂载的实例没有收到先前的隐藏事件。节点尚未接入文档，Motion 已取消播放，此时调用 `resume()` 无效。隐藏期间打开系统减少动态效果也可能让图标停在中间角度。

[旋转层](../../../components/mio-icon/parts/icon-spin.uvue)等待首次相交通知再起播，页面恢复后检查播放状态。已暂停的继续播放，已取消的重新创建。减少动态效果时在节点接入后恢复外层零度。Chrome 复测滚动、切后台、离页开关、隐藏期间更改偏好、连续开关 30 次和返回后关闭。Safari、Firefox 和真机浏览器仍需复测。

## 数值字号改变了偏移，字形却沿用旧字号

同一环境中，将 `root-style` 的 `font-size: 20px` 换成 `{ fontSize: 28 }`，浏览器忽略无单位的非零字号，计算样式仍为 20px，偏移却按 28px 计算。[图标样式](../../../components/mio-icon/core/style.ts)按数组顺序统一字号键，给数值补上 px。Chrome 复测混用两种键名、改成数值、撤销覆盖，实际字号和偏移依次对应 20、28、24px。其他浏览器和非 Web 端待复测。

## 鼠标横拖后第一次点击收起按钮无效

2026-12-20，HBuilderV 5.38，主工程 Web 发行构建，Chrome，402px 宽。把头像组拖到队尾后单击箭头，第一次仍展开，第二次才收起。记录到 `mousedown` 后视口先失焦，焦点进入组内按钮，随后才收到 `mouseup` 和 `click`。视口的 `blur` 清理了刚刚开始的手势，并抑制了这次点击。

[头像组](../../../components/mio-avatar-group/mio-avatar-group.uvue)改为监听 `focusout`，当 `relatedTarget` 仍在组内时保留手势。Chrome 复测滚轮到队尾、反向滚动、鼠标再拖到队尾，首次点击恢复 4 人和 `+8`，重新展开回到队首。模拟触摸横滑未误开名片。Safari、Firefox 仍需复测。

## 触摸松手时打开名片，紧接着被遮罩关闭

2026-12-20，HBuilderV 5.38，Lite 独立工程 Web 开发版，Chrome 模拟触摸。折叠的头像组同时启用 `focus-on-press` 和 `#detail`，点第二个头像时，成员事件正确，名片仅出现一瞬。记录事件顺序发现，`touchend` 已打开名片，浏览器随后补发的鼠标事件命中了新挂载的遮罩。只在头像自身过滤重复 `click` 无法拦截遮罩上的点击。

[头像组交互](../../../components/mio-avatar-group/core/interaction.ts)在 Web 手势已接管名片点按时，随 `touchend` 阻止浏览器补发点击。普通点击和展开组仍依赖节点的 `click`，不能统一取消默认行为。Chrome 鼠标与模拟触摸均复测了点按打开、操作面板内关闭和无详情时切换昵称。移动 Safari 和 Android 浏览器仍需真机复测。

## ⑨ 收起后露出发丝线

2026-11-26，H5 侧滑行只有部分宽度会露色边。两字量得 30.6px，按钮宽度 62.6、125.2、187.8px。平移自身宽度恰好贴住裁切边时，两条边各自吸附到物理像素，最宽一组在 2 倍屏上露出约 0.39 物理像素。该轮 App 和微信未见。

隐藏态将可见宽度归零、停止绘制，或让位移跨过裁切边且留整像素余量。用不同长度、字体和像素比的多行截图检查。见[侧滑组件](../../../components/mio-swipe-action/mio-swipe-action.uvue)。

## ⑩ 父级重渲染后位移复原

2026-11-26，H5 侧滑行删行或切换 loading 后，操作区移到行外。`setProperty` 改了 `transform`，但 `:style` 仍持有首帧的 999px，重渲染时旧值被写回。同节点不在绑定对象里的宽度未受影响。

同一属性只保留一个长期写入来源。可将首帧起点放到样式表，运行中单独直写，或同步更新样式绑定中的静止值。拖开后改变父数据，核对最终内联样式、绘制位置和可点击区域。此现象在 App 上未单独复现。

2026-12-30，HBuilderV 5.41.2026122701-alpha，macOS Edge 159 的 VDOM 和 Vapor。侧滑越线变色再回拉时，`:style` 内预置的空字符串也会抹掉直写的宽度、透明度和位移。[侧滑适配器](../../../components/mio-swipe-action/core/swipe-platform.ts)将初始隐藏放到样式表，直写节点不再绑定这些键。复测 375px 浅色和 320px 深色减动，回拉后两个按钮恢复 40px 和 60px，确认、加载和删除补位均正常。移动 Safari 待复测。

## ⑪ 列表插入后引用与元素对不上

2026-11-26，H5 从两个按钮变成三个，头部插入后宽度写到了别的按钮。`v-for` 引用数组按收集顺序追加新节点，与当前渲染顺序可能不同。只测试尾部追加会漏掉。

[当前侧滑适配器](../../../components/mio-swipe-action/core/swipe-platform.ts)在挂载和动作变更时按稳定的操作 ID 整理引用。业务项用稳定身份，只有位置本身就是身份的固定渲染槽才适合序号键。模板可直接绑定样式时无需引用数组。验证头插、中插、删除、换序后的文字、宽度、确认和点击目标。

2026-12-27，HBuilderV 5.38.2026112503-alpha，Web VDOM，macOS 无头 Edge 159。普通 List 的默认插槽内只调整 `v-for` 顺序，外层属性没变时，依赖 List 的 `onUpdated` 校正首线会漏掉换序。Web 普通行用 `:first-child` 跟随实际位置，虚拟单元仍按[原始下标的锚点](../../../components/mio-list/core/dividers.ts)识别首行。375px 浅色、320px 深色复测反转、头插和按压取消。移动 Safari 待复测。

## ⑫ iPhone Safari 按下有效却拖不动

2026-11-27，真机曾连续报告 `Touch.identifier` 为 `-792208359`、`-792208358`。应用登记了按下，随后用 `< 0` 判未跟踪，移动计数始终为 0。桌面 Chromium 当次从 0 开始，没有复现。

用 `number | null` 表示跟踪状态，空值单独判断，标识匹配用严格相等。包括 `-1` 在内的负数都不要占作哨兵。在触点回归里注入负数、0 和第二根手指，再测取消后重抓。未据此判定 Android Chrome 或原生 App 的分配策略。

## ⑬ scroll-view 滚到底带动页面

2026-11-27，本仓 Web VDOM 构建的根节点只负责布局，真正滚动的是内部 `.uni-scroll-view`。给组件根写 `overscroll-behavior` 无效。先核对实际有滚动偏移的元素和它的 `overflow`。当时用 WEB 条件下的 `.组件类 :deep(.uni-scroll-view)` 设置 `overscroll-behavior: contain`，滚轮到边后页面偏移由原来的 420 → 1113 变为保持不动。切换 Vapor Web 或更换运行时要重新检查节点结构。

## ⑯ 发行构建中抽屉完全不位移

2026-11-27，HBuilderX 5.38 Alpha，`cli publish web` 和浏览器实测。面板只有 top 和 height，缺少 transform。分别检查取元素与实际执行的写样式函数。

- 旧版 `hostOf()?.getElementById(id) ?? null` 在产物里成了常量 `null`。Web 通过 [domElementById](../../../utils/mio/dom.ts) 查实际 DOM。当前 [Sheet 适配器](../../../shared/mio/sheet/core/platform/app.ts) 的 App 分支用模板引用。
- 当时的 `panelNodeOf()?.style.setProperty(...)` 在发行包中变成 `move:e=>{}`。改变字符串拼接、属性、参数和外围分支仍会出现。先把 `panelNodeOf()` 存入局部变量再判空写样式，产物保留。相似的 `fadeNodeOf()?.style…` 和页面方法调用也有保留，具体编译原因未隔离，勿推广为所有可选链都会被删除。

对照压缩前后代码，确认取节点、写样式与回退分支仍可执行。打开和关闭露头抽屉，核对可见高度和位移。当时未验证 Web 开发版。

## ⑰ 复核更正 · 加法与比较的优先级

旧记录从 2026-11-27 的 Web 产物推断局部内联丢失括号，没有页面复现。留下的表达式为 `(L.value?48:0)+(Q.value?56:0)>0&&(null==u||u.height<=0)`。这里先相加，再比较，最后执行逻辑与，等价于先算行高再判断。

2026-12-19 用 Node 穷举两个开关的四种组合及节点为空、高度为 0、高度为正三种状态，12 组与原意一致。旧推断撤回，无需禁用这种写法。若遇到类似现象，保留实际产物并执行对照，不能只根据压缩后的括号数量判断。

## 指针、动画和工具环境

- [Web 指针](../../../shared/mio/motion/platform/web/pointer.ts)捕获主指针，跨轴让给页面。拖出热区后继续移动、失去捕获、窗口失焦和组件卸载分别验证。用 [Web 回归](../../../scripts/mio-tests/motion-browser.mjs)检查取消及释放，并在目标浏览器复测触摸。
- 播放路径见[浏览器与微信验证](../../../docs/mio-motion.md#web-和微信小程序验证)。缺少 `Element.animate`、部分提交失败或途中取消时，检查整组回退和旧动画释放。不要只看最后的样式。
- 旧内置浏览器失焦时曾把 20ms 定时器拉长到约 1 秒。测试动画时保持页面在前台。若只验证输入映射，同步派发后读位移，分开测松手后的吸附。

## 横向步骤条快速返回后停在旧位置

2027-01-01，HBuilderV 5.41.2026122701-alpha，Chrome 159，Web VDOM，320px 视口。[Steps 示例](../../../pages/component/steps.uvue) 启用 `scroll-with-animation` 后从第一项跳到第六项，约 65ms 后返回，状态回到首项，但 900ms 后首项触区仍在视口左侧 286px。Vapor 同轮未复现。

滚动窗口只接收 `scroll-left`，关闭独立滚动动画，保留轨道和节点的 Motion 传递。复测 VDOM 320px 和 Vapor 375px，首项触区均回到视口内 26px。移动 Safari 与真机惯性滚动待复测。

## 文字按钮的透明触区仍有细边

2027-01-01，HBuilderV 5.41.2026122701-alpha，Web Vapor，Chrome 159，375px 视口。[Steps 回复示例](../../../pages/component/steps.uvue)中，文字按钮的透明触区带一圈细边。检查 `.mio-button-native` 时，边框和 `::after` 宽度都为 0，内置按钮仍有 0.5px 的内阴影。

在 [Button](../../../components/mio-button/mio-button.uvue) 的 Web 原生触区清除 `box-shadow`，保留外壳的实线、虚线和键盘焦点轮廓。复测 Vapor 375px 与 VDOM 320px，触区阴影为 `none`，键盘聚焦时仍有 2px 轮廓。Enter 和空格可以展开、收起回复。移动 Safari 待测。
