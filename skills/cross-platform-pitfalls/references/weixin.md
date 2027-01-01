# 微信小程序

区分逻辑层 UniElement、视图层 WXS、开发者工具注入和手机真实触摸。开发者工具能验证事件路径、样式与回调，滚动拦截和跟手延迟仍需真机。

## 页面和面板的插画重叠

2026-12-31，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1，独立安装 Mio UI。在页面和覆盖它的 Sheet 中同时显示动态 SVG，自动化截图里出现了上下错开的两本笔记本。Web 和 iOS 模拟器中，面板正常遮住底层插画。

当面板完全遮住页面插画时，可用 `v-show` 临时隐藏底层 [Illustration](../../../components/mio-illustration/mio-illustration.uvue) 的外层 `view`，收到 [Sheet](../../../components/mio-sheet/mio-sheet.uvue) 的 `close` 后恢复。这样可以保留底层实例。开发者工具复测展开时只显示面板插画，关闭后页面插画恢复。该结果限于开发者工具截图，真机还需复测拖动和关闭过程。

## 插画从零高度展开后空白，离屏仍在播放

2026-12-31，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1，独立安装 Mio UI。将根样式设为宽高 100%，外层高度在 0 与 160px 之间切换，再在上方插入和移除 1,200px 的占位。全局 `uni.createIntersectionObserver` 传入组件的 `$scope` 后，能用选择器量到根节点高度由 0 变为 160px，相交回调却没有上报。画布沿用初次的极小缓存，离屏时仍有播放任务。

[可见性监听](../../../shared/mio/progress/visibility.ts)优先调用微信组件实例自己的 `createIntersectionObserver`，以 0.5 为初始比例。需要等入屏的动画在收到首次回报前不启动，未收到首报时只做一次超时处理。[插画入口](../../../components/mio-illustration/mio-illustration.uvue)在重新入屏时复测 Canvas 尺寸。复测初始折叠只触发加载，展开后开始绘制，离屏和返回时的进度同为 262ms，再次折叠与展开后继续播放。真机、不同基础库和滚动容器中的嵌套遮挡仍需复测。

## 滚动属性变了内容仍在起点

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1，独立安装 Motion 的空白工程。分别给水平和垂直 `scroll-view` 的 `UniElement` 写入 `scrollLeft`、`scrollTop`。脚本读到 400 和 600，按节点 id 用 `wx.createSelectorQuery()` 查询 `scrollOffset()`，实际偏移都是 0。

