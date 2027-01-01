# 项目待办

**首发目标是让一个独立的 uni-app x 项目用 Mio UI 完成导航、列表查询、表格查看、表单编辑和提交反馈。** 当前继续[打磨存量组件](./mio-component-polish.md)，完成后补齐下表，再做[全库组合回归](#全库组合回归)和[独立交付](#独立交付)。

[5.41 适配与复测](#uni-app-x-541-适配与复测) · [打磨顺序](#开发顺序与工期) · [真机验收](#第一阶段基础组件) · [配置字段](./mio-config-provider.md#逐组件进度) · [愿望池](./wishlist.md) · [文档导航](./README.md)

## Mio UI 首发范围

**[发布清单](../scripts/mio-components.json)已收录 63 个 Mio 组件。** 第十批新增 [Illustration 插画播放](./mio-illustration.md)。[按钮菜单 ButtonMenu](./mio-ui.md#按钮菜单) 和[长按菜单 ContextMenu](./mio-ui.md#长按菜单) 随[第九批](./mio-component-polish.md#第九批-菜单与预览)加入完整包，独立安装与五端验收进度见[菜单与预览](./mio-component-polish.md#菜单与预览)。

在已有组件之外，首发还计划新增以下 15 个公开组件。

| 顺序 | 拟新增组件 | 首发验收场景 |
| --- | --- | --- |
| 1 表单 | Form、FormItem、Textarea | 复用 Input、CheckboxGroup、RadioGroup、Switch 和日期控件。验证必填、自定义校验、错误定位、重置和多行输入 |
| 2 导航 | Navbar、Tabbar、TabbarItem | 自定义标题、返回和操作区，底部切换与角标。验证安全区、内容占位和受控选中，路由由宿主决定 |
| 3 弹层与反馈 | Popup、ActionSheet、Toast | 一个 Popup 支持上、下、左、右和居中。复用 Mask 和 Motion，验证返回键、遮罩关闭、取消和连续反馈。复杂拖拽沿用 Sheet |
| 4 选择与附件 | Select、Image、FilePreview、Upload | 表单内选择、清空、回填，图片加载失败回退，[附件展示与上传](#附件展示与上传)支持独立使用和组合使用 |
| 5 查询与表格 | Search、Table | 搜索、清空、列定义、单元格插槽、横向滚动、加载和空态。用已有 RefreshScroll 与 LoadMore 验证分页 |

首发范围以外的新需求统一进入[愿望池](./wishlist.md)，后续版本按场景选取。下方专项中的扩展设想和可选增强不作为首发条件。优先解决影响已有行为、常用流程、跨端可用性和独立安装的问题。完成首发验收后直接打包发布。

[26 个优先组件与建议批次](./mio-component-priorities.md)列出了与本表重合的 11 项和另外 15 项候选，便于后续排期。

### 自定义 Tabbar

- [ ] 通过 `useNative`（模板写 `use-native`）启用系统菜单和原生交互。iOS 用 UTS 与 Swift 混编，先验证 `UITabBarController` 与 uni-app x 页面栈、返回手势及生命周期的兼容性。验证普通 iPhone 的底栏、iPhone Duo 的底栏与侧栏切换，以及两种布局下的滑动选中和安全区。原生不可用时按[原生控件接入约定](../skills/create-component.md#原生控件接入)回退，保留选中项，路由仍由宿主处理。

### 附件展示与上传

- **FilePreview**（`mio-file-preview`）可在详情页单独回显已有附件，展示名称、大小、类型图标或缩略图。支持图片预览，提供普通文件预览和下载入口。
- **Upload**（`mio-upload`）支持图片、视频和普通文件的单选、多选、类型与数量限制、大小限制和上传前校验。复用 Progress、ProgressCircle 显示进度，支持取消、失败重试、删除和重新上传。可组合 FilePreview 或由插槽展示文件。
- 宿主处理上传请求、鉴权、下载、文件打开及业务数据转换。组件通过回调或事件协作。逐端记录文件选择和预览支持范围，平台不支持时允许宿主接入自定义选择器。

### 首发工期

按当前开发节奏估算，还需 **30～43 个开发日**。每周投入 5 天，约 6～9 周。首发按下表顺序推进，新增组件的估算包含独立示例、用法、测试与首轮适配。

| 工作 | 开发日 |
| --- | ---: |
| [存量组件打磨与批内联测](./mio-component-polish.md#工期与周计划) | 12～16 |
| Form、FormItem、Textarea | 3～4 |
| Navbar、Tabbar、TabbarItem | 2～3 |
| Popup、ActionSheet、Toast | 2～3 |
| Select、Image | 2～3 |
| FilePreview、Upload | 3～5 |
| Search、Table | 2～3 |
| 五端组合回归、缺陷复测、独立安装与打包发布 | 4～6 |

假设真机和构建环境可用，附件使用宿主提供的接口，表格维持基础能力。设备等待、业务后端开发、重大原生兼容问题和发布平台审核时间另计。完成存量打磨和首组表单后分别复估。

## uni-app x 5.41 适配与复测

2026-12-28 [实现与复测结果](./uniappx-5.41.md)。源码、独立 UI 包和独立 Motion 包共 18 组编译通过。P0-03～05 在 Edge 的 VDOM 与 Vapor 发行版通过，宿主默认渲染模式不变。下一步优先完成 P0-01、P0-02 的自定义基座和原生验证。P1-01 跨段跳转在两个 App 模拟器的内置列表上也有空白帧。

P2-01～06 的离屏监听、Sheet 帧调度、鸿蒙变换缓存、主题入口、可选间距和键盘同步已接入。仍需真机验证功耗、高刷、鸿蒙绘制和各端差异，下面保留完整验收条件。

对照 HBuilder V 5.38.2026112503-alpha 与 [5.41.2026122701-alpha 更新日志](https://doc.dcloud.net.cn/hbuilderv/changelog/ReleaseNote_alpha.html#_5-41-2026122701-alpha)。先验证升级后能否正常构建和使用，再复测旧问题、评估优化。沿用现有[打磨顺序](#开发顺序与工期)，同一场景可复用测试记录。

每项在[五端记录](./mio-component-polish.md#五端记录)或 [Motion 验证记录](./mio-motion.md)写明编译器、基座、渲染模式、设备、结果和未覆盖范围。区分编译、模拟器与真机。复测旧问题时，先保留现有实现，再单独停用对应补偿做对照。确认支持范围内均可恢复后再精简代码，更新[跨端记录](../skills/cross-platform-pitfalls/SKILL.md)。仍待验证的项目保持未勾选。

### P0 升级与 Web 兼容

- [ ] **P0-01 基座与字节码**　保留 5.38 对照环境。5.41 的[字节码规则](https://doc.dcloud.net.cn/uni-app-x/app-vapor.html#compiler-rule-version)从 2 升到 3，更新调试基座，重建含 Mio 原生插件的自定义基座。核对运行版本、插件加载和冷启动。使用 WGT 时按规则版本匹配基座。
- [ ] **P0-02 五端构建与独立安装**　运行 `npm run mio:test`、`npm run mio:check`、`npm run mio:build`、`npm run motion:build`。按[发布前验收](./mio-ui.md#发布前验收)分别编译源码示例、只装完整 UI 包和只装 Motion 包的空白工程。覆盖 Android、iOS、鸿蒙 ArkTS、微信和 Web，核对样式诊断、按需引用、原生路径和回退。Web 分开记录 VDOM 与 Vapor。
- [x] **P0-03 Web Vapor 下拉刷新**　[官方说明](https://doc.dcloud.net.cn/uni-app-x/component/scroll-view.html)明确 `scroll-view` 不支持下拉刷新。[替代手势](../shared/mio/refresh-vapor.ts)复用[请求管理](../shared/mio/refresh-request.ts)。在[局部、全屏](../pages/component/refresh-scroll-menu.uvue)和 Sheet 中检查短拉、过线、取消、换源、失败重试和分页。取消后回位，松手只刷新一次，VDOM 原有行为保持正常。
- [x] **P0-04 Web 列表与浮层滚动**　按 [Web Vapor 的 DOM 与滚动变化](https://doc.dcloud.net.cn/uni-app-x/web/#vapor)复核 [List 定位](../components/mio-list/core/web.ts)，单独实测 `list-view` 下拉能力。检查 Modal、Popover、子菜单和 Sheet 内对 `.uni-scroll-view` 的依赖。验证远距离跳转、嵌套滚动、触摸与鼠标滚轮，滚到边界时背景不动。
- [x] **P0-05 Web 动效与事件**　核对 [Swiper 进度订阅](../components/mio-swiper/core/config.ts)、[Collapse 高度通知](../components/mio-collapse/core/frames.ts)和 Slider 刻度的 `v-memo` 兼容性。两种渲染模式分别测绑定与撤销监听、Tabs 跟手、拖动中断、反向、卸载重挂和 Motion 回退，确认无漏发、重复提交或残留动画。

### P1 复测已知问题与现有组件

- [ ] **P1-01 App 虚拟列表**　在[一万条混合高度示例](../pages/component/list-data.uvue)展开一行，反复跳到中间、末尾和顶部。逐帧核对[短暂空白和旧行锚点](../skills/cross-platform-pitfalls/references/ios.md#list-view-跨段定位偶发短暂空白)，再测换序、切主题后复用、触底分页和快速离页。检查目标行、首行分隔线、展开状态和请求次数。
- [x] **P1-02 微信快速重进**　开发者工具基础库 3.18.1 对照[实例与全局 nextTick](../utils/mio/components/render-tick.ts)。[轮播](../pages/component/swiper.uvue)重进后横滑吸附 16 次通过，另测嵌套收展和过渡退场中重开 6 次通过。保留实例等待，真机另测。
- [ ] **P1-03 Android 浮层**　冷启动首次打开[选择片单](../pages/component/mio-menu.uvue)，轮播收起再全屏后打开转场菜单。对照 [fixed 重挂补偿](../components/mio-popover/core/popover-window.ts)，检查面板坐标、遮罩、子菜单点击与滚动、关闭后重开和底层触摸恢复。
- [ ] **P1-04 样式优先级与插槽**　按[样式入口](#公共组件的样式入口)核对 `root-class`、`root-style` 单独设置、叠加与依次撤销，覆盖普通、玻璃和回退分支。App 与微信用 Avatar、List、Menu 验证空插槽转发、条件切换和默认内容恢复，App 另测动态命名插槽与对象式 `v-bind`。
- [ ] **P1-05 iOS 渐变与裁切**　在 Tag、Avatar、Button 中往返切换渐变、纯色、默认色和明暗主题，对照[渐变独立层](../skills/cross-platform-pitfalls/references/ios.md#渐变切回单色后仍显示旧背景)与 [Tag 样式回填](../shared/mio/tag-surface.uvue)。截图比对新建实例，检查 Card、Popover、AvatarGroup 的阴影、圆角和内容裁切。
- [x] **P1-06 iOS 手势与量测**　iPhone 17e / iOS 27.2 模拟器用 Slider、Swiper、Menu 和 PopoverTrigger 复测 [`touchend` 和变换后尺寸](../skills/cross-platform-pitfalls/references/shared.md#541-变换后的布局尺寸与触点)。快甩、反向、缩放预览、边缘松手和双指后恢复单指的落点与提交次数正常。
- [ ] **P1-07 鸿蒙动态布局**　复跑 [Slider 轨道停滞场景](../skills/cross-platform-pitfalls/references/harmony.md)，覆盖按住、读数换边、跨位数、相邻提示消失和立即重按。检查 Collapse 收展中间帧，以及拍平父层有偏移时 Popover、Tooltip 的锚点和触摸位置。
- [x] **P1-08 Android 盒模型**　Android 15 和 iOS 27.2 模拟器复跑[行高对照](../skills/cross-platform-pitfalls/references/shared.md#①-相同行高差出上下内边距之和)，横向 Flex 下 `min-height: 38px` 加上下各 8px 总高 38px。Tabs 和常规单选与复选 44px，紧凑项 32px，点击命中。保留字号、行高和旧版处理。
- [x] **P1-09 内置控件与暗黑模式**　Android 15 和 iOS 27.2 模拟器复测浅色、深色、跟随系统往返，检查 Input、CodeInput、Stepper 的禁用色、占位、异步回填和焦点。Button、Loading、刷新头及 [WheelPicker 蒙层](../components/mio-wheel-picker/parts/builtin-wheel.uvue)未见旧色、双层遮罩或选中项偏移。鸿蒙真机待复测。

### P2 性能与公共能力优化

- [ ] **P2-01 App 离屏检测**　在[共享可见性逻辑](../shared/mio/progress/visibility.ts)对照现有 250ms 调度与三端新增的 [IntersectionObserver](https://doc.dcloud.net.cn/uni-app-x/api/create-intersection-observer.html)。用 Progress、ProgressCircle、Text、Icon、Badge、CountTo、Swiper 验证初始离屏、嵌套滚动、复用、重新入屏和卸载。比较量测次数与耗电，保留旧基座回退。
- [ ] **P2-02 Android 按需 VSync**　按 [Motion 真机复测](./mio-motion.md#一次真机复测)在同一设备比较两版的静止页面、循环动画、长列表离屏、拖动松手和切后台。区分框架调度与 [Motion 帧回调](../uni_modules/mio-native-motion/utssdk/app-android/MotionDisplay.kt)，记录实际帧间隔、高刷释放、温升及耗电。
- [ ] **P2-03 鸿蒙拍平动画**　对照 CSS transition、元素帧动画和现有 Motion 路径，检查暂停、打断、反向及销毁时的画面和回调。记录可简化的分支和仍需原生绘制的场景。
- [ ] **P2-04 主题变量**　对照现有 [page 变量](../styles/mio/tokens.scss)与 [应用级 :root 和 uni.css](https://doc.dcloud.net.cn/uni-app-x/collocation/uni-css.html)。保留 `--mio-*`，试验按需映射 `--uni-*`。分别验证跨页、缓存页、局部覆盖与撤销、独立安装和小程序原生控件表现。修改主题源后运行 `npm run theme` 和 `npm run theme:check`。
- [ ] **P2-05 布局能力**　用 Divider、Space、Tooltip 复测百分比最小和最大尺寸。分别量取 [Grid](https://doc.dcloud.net.cn/uni-app-x/css/display.html) 与 [Flex 的 gap](../skills/cross-platform-pitfalls/references/ios.md#flex-容器的-gap-未生效)，覆盖横竖排、换行、嵌套和动态改值，再决定是否简化 Space 的外边距补偿。
- [ ] **P2-06 键盘避让**　在 [Sheet](../pages/component/sheet.uvue) 内切换输入框，评估键盘动画进度监听与[现有窗口同步](../shared/mio/sheet/core/sheet-window-sync.ts)。检查弹收、换焦、旋转、关闭重开和监听释放，确保输入框可见、面板不重复上移。

### P3 随后续组件和运行时按需验证

- [ ] **P3-01 表单与附件**　结合[首发范围](#mio-ui-首发范围)验证 Form、Textarea 的双向绑定、选区、自动增高和提交，Search 的 Web 搜索键行为，以及 Upload、FilePreview 在 Android 和 iOS 上的文件扩展名筛选与不支持时的回退。
- [ ] **P3-02 响应式布局**　用 [App 媒体查询](https://doc.dcloud.net.cn/uni-app-x/css/common/at-rules.html#media)和[折叠屏避让信息](https://doc.dcloud.net.cn/uni-app-x/tutorial/iphone-duo-adaptation-guide.html)验证 Navbar、Tabbar、Popup、ActionSheet、Sheet 与全屏 Swiper 的旋转、分屏和折叠切换。用 Calendar、Table 试排网格，检查窄屏长文和横向滚动。
- [ ] **P3-03 鸿蒙 JSVM**　保留 ArkTS 对照，单独验证 [JSVM 运行时](https://doc.dcloud.net.cn/uni-app-x/app-harmony/)下 Motion、Mask 的 ETS 包引用与 UTS 跨环境调用。验证独立安装、手势回调、遮罩层序、切页清理和插件不可用时的回退，再确定支持范围。

## 当前专项 Mio Motion

[引擎实现与验证](./mio-motion.md) · [当前 API](./mio-motion-api.md) · [组件迁移方法](./mio-component-motion.md) · [集中复测](./mio-motion.md#一次真机复测)

### 性能与功耗

[两轮优化](./mio-motion.md#性能与功耗专项)已完成，以下项目仍需实测。

- [ ] 真机对照持续旋转、长列表离屏及重新入屏、交错和切后台。记录帧回调、高刷释放、耗电和温升。复测微信整圈接缝及 iOS 冷启动数字虚化同步。

### 专项复测与扩展

- [ ] **Tabs 原生场景真机复测**　独立点选已接入指示条变换、[滚动绑定](./mio-motion-scene.md#滚动位置与手动接管)和[单层文字混色](./mio-motion-scene.md#文字色与背景色)。[浏览器对照](./mio-component-polish.md#swiper-与-tabs-原生联动)已完成，真机复测手势交接、惯性、文字清晰度、读屏和持续滚动开销。
- [ ] **鸿蒙刷新率复测**　补测 120 Hz 设备、不同系统版本、连续切换前后台与实际呈现间隔。
- [ ] **Slider 管道真机复测**　在高刷 iPhone 上重编含 `mio-native-motion` 的基座，按住「音量」或「跟手 → G」，核对「Motion · iOS 手势 + 管道」。慢推、反向、吸附途中松手，再单独切换 G 的日志复测。微信真机检查补点与页面滚动。
- [ ] **扫光真机复测**　重编含 `mio-native-motion` 的 iOS 基座，在「动效调试 → 扫光」与移动浏览器、微信真机对照。检查暗色下底字和亮带的可辨度、暂停换主题时的位置、循环接缝、慢放反向和离页重入。iOS 缺少插件或强制兼容时应保留静态原文。
- [ ] **Slider 与 Switch 真机对照**　用 [Slider 音量](../pages/component/slider.uvue)复测读数、形变、档位、惯性与重抓。复测双把手交叉、渐变和带内容 Switch 的拖动、异步拒绝与取消，按[真机对照方法](./mio-motion.md#真机如何比较)记录触摸延迟与帧间隔。
- [ ] **Text 拆分与编排（暂缓）**　暂缓评估逐字弹出、波浪、逐词动画与自定义片段，按[验证顺序](./mio-motion.md#渐变遮罩与文字拆分)检查复杂字素、原文还原、波峰裁切、朗读与节点开销。复用 Motion 时间线和交错播放。

### 5.8 液态文字融合

融合效果由 Mio Motion 独立提供。业务有需要时直接使用 `fx.morphText`，不纳入 `mio-text`。

- [ ] **扩展排版**　评估位数变化和单行短文本。当前 `99 → 100` 直接展示完整目标。拆字、业务文案及朗读留给调用方。
- [ ] **真机性能与回退**　按[真机复测清单](./mio-motion.md#一次真机复测)分别记录首次绘制、缓存命中和连续换文的上屏延迟、帧间隔 P95、内存与功耗。验证绘制不可用时能显示完整目标文本。

### 已知优化点

- [ ] **iOS 多节点注册（暂缓）**　[当前桥接](../shared/mio/motion/platform/native/bridge.ts)在提交时逐个注册目标，再整组启动。N 个不同节点通常需要 N 次注册和 1 次启动，播放中无需逐帧注册。直接传 `UniElement[]` 曾在[实测](./mio-motion.md#2026-12-17--第一条播放链路)中崩溃。后续先测粒子与列表等场景的启动开销，确有瓶颈再评估按容器或稳定标识解析，并核对扁平化、节点顺序、卸载与整组回退。

### 并行验证与专项收尾

- [x] [验证码弹窗](../components/captcha/index.uvue)与遮罩时长已迁至 MotionTransition，[换题、拖动和结果色带](./mio-motion.md#验证码)接入 Motion，文字反馈接入 Text。[专项回归](../scripts/test-captcha.mjs)和五端编译通过。
- [ ] 在登录和注册页联测真实验证码的快速重开、失败刷新、点选位置、回弹重抓与系统取消。旧版 `mio-transition` 保留给原版对照和已安装应用，移除前确认兼容范围。
- [ ] 重编 iOS 真机基座，对照[裁剪原生接管与通用时钟](./mio-motion.md#ios-原生联动验证)，检查连续镜像、切比例、末帧、换图和导出。另对照默认遮罩与同一时间线的同步性和成本。复核原版遮罩点击和抽屉层序，检查玻璃、键盘、返回手势和 tabBar。
- [ ] 在移动浏览器和微信真机上验证滚动让位、松手重抓、后台恢复与低端设备帧间隔。区分 WXS 视图层跟手和强制兼容的逻辑层样式写入。
- [ ] Android 补测高刷屏、旧版系统和发布构建，继续检查滑块按下与松手阶段的帧开销。鸿蒙节点接入和交接结果见[五端方案](./mio-motion-scene.md#五端执行与回退)。
- [ ] [Collapse](./mio-ui.md#折叠容器) 已用于 Text 行内收展和 [Menu 异步揭示](./mio-component-polish.md#menu-异步加载)。后续迁移 Tree 等组件，验证嵌套通知及相邻节点移动。确认微信旧高度通知的调用方都已迁移后再清理 `mio-resize-transition`。
- [ ] 按[逐组件验收表](./mio-component-polish.md#逐组件验收表)迁移存量动画。参考[原动效清单](./mio-motion.md#存量动效与迁移顺序)核对迁移前后行为，分别验证原生和通用路径，再清理重复实现。
- [ ] 按[完成条件](./mio-motion.md#专项完成条件)做跨端回归，记录性能对照、回退原因和未覆盖项。

## 第一阶段：基础组件

这里保留待验收场景。已完成的[基础组件与 UIKit 对照](./history/component-checks.md)包括 [Slider 验证记录](./history/component-checks.md#slider-验证记录)和 [ProgressCircle 旧版性能基线](./history/component-checks.md#展示类4-项)。

### 提示类（1 项）

- [ ] [Tooltip Demo 真机验收](../pages/component/tooltip.uvue) — 对照 iOS 玻璃和普通气泡，检查快速滚动、连续拖动、抽屉滚动、触摸穿透、气泡裁切、跨行遮挡及外壳样式恢复。

### 数字动效与倒计时（2 项）

- [ ] CountTo 真机验收 — 复核长按连续进退位和反向、徽标 11px 小字、输入字数、分秒补零、金额重播及字号与底色切换。补测微信开发者工具交互和真机虚化、功耗。
- [ ] [CountDown 真机验收](../pages/component/count-down.uvue) — 检查跨分钟滚动、百分秒切换、暂停与继续、后台到期校准、验证码失败重试和冷却结束后的按钮状态。

### 数值类（表单 3 项）

- [ ] [Stepper 真机验收](../pages/component/stepper.uvue) — 检查双键挤压与轻震、长按归零后重新展开、滚动取消、点入不自动全选、手动选择与失焦提交，以及明暗主题下的按压反馈。
- [ ] [评分真机验收](../pages/component/rate.uvue) — 检查半星命中、纵向滚动、停指回正和触感。点满分后立刻按住第三颗，确认五颗依次亮完，松手后才切到三星。
- [ ] [点赞收藏真机验收](../pages/component/reaction.uvue) — 检查轻移点按、滚动取消、粒子避让和连续切换。勾选「模拟下次保存失败」后快速点两次收藏，确认晚到的失败响应不会改变第二次操作的结果。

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

- [ ] [Empty 真机验收](../pages/component/empty.uvue) — 明暗主题下切换默认图标、示例插画和纯文字，叠加小号、说明、长文案、收窄与底色后逐项恢复。检查图片失败回退、插槽显隐和操作间距，点「查看全部通知」后重新打开「只看未读」，再到组件目录验证键盘弹起和清空搜索。
- [ ] [Progress 真机验收](../pages/component/progress.uvue) — 在明暗主题下切换形态和动效档位，按住、快速松手再按和纵滚，检查触区、读数落点和云雾连续性。核对暂停续传、校验失败、窄轨、渐变边缘和低端设备的持续播放开销。微信补测作用域插槽与离屏恢复。
- [ ] [ProgressCircle 真机验收](../pages/component/progress-circle.uvue) — 复测 Android 三图并发帧率、退场停帧和功耗。切换形态、尺寸和动效，撤销局部配置，检查环心读数、遮罩、收尾闭合和散开范围。暂停续传、失败重试、退场中点击换图，离屏完成后再返回。微信小程序另测多图更新、滚动和点击。
- [ ] 头像与头像组真机验收。核对坏图恢复、圆角切换、装饰溢出、主触点与纵滚让位、昵称和徽标、横滚末尾收起、中断与释放，按端记录实际 Motion 路径。

## 第二阶段：完善现有组件

按[逐组件流程](./mio-component-polish.md#每批怎么做)执行。每个组件在本轮完成[无损精简验收](../skills/component-final-review/SKILL.md#无损精简验收)，结论随三项工作一起记入[验收表](./mio-component-polish.md#逐组件验收表)或对应组件记录。[五端记录](./mio-component-polish.md#五端记录)保留编译与实测证据。

在对应批次重点检查早期为 App 单一场景编写的组件。换到另一个 uni-app x 项目后，常见用法应能直接实现，默认搭配自然，操作中断或失败后可以恢复。Input 和 Tree 的通用能力缺口最大。Input、Checkbox、Radio 的交互重点参考 [Slider](./mio-ui.md#滑块) 和 [Stepper](./mio-stepper.md) 的按压、状态切换和回位体验。

[配置基础工作 P0～P5](./mio-config-provider.md#多窗口进度)已完成。

- [ ] ConfigProvider P6 并入[逐组件打磨流程](./mio-component-polish.md#每批怎么做)，不单独排期。打磨到哪个组件，就核对该组件的配置需求，在[逐组件进度](./mio-config-provider.md#逐组件进度)记录适配结果或无需接入的原因。
- [ ] 每批先核对现有用法和复现场景，优先解决误操作、值丢失和跨端行为差异。下列新增能力按实际需求取舍，保留已有公开行为，单页业务逻辑留给调用方。

### SVG 插画播放与步骤导航

第十批分别跟进插画播放和通用步骤条的设备验收。分步表单由页面按需组合已有组件。

- [x] **[Illustration](./mio-illustration.md)**　调用方通过 `src` 传入设计好的 SVG。图形、颜色、笔顺、时长和缓动均由文件定义。静态 SVG 原样显示，动态 SVG 按支持的语法播放。组件不提供绘图和动画编排接口，不给静态图自动加动画。首版不引入 Lottie 或第三方 SVG 引擎。
- [x] **播放回归**　[示例页](../pages/component/illustration.uvue)以[设置完成动画](../pages/component/static/illustration/done.svg)验证描边、关键帧和缓动，1.6 秒后与[静态稿](../pages/component/static/illustration/done-static.svg)对照。已检查单次、循环、暂停续播、停止、重播、倍速、定位和换源。见[平台记录](./mio-component-polish.md#illustration-插画播放)。
- [ ] **插画真机验收**　[鸿蒙调试 HAP](./mio-component-polish.md#illustration-插画播放)已在真机复测原生播放、Canvas 回退、尺寸切换和频繁换源。iOS 和 Android 仍需重建含播放器的自定义基座，确认原生绘制、暂停恢复、静态图和频繁换源。微信和移动 Web 复测网络素材、页面离屏与长时间循环。各端功耗待实测。
- [x] **[42 Steps](./mio-steps.md)**　支持数据驱动的横纵步骤条、序号、图标、圆点和头像。原向导保留[私有分页容器](./mio-steps.md#替换旧入口)。

### 开发顺序与工期

截至 2027-01-01，[第十批](./mio-component-polish.md#第十批-布局与导航)的 39 Card、[40 SwipeAction](./mio-component-polish.md#swipeaction-侧滑操作)、[41 Segmented](./mio-component-polish.md#segmented-分段器) 和 [42 Steps](./mio-steps.md) 已完成首轮打磨，[Illustration](./mio-component-polish.md#illustration-插画播放) 继续验证原生播放。[第八批](./mio-component-polish.md#第八批-弹层与提示)的面板与[第九批](./mio-component-polish.md#第九批-菜单与预览)的菜单继续组合联测。真机待验项见[五端记录](./mio-component-polish.md#五端记录)。

沿用原有 15 批编号。第 05 项 SpaceItem 已并入 Space，其余 59 项与 SwiperLayer、FloatingPanel、Collapse 一起验收。优先收尾已部分打磨的组件，再按引用关系推进。第 12～15 批集中处理日期和表单控件。Tree 在第 11 批先用现有 Input，待第 15 批再联测搜索。每批结束时联测直接相关的场景。补齐[首发组件](#mio-ui-首发范围)后，单独进行[全库组合回归](#全库组合回归)。按实际耗时复核[工期](./mio-component-polish.md#工期与周计划)。

| 批次与验收表 | 批内顺序 | 为什么这样排 |
| --- | --- | --- |
| [01 配置与基础布局](./mio-component-polish.md#第一批-配置与基础布局) | ConfigProvider、Icon、Divider、Space | 复用 P4 结果核对配置作用域，再核对图标、分隔线和间距。Space 用原生行列间距排列直接子项 |
| [02 标记与文本](./mio-component-polish.md#第二批-标记与文本) | Badge、Tag、TagGroup、Text | Tag 用 Icon，TagGroup 用 Space 排列 Tag。单项先于组合 |
| [03 加载与滚动](./mio-component-polish.md#第三批-加载与滚动) | Loading、Empty、LoadMore、RefreshScroll | 先核对加载、空态与分页提示，再验证 RefreshScroll 的刷新和分页 |
| [04 数字与进度](./mio-component-polish.md#第四批-数字与进度) | CountTo、CountDown、Progress、ProgressCircle | CountDown 和按钮倒计时通过共享标签使用 CountTo，Stepper 也复用滚字 |
| [05 基础与显隐](./mio-component-polish.md#第五批-基础与显隐) | Button、MotionTransition、Mask、Modal、Avatar | 复用 Button 和 Avatar 的配置试点。先查按钮、显隐和遮罩，再联测 Modal |
| [06 列表与菜单基础](./mio-component-polish.md#第六批-列表与菜单基础) | Ripple、List、ListItem、Menu、Popover | ListItem 使用 Ripple，Menu 复用 ListItem，Popover 的子面板使用 Menu |
| [07 头像与图片](./mio-component-polish.md#第七批-头像与图片) | AvatarGroup、Swiper、Tabs、ImageCropper | AvatarGroup 依赖 Avatar 与 Popover。先联测 Swiper 和 Tabs，再复测裁剪器 |
| [08 弹层与提示](./mio-component-polish.md#第八批-弹层与提示) | Sheet / FloatingPanel 与 SheetStack 同步，随后 Tooltip、Transition | 抽屉复用 Mask、Button 和 RefreshScroll。最后核对旧显隐路径 |
| [09 菜单与预览](./mio-component-polish.md#第九批-菜单与预览) | PopoverTrigger、ButtonMenu、ContextMenu | 先联测 PopoverTrigger、Popover 和 Menu，再验证两种菜单的原生实现与自绘回退 |
| [10 布局与导航](./mio-component-polish.md#第十批-布局与导航) | Card、SwipeAction、Segmented、Illustration、Steps | 核对插画播放与离屏暂停，检查横向手势和翻页 |
| [11 其他交互与收展](./mio-component-polish.md#第十一批-其他交互与收展) | Reaction、Tree、ResizeTransition | 复核点赞反馈。Tree 和第 6 批 Menu 的收展都验证后，再检查旧高度过渡的兼容性 |
| [12 滚轮与日期](./mio-component-polish.md#第十二批-滚轮与日期) | WheelPicker、WheelPickerView、TimePicker、Calendar、DatetimePicker | 单列滚轮支撑多列与时间选择。Calendar 复用 Swiper，日期和时间最后合并 |
| [13 开关与数值](./mio-component-polish.md#第十三批-开关与数值) | Switch、Slider、Rate | 复用 Switch 与 Slider 的 Motion 成果，集中核对异步回写、拖动和触感 |
| [14 单选与复选](./mio-component-polish.md#第十四批-单选与复选) | Checkbox、CheckboxGroup、Radio、RadioGroup | 先核对独立选项，再检查组约束和表单值回写 |
| [15 输入与编辑](./mio-component-polish.md#第十五批-输入与编辑) | Input、CodeInput、Stepper | 集中检查输入、焦点和提交，衔接 Form 与 FormItem |

旧过渡组件的检查排在调用方之后。第 8 批已迁移验证码弹窗，保留显隐对照，第 11 批核对 Tree 的高度通知与 Menu 的收展。迁移和回归完成前保留原路径，详见[动效分工](./mio-component-motion.md#存量动画怎么迁)。

### 重点完善

- [ ] **[Input 输入框](../pages/component/input.uvue)**　[资料页](../components/user-setup/UserSetupUserBasics.uvue)的手机号和邮箱字段都使用 Input，当前无法分别指定键盘类型。补键盘类型、确认键与确认事件、主动聚焦、清除事件和错误状态。核对前后缀插槽、清除按钮、密码显隐与字数统计的布局，评估多行输入和输入格式化，检查格式化后的光标位置。
- [ ] **[CodeInput 验证码输入](../pages/component/code-input.uvue)**　现有数字格、掩码、粘贴和完成事件。补自动聚焦、主动收起键盘、禁用、光标动效和错误反馈。检查提交时能否锁定输入，失败后能否重新输入并再次提交。
- [ ] **[Checkbox 与 CheckboxGroup 复选框](../pages/component/checkbox.uvue)**　选项值目前只支持字符串，示例自行维护全选和反选。补半选、全选与反选、选择数量上下限、数字值、自定义颜色和形状。检查批量选择时能否保留禁用项的状态，以及连续勾选时的动效。
- [ ] **[Radio 与 RadioGroup 单选框](../pages/component/radio.uvue)**　只读目前由组控制。评估独立只读、按选项数组生成、颜色与形状定制。核对选中动效和触感，避免重复点选、滚动取消或外部改值时多次反馈。
- [x] **[List 与 ListItem 列表](../pages/component/list.uvue)**　已补平铺分组、组底说明、描述、必填、禁用、上下布局、辅助信息和独立操作区。[动态高度虚拟滚动](./mio-ui.md#动态高度虚拟滚动)支持一万条混合高度示例、定位、刷新和分页重试。[平台记录与复测范围](./mio-component-polish.md#list-与-listitem)。
- [ ] **[Tree 树形控件](../pages/component/tree.uvue)**　现有[默认部门](../components/user-setup/UserSetupDefaultDept.uvue)场景以筛选、单选和行内加载为主。补节点禁用、受控展开、复选、父子联动与半选、异步加载子节点及失败重试、自定义节点。区分空树和无匹配。先测大量节点下的首屏、筛选和展开性能，再决定渲染策略。

### 针对性增强

- [ ] 在 iOS 真机上用相册大图复测裁剪的文件像素、方向与画质。三倍屏模拟器已修复 512 导出为 513 的偏差，头像 512 × 512 与 4∶3 的 2048 × 1536 均已核对请求、`confirm` 和成品文件，见[裁剪记录](./mio-component-polish.md#imagecropper-图片裁剪)。

- [ ] Badge 真机验收　补测微信运行时、App 真机角标裁切、连续改值、动效偏好与功耗。
- [ ] Tag 真机验收　补测滚动取消、相邻触区、原生玻璃回弹与功耗。
- [ ] TagGroup 真机验收　补测 Android、鸿蒙、微信运行及 App 与微信真机的滚动取消、连续点按和配置切换。
- [x] **[Card 卡片](../pages/component/card.uvue)**　已接入配置继承、贴边正文、封面、独立操作、禁用态和半像素分隔线。长标题可与说明分行，玻璃描边由普通外壳绘制。[模拟器和开发者工具记录](./mio-component-polish.md#card-卡片)列出真机待验范围。
- [ ] **[Text 文本](../pages/component/text.uvue)**　[精简后](./mio-component-polish.md#text-分阶段打磨)保留[手机排版预设](./mio-ui.md#手机排版预设)、[高度收展与复制](./mio-ui.md#行内展开与复制)、[跑马灯与整段扫光](./mio-ui.md#跑马灯与整段扫光)。App 和微信真机重点复测收起落位、滚动衔接与后台恢复。
- [x] **[Swiper 轮播](../pages/component/swiper.uvue)**　[Motion 轮播和视差图层](./mio-swiper.md)已接入。保留日历的有界翻页，支持全屏、循环、自动播放、指示器、纵向切换和 Tabs 连续联动。真机跟手与功耗见[五端记录](./mio-component-polish.md#导航与翻页)。
- [ ] **[Swiper 与 Tabs 原生联动](./mio-component-polish.md#swiper-与-tabs-原生联动)**　真机全屏 Hero 流畅，「月份与 Tabs」拖动时蓝线偶尔横跳。[共享场景](./mio-swiper.md#tabs-联动)已接入，显式进度接口保留。已在 [OS105 真机](./mio-component-polish.md#android-低端机对照)修复滚动延迟和快甩误回，复测折返、首尾与连续点选，记录帧间隔和温度。待原反馈机复验及不充电时的功耗对照。
- [x] **[SwipeAction 侧滑操作](../pages/component/swipe-action.uvue)**　已支持图标和文字混排、单项禁用、整行跟手、外侧延展、松手执行或确认、失败重试和实高移除。点按确认独立控制。[动效与验证记录](./mio-component-polish.md#swipeaction-侧滑操作)列出微信运行与真机待验项。
- [x] **[侧滑扩展评估](./mio-component-polish.md#swipeaction-侧滑操作)**　已验证独立行与三种 List 外观。保留图文操作区和跟手展开，调用方等待单行 `remove()` 后更新列表。首行、中间行、末行删除补位和撤销通过。
- [ ] **[WheelPicker 与 WheelPickerView 滚轮](../pages/component/wheel-picker.uvue)**　评估整组禁用与只读、主动定位、自定义空状态和错误状态。区分用户选中、选项改变后的自动回填和外部定位。

### 已核对的行为与待办

TagGroup 的改选通知和 Tabs 的轮播联动已补齐，[联动时的指示条抖动](./mio-component-polish.md#android-低端机对照)在 Android 低端机上已复测，原反馈机待验。Checkbox 与 Tree 的组件行为已通过逻辑测试复现，默认部门页的保存调用已核对源码。

| 场景 | 当前行为 | 改进与验收 |
| --- | --- | --- |
| [Checkbox](../components/mio-checkbox/mio-checkbox.uvue) 在组内漏传 `value` | 按压未被拦截，点击却不更新选值。同场景下 [Radio](../components/mio-radio/mio-radio.uvue) 已禁用 | 统一缺值时的状态和反馈，补回有效值后可正常选择 |
| [Tree](../components/mio-tree/core/tree-model.ts) 再次点选当前节点 | 仍发出 `update:current` 和 `select`，[默认部门页](../components/user-setup/UserSetupDefaultDept.uvue)会再次调用保存 | 区分点击与值变化，兼容既有 `select` 用法。验证同值不重复保存，失败后仍能重试 |
| [TagGroup](../components/mio-tag-group/mio-tag-group.uvue) 切换选项 | 有效改选依次发出 `update:modelValue` 和 `change` | [已验证](../scripts/mio-tests/tag-group.mjs)单选、多选、取消和外部回写，受限操作不发通知 |
| [Tabs 与轮播联动](../pages/component/tabs.uvue) | 示例按稳定的频道值保留选中项，[联动](../scripts/mio-tests/pager-link.mjs)共享轮播场景，独立点选使用 Tabs 自身场景 | [联测](../scripts/mio-tests/tabs.mjs)覆盖长标题、禁用页、换项、跨页折返与宽度变化。[等量重排](./mio-swiper.md#tabs-联动)会结束旧手势。各端范围见[五端记录](./mio-component-polish.md#导航与翻页) |

### 全库组合回归

**待开始。** 首发组件就绪后，用同一版本联测实际发布清单。先核对配置入口，再执行下方 11 组跨批场景，最后验证独立交付。批末联测的证据可以复用，组间联动仍需实测。操作示例见[全库组合回归方法](./mio-component-polish.md#全库组合回归)。

- [ ] **配置入口**（`config-provider`）分别验证无插件、仅局部、应用与局部嵌套。跨页往返、缓存、卸载和重新挂载后，检查配置替换、撤销和兄弟隔离。将证据写入[五端记录](./mio-component-polish.md#配置入口)。

#### 分组清单

下列 11 组按使用场景组织，覆盖除配置入口外的 61 个已有组件，名称省略 `mio-`。每组都检查能力、动画与配置在组合中的表现。保留首轮专项记录，补测缺失或受改动影响的场景。

- [ ] **输入与操作**（`input`、`code-input`、`button`、`card`）核对按钮按压、长文案、图标切换加载时的对齐、清空后的焦点、验证码重发和提交失败后的恢复。
- [ ] **列表与行内操作**（`list`、`list-item`、`switch`、`swipe-action`）核对长标题与右侧内容对齐、整行和内嵌操作的点击范围、原生与自绘开关的值和事件。
- [ ] **选择与分组**（`checkbox`、`checkbox-group`、`radio`、`radio-group`、`tag`、`tag-group`、`tree`）核对独立与成组使用、选项增删、外部改值和只读状态。
- [ ] **内容与布局**（`text`、`icon`、`badge`、`divider`、`space`、`avatar`、`avatar-group`）核对图文对齐、长内容换行、角标定位和图片失败回退。
- [ ] **导航与翻页**（`segmented`、`tabs`、`steps`、`swiper`、`swiper-layer`）分段器已核对动态换项、横纵拖动、配置撤销和原生回退逻辑，真机待测系统与玻璃切换、滚动和轻震。步骤条待真机复测跨步折返、头像、动态内容和长列表滚动。继续核对联动页面和轮播视差。Tabs 和 Swiper 已联测长标题、换项、宽度变化和滑动折返，真机复测见[五端记录](./mio-component-polish.md#导航与翻页)。
- [ ] **日期与滚轮**（`calendar`、`time-picker`、`datetime-picker`、`wheel-picker`、`wheel-picker-view`）核对边界值、禁用项、联动更新和取消后的选值。
- [ ] **弹层与提示**（`mask`、`modal`、`sheet`、`floating-panel`、`sheet-stack`、`tooltip`）核对多层开关、键盘避让、异步关闭、滚动接管和离页清理。
- [ ] **菜单与预览**（`popover`、`popover-trigger`、`menu`、`button-menu`、`context-menu`）在独立工程核对按钮触发、长按预览、锚点定位、滑选取消、子菜单、异步返回和原生回退。
- [ ] **加载与图片**（`loading`、`load-more`、`refresh-scroll`、`empty`、`progress`、`progress-circle`、`image-cropper`）核对刷新与分页、空结果、失败重试、头像裁剪手势、导出异常和上传中途换图。
- [ ] **数值与互动**（`count-to`、`count-down`、`slider`、`stepper`、`rate`、`reaction`）复用第一阶段的验证记录，补查连续操作、外部回写和动效中断。
- [ ] **动效与反馈**（`ripple`、`transition`、`motion-transition`、`resize-transition`、`collapse`）在实际使用它们的组件中检查滚动取消、快速开合、内容变高和卸载。

#### 首发新增组件联测

- [ ] 按[首发范围](#mio-ui-首发范围)逐项核对示例、接口说明、配置与动效、五端记录和打包依赖。
- [ ] 在独立工程中用 Navbar 与 Tabbar 切页，切换 TabbarItem 后用 Search 筛选 Table，Popup 打开 Form，FormItem 显示校验结果。操作 Select、Textarea、Image、FilePreview 和 Upload，使用 ActionSheet 确认操作，Toast 显示结果。覆盖失败重试、返回和重新打开。
- [ ] 在只读详情页单独使用 FilePreview，在编辑页组合 Upload 与 FormItem。验证已有附件回显、禁用、超限拦截、上传中提交、失败重试、取消后迟到的回调、删除后重新校验和离页清理。

#### 每组如何验收

1. 逐个核对[本轮状态](./mio-component-polish.md#逐组件验收表)和[五端证据](./mio-component-polish.md#五端记录)。组内所有组件的三项工作都有结论，适用场景均已实测，已发现的问题均已修复并复测。
2. 结合上面的分组场景，补测父子配置的覆盖与撤销、动画打断、跨组件事件顺序和异常恢复。组合通过后再勾选本组。仅编译通过或仍待实测的场景保持未勾选。

#### 独立交付

- [ ] 对照 `components/mio-*/` 核对[发布清单](../scripts/mio-components.json)，确认已有组件全部收录，新增组件与首发范围一致。
- [ ] 按[发布前验收](./mio-ui.md#发布前验收)构建 Mio UI 完整包和 Mio Motion 独立包。用空白工程验证安装、公共导出、按需引用和原生回退，核对独立 Motion 的依赖。检查包内无清单外组件的依赖。
- [ ] 核对[五端记录](./mio-component-polish.md#五端记录)和[缺陷复测](./mio-component-polish.md#缺陷记录与复测)，确认配置入口、11 组存量场景、新增组件联测和独立交付均通过。
- [ ] 运行 `npm run mio:test`、`npm run mio:check` 和 `npm run mio:build`，核对版本、产物、安装说明与已知限制，发布 Mio UI。

## 公共组件的样式入口

有可见外壳的公共组件默认提供 `root-class` 和 `root-style`，并说明各模式下作用的节点。纯逻辑、纯文本和私有组件按需提供。局部内容通过插槽和专用属性定制，外部间距由布局容器管理。

[各组件的样式落点和验收记录](./history/root-style.md)覆盖普通、玻璃和原生模式。Card 的玻璃圆角和描边已在 iOS 26.5 模拟器复测，待 iPhone 真机核对形变。Mask 的内容层与原生条带分开绘制，不开放这两个属性。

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
3. 核对调用页样式类能生效、动态切换或清除后能恢复默认外观，并检查平台回退。实现、Demo 和验证完成后更新[组件验收表](./mio-component-polish.md#逐组件验收表)。
