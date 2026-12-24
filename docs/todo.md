# 待办

Mio UI 在项目根目录开发。公共组件入口为 `components/mio-xxx/mio-xxx.uvue`，共享视图和上下文放在 `shared/mio/`，工具和样式分别放在 `utils/mio/`、`styles/mio/`。原生插件保留在 `uni_modules/mio-native-*/`。发布清单和模块元数据分别维护在 `scripts/mio-components.json`、`scripts/mio-package.json`。产物路径与外部工程安装方式见 [Mio UI 接入与迁移](./mio-ui.md)。

组件部分以 sard-uniapp@1.30.6 官方索引的 110 个组件为基准，2026-12-02 盘点。做完一项就勾选并提交；要提前的直接挪位置，要新增的直接加一行。新建组件的规范见 `skills/create-component.md`，落笔前先读 sard 源码的 `components/<名>/`（`npm pack sard-uniapp` 解包）。

## 当前进度（2026-12-25）

**下一项是第四批 [16 Progress 进度条](./mio-component-polish.md#第四批-数字与进度)。** [15 CountDown](./mio-component-polish.md#countdown-倒计时) 已修复后台恢复、换目标和按钮冷却，支持动效与等宽数字配置，并与 [14 CountTo](./mio-component-polish.md#通知计数动效) 完成联测。源码示例与独立安装包已通过五端编译、Web 和 iOS 模拟器验证。Android、鸿蒙、微信运行和真机回归待补。

[13 RefreshScroll](./mio-component-polish.md#refreshscroll-刷新与滚动) 已修复手势取消、刷新提示和换源定位，并与 [12 LoadMore](./mio-component-polish.md#loadmore-加载更多)、[11 Empty](./mio-component-polish.md#empty-空状态)、[10 Loading](./mio-component-polish.md#loading-加载指示器) 完成首轮联测。第三批已通过五端编译、Web 和 iOS 模拟器验证。

[08 TagGroup](./mio-component-polish.md#taggroup-标签组) 复用 [07 Tag](./mio-component-polish.md#tag-标签) 和 [04 Space 与 05 SpaceItem](./mio-component-polish.md#space-与-spaceitem)，已完成开发、五端编译、Web 交互与 iOS 模拟器验证。[06 Badge 徽标](./mio-component-polish.md#badge-徽标)已接入首次缩放、[CountTo 滚动](./mio-component-polish.md#通知计数动效)和可选描边。

[03 Divider](./mio-component-polish.md#divider-分割线) 已复用 [09 Text](./mio-component-polish.md#text-分阶段打磨) 处理长文，五端编译、Web 交互与 iOS 模拟器对照通过，App 和微信真机仍待回归。

[01 ConfigProvider](./mio-config-provider.md#配置读取优化)、[02 Icon](./mio-component-polish.md#icon-初评) 与 [Motion 两轮性能优化](./mio-motion.md#性能与功耗专项) 本阶段开发收尾，五端编译通过。ConfigProvider 的[真机回归](./mio-component-polish.md#配置入口)、Icon 的真机与组合回归、Motion 的高刷与功耗实测继续单列。

文档站素材已整理到 [Icon 使用指南](../components/mio-icon/README.md) 和 [Motion 使用指南](../shared/mio/motion/README.md)。新增字形遵循[图标维护流程](../skills/create-icon/SKILL.md)。

**当前任务是[逐个打磨存量组件](./mio-component-polish.md)。** 按依赖顺序分 15 批。逐项检查能力缺口、动画迁入 Mio Motion 的情况和全局 Config 的接入范围。最后单独做全库组合回归。

[15 批顺序](#开发顺序与工期) · [功能缺口](#重点完善) · [Motion 专项](#当前专项-mio-motion) · [配置字段](./mio-config-provider.md#逐组件进度) · [全库组合回归](#全库组合回归)

- [Mio UI](./mio-ui.md#在新项目里使用) 与 [Mio Motion](./mio-motion-api.md#安装与入口) 已取消分版，完整保留原标准版能力。[产物比对和独立工程验证](./mio-ui.md#统一发布验证)通过。下方历史记录保留当时的版本名称。
- 本阶段 10 项基础组件已完成开发，分别是 [Tooltip 文字提示](./mio-tooltip.md)、[Slider 滑块](./mio-ui.md#滑块)、[CountTo 数字动效](./mio-ui.md#数字动效)、[CountDown 倒计时](./mio-count-down.md)、[Stepper 步进器](./mio-stepper.md)、[Rate 评分](./mio-rate.md)、[Empty 空状态](./mio-ui.md#空状态)、[Progress 进度条](./mio-ui.md#进度条)、[ProgressCircle 环形进度条](./mio-ui.md#环形进度条)和[头像与头像组](./mio-ui.md#头像与头像组)。
- **[头像](../pages/component/avatar.uvue)和[头像组](../pages/component/avatar-group.uvue)已完成开发，合计一项。** [首轮验证](./mio-avatar-group.md#首轮验证)后仍需真机回归。暂停新增组件，集中打磨所有现有组件在 iOS、Android、鸿蒙、Web 和微信小程序上的体验。完成[逐组件验收](./mio-component-polish.md#逐组件验收表)和[全库组合回归](#全库组合回归)后再从 [Select](#第三阶段组合组件) 开始下一批。
- [Mio Motion 动效专项](#当前专项-mio-motion)与划卡验证单独跟踪。[5.7 渐变与遮罩](./mio-motion.md#渐变遮罩与文字拆分)与 [5.8 液态文字融合](./mio-motion.md#液态文字融合)已完成 Android、鸿蒙和 iOS 以及 Web 和微信小程序的实现与首轮验证。Slider 和 Switch 的自绘手势及动效已全部接入，划卡三项验证已结束，裁剪器通用层通过[首轮真机验证](./mio-motion.md#裁剪器首轮真机验证)。新基座和手机的[集中复测](./mio-motion.md#一次真机复测)继续跟踪。组件动效随本轮逐项迁移。
- Slider 功能开发已完成。除自绘滑块外，还支持 [iOS 系统滑块](./mio-ui.md#ios-系统滑块)和[玻璃滑块](./mio-ui.md#玻璃滑块)。[验证记录](#slider-验证记录)和[待真机回归项](#slider-真机回归)分别列在下方。
- 表单组件共 17 项，已完成 8 项，剩余 9 项。Tooltip、CountTo、CountDown、Reaction 和 4 个展示组件不计入表单进度。
- Tooltip 之前的组件已由项目维护者确认完成真机测试。下方勾选项保留测试场景，便于后续回归。卡片玻璃模式下自定义描边仍按已知限制记录。
- 当前发布清单包含 57 个组件，包括 `mio-config-provider`、头像组使用的 `mio-popover` 和子面板依赖的 `mio-menu`。`mio-popover-trigger`、`mio-button-menu`、`mio-context-menu` 已在仓库实现，尚未列入发布清单。发布前仍按[验收说明](./mio-ui.md#发布前验收)检查完整包和原生依赖。
- [5.8 验证记录](./mio-motion.md#58-验证记录)已更新。全库 1,075 项测试、[Edge 实测](../scripts/mio-tests/motion-browser.mjs) 3 组、[TypeScript 与 Swift 对照](../scripts/mio-tests/motion-scene-plan.mjs) 6,103 个采样点、[iOS 模拟器](../scripts/mio-tests/motion-ios.swift) 98 项 UIKit 回归和两版打包检查通过。本轮编译覆盖 iOS、Web 和微信小程序，之前的五端结果见[首版联动回归](./mio-motion.md#首版联动回归)。

## 当前专项 Mio Motion

**先保留完整效果和交互，再在行为等价的实现中选实测开销最低的一种。** 组件声明联动关系，Motion 负责选择执行路径。Android、鸿蒙和 iOS 提供原生插件，Web 和微信各有专用执行层。详见[实施计划](./mio-motion.md)和[当前 API](./mio-motion-api.md)。

### 性能与功耗

- [x] 完成[第一轮优化与同场景负载对照](./mio-motion.md#性能与功耗专项)。保留现有 API，隔离失败任务，减少等待、交错、离屏和普通跟手的连续工作，跳过同值提交，压缩匀速旋转关键点。
- [x] 完成[第二轮联动与旋转优化](./mio-motion.md#第二轮联动与旋转优化)。合并 Slider 和 AvatarGroup 的关联输入，减少跨桥读回、静止层动画和临时分配，微信支持连续多段纯旋转。复查共享时钟失败、终态重入、跨档通知和微信压缩包，保留公开 API 与同步 `set` 语义。
- [ ] 真机对照持续旋转、长列表离屏及重新入屏、交错和切后台。记录帧回调、高刷释放、耗电和温升。复测微信整圈接缝及 iOS 冷启动数字虚化同步。

### 已有能力与设计准备

- [x] 从 56 个组件目录中整理出 28 个直接实现动效的组件，按[驱动、输出、编排与中断](./mio-motion.md#现有动效可以怎样拆)归纳共性，保留 [Slider 逻辑基线](./mio-motion.md#slider-基线与真机对照)。
- [x] 建立[独立调试页](./mio-motion.md#独立调试页)。从「组件 → 基础 → 动效调试」进入。跟手、弹性、划卡、扫光和融合提供 Motion 和强制兼容两种路径。过渡、编排、循环、追值、收展、绘制另有原版对照。
- [x] 实现独立 [Motion API](./mio-motion-api.md) 与 iOS 插件打样。两版分别安装到空白工程，验证原生播放、手势、回退、停播与中断。已记录[模拟器结果和踩坑](./mio-motion.md#开发记录)。
- [x] [Web 与微信小程序适配](./mio-motion.md#web-和微信小程序验证)已接入 Lite 和标准版。两端检查八组场景、显隐组件与 Modal，覆盖自动执行和强制兼容，独立包均在空白工程编译通过。
- [x] 确定[动效组件的公开范围](./mio-motion.md#动效组件的公开范围)。Mio UI 只保留 `mio-motion-transition` 作为公开动效预设。其他动效由各组件在内部调用独立的 `mio-motion` 编排。
- [x] 维护者确认[入场结束闪帧](./mio-motion.md#2026-12-17--入场结束时闪回起始缩放)已修复。保留 UIKit 末帧交接回归。
- [x] 完成 [`mio-motion-transition` 与 Modal 的 iOS 打样](./mio-motion.md#弹窗与显隐过渡)。从「组件 → 基础 → 显隐过渡」对照三套预设、受控弹窗和静态队列。模拟器已验证中途重开保留输入、玻璃、遮罩和叠加抽屉。
- [x] 旧版 7 个预设均已在 [`effects/`](../components/mio-motion-transition/effects/) 独立实现，共用[一张策略表](../components/mio-motion-transition/presets.ts)。显隐对照 123 组场景、27 条时间线，裁剪器在临时副本中对照 12 组操作，结果一致。
- [x] [正式 Modal](../components/mio-modal/mio-modal.uvue) 和 `Modal.show()` 已接入 `mio-motion-transition`。对照页保留 [旧版 Modal](../laboratory/motion/legacy-modal.uvue) 和旧版宿主。UI 完整包随附 `mio-motion`，独立引擎仍可单独安装。
- [x] [Calendar](../components/mio-calendar/mio-calendar.uvue) 的年月层和自定义面板均改用 `mio-motion-transition`。两版在 iOS 模拟器验证退场中重开保留选中日期，最终只发一次 `panelClosed`。联测覆盖时间滚轮在退场末帧卸载。
- [x] [ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 的全屏滑入、复原按钮和[四个裁剪动作](../components/mio-image-cropper/core/crop-motion.ts) 已接入 Motion。[联测](../scripts/mio-tests/image-cropper.mjs)覆盖连续切比例、重抓、导出、退场和换图。
- [x] 整理[共享运动值与声明式联动](./mio-motion-scene.md)，明确[狸花番研部划卡示例的验证范围](./mio-motion-swipe-deck.md)。
- [x] **MotionValue**　用[可控时钟](../scripts/mio-tests/motion-view.mjs)验证[一份运动值驱动两个节点](./mio-motion-scene.md#第一组用例)。覆盖初始、半程和终点，按同一时刻读取位置、速度、目标、阶段与剩余时间。验证位置连续和显式传入弹簧初速。
- [x] **派生计算与多节点绑定**　[通用执行层](./mio-motion-scene.md#通用执行层用法)支持分段映射、条件、阈值事件和同帧合成。[专项测试](../scripts/mio-tests/motion-scene.mjs)覆盖多输入、写入冲突、启动和运行失败、旧回调、取消及卸载。已核对时间线、单轴手势和[两版独立安装](./mio-motion.md#共享运动值验证)。
- [x] **ImageCropper 连续接管**　[通用时钟](./mio-motion.md#连续动画接管)通过 100ms 连点、45° 追加、续速、制动、混合、复原、换图与导出回归。两版独立安装均通过五端编译，桌面 Chrome 验证连点和导出。
- [x] **5.1 ImageCropper 首轮真机验证**　维护者确认通用层动效符合预期。保留当前手感和[复测清单](./mio-motion.md#裁剪器首轮真机验证)，用于对照 iOS 原生接管。
- [x] **5.2 iOS 原生联动**　[Swift 执行层](./mio-motion.md#ios-原生联动验证)通过多输入、派生计算、整组绑定、阈值、重定向、回退与卸载验证。区分轨迹估算、原生已提交帧与呈现层。裁剪器固定选区已验证续速、制动、镜像过零和末帧交接。
- [x] **5.3 微信 WXS 私有拖动容器**　[调试页、普通单把手 Slider 和无内容 Switch](./mio-motion.md#微信拖动接入安排)共用同一触摸区与运动节点结构。已验证实际路径、插槽、连续跟手、同档回位、重抓、方向让位与受控回写。其他端不依赖微信容器。
- [x] **5.4 Web 联动与跨端回退**　[浏览器执行层](../shared/mio/motion/platform/web/web-scene.ts)在同一文档时间线提交多节点，支持快照、折返、暂停、部分拒绝和中途取消。宽高、条件跳变、跨场景共享输入等情况整组回退。
- [x] **正式 Slider 和 Switch**　[滑块音量](../pages/component/slider.uvue)和[开关外观与交互](../pages/component/switch.uvue)显示实际跟手路径。所有自绘模式共用 Motion 手势和数值轨道，覆盖双把手、渐变、标记、玻璃、自定义插槽、轨道内容和异步确认。移除旧播放器与原版入口，系统控件仍可通过 `use-native` 开启。
- [x] **5.5 二维手势、条件触发与松手决策**　[调试页](../pages/component/motion.uvue)「复杂联动 · 划卡」在 iOS 模拟器、Chrome 和微信开发者工具验证斜拖联动、唯一方向飞出、未命中或取消回位。[三项验证结束](./mio-motion-swipe-deck.md#验证记录)，不移植业务页。
- [x] **5.6 一致性与首版 API 定稿**　两版独立工程完成五端编译。用相同输入核对换档、折返、重抓、取消、多实例和旧回调，记录[桌面浏览器帧间隔与样式更新时间](./mio-motion.md#首版联动回归)。已整理[首版接口](./mio-motion-api.md#首版接口边界)和[使用边界](./mio-motion-scene.md#首版联动接口取舍)。真机性能单列。
- [x] **5.7 渐变与遮罩**　独立 Motion 已支持[线性渐变与透明度遮罩](./mio-motion-api.md#渐变与遮罩)。[调试页](../pages/component/motion.uvue)用一个普通文字节点验证整段扫光，支持同步光条、主题切换、离屏暂停和还原。主工程与两版独立 Motion 包已在 Web、微信和 iOS 编译，见[验证记录](./mio-motion.md#渐变遮罩与文字拆分)。
- [x] **调试页回归**　提高暗色扫光的底字与高光对比度，保留浅色配色。[场景切换测试](../scripts/mio-tests/motion-lab.mjs)覆盖微信旧页更新未返回和 iOS Vapor 实例缺少 `$nextTick` 两种情况。iOS 模拟器已对照有无 Motion 插件时的[实际执行路径](./mio-motion.md#57-验证记录)。

### 下一步与试接顺序

- [x] **iOS 刷新率策略**　[Motion 全局和单次配置](./mio-motion-api.md#刷新率策略)默认跟随系统。单次播放、时间线、拖动和场景可独立申请高刷。高刷 iPhone 的实际呈现帧率仍需真机验证。
- [x] **Android 刷新率策略**　[显示时钟](../uni_modules/mio-native-motion/utssdk/app-android/MotionDisplay.kt)默认跟随系统。开启高刷时按同分辨率下的最高档申请，Android 15 起使用 [View 帧率请求](https://developer.android.com/reference/android/view/View#setRequestedFrameRate(float))，此前使用[窗口刷新率偏好](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#preferredRefreshRate)。[首轮真机](./mio-motion.md#android-真机验证)只支持 60 Hz。高刷机型仍需核对多任务并存、松手和窗口失焦时释放、恢复与省电模式下的实际调度。
- [x] **鸿蒙标准版**　[真机回归](./mio-motion.md#鸿蒙真机验证)覆盖 DisplaySync、轨道、联动、手势、扫光、遮罩、数字融合及四个独立包。Lite 使用通用执行层。
- [ ] **鸿蒙刷新率复测**　补测 120 Hz 设备、不同系统版本、连续切换前后台与实际呈现间隔。
- [x] **Slider 跟手与管道**　[管道回放和正式单把手](./mio-motion.md#跟手与管道对照)共用连续位移和逐字挤压。脚本和 UIKit 在 300px 行程上均验证 51 个位置、9 次跨档。
- [ ] **Slider 管道真机复测**　在高刷 iPhone 上重编含 `mio-native-motion` 的基座，按住「音量」或「跟手 → G」，核对「Motion · iOS 手势 + 管道」。慢推、反向、吸附途中松手，再单独切换 G 的日志复测。微信真机检查补点与页面滚动。Progress 单独评估。
- [ ] **扫光真机复测**　重编含 `mio-native-motion` 的 iOS 基座，在「动效调试 → 扫光」与移动浏览器、微信真机对照。检查暗色下底字和亮带的可辨度、暂停换主题时的位置、循环接缝、慢放反向和离页重入。iOS 缺少插件或强制兼容时应保留静态原文。
- [ ] **Slider 与 Switch 真机对照**　用 [Slider 音量](../pages/component/slider.uvue)复测读数、形变、档位、惯性与重抓。复测双把手交叉、渐变和带内容 Switch 的拖动、异步拒绝与取消，按[真机对照方法](./mio-motion.md#真机如何比较)记录触摸延迟与帧间隔。
- [x] **Text 第三阶段 · 整段扫光**　已接入单行短文，见[用法](./mio-ui.md#跑马灯与整段扫光)和[验证范围](./mio-component-polish.md#text-分阶段打磨)。超宽时保留自然换行。
- [x] **Text 第四阶段 · 文案切换**　[淡入淡出和渐显](./mio-ui.md#文案切换)按需开启，支持叠加扫光。中途切换保留当前画面，高频更新只显示最新值。见[示例](../pages/component/text.uvue)和[收尾复测](./mio-component-polish.md#text-分阶段打磨)。
- [x] **Text 第五阶段 · 手机排版**　[标题、正文、说明与注脚](./mio-ui.md#手机排版预设)复用七档字号行高，补充语义色、斜体、荧光标记和代码样式。见[五端验证记录](./mio-component-polish.md#text-分阶段打磨)。
- [ ] **Text 后续评估 · 拆分与编排**　评估逐字弹出、波浪、逐词动画与自定义片段，按[验证顺序](./mio-motion.md#渐变遮罩与文字拆分)检查复杂字素、原文还原、波峰裁切、朗读与节点开销。复用 Motion 时间线和交错播放。

### 5.8 液态文字融合

融合效果由 Mio Motion 独立提供。业务有需要时直接使用 `fx.morphText`，不纳入 `mio-text`。

- [x] **可行性验证**　`123 → 456` 的独立原型已在 iOS 模拟器、Chrome 和微信开发者工具完成[离屏测量](./mio-motion.md#离屏绘制测量)。
- [x] **固定位数数字**　[`fx.morphText`](./mio-motion-api.md#数字融合与前景虚化) 已接入 Android、鸿蒙和 iOS 标准版、Web 和微信。支持轮廓缓存、直接融合、连珠、圆点、胶囊、自定义中间形态与渐变。虚化和换字可独立编排。
- [x] **调试页与打断**　「动效调试 → 融合」包含[十种效果](./mio-motion.md#十种效果)。三端已验证中点、反向、缩放、手势、换目标与重入。iOS Lite 在独立工程显示完整目标数字。遇到进入页面报错或只显示静态文字时，见[调试页排查](./mio-motion.md#调试页排查)。
- [ ] **扩展排版**　评估位数变化和单行短文本。当前 `99 → 100` 直接展示完整目标。拆字、业务文案及朗读留给调用方。
- [ ] **真机性能与回退**　按[真机复测清单](./mio-motion.md#一次真机复测)分别记录首次绘制、缓存命中和连续换文的上屏延迟、帧间隔 P95、内存与功耗。验证绘制不可用时能显示完整目标文本。

### 已知优化点

- [ ] **iOS 多节点注册（暂缓）**　[当前桥接](../shared/mio/motion/platform/native/bridge.ts)在提交时逐个注册目标，再整组启动。N 个不同节点通常需要 N 次注册和 1 次启动，播放中无需逐帧注册。直接传 `UniElement[]` 曾在[实测](./mio-motion.md#2026-12-17--第一条播放链路)中崩溃。后续先测粒子与列表等场景的启动开销，确有瓶颈再评估按容器或稳定标识解析，并核对扁平化、节点顺序、卸载与整组回退。5.7 保持现有注册方式。

### 并行验证与专项收尾

- [ ] 迁移[验证码](../components/captcha/index.uvue)的弹窗和遮罩时长。确认所有正式调用方完成回归后再将 `mio-transition` 移出发布清单。
- [ ] 重编 iOS 真机基座，对照[裁剪原生接管与通用时钟](./mio-motion.md#ios-原生联动验证)，检查连续镜像、切比例、末帧、换图和导出。另对照默认遮罩与同一时间线的同步性和成本。复核原版遮罩点击和抽屉层序，检查玻璃、键盘、返回手势和 tabBar。
- [ ] 在移动浏览器和微信真机上验证滚动让位、松手重抓、后台恢复与低端设备帧间隔。区分 WXS 视图层跟手和强制兼容的逻辑层样式写入。
- [x] [Android 标准版首轮真机验证](./mio-motion.md#android-真机验证)覆盖原生轨道、联动、手势、绘制、取消与回退。主工程和两套交付物的 Lite、标准版都已在 Android 12 手机上运行。
- [ ] Android 补测高刷屏、旧版系统和发布构建，继续检查滑块按下与松手阶段的帧开销。鸿蒙节点接入和交接结果见[五端方案](./mio-motion-scene.md#五端执行与回退)。
- [ ] 在 Menu、Tree 等使用方内部接管收展。验证自然高度、嵌套通知和后续节点随展开连续移动。迁移完成并通过回归后退役 `mio-resize-transition`，不新增公开布局动效组件。
- [ ] 按[逐组件验收表](./mio-component-polish.md#逐组件验收表)迁移存量动画。参考[原动效清单](./mio-motion.md#存量动效与迁移顺序)核对迁移前后行为，分别验证原生和通用路径，再清理重复实现。
- [ ] 按[完成条件](./mio-motion.md#专项完成条件)做跨端回归，记录性能对照、回退原因和未覆盖项。

## 第一阶段：基础组件

### 提示类（1 项）

- [x] [Tooltip 文字提示](./mio-tooltip.md) — `mio-tooltip` 支持点击、长按、悬停和手动控制，提供四向避让和非交互玻璃。默认原位跟随，跨层可选 `fixed`，通过 `close-on-scroll` 控制滚动时是否收起。
- [x] Tooltip 拖动跟随优化 — 复用未变化的定位和箭头样式。移动时优先监听气泡尺寸变化，避免每次更新数字都重新量测。
- [x] Tooltip 收尾 — 四向矢量箭头按底边与圆角的交点选轮廓。横竖屏切换后统一更新定位，离屏时立即隐藏，淡出中重开不重复通知。47 项 Tooltip 测试通过，Web 已逐帧复测跨层离屏和快速重开。
- [ ] [Tooltip Demo 真机验收](../pages/component/tooltip.uvue) — 对照 iOS 玻璃和普通气泡，检查快速滚动、连续拖动、抽屉滚动、触摸穿透、气泡裁切、跨行遮挡及外壳样式恢复。

### 数字动效与倒计时（2 项）

- [x] [CountTo 数字动效](./mio-ui.md#数字动效) — 两种模式接入 Mio Motion，支持跨位、连续更新、前后缀和配置继承。见[示例](../pages/component/count-to.uvue)和[五端记录](./mio-component-polish.md#数值与互动)。
- [ ] CountTo 真机验收 — 复核长按连续进退位和反向、徽标 11px 小字、输入字数、分秒补零、金额重播及字号与底色切换。补测微信开发者工具交互和真机虚化、功耗。
- [x] [CountDown 倒计时](./mio-count-down.md) — 支持相对时长、固定截止时间、插槽、事件和 ref 控制。默认数字继承等宽与动效偏好。倒计时和按钮冷却共用计时逻辑，见[复查记录](./mio-component-polish.md#countdown-倒计时)。
- [ ] [CountDown 真机验收](../pages/component/count-down.uvue) — 检查跨分钟滚动、百分秒切换、暂停与继续、后台到期校准、验证码失败重试和冷却结束后的按钮状态。

### 数值类（表单 3 项）

- [x] [Slider 滑块](./mio-ui.md#滑块) — 支持单值、可交叉区间、纵向与反向、步长、刻度和标记。自绘模式支持轨内读数、点按滑行、按压变形、端点拉伸和松手惯性。
- [x] [Stepper 步进器](./mio-stepper.md) — `mio-stepper` 支持数值在前、一体式和零值收起。只有数值在前支持按压形变。一体式默认圆角三段，可切换连续胶囊。支持长按、逐位滚动和可选的直接输入。
- [x] Stepper 验证 — 40 项专项测试通过。主项目、Lite 和标准版独立示例均通过 iOS、Android、微信小程序和 Web 编译。Web 已在 320px、375px 和明暗主题检查外观切换、跨位、按键和输入归零、中途展开、输入焦点、按键边界、数字与单位对齐、锁定状态和触区。另测父级拒绝回写、小数末档、滚动取消和鼠标松开后的分隔线回位。
- [ ] [Stepper 真机验收](../pages/component/stepper.uvue) — 检查双键挤压与轻震、长按归零后重新展开、滚动取消、点入不自动全选、手动选择与失焦提交，以及明暗主题下的按压反馈。
- [x] [Rate 评分](./mio-rate.md) — `mio-rate` 支持整星、半星、横滑预览、接力弹跳和按分值散出粒子。配色可混用预设色、语义色和 HEX 色号。
- [x] [Rate 与 Reaction 验证](./mio-rate.md#验证) — 42 项专项测试通过。主项目、Lite 和标准版独立工程均通过 iOS、Android、微信小程序和 Web 编译。Web 已检查 320px、375px 的明暗主题、卡片内点按和滚动、接力中途按住，逐帧核对了满星和半星上色、点赞收藏起跳与取消回弹、粒子避让多行文案。
- [ ] [评分真机验收](../pages/component/rate.uvue) — 检查半星命中、纵向滚动、停指回正和触感。点满分后立刻按住第三颗，确认五颗依次亮完，松手后才切到三星。
- [ ] [点赞收藏真机验收](../pages/component/reaction.uvue) — 检查轻移点按、滚动取消、粒子避让和连续切换。勾选「模拟下次保存失败」后快速点两次收藏，确认晚到的失败响应不会改变第二次操作的结果。

#### Slider 验证记录

- [x] 本轮 `npm run mio:test` 全部通过。Slider 专项测试覆盖[跟手与回退](../scripts/mio-tests/slider-follow.mjs)、快速折返、异步量测、双把手交叉、小数分档、原生取消和切换时的受控值同步。
- [x] Lite 和标准版均通过 `npm run mio:check`。主项目和两版独立示例分别在 iOS、Android、微信小程序和 Web 构建成功，共 12 次。
- [x] Web 触摸测试确认越界时整条轨道跟随把手位移的 25%，松手后恢复原位。沿轨拖动时页面保持原位，松手后可重新滚动。
- [x] 标准版接入 `mio-native-slider`。在 iOS 27.2 模拟器上验证慢拖、快甩、0.25 倍分档、只读和禁用。音量调整两次共提交两次，切换渐变、玻璃和原生后保留数值，未重复提交。
- [x] Slider 和 Segmented 在标准版 iOS 26+ 上支持 `:glass="{ enabled: true }"`。真机试用时原生 Q 弹会让把手泛白、偏出轨道。两个组件都使用 `regular`，关闭原生交互动效。Slider 的 `#thumb` 自定义把手优先，插槽提供按压进度 `press` 和已解析的把手色 `color`。
- [x] iOS 真机已复测自绘滑块渐变边缘，按下和越界拉伸时无闪烁。
- [x] 微信小程序滑块滚动冲突已修复，横拖后上下偏移时页面保持原位，松手后可以重新竖滑。

#### Slider 真机回归

[Slider Demo](../pages/component/slider.uvue) 自绘模式

- [ ] Android 浅色模式下检查「音量」和「区间选择」。细轨上的白色胶囊和圆形把手应有清晰轮廓，阴影只在外侧。按下再松手后，把手中心仍为白色。
- [ ] 「音量」轻点轨道后，把手滑向目标，中途可重新抓住。按住把手向下拖动，轨道应自然变细，下一次拖动仍能响应。切换「渐变与加粗」、描边和宽度，检查按压、拉伸与复原。
- [ ] 打开「轨内数值」，检查「水管」动效。数字靠近边缘时逐字缩小、虚化，推到行程的 60% 前可以折返，达到 60% 后自动滑到对侧。组合「长文案」和「收窄」，检查读数避让与省略。
- [ ] 「区间选择」打开「标记 A / B」，拖 A 穿过 B 并折返。点「重合」后向两侧起拖都应先移动 B，轨内只显示当前把手的值。另在「垂直与反向」检查拖动方向和页面滚动。
- [ ] 关闭「优先原生」后，在「音量」慢拖、快甩和越界。端点拉伸和惯性始终开启，撞边后应平滑复原。惯性中实时值继续更新，最终有变化才触发一次 `change`。「播放速度」按下时分隔缝变为圆点，惯性减弱并按 0.25 倍落位。

玻璃滑块与原生模式

- [ ] iOS 26+ 真机切换「液态玻璃把手」，对照纯色和渐变。静止时应遮住进度分界，轻按时实色淡出，松手后恢复。从中心和热区边缘起拖，确认快速折返时跟手，轨道完全展开和端点拉伸时都保持 2px 间距。
- [ ] 真机检查双把手交叉和重合时只有当前把手透出玻璃，快速拖动时无掉帧或闪烁。打开「标记 A / B」应显示自定义把手。检查竖向、反向、禁用和深色模式。
- [ ] [分段器 Demo](../pages/component/segmented.uvue) 真机勾选「玻璃滑块」，检查圆角、胶囊和纵向拖动。再勾选「优先原生」，横向纯文字应使用系统控件，切换图文同段或纵向时应显示玻璃滑块。仅切换材质应保留选中值，且不触发 `change`。
- [ ] 重新编译包含 `mio-native-slider` 的 iOS 基座，在 26+ 真机勾选「优先原生」。保留「轨内数值」和「液态玻璃把手」，确认「音量」仍走系统控件。切换「渐变与加粗」检查回退与恢复。在「播放速度」取消「文字标记」，核对系统刻度、惯性落点与提交次数。

### 展示类（4 项）

- [x] [Empty 空状态](./mio-ui.md#空状态) — 默认单色收件盒和一句提示，添加说明后强调主句。图形、主句、说明与操作都可替换。组件目录在搜索无匹配时保留输入并提供清空入口。
- [x] [Empty 验证](./mio-component-polish.md#empty-空状态) — 源码示例与完整包独立工程通过五端编译。Web 和 iOS 模拟器已核对明暗主题、图文层级、换图、插槽显隐与尺寸撤销。Web 另测窄屏换行、搜索恢复及 100 个实例的静态开销。
- [ ] [Empty 真机验收](../pages/component/empty.uvue) — 明暗主题下切换默认图标、示例插画和纯文字，叠加小号、说明、长文案、收窄与底色后逐项恢复。检查图片失败回退、插槽显隐和操作间距，点「查看全部通知」后重新打开「只看未读」，再到组件目录验证键盘弹起和清空搜索。
- [x] [Progress 进度条](./mio-ui.md#进度条) — `mio-progress` 提供只读横条，区分准备、进行、收尾、完成和失败。与 Slider 共用轨道尺寸、按压曲线和读数换边动效。支持常驻粗轨、进度脉冲和短文本格式化。
- [x] Progress 验证 — 62 项专项测试通过。主项目、Lite 和标准版独立示例均通过 iOS、Android、微信小程序和 Web 编译。主项目和标准版 iOS 使用自定义基座。Web 已在 320px、375px 和明暗主题下检查按压与回弹、拉伸换边、上传各阶段、失败重试和外壳样式恢复。Lite 版另在 iOS 27.2 模拟器检查准备色块与文字对齐、收尾扫光、窄轨小数和渐变切回单色或失败色。
- [x] Progress 连续更新 — 模拟 60Hz 和 120Hz 刷新，覆盖 8ms 高频更新、100ms、197ms 和 200ms 定期上报、间隔波动、回退和停止上报。Web 用 331px 轨道复测，100ms 和 200ms 上报时，上传中段均未出现填充静止的帧。
- [x] Progress 离屏动效与读数 — Web 已核对开启和关闭脉冲时离屏直接同步进度，回到视口后正常跟进。94px 粗轨显示 `10.0%`、`100.0%` 时，按压、拉伸和松手均保持字号和内容。iOS 27.2 模拟器明暗主题下检查了零进度失败、50px 轨道显示 `>99%`、关闭按压后的「剩余 24 GB」和「失败 62%」。
- [x] Progress 渐变边缘 — 复用 Slider 的渐变缩放、圆角裁切和分段底轨。iOS 27.2 模拟器深色模式下，用「存储空间」的 76% 渐变和浅色底轨对比 11 个静止与拉伸位置。修复前 3 处下沿出现一行底色，修复后 0 处。
- [x] Progress 横拖与读数 — 横向起手后保持展开，竖向起手让页面滚动。Web 触摸和 iOS 27.2 模拟器已检查横拖折返、纵向偏移及松手复位。默认主色和失败色的读数与实底按钮使用相同的白字和背景色。微信小程序复用拖动拦截，两版独立工程均已编译。
- [x] Progress 粗轨点按 — Web 在 320px 深色和 375px 浅色下用触屏和鼠标检查双向穿梭、同侧连点和快速反向。进度不变，底轨与填充上的文字保持同步，默认细轨仍在展开时直接显示远端读数。
- [ ] [Progress 真机验收](../pages/component/progress.uvue) — 在阅读进度上轻拉、反向、松手再按和竖滑，确认读数在指腹靠近时才换边且进度不变。在「模拟上传」的粗轨两端交替轻点，检查松手后文字能穿梭到位。检查准备色块移过文字、收尾扫光、上传失败后重试、渐变轨收窄与明暗主题切换。深色模式下左右慢拉「存储空间」并松手，检查左端圆角和上下沿是否出现浅色细线。
- [x] [ProgressCircle 环形进度条](./mio-ui.md#环形进度条) — `mio-progress-circle` 支持传统圆环和圆内扇形。包裹图片后可按短边自动缩放，准备时从点展开，收尾时继续旋转，明确完成后散开。独立圆环可显示读数、状态图标或自定义中心内容。
- [x] ProgressCircle 验证 — 30 项专项测试通过。主项目、Lite 和标准版独立工程均通过 iOS、Android、微信小程序和 Web 编译。Web 在 320px 深色、375px 浅色下检查尺寸切换、两种模式、遮罩、失败重试、收尾镂空、退场和外壳样式恢复。Lite 在 iOS 27.2 三倍屏模拟器检查明暗主题、读数与图标，在同一张封面上从 48px 切到 24px 再放大到 66px，确认进度始终居中且无裁切。
- [x] ProgressCircle 清晰度与退场 — 微信开发者工具三倍屏确认 48px 圆环使用 144×144 位图。Android 12（骁龙 660）真机录屏检查三张图片同时完成模拟上传，扇形中心镂空，扇形和传统圆环的外圈均能扩散消失。
- [x] ProgressCircle Android 标准版 — 两种模式全程由 Kotlin 绘制。在同一台骁龙 660 手机上同时模拟三张图片上传，按 `gfxinfo framestats` 统计点击后 7.46 秒内的窗口绘制。扇形由每秒 32.3 次提高至 57.5 次，传统圆环达到 56.7 次。真机检查了上传失败时三处图标、重试和退场后停帧。
- [ ] [ProgressCircle 真机验收](../pages/component/progress-circle.uvue) — 在图片上传中切换模式和尺寸，检查圆角、遮罩、满圆镂空与散开范围。中途失败并重试，离页后再返回。微信小程序另检查多张图片同时更新、滚动和图片点击。
- [x] [头像](../pages/component/avatar.uvue)与[头像组](../pages/component/avatar-group.uvue) — `mio-avatar`、`mio-avatar-group`。已列入发布清单，[接入说明](./mio-ui.md#头像与头像组)与[首轮验证](./mio-avatar-group.md#首轮验证)已更新。
- [ ] 头像与头像组真机验收。核对坏图恢复、圆角切换、装饰溢出、主触点与纵滚让位、昵称和徽标、横滚末尾收起、中断与释放，按端记录实际 Motion 路径。

## 第二阶段：完善现有组件

按[逐组件流程](./mio-component-polish.md#每批怎么做)执行。这里跟踪批次、能力缺口与组合回归。[验收表](./mio-component-polish.md#逐组件验收表)记录每个组件三项工作的结论和本轮状态，[五端记录](./mio-component-polish.md#五端记录)保留编译与实测证据。

在对应批次重点检查早期为 App 单一场景编写的组件。换到另一个 uni-app x 项目后，常见用法应能直接实现，默认搭配自然，操作中断或失败后可以恢复。Input 和 Tree 的通用能力缺口最大。Input、Checkbox、Radio 的交互重点参考 [Slider](./mio-ui.md#滑块) 和 [Stepper](./mio-stepper.md) 的按压、状态切换和回位体验。

- [x] 2026-12-17 对照公开接口、[Demo](../pages/component/menu.uvue) 和实际调用，初步盘点了[发布清单](../scripts/mio-components.json)内的 51 个组件和清单外的 5 个菜单与预览组件。已列出 [6 组重点完善项](#重点完善)和 [7 组针对性增强项](#针对性增强)，共涉及 18 个组件。尚未逐个完成真机视觉复审。
- [x] ConfigProvider P0 已建立[专项计划与多窗口进度](./mio-config-provider.md#多窗口进度)。
- [x] ConfigProvider P1～P3 已完成公共类型、四个试点组件的配置契约、按字段解析和响应式读取，见[验证记录](./mio-config-provider.md#p3-验证记录)。
- [x] ConfigProvider P4 已完成 `createMio`、公共导出、Provider 组件与示例。[五端编译和四端联调](./mio-config-provider.md#p4-验证记录)通过，鸿蒙运行待验证。
- [x] ConfigProvider P5 已完成 [Button](./mio-config-provider.md#p5a-验证记录)、[Switch、Avatar 与 AvatarGroup](./mio-config-provider.md#p5b-与-p5c-验证记录) 四个试点。[P5d](./mio-config-provider.md#p5d-验证记录) 已将接入规范和示例整理为独立 [mio-config Skill](../skills/mio-config/SKILL.md)。
- [x] 2026-12-22 完成 [ConfigProvider 配置读取优化](./mio-config-provider.md#配置读取优化)及[组件 README](../components/mio-config-provider/README.md)。[五端编译与三端运行](./mio-component-polish.md#配置入口)通过，已核对首个读取者卸载、局部撤销、兄弟隔离及跨页返回。
- [ ] ConfigProvider P6 并入[逐组件打磨流程](./mio-component-polish.md#每批怎么做)，不单独排期。打磨到哪个组件，就核对该组件的配置需求，在[逐组件进度](./mio-config-provider.md#逐组件进度)记录适配结果或无需接入的原因。
- [ ] 每批先核对现有用法和复现场景，优先解决误操作、值丢失和跨端行为差异。下列新增能力按实际需求取舍，保留已有公开行为，单页业务逻辑留给调用方。

### 开发顺序与工期

60 个组件分成 **15 批，每批 3～5 个**。按表中顺序先检查基础组件，再检查使用它们的组合组件。每批结束时联测直接相关的场景。全部批次完成后，单独进行[全库组合回归](#全库组合回归)。第一批后按实际耗时复核[工期](./mio-component-polish.md#工期与周计划)。

| 批次与验收表 | 批内顺序 | 为什么这样排 |
| --- | --- | --- |
| [01 配置与基础布局](./mio-component-polish.md#第一批-配置与基础布局) | ConfigProvider、Icon、Divider、Space、SpaceItem | 复用 P4 结果核对配置作用域，再核对图标、分隔线和间距。Space 向 SpaceItem 提供间距 |
| [02 标记与文本](./mio-component-polish.md#第二批-标记与文本) | Badge、Tag、TagGroup、Text | Tag 用 Icon，TagGroup 用 Space 排列 Tag。单项先于组合 |
| [03 加载与滚动](./mio-component-polish.md#第三批-加载与滚动) | Loading、Empty、LoadMore、RefreshScroll | 先核对加载、空态与分页提示，再验证 RefreshScroll 的刷新和分页 |
| [04 数字与进度](./mio-component-polish.md#第四批-数字与进度) | CountTo、CountDown、Progress、ProgressCircle | CountDown 和按钮倒计时通过共享标签使用 CountTo，Stepper 也复用滚字 |
| [05 输入与操作](./mio-component-polish.md#第五批-输入与操作) | Button、Input、CodeInput、Stepper | Button 复用 Loading 和倒计时，Stepper 使用 CountTo。输入和提交一起验证 |
| [06 选择与开关](./mio-component-polish.md#第六批-选择与开关) | Checkbox、CheckboxGroup、Radio、RadioGroup、Switch | 先核对独立选项，再检查组约束。Switch 单独复核异步确认 |
| [07 列表与行内操作](./mio-component-polish.md#第七批-列表与行内操作) | Ripple、List、ListItem、Card、SwipeAction | 先核对水波纹与列表行，再组合卡片、开关和侧滑操作 |
| [08 拖动与评分](./mio-component-polish.md#第八批-拖动与评分) | Slider、Rate、Reaction | 集中验证连续手势、跨档反馈和触感，复用图标与既有手势基线 |
| [09 导航与翻页](./mio-component-polish.md#第九批-导航与翻页) | Segmented、Swiper、Tabs、Steps | 先核对 Swiper 的页号和进度，再联测 Tabs。日历和裁剪器复用本批能力 |
| [10 显隐与弹窗](./mio-component-polish.md#第十批-显隐与弹窗) | MotionTransition、Mask、Modal、Transition | Modal 依赖 MotionTransition、Mask 和 Button。对照旧显隐路径后再评估 Transition |
| [11 抽屉与提示](./mio-component-polish.md#第十一批-抽屉与提示) | Sheet、SheetStack、Tooltip | Sheet 复用 Mask、Button、RefreshScroll，先单层再验证栈内交接 |
| [12 滚轮与日期](./mio-component-polish.md#第十二批-滚轮与日期) | WheelPicker、WheelPickerView、TimePicker、Calendar、DatetimePicker | 单列滚轮支撑多列与时间选择。Calendar 复用 Swiper，日期和时间最后合并 |
| [13 树与菜单收展](./mio-component-polish.md#第十三批-树与菜单收展) | Tree、Menu、ResizeTransition | Tree 依赖 Input，Menu 复用 ListItem。先核对两处收展，再评估 ResizeTransition |
| [14 浮层与菜单入口](./mio-component-polish.md#第十四批-浮层与菜单入口) | Popover、PopoverTrigger、ButtonMenu、ContextMenu | Popover 子面板使用 Menu，先核对面板，再检查触发器与两种菜单入口 |
| [15 图片与头像](./mio-component-polish.md#第十五批-图片与头像) | ImageCropper、Avatar、AvatarGroup | 裁剪器复用 Tabs、Button 和 MotionTransition，头像组依赖 Avatar 与 Popover |

旧过渡组件的检查排在调用方之后。第 10 批核对验证码弹窗和显隐对照，第 13 批核对 Tree 的高度通知与 Menu 的收展。迁移和回归完成前保留原路径，详见[动效分工](./mio-component-motion.md#存量动画怎么迁)。

### 重点完善

- [ ] **[Input 输入框](../pages/component/input.uvue)**　[资料页](../components/user-setup/UserSetupUserBasics.uvue)的手机号和邮箱字段都使用 Input，当前无法分别指定键盘类型。补键盘类型、确认键与确认事件、主动聚焦、清除事件和错误状态。核对前后缀插槽、清除按钮、密码显隐与字数统计的布局，评估多行输入和输入格式化，检查格式化后的光标位置。
- [ ] **[CodeInput 验证码输入](../pages/component/code-input.uvue)**　现有数字格、掩码、粘贴和完成事件。补自动聚焦、主动收起键盘、禁用、光标动效和错误反馈。检查提交时能否锁定输入，失败后能否重新输入并再次提交。
- [ ] **[Checkbox 与 CheckboxGroup 复选框](../pages/component/checkbox.uvue)**　选项值目前只支持字符串，示例自行维护全选和反选。补半选、全选与反选、选择数量上下限、数字值、自定义颜色和形状。检查批量选择时能否保留禁用项的状态，以及连续勾选时的动效。
- [ ] **[Radio 与 RadioGroup 单选框](../pages/component/radio.uvue)**　只读目前由组控制。评估独立只读、按选项数组生成、颜色与形状定制。核对选中动效和触感，避免重复点选、滚动取消或外部改值时多次反馈。
- [ ] **[List 与 ListItem 列表](../pages/component/list.uvue)**　现有标题、右侧值和图标适合单行设置项。补描述行、必填标记、禁用态、上下布局、辅助信息和组底说明。长标题与长值并存时保留操作位，区分整行点击和内嵌控件的触区。
- [ ] **[Tree 树形控件](../pages/component/tree.uvue)**　现有[默认部门](../components/user-setup/UserSetupDefaultDept.uvue)场景以筛选、单选和行内加载为主。补节点禁用、受控展开、复选、父子联动与半选、异步加载子节点及失败重试、自定义节点。区分空树和无匹配。先测大量节点下的首屏、筛选和展开性能，再决定渲染策略。

### 针对性增强

- [x] **[Badge 徽标](../pages/component/badge.uvue)**　已支持数字滚动、封顶过渡、文字、零值、颜色、描边、四角偏移和配置继承。[复查记录](./mio-component-polish.md#badge-徽标)包含 iOS 模拟器和 Web 运行结果。
- [ ] Badge 真机验收　补测微信运行时、App 真机角标裁切、连续改值、动效偏好与功耗。
- [x] **[Tag 标签](../pages/component/tag.uvue)**　已支持禁用、只读、`change`、选中标记、换行、内容插槽、独立按压反馈、受控显隐和配置继承。[验证记录](./mio-component-polish.md#tag-标签)。
- [ ] Tag 真机验收　补测滚动取消、相邻触区、原生玻璃回弹与功耗。
- [x] **[TagGroup 标签组](../components/mio-tag-group/mio-tag-group.uvue)**　支持整组和单项禁用、只读、跨页多选数量限制及 `change`。已核对连续操作、子项反馈和配置撤销，见[验证记录](./mio-component-polish.md#taggroup-标签组)。
- [ ] TagGroup 真机验收　补测 Android、鸿蒙、微信运行及 App 与微信真机的滚动取消、连续点按和配置切换。
- [ ] **[Card 卡片](../pages/component/card.uvue)**　评估无内距模式、分隔线开关、封面区域和禁用态。检查选中反馈、长标题与右侧操作的排布，保留玻璃模式自定义描边的已知限制。
- [ ] **[Text 文本](../pages/component/text.uvue)**　[五个阶段](./mio-component-polish.md#text-分阶段打磨)已支持[手机排版预设](./mio-ui.md#手机排版预设)、[行内收展与复制](./mio-ui.md#行内展开与复制)、[跑马灯与整段扫光](./mio-ui.md#跑马灯与整段扫光)和[文案切换](./mio-ui.md#文案切换)。Motion 与动效偏好已接入。Web 与 iOS 模拟器已复测，App 和微信真机仍待验证。
- [ ] **[Swiper 轮播](../pages/component/swiper.uvue)**　保留日历依赖的有界翻页。评估自动播放、循环、指示器、纵向轮播和连续滑动进度，验证与 Tabs 联动。
- [ ] **[SwipeAction 侧滑操作](../pages/component/swipe-action.uvue)**　全组件专项优化时评估由列表统一管理退场和补位，让业务直接更新数据即可移除行，同时保留单行用法。评估图标按钮、自定义操作区、单个操作禁用、全滑触发和不同展开样式。确认中途取消、二次确认、加载和移除互不冲突。
- [ ] **[WheelPicker 与 WheelPickerView 滚轮](../pages/component/wheel-picker.uvue)**　评估整组禁用与只读、主动定位、自定义空状态和错误状态。区分用户选中、选项改变后的自动回填和外部定位。

### 已核对的行为与待办

TagGroup 的改选通知已补齐。其余三项待处理，Checkbox 与 Tree 的组件行为已通过逻辑测试复现，默认部门页的保存调用和轮播联动已核对源码。

| 场景 | 当前行为 | 改进与验收 |
| --- | --- | --- |
| [Checkbox](../components/mio-checkbox/mio-checkbox.uvue) 在组内漏传 `value` | 按压未被拦截，点击却不更新选值。同场景下 [Radio](../components/mio-radio/mio-radio.uvue) 已禁用 | 统一缺值时的状态和反馈，补回有效值后可正常选择 |
| [Tree](../components/mio-tree/core/tree-model.ts) 再次点选当前节点 | 仍发出 `update:current` 和 `select`，[默认部门页](../components/user-setup/UserSetupDefaultDept.uvue)会再次调用保存 | 区分点击与值变化，兼容既有 `select` 用法。验证同值不重复保存，失败后仍能重试 |
| [TagGroup](../components/mio-tag-group/mio-tag-group.uvue) 切换选项 | 有效改选依次发出 `update:modelValue` 和 `change` | [已验证](../scripts/mio-tests/tag-group.mjs)单选、多选、取消和外部回写，受限操作不发通知 |
| [Tabs 与轮播联动](../pages/component/tabs.uvue) | 示例自行测量页宽、换算滑动进度和同步最终选中页 | 评估复用这段逻辑，覆盖禁用页、快速折返和容器宽度变化 |

### 全库组合回归

**待开始。** 第 15 批完成后，用同一版本联测全部 60 个组件。先核对配置入口，再执行下方 11 组跨批场景，最后验证独立交付。批末联测的证据可以复用，组间联动仍需实测。操作示例见[全库组合回归方法](./mio-component-polish.md#全库组合回归)。

- [ ] **配置入口**（`config-provider`）分别验证无插件、仅局部、应用与局部嵌套。跨页往返、缓存、卸载和重新挂载后，检查配置替换、撤销和兄弟隔离。将证据写入[五端记录](./mio-component-polish.md#配置入口)。

#### 分组清单

下列 11 组按使用场景组织，覆盖其余 59 个组件，名称省略 `mio-`。每组都检查能力、动画与配置在组合中的表现。保留首轮专项记录，补测缺失或受改动影响的场景。

- [ ] **输入与操作**（`input`、`code-input`、`button`、`card`）核对按钮按压、长文案、图标切换加载时的对齐、清空后的焦点、验证码重发和提交失败后的恢复。
- [ ] **列表与行内操作**（`list`、`list-item`、`switch`、`swipe-action`）核对长标题与右侧内容对齐、整行和内嵌操作的点击范围、原生与自绘开关的值和事件。
- [ ] **选择与分组**（`checkbox`、`checkbox-group`、`radio`、`radio-group`、`tag`、`tag-group`、`tree`）核对独立与成组使用、选项增删、外部改值和只读状态。
- [ ] **内容与布局**（`text`、`icon`、`badge`、`divider`、`space`、`space-item`、`avatar`、`avatar-group`）核对图文对齐、长内容换行、角标定位和图片失败回退。
- [ ] **导航与翻页**（`segmented`、`tabs`、`steps`、`swiper`）核对分段器原生与自绘切换、长标签、动态换项、宽度变化和滑动中反向切换后的选中位置。
- [ ] **日期与滚轮**（`calendar`、`time-picker`、`datetime-picker`、`wheel-picker`、`wheel-picker-view`）核对边界值、禁用项、联动更新和取消后的选值。
- [ ] **弹层与提示**（`mask`、`modal`、`sheet`、`sheet-stack`、`tooltip`）核对多层开关、键盘避让、异步关闭、滚动接管和离页清理。
- [ ] **菜单与预览**（`popover`、`popover-trigger`、`menu`、`button-menu`、`context-menu`）核对定位、滑选、异步返回和原生回退，单独记录独立接入和发布准备情况。
- [ ] **加载与图片**（`loading`、`load-more`、`refresh-scroll`、`empty`、`progress`、`progress-circle`、`image-cropper`）核对刷新与分页、空结果、失败重试、头像裁剪手势、导出异常和上传中途换图。
- [ ] **数值与互动**（`count-to`、`count-down`、`slider`、`stepper`、`rate`、`reaction`）复用第一阶段的验证记录，补查连续操作、外部回写和动效中断。
- [ ] **动效与反馈**（`ripple`、`transition`、`motion-transition`、`resize-transition`）在实际使用它们的组件中检查滚动取消、快速开合、内容变高和卸载。

#### 每组如何验收

1. 逐个核对[本轮状态](./mio-component-polish.md#逐组件验收表)和[五端证据](./mio-component-polish.md#五端记录)。组内所有组件的三项工作都有结论，适用场景均已实测，已发现的问题均已修复并复测。
2. 结合上面的分组场景，补测父子配置的覆盖与撤销、动画打断、跨组件事件顺序和异常恢复。组合通过后再勾选本组。仅编译通过或仍待实测的场景保持未勾选。

#### 独立交付

- [ ] 按[发布前验收](./mio-ui.md#发布前验收)构建 Mio UI 完整包和 Mio Motion 独立包。用空白工程验证安装、公共导出、按需引用和原生回退，核对独立 Motion 的依赖。清单外组件只在源码工程验证。
- [ ] 核对[五端记录](./mio-component-polish.md#五端记录)和[缺陷复测](./mio-component-polish.md#缺陷记录与复测)，确认配置入口、11 组场景和独立交付均通过，再进入第三阶段。

## 第三阶段：组合组件

先做 Select，交互形式待定。其余表单组件按下方清单跟进。

### 选择类（4）

- [x] Radio
- [x] Switch — `mio-switch` 已接入普通开关和 iOS 26+ 的 `UISwitch`。原生开关用 `use-native` 开启，两种模式都支持 `thumb-color`。已移除旧的 `glass` 属性。
- [ ] Select — `mio-select`，参考 sard 的 `select`、`select-option`、`select-option-group`。
- [ ] Cascader

### 日期类（4）

- [x] DatetimePicker — `mio-datetime-picker` 支持年到秒，独立时间选择使用 `mio-time-picker`。
- [x] DatetimeRangePicker — `mio-datetime-picker` 的 `mode="range"`，直接选取两端。
- [x] Calendar — `mio-calendar` 支持公历单选、多选、范围、备忘标记和内容插槽。
- [ ] DateStrip

### 容器与载体（3）

- [ ] Form 表单 — 拟名 `mio-form`、`mio-form-item`，sard `form`、`form-item`（含校验）。`components/mio-sheet/form/` 单独维护 Sheet 的形态预设。
- [ ] PopoutInput
- [ ] Upload 上传 — 拟名 `mio-upload`，sard `upload`、`upload-preview`

## 其他表单组件（3 项）

- [ ] ColorPicker
- [ ] Signature
- [ ] Keyboard

## 鸿蒙屏幕圆角适配

- [ ] 为 `mio-native-corner` 实现鸿蒙端 `readScreenRadius()`。HarmonyOS 6.1.0（API 23）起调用 [Display.getRoundedCorner()](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-display/)，参考 [Android 实现](../uni_modules/mio-native-corner/utssdk/app-android/ScreenCorner.kt) 取四角最大半径并转为逻辑 px。旧系统、空数组或调用失败时返回 0。
- [ ] 让 `mio-sheet` 卡片复用 [fitRadiusOf()](../utils/mio/corner-curve.ts) 计算底角并沿用现有兜底。参考 [Android 连续曲率算法](../uni_modules/mio-native-corner/utssdk/app-android/CornerLayer.kt) 适配鸿蒙绘制。真机对照不同边距下的底角与屏幕轮廓，验证折叠屏切换内外屏时刷新半径缓存。

## UIKit 原生交互

本节记录原生能力和不可用时的回退。

除时间选择器外，以下组件默认使用普通模式。开启 `use-native` 后优先使用系统控件，系统管理原生外观。原生不可用时，滑块、分段器、按钮菜单和长按菜单可按配置回退到玻璃或普通模式，其他控件直接回退到普通模式。

- [x] 滚轮选择器 — `mio-wheel-picker` 和 `mio-wheel-picker-view` 默认使用 `picker-view`。开启 `use-native` 后 iOS 使用 `UIPickerView`，其他平台或挂载失败时使用普通滚轮。
- [x] 滑块 — `mio-slider` 在 iOS 26+ 支持横向单值 `UISlider` 和等分刻度，详见[原生选择与回退规则](./mio-ui.md#ios-系统滑块)。
- [x] 分段器 — `mio-segmented` 已为 iOS 26+ 的横向文字或纯图标选项接入 `use-native` / `UISegmentedControl`。纵向排列、图文同段、图标插槽或原生不可用时切回自绘，按 `glass.enabled` 和平台能力选择滑块材质。
- [x] 时间选择器 — `mio-time-picker` 默认优先使用系统滚轮，不可用时回退到普通滚轮。
- [x] 按钮菜单 — 在 iOS 26+ 以原生玻璃按钮展开 `UIMenu`，支持轻点打开、嵌套子菜单和菜单项选择。全端版沿用相同的菜单数据和选择事件。
- [x] 长按菜单 — iOS 26+ 在触发视图上绑定 `UIContextMenuInteraction`，与按钮菜单共用 `mio-native-menu` 的选项构建和异步更新。

### 真机对照

- [x] [滚轮 Demo](../pages/component/wheel-picker.uvue) — 切换普通和系统滚轮，验证单列选中值、禁用项回位、三级联动路径与异步加载中的切换。
- [x] [开关 Demo](../pages/component/switch.uvue) — 对照普通与系统开关的切换、滑钮改色与恢复、只读和禁用。异步确认失败应恢复原值，成功时只触发一次 `change`。
- [x] [分段器 Demo](../pages/component/segmented.uvue) — 切换普通与系统模式，核对选中值和禁用项。纯图标应保持系统模式，图文同段或纵向时回退，用户换选一次只触发一次 `change`。
- [x] [按钮菜单 Demo](../pages/component/button-menu.uvue) — 对照系统与自绘的触发方式，检查原生玻璃过渡、连续勾选、三级异步子菜单、关闭后迟到的数据与禁用状态。
- [x] [长按菜单 Demo](../pages/component/context-menu.uvue) — 重新编译基座后对照两种模式，检查预览轻点、按住滑选、快速滚动、异步加载期间返回、连续切换不同卡片和子菜单。

## 组件：手搓（官方没有现成的）

- [x] 分割线 — `mio-divider`
- [x] [Reaction 点赞与收藏](./mio-rate.md#reaction-点赞与收藏) — `mio-reaction` 独立绑定布尔值，与评分共享图标动效。点按立即切换，异步保存与失败回退由页面处理。
- [ ] 时间轴 — 拟名 `mio-timeline`，sard `timeline`、`timeline-item`
- [x] [基础弹出层](../pages/component/popover.uvue) — `mio-popover` 支持点击触发、自动定位、透明遮罩和长内容滚动，iOS 26+ 可启用带按压回弹的液态玻璃。
- [x] [菜单](../pages/component/mio-menu.uvue) — `mio-menu` 支持横竖分组、滑选、跨项轻震、多级子菜单与异步加载，弹出层超高时优先滚动。
- [x] [按钮菜单](../pages/component/button-menu.uvue) — `mio-button-menu` 用 `menuOptions` 配置跨端菜单，支持连续勾选并透传展开和选择事件。
- [x] [长按预览](../pages/component/popover-trigger.uvue) — 多个 `mio-popover-trigger` 通过 `usePopover` 共用一个弹出层，副本、菜单与遮罩联动。
- [x] [长按菜单](../pages/component/context-menu.uvue) — `mio-context-menu` 在循环外共享宿主，接收静态或按卡片生成的选项，提供展示、关闭、预览点击、选择及展开事件。
- [ ] 步骤条 — 名字待定，sard `steps`、`step`。`mio-steps` 已被指引流程的横向步进容器占用
- [ ] 表格 — 拟名 `mio-table`，sard `table`、`table-row`、`table-cell`、`table-fixation`
- [ ] 分页 — 拟名 `mio-pagination`，sard `pagination`
- [ ] 警告提示 — 拟名 `mio-alert`，sard `alert`
- [ ] 结果页 — 拟名 `mio-result`，sard `result`
- [ ] 骨架屏 — 拟名 `mio-skeleton`，sard `skeleton`、`skeleton-avatar`、`skeleton-block`、`skeleton-paragraph`、`skeleton-title`
- [ ] 浮动气泡 — 拟名 `mio-floating-bubble`，sard `floating-bubble`
- [ ] 水印 — 拟名 `mio-watermark`，sard `watermark`
- [x] [图片裁剪](../pages/component/image-cropper.uvue) — `mio-image-cropper`，支持通用裁剪和头像裁剪。
- [ ] 核对 iOS 裁剪导出尺寸。在 3 倍屏模拟器上将头像 `outputSize` 设为 512，原版与 Motion 版都返回 513 × 513。验证时同时核对请求尺寸、`confirm` 返回值和文件实际像素，参见[对照记录](./mio-motion.md#图片裁剪)。

## 组件：自建，替换官方现成的

官方有内置或 uni-ui x 版本，但样式不满意，按 sard 形态自己实现。

- [x] switch 开关 — `mio-switch`，进度见上方选择类清单
- [x] radio 单选 — `mio-radio`、`mio-radio-group`，sard `radio`、`radio-group`，替换内置 `<radio>`，形态对齐 `mio-checkbox`
- [ ] picker 弹出选择器 — 已有单列和多列滚轮，弹出组合待做。拟名 `mio-picker`，sard `picker`、`picker-item`，替换内置 `<picker>`
- [x] 基础轮播翻页 — 日历主网格和年份列表统一使用 `mio-swiper`。插槽提供可复用页位 `position`，相邻翻月只重算离屏网格。
- [x] [下拉刷新](../pages/component/refresh-scroll-local.uvue) — `mio-refresh-scroll`，支持全屏、局部和 Sheet 内刷新。
- [x] [加载更多](./mio-ui.md#加载更多) — 支持四种状态和对应插槽。空白操作行收起，加载中仅保留指示器。见[示例](../pages/component/load-more.uvue)与[验证范围](./mio-component-polish.md#loadmore-加载更多)。
- [x] [标签页](../pages/component/tabs.uvue) — `mio-tabs`。
- [x] 基础公历与日期时间组合 — 见上方日期清单和 [Mio UI 接入说明](./mio-ui.md#公历与时间)。
- [ ] 农历标记与输入框、弹出选择等组合形式。
- [x] [对话框](../pages/component/modal.uvue) — 自定义弹窗使用 `mio-modal` 或 `Modal.show()`，简单提示可用 `uni.showModal`。

## 公共组件的样式入口

有可见外壳的公共组件默认提供 `root-class` 和 `root-style`，并说明各模式下作用的节点。纯逻辑、纯文本和私有组件按需提供。局部内容通过插槽和专用属性定制，外部间距由布局容器管理。

- [x] [`mio-progress`](../pages/component/progress.uvue) 作用于包住触区和轨道的外壳。存储空间示例可单独切换底色和宽度。
- [x] [`mio-progress-circle`](../pages/component/progress-circle.uvue) 作用于独立圆环或包住图片的外壳。阅读进度示例可单独切换底色和透明度。
- [x] [`mio-empty`](../pages/component/empty.uvue) 作用于图形、文字和操作共用的外壳。示例可分别切换底色和宽度。
- [x] [`mio-stepper`](../pages/component/stepper.uvue) 三种外观均作用于包住数值、单位和加减键的整组外壳。行李重量示例可分别切换描边和透明度。
- [x] [`mio-rate`](../pages/component/rate.uvue) 作用于整组评分的外壳，单颗星的内容由 `#icon` 定制。示例可分别切换描边和透明度。
- [x] [`mio-reaction`](../pages/component/reaction.uvue) 作用于包含图标和可选文字的按钮外壳。点赞和收藏共用这两个入口，示例可分别切换描边和透明度。
- [x] `mio-slider` 的两个属性作用于包含轨道、把手和标记的外壳。音量示例可分别切换描边和宽度。
- [x] `mio-tooltip` 的两个属性作用于普通气泡外壳或原生玻璃外壳。锚点、箭头和定位层独立。Demo 可切换描边与大圆角。
- [x] `mio-popover` 的根样式作用于普通或玻璃面板外壳，预览副本由业务插槽渲染。`mio-popover-trigger` 的根样式作用于保留占位的外层，内部内容单独缩放。
- [x] `mio-context-menu` 的根样式只作用于自绘菜单面板。原卡片仍由 `mio-popover-trigger` 管理。
- [x] `mio-menu` 的根样式作用于菜单外壳，行高亮共用列表按压底色。
- [x] `mio-button-menu` 的根样式传给触发按钮，普通模式作用于按钮外壳，玻璃模式作用于按钮的玻璃表面，菜单面板独立布局。

### 每批实施要求

1. 逐个组件定义 `root-class` 和 `root-style` 作用的层，在清单和属性注释中写明实际节点。有多种渲染模式或平台回退时，分别写明落点。如有兼容行为把样式转给内部节点，也要注明。
2. 在对应组件的 Demo 中分别展示页面样式类（`root-class`）和内联样式（`root-style`）的可见效果。用默认样式对照或开关展示差异，覆盖有不同样式落点的模式。
3. 核对调用页样式类能生效、动态切换或清除后能恢复默认外观，并检查平台回退。实现、Demo 和验证完成后更新清单。

### 首批（2 项）

- [x] `mio-card` 提供 `root-class` 和 `root-style`，普通模式绑定卡片外壳，液态玻璃模式绑定原生玻璃外壳。
- [x] `mio-card` 的自定义样式 Demo 已有圆角、描边和液态玻璃开关。真机对照确认：关闭液态玻璃时，自定义描边沿圆角绘制。开启后，描边画成直角。按当前玻璃模式的渲染限制记录。
- [x] 单独核对 `mio-card` 玻璃外壳的 `root-class` 圆角效果，关闭自定义描边后切换圆角开关。
- [x] `mio-divider` 已注册 `root-class`。两个属性都作用于 `.mio-divider` 外层容器，`root-style` 的 `border-color` 也用于内部线段。Demo 可用页面类加高竖线，并通过内联样式切换线色。
- [x] 真机验证 `mio-divider` 的竖线高度和各方向、线型的线色切换，取消自定义后应恢复默认高度和线色。

### 第二批（4 项）

- [x] `mio-radio` 的两个属性作用于 `.mio-radio` 选项容器，包含图标和标签。
- [x] `mio-radio-group` 的两个属性作用于 `.mio-radio-group` 组容器。
- [x] `mio-checkbox` 的两个属性作用于 `.mio-checkbox` 选项容器，包含图标和标签。
- [x] `mio-checkbox-group` 的两个属性作用于 `.mio-checkbox-group` 组容器。
- [x] 单选和复选 Demo 分别展示独立选项和组容器的底色与描边。真机核对独立选项、组的横排和纵排、取消自定义后的恢复，并确认选择交互正常。

### 第三批（3 项）

- [x] `mio-button` 的两个属性在普通模式下作用于 `.mio-button`，玻璃模式下作用于原生玻璃外壳。Demo 展示不透明度和上下内距，可切换玻璃模式。
- [x] `mio-input` 的两个属性在普通模式下作用于 `.mio-input-card`，玻璃模式下作用于原生玻璃外壳。密码强度条在外壳之外。Demo 展示不透明度和宽度，可切换玻璃模式。
- [x] `mio-code-input` 的两个属性作用于 `.mio-code-input` 外层容器。Demo 展示整组底色和上下内距，可切换格子样式与位数。
- [x] 真机核对三个 Demo 的样式切换和默认样式恢复，覆盖按钮、输入框的普通外壳与玻璃外壳，并验证点击、输入与聚焦。

### 第四批（2 项）

- [x] `mio-wheel-picker` 的两个属性作用于单列滚轮宿主。普通模式和回退时绑定 `.mio-wheel-builtin`，iOS 系统滚轮绑定 `.mio-wheel-native`。
- [x] `mio-wheel-picker-view` 的两个属性作用于包住全部列的 `.mio-wheel-picker-view`，包括加载和错误状态。
- [x] 滚轮 Demo 分别展示单列和整组的不透明度与宽度切换。核对 iOS 两种模式及其他平台的普通滚轮，验证样式恢复、滚动选中与多列联动。

### 第五批（2 项）

- [x] `mio-list` 的两个属性作用于承载所有行的内容卡片 `.mio-list-content`，组标题位于卡片外。Demo 可切换整张卡片的描边和宽度。
- [x] `mio-list-item` 的两个属性作用于接收点击和按压的整行 `.mio-list-item`。Demo 可单独切换「个人资料」行的底色和上下内距。
- [x] 真机核对列表和单行的样式切换、恢复，以及按压反馈和行间分隔线。

### 第六批（2 项）

- [x] `mio-space` 的两个属性作用于整组外壳 `.mio-space`，内部布局层负责排列和间距补偿。Demo 可切换整组描边和宽度。
- [x] `mio-space-item` 的两个属性作用于承载插槽内容的 `.mio-space-item`。Demo 可单独切换第一项的描边和内距。项间距由父组的 `gap` 设置。
- [x] 真机核对横排、竖排和换行时的间距，验证整组和单项关闭自定义样式后的恢复。

### 第七批（2 项）

- [x] `mio-badge` 的两个属性作用于 `.mio-badge` 外层容器，锚定模式下包含目标元素和角标。Demo 可在独立、锚定和自定义插槽模式下切换外壳描边和内距。
- [x] `mio-icon` 的两个属性作用于渲染字形的 `text` 节点。Demo 可切换字形底色和不透明度。
- [x] 真机核对徽标外壳、角标定位和图标样式，关闭开关后应恢复默认外观。

### 第八批（2 项）

- [x] `mio-tag` 的两个属性作用于当前标签外壳，普通模式为 `view`，液态玻璃模式为原生 `glass-effect-view`。独立标签 Demo 可切换不透明度、直角和液态玻璃。
- [x] `mio-tag-group` 的两个属性作用于包住全部选项的 `.mio-tag-group`。单选组 Demo 可切换整组描边和内距。
- [x] 真机核对普通与玻璃标签的外观及样式恢复，并验证标签的选择、关闭和标签组换行。

### 第九批（2 项）

- [x] `mio-steps` 的两个属性作用于包住横向轨道的可视窗口 `.mio-steps-viewport`。Demo 可调低窗口不透明度和收窄窗口，切换步骤时按窗口宽度定位。
- [x] `mio-tree` 的两个属性作用于包含筛选框和节点滚动区的 `.mio-tree-panel`。交互树 Demo 可切换面板描边和直角。
- [x] 真机核对步骤窗口收窄和恢复后的翻页位置，以及树面板切换样式后的筛选、展开和选择。

### 第十批（2 项）

- [x] `mio-text` 的两个属性作用于换行和跑马灯共用的 `.mio-text` 可视窗口。Demo 可切换窗口底色和宽度；字号、字重和文字颜色由专用属性设置。
- [x] `dict-tag` 的两个属性透传给 `mio-tag`，作用于可见的标签外壳。原有 `style` 作用于外层 `.dict-tag` 布局容器。Demo 可切换标签不透明度和内距。
- [x] 真机验证窗口宽度切换与恢复后的换行和滚动，并核对平面、树形字典标签的外壳样式。

### 第十一批（2 项）

- [x] `mio-loading` 的两个属性作用于包住原生指示器的 `.mio-loading`。Demo 可切换外壳描边和不透明度，图标尺寸与颜色由专用属性设置。
- [x] `mio-load-more` 的两个属性作用于所有状态与插槽共用的 `.mio-load-more` 提示行外壳。[加载更多 Demo](../pages/component/load-more.uvue) 可切换整行描边、底色和四种状态。
- [x] 真机核对指示器旋转与暂停、提示行加载与重试，以及取消自定义后的外观。

### 第十二批（1 项）

- [x] `mio-modal` 的两个属性作用于普通和液态玻璃模式的可见面板，模板与 `Modal.show` 共用。宽度由 `width` 设置在外层。[对话框 Demo](../pages/component/modal.uvue) 可分别切换内距与圆角。
- [x] 真机核对模板和静态弹窗在普通、液态玻璃模式下的样式切换与恢复。

`mio-mask` 不开放 `root-class` / `root-style`。App 的全窗口遮罩由页面内容层和 UTS 绘制的原生条带共同组成，自定义样式只作用于内容层，会造成两处外观不一致。

### 第十三批（2 项）

- [x] `mio-refresh-scroll` 的两个属性作用于最外层的 `scroll-view` 滚动窗口，全屏、局部和 Sheet 共用。[局部刷新 Demo](../pages/component/refresh-scroll-local.uvue) 可切换窗口描边和宽度。
- [x] `mio-resize-transition` 的两个属性作用于测量层内包住插槽的内容容器。描边和内距计入自然高度，外层负责裁切与高度动画。[高度过渡 Demo](../pages/component/resize-transition.uvue) 的「增删行平滑过渡」可分别切换描边和内距。
- [x] 真机核对收窄与恢复后的下拉刷新和触底加载，以及切换内容样式、增删行时的测量高度与过渡。

### 第十四批（2 项）

- [x] `mio-segmented` 的两个属性作用于普通与系统分段器共用的 `.mio-segmented` 外壳。[分段器 Demo](../pages/component/segmented.uvue) 可分别切换整组左右内距和透明度。
- [x] `mio-sheet` 的两个属性作用于贴底、露头、卡片和宽屏居中形态共用的 `.mio-sheet-panel`，包含背景、标题和正文。遮罩为独立节点，面板位移、高度和原生圆角由组件维护。[抽屉 Demo](../pages/component/sheet.uvue) 的基础抽屉可切换顶部投影、透明度和液态玻璃。
- [x] 真机核对分段器样式切换后的点选和拖动，以及普通和玻璃抽屉的投影、透明度、拖动与关闭。

### 第十五批（2 项）

- [x] `mio-swipe-action` 的两个属性作用于 `.mio-swipe-action` 整行外壳，包含内容、左右操作区和分隔线。操作按钮的配色仍由各项 action 设置。[侧滑操作 Demo](../pages/component/swipe-action.uvue) 可独立切换整行侧边线和底色。
- [x] `mio-tabs` 的两个属性作用于 `.mio-tabs` 标签栏，包含左右固定插槽和横向滚动窗口。横条、胶囊（含玻璃）和简洁模式共用这个节点。[标签页 Demo](../pages/component/tabs.uvue) 的「轮播联动」可切换标签栏描边和左右内距。
- [x] 真机核对侧滑行展开、确认和移除，以及标签栏切换样式后的滚动居中、指示器和轮播联动。

### 第十六批（1 项）

- [x] `mio-image-cropper` 的两个属性作用于全屏编辑器外壳 `.mio-cropper`，包住操作栏、裁剪舞台和底部工具栏。通用裁剪、头像裁剪及各端图片预览共用该节点。窗口决定外壳高度，舞台按实际位置与尺寸计算手势坐标。[图片裁剪 Demo](../pages/component/image-cropper.uvue) 可在打开编辑器前分别切换描边和底部留白。
- [x] 真机核对开启及关闭样式时的安全区、拖动裁剪框、缩放、旋转和导出结果。

### 日历、时间与轮播（4 项）

- [x] `mio-calendar`、`mio-time-picker`、`mio-datetime-picker`、`mio-swiper` 的 `root-class` / `root-style` 作用于各自的外层容器。
- [x] 真机核对 [日历](../pages/component/calendar.uvue) 的日期插槽、二级面板、同日时段和滚轮回退，以及 [轮播](../pages/component/swiper.uvue) 的连续翻页、反向手势和边界表现。

### 按需开放的组件

`mio-ripple`、`mio-transition` 和 `mio-sheet-stack` 当前按绘制或协调层处理，按需开放。`captcha` 保持组件自身的外观配置。业务专用的 `user-setup` 另随业务维护。

## 组件：未排期

已进入[组合组件](#第三阶段组合组件)和[其他表单组件](#其他表单组件3-项)的项目在对应清单跟踪。

- **官方有现成，暂用官方**：Sticky、Waterfall（内置 `waterflow`，微信小程序不支持）、Accordion、Collapse、Ellipsis、ReadMore、ScrollList、NoticeBar、Marquee、Indexes、Navbar、Sidebar、Dnd、Fab
- **官方也没有，暂不做（12）**：Grid 宫格、Layout 栅格、Compact、Search、ScrollSpy、Barcode、Qrcode、CoolIcon、BackTop、Dropdown、Notify、ShareSheet
- **行内与弹出变体（8）**：CheckboxInput、CheckboxPopout、RadioInput、RadioPopout、PickerInput、PickerPopout、SelectInput、SelectPopout，做对应控件时顺带

## 组件：按公共库的尺子还缺的（候选）

2026-12-02 对照 Vant 4.10、Ant Design Mobile 5.43、TDesign Mobile 1.17、NutUI 4.3、wot-design-uni 1.14、sard 1.30.6 六个库的组件清单，主流库普遍有、而上面没有的。多数已在「未排期」里，这里按公共库的重要性重排；要做的挪上去。

- **六个库都有**：Textarea 多行输入、Collapse 折叠面板、Grid 宫格、Search 搜索、Navbar 导航栏、NoticeBar 公告栏、ActionSheet 动作面板（现用 `uni.showActionSheet`）、Toast 轻提示（现用 `uni.showToast`）、IndexBar 索引栏、Sidebar 侧边导航
- **五个库有**：Image 增强图片（懒加载、加载与失败占位、点击预览）、Notify 消息通知、Row / Col 栅格、DropdownMenu 下拉筛选、BackTop 回到顶部、NumberKeyboard 数字键盘
- **两到四个库有**：Ellipsis 多行省略、TreeSelect 复选框多选树、Fab 悬浮按钮、Guide 引导、ShareSheet 分享面板、底部操作栏
- **现有组件的功能缺口**见第二阶段的[重点完善](#重点完善)和[针对性增强](#针对性增强)。
- **库级** 主题手动切换（现在只跟随系统）、国际化、扩充五端回归覆盖、文档站、npm 包。`npm run mio:build` 生成 `dist/mio/uni_modules/`。