[滚动写入](../../../shared/mio/motion/platform/shared/scroll.ts)改为调用带 id 的 `scroll-view` 的 [`scrollTo` 方法](https://doc.dcloud.net.cn/uni-app-x/api/dom/unielement.html)，设置 `animated: false`，只传变化的 `left` 或 `top`。有 `ref` 的测试节点在编译后带有自动生成的 id。视图层中途量到 239.5 和 359.5，结束时为 400 和 600。此时逻辑层的两个属性仍为初始快照 0。

连续重进测试页 3 轮，视图层均从 400、600 切到外部设置的 137、254，更新透明度时保持原位，随后重新定位到 40、60。`@scroll` 在这次复测中偶尔只收到最后一帧之前的偏移。手动浏览时用事件记录位置，需要精确落点时再查询 `scrollOffset()`。微信真机的惯性、滚动竞争和帧间隔仍需复测。

## 标签栏移除节点后动画中断

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1，独立安装 Mio UI。反转频道顺序后从胶囊切到纯文字，再选最左项，滚动从 172px 停在 141.5px，选中色仍在旧项。条件渲染移除指示条后，模板引用仍可能指向已释放样式的节点。动画中清空选项又会在移除标题时触发同步写入，五轮共报十次递归更新。

[指示条](../../../components/mio-tabs/core/tabs-marker.ts)隐藏时主动清空引用。[场景](../../../components/mio-tabs/core/tabs-motion.ts)只绑定仍可写的节点，标题移除时先解绑再停止对应运动值。复测纯文字正确滚到 0，切回横条后中心与目标同为 43px。连续十轮在点选中重排，指示条都对准选中项。

另一种报错是滚动中卸载整个标签栏。框架包装 `scroll` 事件时会为目标异步查询滚动节点，回调收到空值后读取 `node` 报错。改由 [WXS](../../../components/mio-tabs/core/platform/weixin.wxs)只传 `detail.scrollLeft`。修复前十六轮出现六次异常，修复后连续三十轮卸载重挂未再出现，首尾渐隐正常。另见[组件回归](../../../scripts/mio-tests/tabs.mjs)。真机惯性、快速切页和回调时序仍待验证。

## 轮播独立安装后找不到组件入口

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1。只安装发布包并在同一页使用 Tabs、Swiper。轮播与内置指示器以相同的模块名引入同一份 `drag-guard.wxs`，生产构建显示成功，但 `mio-swiper.js` 被合并到根目录的编码文件，运行时提示组件模块未定义。

[轮播](../../../components/mio-swiper/mio-swiper.uvue)与[指示器](../../../components/mio-swiper/parts/swiper-indicator.uvue)分别命名为 `swiperGuard`、`indicatorGuard`，共用原 WXS。重编后核对入口同目录的 JS、WXSS、JSON、WXML，再在开发者工具实测首尾定位、跨页居中和胶囊切换。滚动拦截仍需真机复测。

## 重新进入轮播页面后停在两页中间

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1，390px 视口。分别用实例和全局等待，重进轮播后在标题出现时或稍后开始横滑，各 8 次都吸附到第二页。另在展开和入场刚开始时重进页面，两组各 3 轮。嵌套 Collapse 高度为 42 → 102 → 42 → 0px。MotionTransition 退场 46ms 即重开，第二次入场完成后再关闭，总计 2 次入场完成、1 次退场完成。未复现 5.38 的阻塞，保留实例等待以兼容旧版。真机和繁忙页面待测。

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信开发者工具 375px 视口。反复 `reLaunch` 进入[轮播示例](../../../pages/component/swiper.uvue)，出现首次布局未提交、拖动有位移但松手未吸附。仅换布局等待后，连续 6 次注入横滑均未到达下一页。编译产物中的全局 `nextTick` 等待所有未完成的组件提交，已退出页面的回调可能不会返回。

[组件渲染等待](../../../utils/mio/components/render-tick.ts)先让属性更新进入队列，再等当前实例的 `$nextTick`。量测、受控确认、目标页布局和快选释放统一使用它。重新编译后，同一流程连续 6 次都从第一张到第二张，侧边快选、月份联动及短条折成数字也通过。开发者工具注入只能验证事件和状态，WXS 对真实页面滚动的拦截仍需真机。

## 等量换项后旧触点继续翻页

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.1，375px 视口。在 [Tabs 示例](../../../pages/component/tabs.uvue)头部插一项，选中七个有效页的中间页「本周排行榜」。向左拖动 135px，松手前反转顺序。当前页号和总数均未变化，指示器已回中，内容仍偏移 135px。继续拖动再松手会切到「关注」。给单个 Swiper 绑定 `:key` 后，生成的 WXML 只有普通 `key` 属性，复测时旧手势仍在。

示例按有效页的 `value` 顺序更新 `reset-key` 并清空进度。[Swiper 控制器](../../../components/mio-swiper/core/controller.ts)撤销旧手势和过渡，按新顺序定位。开发者工具注入同一组触摸事件后，重排、继续移动和松手三个时点，标题、指示器和内容均留在原频道。手机触摸、滚动交接和跟手延迟待验。

## 自定义逐帧事件在子组件参数中不可见

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1。[Swiper](../../../components/mio-swiper/core/config.ts) 用第一条实际进度检测 WXML 绑定。并排测试两组轮播，未绑定的一组未读取参数，随后移除场景进度监听。显式绑定的一组继续收到完整进度，拖动、折返、跨页定位和末帧通过。升级后需复测 `detail.__args__` 是否仍同步读取。

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.2。并排挂载有、无 `@resize-frame` 的组件，编译后的 WXML 只有前者带 `bindresizeFrame`，两者的 Vue 节点参数和 attrs 都没有 `onResizeFrame`。只检查 Vue 参数会漏发事件。

[Collapse 的通知适配](../../../components/mio-collapse/core/frames.ts)在起播时通过微信组件作用域分发一次 `resizeFrame`。当前 uni-app 事件处理器会同步读取 `detail.__args__`。按需提供该参数，已绑定的回调即使只保存整个事件，也会取到参数。无绑定时未发生读取，不再发送后续帧。独立安装包验证等高替换、动态换高、直接落位和卸载取消。此行为依赖当前框架的事件封装，升级时用未绑定、读取字段、只保存事件三种方式复测。真机待验。

## 作用域插槽中的轮播图层缺少页级注入

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.1。在[全屏轮播](../../../pages/component/swiper.uvue)内由私有页组件渲染作用域插槽。开发者工具中图层的 Vue 父级直接指向轮播，跳过页组件。插槽外还出现 `uni__inherit_flex_box_style` 容器，原布局下高度为 0，标题和底栏超出视口。

[页组件](../../../components/mio-swiper/parts/swiper-page.uvue)和轮播窗口在微信用单格网格让插槽容器撑满。找不到页级注入时，[图层登记](../../../shared/mio/swiper.ts)只让数字编号沿实际视图树冒泡，由最近的页认领，卸载清理待处理项。复测容器为 375×721px，三页共九个图层均登记。注入向左 180px 的移动后，两页横坐标分别为 −180 和 195，松手后选中第二页。真机滚动拦截、嵌套轮播和触摸延迟待验。

## 名片插槽异步增高后按钮被裁切

2026-12-27，HBuilderV 5.38.2026112503-alpha，独立安装的 [AvatarGroup 示例](../../../pages/component/avatar-group.uvue)，微信开发者工具基础库 3.18.1，375px 视口。勾选「模拟下次移除失败」，打开第二位成员的名片并移除。错误提示插入后，内容增高到 137px，外层 Popover 仍保持原来的 108px，底部按钮只露出上半部分。自动化调用按钮的 `tap()` 仍能重试，单看事件结果会漏掉裁切。相同示例在 Edge 159 和 iOS 26.5 模拟器上能随内容增高。

名片内容由页面插槽提供，只有插槽内部状态变化时，不能依赖外层面板的更新钩子重新量测。示例在失败成员变化后用 `flush: 'post'` 调用头像组的 `refresh()`。复测面板和名片内容同为 216×137px，关闭和重试按钮完整可见，重试后成员从 12 人变为 11 人。真机仍需复测异步更新、触摸和上下避让。

## list-view 编译成 scroll-view

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信发行包。直接照搬 App 的 `list-view` 和 `list-item v-for`，WXML 中外层变成了 `scroll-view`，内部仍是对整个数组循环的 `list-item`。不能仅凭模板标签认定会自动回收。升级 SDK 时先检查产物和实际提交的行数。

[List](../../../components/mio-list/mio-list.uvue) 在微信端仅循环[视口附近的行](../../../components/mio-list/core/weixin.ts)，上下用空白块占位。先用默认行高估算，在组件作用域内批量查询视口和行，按返回的行 ID 与窗口版本过滤旧结果。[累计高度](../../../components/mio-list/core/height-index.ts)按稳定键留存，宽度或数据源变化时重新估计。视口上方的高度改变时同步修正位置。

用发行包的真实逻辑层与模拟的 `setData`、布局回调测试了 1 万条数据。视口高 320px、初始行高 52px 时，顶部提交 16 行，中部 26 行。将第 5001 行增高 92px 后，下一行的定位值增加 92px，折叠后恢复。末尾能看到第 10000 行，切到空列表和普通列表后停止查询。WXML 编译通过。开发者工具提示重新登录，仍需真机检查快速滑动、异步图片撑高、换宽和下拉刷新。

## 虚拟行独立换高与滚动位置补偿

2026-12-27，HBuilderV 5.38.2026112503-alpha、微信开发者工具基础库 3.18.1。插槽内子组件自己从 52px 展开到 156px，List 未更新，下一次定位沿用旧高度。将原生组件作用域传给全局相交观察接口时，测试中没有收到交叠变化。改用微信组件实例的 `createIntersectionObserver` 后，相同节点能收到 0.5 → 1 → 0.5 的回报。

[微信窗口](../../../components/mio-list/core/weixin.ts)让渲染区共用一个 2px 高的探针，按缓存高度露出一半。整体高度变化后合并测量当前窗口。移动窗口时同步更新探针，切回普通列表、清空或卸载时断开监听。没有相交监听时，依靠组件更新和滚动事件中的内容高度变化补测。若多个子项独立增减且总高度刚好不变，需等下一次窗口或内容更新再校准。

连续定位时也要避免重复补偿。第 51 行展开后，定位到第 52 行，窗口上方的占位增加了 156px，视图层回报的滚动位置也多了 156px，最终落到第 55 行。[渲染窗口](../../../components/mio-list/mio-list.uvue)设置 `overflow-anchor: none` 后交给高度索引校正。复测一万条数据和 320px 视口，顶部 16 行、中段 26 行，首行展开和收起后下标 5 的位置分别为 364px 和 260px。中段连续定位到下标 50、51、52 均命中目标。真机仍需验证惯性滚动、异步图片和不同渲染引擎。

2026-12-31，用 [List 回归脚本](../../../scripts/mio-tests/list.mjs) 模拟微信分支，追加、头插或逆序后同轮调用定位曾读到旧高度表，出现 `NaN` 或被旧锚点覆盖。[渲染窗口](../../../components/mio-list/core/weixin.ts) 在计算位置前先同步最新行，已按新行定位时跳过本轮的旧锚点恢复。窗口与布局未变时，单改触底阈值或滚动位置不再整窗量测。脚本覆盖行独立增高与窗口变化后的补测，仍需在微信真机核对实际滚动位置。

## 数据换序后作用域插槽仍按旧顺序显示

2026-12-27，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.1。[List](../../../components/mio-list/mio-list.uvue) 的 `#item` 在 WXML 中按循环位置分配插槽名。外层循环同时按业务键移动节点时，将「甲乙丙」反转后仍显示「甲乙丙」，头插后也可能对不上。

微信端将外层投影位置固定，普通数组用下标，虚拟窗口用窗口内序号。行高缓存、滚动定位仍用数据键。按住期间若同一位置换成另一项，[列表](../../../components/mio-list/core/dividers.ts)取消旧操作。投影行可能晚于 List 的 `onMounted` 挂载，第一行登记时也要同步首线。复测默认插槽、普通数组和一万条虚拟数据的反转、头插、按压及远跳返回。真机仍需检查快速连续拖动和异步增高。

## 完整退场后同步重开，隐藏状态没有提交

2026-12-26，HBuilderV 5.38.2026112503-alpha，微信发行包。[显隐组件](../../../components/mio-motion-transition/mio-motion-transition.uvue) 单个 `view` 的动态 `key` 在 WXML 中为普通属性。Node 24 执行编译出的组件和运行时，模拟 `setData` 回调，并在 `after-leave` 内同步写回显示。直接通知时只提交了新键，`wx:if` 始终为真。

[布局等待](../../../components/mio-motion-transition/core/layout.ts)先让渲染入队，再用当前实例的 `$nextTick` 等该次提交。复测收到隐藏提交回调后才通知，重开另一次提交显示。旧回调和卸载由[组件回归](../../../scripts/mio-tests/motion-transition.mjs)覆盖。上述对照只验证逻辑层提交次序，微信视图层的插槽释放与真机运行仍需复测。

## 原生导航栏下的居中弹窗偏下

2026-12-26，HBuilderV 5.38.2026112503-alpha，uni-app x 微信发行包。微信适配层将 `windowTop` 设为 0，`fixed` 层的屏幕起点由 [`screenTop`](https://doc.dcloud.net.cn/uni-app-x/api/get-window-info.html) 给出。用同一次 `getWindowInfo()` 返回的 `windowHeight` 和 `screenTop`，将屏幕中点换算为层内的 `screenHeight / 2 - screenTop`。自定义导航允许起点为 0。屏幕与窗口的高度差可能还包含底栏，不能全部当成顶部偏移。缺少起点时按窗口居中。

用 Node 24 执行[Modal](../../../components/mio-modal/mio-modal.uvue) 的微信发行产物并模拟窗口参数。390×844、原生导航区 91px 时，面板中心从屏幕 Y=513 回到 422。自定义导航和有无底栏的组合也对齐 422，见[布局回归](../../../scripts/mio-tests/modal.mjs)。未在开发者工具或真机复测。部分开发者工具版本的 tab 页可能把底栏计入 `screenTop`，应与真机读数对照。

## Flex 间距与 iOS Vapor 的差异

2026-12-22，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.1。与 [iOS 模拟器](ios.md#flex-容器的-gap-未生效)使用同一独立测试页。自动化读取 50×18px 子项坐标，横排和竖排间距均为 12px，宽 112px 容器每行两项，简写和分写均为列距 12px、行距 8px。嵌套内外 4px 和 16px、动态更新后 24px、零间距和 class 写法均符合预期。插槽内四个自定义组件截图呈两行两列，行列均有间隔。

微信模拟器可直接用 Flex gap，跨端 Space 仍保留外边距方案。微信真机、其他基础库版本需另测。

## ③ UniElement 同步量测报错

旧记录中逻辑层调用 `getBoundingClientRect()` 抛出 `is not a function`。组件常规量测走 `getBoundingClientRectAsync()` 或合适的选择器查询，检查节点仍属于当前实例。不要将这个限制外推到 WXS 的视图层对象，见 ⑮。图标与文字行高见[多端对照 ①②](shared.md)。

## 侧滑行变窄后仍沿用旧宽度

2026-12-30，HBuilderV 5.41.2026122701-alpha 编译，Node 24 挂载微信分支并模拟选择器查询。[SwipeAction 用例](../../../scripts/mio-tests/swipe-action.mjs)中，首次挂载后发送窗口变化通知，原实现仍只有一次行宽查询。App 与 Web 使用节点尺寸观察器，微信分支的查询只返回一次结果。

[组件入口](../../../components/mio-swipe-action/mio-swipe-action.uvue)复用页面尺寸通知，在行样式变化或恢复显示后重新量测。[查询回调](../../../components/mio-swipe-action/core/swipe-platform.ts)检查本次订阅是否仍有效。模拟先收到 180px 新宽度，再收到 360px 旧结果，仍保留 180px。后台、卸载和拖动期间的查询次数已核对。微信开发者工具与真机仍需验证窗口变化和视图提交时序。

## ⑭ scroll-view 内部移动事件丢失

2026-11-27，开发者工具基础库 3.18.0。内部起手，外层能收到 start 和 end，中间只见滚动事件，逻辑层和 WXS 都可能收不到 move。绑在滚动区自身也未恢复。把处理函数放到滚动区内的内容节点后，每次移动都有记录。

同一节点同一事件避免同时交给 WXS 和逻辑层。需要两者时分层，例如让逻辑层在内、WXS 在外，避免冒泡被提前拦截。分别从头部、内容顶部、内容中间起手，记录事件目标和滚动偏移。滚动是否被阻止要在真机上确认。

## ⑮ 在 uvue 中接入 WXS

2026-11-27 开发者工具验证。`MP-WEIXIN` 模板分支中用 `<script src="./x.wxs" module="guard" lang="wxs"></script>` 声明模块，放在组件脚本之后。模板可直接写 `@touchstart="guard.start"`，检查生成的 WXML 是否绑定到对应模块。WXS 使用 ES5 兼容写法，当前编译器还需避开科学计数法字面量。

- `event.instance` 或 `ownerInstance.selectComponent(...)` 返回的视图层对象可同步取矩形，实测包含滚动偏移。`ownerInstance.getState()` 存手势状态，`callMethod` 调用组件通过 `defineExpose` 暴露的方法。`setStyle` 在当时使用单词或连字符形式的键生效。
- **插槽作用域。** 2026-12-17，5.38 编译器与开发者工具。触摸区和运动节点分属不同组件，按 ID 查不到目标，拖动仍可能通过 `script` 生效。触下后在 `onStart` 看 `drag.path`。让[私有容器](../../../shared/mio/weixin-drag-view.uvue)自己声明触摸区、把手和色条，插槽只填外观。使用现成组件的页面无需添加 WXS。
- **连续位置与档位。** [开发者工具对照](../../../docs/mio-motion.md#微信拖动接入安排)中移动 42px，目标和色条同步移动，业务回调可能按 10px 步长只报告 40px。逻辑层样式未逐帧变化也不能证明没动。检查松手、外部改回同一档、同页多个实例、缺目标时整组回退。见[回归用例](../../../scripts/mio-tests/weixin-drag-view.mjs)。

## 动画合并与快速重进

- 2026-12-21，HBuilderV 5.38 压缩发行包、开发者工具基础库 3.18.1、ES6 转译开启。普通 `fx.scene` 启动时报 `Cannot read properties of undefined (reading 'isNativePath')`。检查转译后的函数发现，跟手分支里的局部常量被提升成与模块同名的 `var`，未进入该分支也会遮蔽模块。临时只改局部变量名即可恢复。源码把[跟手首帧读取](../../../shared/mio/motion/scene/scene-session.ts)放入独立函数，再用未改写的发行包复测。升级编译器后需验证压缩包中的实际调用，单看编译结果无法发现这类问题。
- 同一环境用 `0 → 90 → 180 → 270 → 360` 匀速循环，恰好从零点反播时须先发送 360° 再过渡到 0°，否则两个 0° 之间没有动画。开发者工具验证了反向角度、换向、暂停和释放。计时器迟到与相邻轨道的边界用[模拟时钟](../../../scripts/mio-tests/motion-platform.mjs)覆盖。不同机型上的连续换轮接缝和后台恢复仍需真机复测。
- 5.38 编译产物中 `UniAnimation.pause()`、`currentTime` 曾抛错，取消会写回末帧，生成的 WXS 无完成通知。首尾值同批写入还可能合并。[微信执行层](../../../shared/mio/motion/platform/weixin/weixin.ts)分批发端点并抵扣等待时间，时间线负责收尾与打断。升级编译器后重新对照暂停、反向、重播和取消。
- 旧页的 `setData` 可能没有回调。优先等待当前实例 `await (owner?.$nextTick?.() ?? nextTick())`，返回后核对轮次和存活状态。5 次重进的对照使用编译产物模拟旧回调未返回，另在开发者工具切换扫光与融合。详见[场景切换记录](../../../docs/mio-motion.md#57-验证记录)。

## 自定义按钮有点击但外层表单没响应

2026-12-26，HBuilderV 5.38.2026112503-alpha 发行构建，微信开发者工具 2.02.2611301，基础库 3.18.1。在同一表单里点原生按钮可提交和重置。把按钮包进自定义组件后，内部 `button` 的 `form-type` 仍正确，点击计数增加，外层 `submit` 和 `reset` 都没触发。

[Button](../../../components/mio-button/mio-button.uvue) 在微信分支通过 `defineOptions` 声明 `behaviors: ['wx://form-field-button']`，让内部按钮关联外层表单。复测两轮保存和重置，共 4 次点击、2 次提交、2 次重置。加载和禁用没有增加计数。

2026-12-27，拖动只取消组件 `click`，原生表单和开放能力的触发交给微信判断。编译产物和组件测试确认，只有禁用、加载和冷却会清空 `form-type` 和 `open-type`。轻拖后的实际表单与授权行为待真机复测。

本环境用 `miniprogram-automator` 的 `tap()` 只触发点击，连原生对照按钮也没有提交表单。表单结果要在模拟器界面实际点击核对。开放能力可检查 `open-type` 的移除和恢复，用模拟事件核对[回调透传](../../../scripts/mio-tests/button.mjs)。真机授权、拒绝和返回时序另测。

## 微信验证码与弹层

2026-11 旧场景。相同分支改变 `key` 时容器仍可能复用。滑出到滑入直接改位移，可能横穿卡片。旧版验证码适配器用关键帧类，`out/waiting` 用 `mp-out`，`in/idle` 保持 `mp-in`。曾把 idle 误映射到滑出导致整卡空白。删除静态起点也曾使滑入消失，原因未隔离。同例中高度过渡可用，见[多端对照](shared.md)。当前[验证码](../../../components/captcha/captcha-flow.ts)先等待当前实例提交旧题移除，再挂载新节点并用 Motion 从指定起点滑入。

旧 WXSS 场景下 `pointer-events` 和图标点击转发不可靠，点击绑到外层 `view`。旧 `dialogPage` 内普通选择器和 `uni.getElementById` 曾返回空，异步回调中也取不到当前实例。需要时挂载期缓存所属实例和页面，再在正确作用域量测。普通业务页分开验证。

## 小程序端自动化实测注意事项

2026-11-27 基础库 3.18.0 及后续 3.18.2 开发者工具记录。以下命令参数按当时环境整理。

- HBuilderV CLI 用 `launch mp-weixin --project <工程路径> --compile true` 编译。微信开发者工具 CLI 用 `auto --project <unpackage/dist/dev/mp-weixin> --auto-port 9420`，再用 `miniprogram-automator` 的 `connect({ wsEndpoint })`。遇到 `APPID_ERROR`，曾用现有 AppID 先 `open --project` 再对同一路径 `auto`。
- `page.getElementByXpath("//*[@class='x']")` 能定位组件内元素。该版本 `A >>> B` 曾把句柄解析到页面根，逻辑层 `wx.createSelectorQuery()` 用 `>>>` 还曾引发栈溢出，需关闭对应测试工程再打开。`page.scrollTop()` 在抽屉页恒为 0，改查 `selectViewport().scrollOffset()`。
- `element.touchstart / touchmove / touchend` 以给定元素为目标，不重新做坐标命中。传入 `touches` 和 `changedTouches`，需要屏幕坐标时显式给 `screenX / screenY`。注入可触发滚动，但不能验证 `catch`、`preventDefault` 或 `return false` 对真实输入的拦截。
- `mp.evaluate` 可返回 Promise。临时诊断可由 WXS 调用暴露方法写测试标记，再用 `mp.callWxMethod('getStorageSync', key)` 读取。首帧采样注意工具库 `reLaunch` 曾额外等待 3 秒，可用 `callWxMethod('reLaunch', ...)` 对照。
- 遇到 `[plugin:uts] ENOENT …uts2js…` 后编译不退出时，先确认进程和产物是否完整。历史案例在停止对应构建、清理该测试工程 `unpackage/cache/.mp-weixin/.uts2js` 后重编恢复。

## 按需编译时 Sheet 入口缺失

2026-12-20，HBuilderV 5.38.2026112503-alpha，微信开发者工具基础库 3.18.2。独立工程只通过 Sheet 间接使用 RefreshScroll 时，两个组件用同一模块名引用 `drag-guard.wxs`，编译显示成功，但 `usingComponents` 指向的 `mio-sheet.js` 和同名 WXSS 缺失，页面白屏。自动化报 `page node not found`。旧版 Sheet 同样复现，页面单独再引用 RefreshScroll 时文件齐全，全标签工程容易漏掉这一问题。

[Sheet](../../../components/mio-sheet/mio-sheet.uvue) 单独使用 `sheetDragGuard` 作为模块名，事件引用同步更新，仍与 RefreshScroll 共享同一份 WXS。复测只间接引入 RefreshScroll 的工程，入口文件齐全，页面可打开，内置关闭按钮可用。微信真机的拖动与滚动交接仍待复测。

## 条件默认插槽与图片换源

2026-12-30，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.3。[卡片示例](../../../pages/component/card.uvue)在默认插槽内切换正文时，编译产物仍有 `u-s="{{['d']}}"`。改为在组件上区分有无正文，空正文分支不再登记默认插槽。实测 375px 视口中，卡片从 154px 收到 89px，头尾之间保留一条线。关闭分隔线后为 88px，恢复后回到 154px。转发封面也会提前登记，内部表面用入口计算的 `coverMode` 判断是否绘制。真机待测。

2026-12-28，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1。用同一实例的条件默认插槽覆盖 Avatar 文字、具名插槽覆盖 List 标题，再关闭条件。WXML 的 `u-s` 仍登记插槽，头像空白，列表标题消失。将条件放到组件上，以 `v-if` 和 `v-else` 分别渲染有插槽和无插槽的分支，复测能从「插」「新标题」恢复为「甲」「原标题」。仅用于允许重建组件的场景，不在组件内为此轮询或量测。Android 15 和 iOS 27.2 模拟器同实例切换 Avatar 可恢复，微信真机待测。

2026-12-19，HBuilder 5.38，uni-app x 微信小程序构建。以下为编译产物对照，未做微信真机复测。

- [头像示例](../../../pages/component/avatar.uvue)在同一个实例中用 `<template v-if="..." #default>` 切换自定义内容时，Web VDOM 可以增删插槽。微信 WXML 仍固定登记默认插槽，只有插槽内容带条件。依赖 `slots.default` 判断回退的组件可能显示空白。示例改为两条组件分支，复查 WXML，只有自定义分支登记默认插槽。
- 2026-12-22，[分割线示例](../../../pages/component/divider.uvue)切换标签和内置文字时复现同样的登记方式。拆成有插槽和无插槽两条分支后，WXML 只有标签分支带默认插槽标记，文字与纯线分支不带。HBuilderV 5.38 Alpha 编译产物验证，微信运行待测。
- 2026-12-24，HBuilderV 5.38.2026112503-alpha 独立包验证[Empty 的具名插槽](../../../docs/mio-ui.md#空状态)。同一实例用 `<template v-if="show" #text>` 时，Web VDOM 和 iOS 27.2 模拟器切回内置文案，微信 WXML 却始终在组件上登记 `u-s="{{['text']}}"`，只有内层文字带 `wx:if`。要恢复属性文案时，用 `v-if` 和 `v-else` 分别渲染带插槽和不带插槽的组件。复查 WXML，仅自定义分支登记 `text`，微信运行待测。
- 同版独立包编译[CountDown](../../../docs/mio-count-down.md#事件和默认插槽)，`<template v-if="show" #default="{ totalSeconds }">` 始终登记 `u-s="{{['d']}}"`，`wx:if` 在插槽内部。相对时长更换组件实例会重新计时。需要保留进度时固定声明插槽，在里面按条件展示自定义内容或 `text`。WXML、WXSS 编译通过，微信运行待测。
- [头像组件](../../../components/mio-avatar/mio-avatar.uvue)换源时，单个 image 的动态 key 在 WXML 中是普通 key，事件包装函数读取当前请求。按请求 id 渲染单项列表后，产物有 wx:key，load 和 error 都绑定该项的回调与 id。真机还需交替切换好图、坏图及同地址重试，检查迟到事件和回退内容。

## 横向滚动视口通过默认插槽接收列表时，锚点未滚入

2027-01-01，HBuilderV 5.41.2026122701-alpha，微信开发者工具基础库 3.18.1。[Steps 视口](../../../components/mio-steps/parts/steps-window.uvue) 跨组件接收默认插槽，`scroll-into-view` 指向插槽内的末项。点按跳转后步骤已切换，末项触区左边仍在 534px，超出屏幕。同样布局在 Web 可定位。

等宽项改由 `scroll-left` 接收当前下标乘列宽。375px 视口下，末项触区左边从 534px 移到 277px，返回后第一项为 54px。仅验证这一层插槽结构，其他组件层级、动态变宽项与微信真机待复测。
