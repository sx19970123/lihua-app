# 项目待办

当前按 [15 批顺序](#开发顺序与工期)打磨现有组件。**从[组件打磨记录](./mio-component-polish.md)查看正在处理的组件和下一步。** 完成[全库组合回归](#全库组合回归)后优先开发 [Form 和 FormItem](#第三阶段组合组件)。

[功能缺口](#重点完善) · [Motion 专项](#当前专项-mio-motion) · [配置字段](./mio-config-provider.md#逐组件进度) · [真机验收](#第一阶段基础组件) · [文档导航](./README.md)

基础组件已完成首轮开发。表单按 2026-12-02 的 sard-uniapp@1.30.6 清单统计，17 项中完成 8 项。Tooltip、CountTo、CountDown、Reaction 和展示组件单独统计。新增组件见[开发规范](../skills/create-component.md)。

## 当前专项 Mio Motion

[引擎实现与验证](./mio-motion.md) · [当前 API](./mio-motion-api.md) · [组件迁移方法](./mio-component-motion.md) · [集中复测](./mio-motion.md#一次真机复测)

### 性能与功耗

[两轮优化](./mio-motion.md#性能与功耗专项)已完成，以下项目仍需实测。

- [ ] 真机对照持续旋转、长列表离屏及重新入屏、交错和切后台。记录帧回调、高刷释放、耗电和温升。复测微信整圈接缝及 iOS 冷启动数字虚化同步。

### 专项复测与扩展

- [ ] **鸿蒙刷新率复测**　补测 120 Hz 设备、不同系统版本、连续切换前后台与实际呈现间隔。
- [ ] **Slider 管道真机复测**　在高刷 iPhone 上重编含 `mio-native-motion` 的基座，按住「音量」或「跟手 → G」，核对「Motion · iOS 手势 + 管道」。慢推、反向、吸附途中松手，再单独切换 G 的日志复测。微信真机检查补点与页面滚动。
- [ ] **扫光真机复测**　重编含 `mio-native-motion` 的 iOS 基座，在「动效调试 → 扫光」与移动浏览器、微信真机对照。检查暗色下底字和亮带的可辨度、暂停换主题时的位置、循环接缝、慢放反向和离页重入。iOS 缺少插件或强制兼容时应保留静态原文。
- [ ] **Slider 与 Switch 真机对照**　用 [Slider 音量](../pages/component/slider.uvue)复测读数、形变、档位、惯性与重抓。复测双把手交叉、渐变和带内容 Switch 的拖动、异步拒绝与取消，按[真机对照方法](./mio-motion.md#真机如何比较)记录触摸延迟与帧间隔。
- [ ] **Text 后续评估 · 拆分与编排**　评估逐字弹出、波浪、逐词动画与自定义片段，按[验证顺序](./mio-motion.md#渐变遮罩与文字拆分)检查复杂字素、原文还原、波峰裁切、朗读与节点开销。复用 Motion 时间线和交错播放。

### 5.8 液态文字融合

融合效果由 Mio Motion 独立提供。业务有需要时直接使用 `fx.morphText`，不纳入 `mio-text`。

- [ ] **扩展排版**　评估位数变化和单行短文本。当前 `99 → 100` 直接展示完整目标。拆字、业务文案及朗读留给调用方。
- [ ] **真机性能与回退**　按[真机复测清单](./mio-motion.md#一次真机复测)分别记录首次绘制、缓存命中和连续换文的上屏延迟、帧间隔 P95、内存与功耗。验证绘制不可用时能显示完整目标文本。

### 已知优化点

- [ ] **iOS 多节点注册（暂缓）**　[当前桥接](../shared/mio/motion/platform/native/bridge.ts)在提交时逐个注册目标，再整组启动。N 个不同节点通常需要 N 次注册和 1 次启动，播放中无需逐帧注册。直接传 `UniElement[]` 曾在[实测](./mio-motion.md#2026-12-17--第一条播放链路)中崩溃。后续先测粒子与列表等场景的启动开销，确有瓶颈再评估按容器或稳定标识解析，并核对扁平化、节点顺序、卸载与整组回退。

### 并行验证与专项收尾

- [ ] 迁移[验证码](../components/captcha/index.uvue)的弹窗和遮罩时长。确认所有正式调用方完成回归后再将 `mio-transition` 移出发布清单。
- [ ] 重编 iOS 真机基座，对照[裁剪原生接管与通用时钟](./mio-motion.md#ios-原生联动验证)，检查连续镜像、切比例、末帧、换图和导出。另对照默认遮罩与同一时间线的同步性和成本。复核原版遮罩点击和抽屉层序，检查玻璃、键盘、返回手势和 tabBar。
- [ ] 在移动浏览器和微信真机上验证滚动让位、松手重抓、后台恢复与低端设备帧间隔。区分 WXS 视图层跟手和强制兼容的逻辑层样式写入。
- [ ] Android 补测高刷屏、旧版系统和发布构建，继续检查滑块按下与松手阶段的帧开销。鸿蒙节点接入和交接结果见[五端方案](./mio-motion-scene.md#五端执行与回退)。
- [ ] 在 Menu、Tree 等使用方内部接管收展。验证自然高度、嵌套通知和后续节点随展开连续移动。迁移完成并通过回归后退役 `mio-resize-transition`，不新增公开布局动效组件。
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
- [ ] [ProgressCircle 真机验收](../pages/component/progress-circle.uvue) — 复测切换到 Motion 后三图并发的 Android 帧率与退场停帧。在图片上传中切换模式和尺寸，检查圆角、遮罩、收尾首帧闭合、内圆呼吸和散开范围。中途失败并重试，离页后再返回。微信小程序另检查多张图片同时更新、滚动和图片点击。
- [ ] 头像与头像组真机验收。核对坏图恢复、圆角切换、装饰溢出、主触点与纵滚让位、昵称和徽标、横滚末尾收起、中断与释放，按端记录实际 Motion 路径。

## 第二阶段：完善现有组件

按[逐组件流程](./mio-component-polish.md#每批怎么做)执行。这里跟踪批次、能力缺口与组合回归。[验收表](./mio-component-polish.md#逐组件验收表)记录每个组件三项工作的结论和本轮状态，[五端记录](./mio-component-polish.md#五端记录)保留编译与实测证据。

在对应批次重点检查早期为 App 单一场景编写的组件。换到另一个 uni-app x 项目后，常见用法应能直接实现，默认搭配自然，操作中断或失败后可以恢复。Input 和 Tree 的通用能力缺口最大。Input、Checkbox、Radio 的交互重点参考 [Slider](./mio-ui.md#滑块) 和 [Stepper](./mio-stepper.md) 的按压、状态切换和回位体验。

[配置基础工作 P0～P5](./mio-config-provider.md#多窗口进度)已完成。

- [ ] ConfigProvider P6 并入[逐组件打磨流程](./mio-component-polish.md#每批怎么做)，不单独排期。打磨到哪个组件，就核对该组件的配置需求，在[逐组件进度](./mio-config-provider.md#逐组件进度)记录适配结果或无需接入的原因。
- [ ] 每批先核对现有用法和复现场景，优先解决误操作、值丢失和跨端行为差异。下列新增能力按实际需求取舍，保留已有公开行为，单页业务逻辑留给调用方。

### 开发顺序与工期

60 个组件分成 **15 批，每批 3～5 个**。优先收尾已部分打磨的组件，再按引用关系推进。第 12～15 批集中处理日期和表单控件。Tree 在第 11 批先用现有 Input，待第 15 批再联测搜索。每批结束时联测直接相关的场景。全部批次完成后，单独进行[全库组合回归](#全库组合回归)。按实际耗时复核[工期](./mio-component-polish.md#工期与周计划)。

| 批次与验收表 | 批内顺序 | 为什么这样排 |
| --- | --- | --- |
| [01 配置与基础布局](./mio-component-polish.md#第一批-配置与基础布局) | ConfigProvider、Icon、Divider、Space、SpaceItem | 复用 P4 结果核对配置作用域，再核对图标、分隔线和间距。Space 向 SpaceItem 提供间距 |
| [02 标记与文本](./mio-component-polish.md#第二批-标记与文本) | Badge、Tag、TagGroup、Text | Tag 用 Icon，TagGroup 用 Space 排列 Tag。单项先于组合 |
| [03 加载与滚动](./mio-component-polish.md#第三批-加载与滚动) | Loading、Empty、LoadMore、RefreshScroll | 先核对加载、空态与分页提示，再验证 RefreshScroll 的刷新和分页 |
| [04 数字与进度](./mio-component-polish.md#第四批-数字与进度) | CountTo、CountDown、Progress、ProgressCircle | CountDown 和按钮倒计时通过共享标签使用 CountTo，Stepper 也复用滚字 |
| [05 基础与显隐](./mio-component-polish.md#第五批-基础与显隐) | Button、MotionTransition、Mask、Modal、Avatar | 复用 Button 和 Avatar 的配置试点。先查按钮、显隐和遮罩，再联测 Modal |
| [06 列表与菜单基础](./mio-component-polish.md#第六批-列表与菜单基础) | Ripple、List、ListItem、Menu、Popover | ListItem 使用 Ripple，Menu 复用 ListItem，Popover 的子面板使用 Menu |
| [07 头像与图片](./mio-component-polish.md#第七批-头像与图片) | AvatarGroup、Swiper、Tabs、ImageCropper | AvatarGroup 依赖 Avatar 与 Popover。先联测 Swiper 和 Tabs，再复测裁剪器 |
| [08 弹层与提示](./mio-component-polish.md#第八批-弹层与提示) | Sheet、SheetStack、Tooltip、Transition | 抽屉复用 Mask、Button 和 RefreshScroll。最后核对旧显隐路径 |
| [09 菜单与预览](./mio-component-polish.md#第九批-菜单与预览) | PopoverTrigger、ButtonMenu、ContextMenu | 复用 Button、Menu 和 Popover，集中核对三种触发入口 |
| [10 布局与导航](./mio-component-polish.md#第十批-布局与导航) | Card、SwipeAction、Segmented、Steps | 复用前面批次的列表行、分隔线与加载提示，检查横向手势和翻页 |
| [11 其他交互与收展](./mio-component-polish.md#第十一批-其他交互与收展) | Reaction、Tree、ResizeTransition | 复核点赞反馈。Tree 和第 6 批 Menu 的收展都验证后，再评估旧高度过渡 |
| [12 滚轮与日期](./mio-component-polish.md#第十二批-滚轮与日期) | WheelPicker、WheelPickerView、TimePicker、Calendar、DatetimePicker | 单列滚轮支撑多列与时间选择。Calendar 复用 Swiper，日期和时间最后合并 |
| [13 开关与数值](./mio-component-polish.md#第十三批-开关与数值) | Switch、Slider、Rate | 复用 Switch 与 Slider 的 Motion 成果，集中核对异步回写、拖动和触感 |
| [14 单选与复选](./mio-component-polish.md#第十四批-单选与复选) | Checkbox、CheckboxGroup、Radio、RadioGroup | 先核对独立选项，再检查组约束和表单值回写 |
| [15 输入与编辑](./mio-component-polish.md#第十五批-输入与编辑) | Input、CodeInput、Stepper | 集中检查输入、焦点和提交，衔接 Form 与 FormItem |

旧过渡组件的检查排在调用方之后。第 8 批核对验证码弹窗和显隐对照，第 11 批核对 Tree 的高度通知与 Menu 的收展。迁移和回归完成前保留原路径，详见[动效分工](./mio-component-motion.md#存量动画怎么迁)。

### 重点完善

- [ ] **[Input 输入框](../pages/component/input.uvue)**　[资料页](../components/user-setup/UserSetupUserBasics.uvue)的手机号和邮箱字段都使用 Input，当前无法分别指定键盘类型。补键盘类型、确认键与确认事件、主动聚焦、清除事件和错误状态。核对前后缀插槽、清除按钮、密码显隐与字数统计的布局，评估多行输入和输入格式化，检查格式化后的光标位置。
- [ ] **[CodeInput 验证码输入](../pages/component/code-input.uvue)**　现有数字格、掩码、粘贴和完成事件。补自动聚焦、主动收起键盘、禁用、光标动效和错误反馈。检查提交时能否锁定输入，失败后能否重新输入并再次提交。
- [ ] **[Checkbox 与 CheckboxGroup 复选框](../pages/component/checkbox.uvue)**　选项值目前只支持字符串，示例自行维护全选和反选。补半选、全选与反选、选择数量上下限、数字值、自定义颜色和形状。检查批量选择时能否保留禁用项的状态，以及连续勾选时的动效。
- [ ] **[Radio 与 RadioGroup 单选框](../pages/component/radio.uvue)**　只读目前由组控制。评估独立只读、按选项数组生成、颜色与形状定制。核对选中动效和触感，避免重复点选、滚动取消或外部改值时多次反馈。
- [ ] **[List 与 ListItem 列表](../pages/component/list.uvue)**　现有标题、右侧值和图标适合单行设置项。补描述行、必填标记、禁用态、上下布局、辅助信息和组底说明。长标题与长值并存时保留操作位，区分整行点击和内嵌控件的触区。
- [ ] **[Tree 树形控件](../pages/component/tree.uvue)**　现有[默认部门](../components/user-setup/UserSetupDefaultDept.uvue)场景以筛选、单选和行内加载为主。补节点禁用、受控展开、复选、父子联动与半选、异步加载子节点及失败重试、自定义节点。区分空树和无匹配。先测大量节点下的首屏、筛选和展开性能，再决定渲染策略。

### 针对性增强

- [ ] Badge 真机验收　补测微信运行时、App 真机角标裁切、连续改值、动效偏好与功耗。
- [ ] Tag 真机验收　补测滚动取消、相邻触区、原生玻璃回弹与功耗。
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

优先开发 [Form 和 FormItem](#容器与载体3)，再接入 Select、Cascader 等控件。Select 的交互形式待定。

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

## 组件：手搓（官方没有现成的）

- [ ] 时间轴 — 拟名 `mio-timeline`，sard `timeline`、`timeline-item`
- [ ] 步骤条 — 名字待定，sard `steps`、`step`。`mio-steps` 已被指引流程的横向步进容器占用
- [ ] 表格 — 拟名 `mio-table`，sard `table`、`table-row`、`table-cell`、`table-fixation`
- [ ] 分页 — 拟名 `mio-pagination`，sard `pagination`
- [ ] 警告提示 — 拟名 `mio-alert`，sard `alert`
- [ ] 结果页 — 拟名 `mio-result`，sard `result`
- [ ] 骨架屏 — 拟名 `mio-skeleton`，sard `skeleton`、`skeleton-avatar`、`skeleton-block`、`skeleton-paragraph`、`skeleton-title`
- [ ] 浮动气泡 — 拟名 `mio-floating-bubble`，sard `floating-bubble`
- [ ] 水印 — 拟名 `mio-watermark`，sard `watermark`
- [ ] 核对 iOS 裁剪导出尺寸。在 3 倍屏模拟器上将头像 `outputSize` 设为 512，原版与 Motion 版都返回 513 × 513。验证时同时核对请求尺寸、`confirm` 返回值和文件实际像素，参见[对照记录](./mio-motion.md#图片裁剪)。

## 组件：自建，替换官方现成的

官方有内置或 uni-ui x 版本，但样式不满意，按 sard 形态自己实现。

- [ ] picker 弹出选择器 — 已有单列和多列滚轮，弹出组合待做。拟名 `mio-picker`，sard `picker`、`picker-item`，替换内置 `<picker>`
- [ ] 农历标记与输入框、弹出选择等组合形式。

## 公共组件的样式入口

有可见外壳的公共组件默认提供 `root-class` 和 `root-style`，并说明各模式下作用的节点。纯逻辑、纯文本和私有组件按需提供。局部内容通过插槽和专用属性定制，外部间距由布局容器管理。

[各组件的样式落点和验收记录](./history/root-style.md)覆盖普通、玻璃和原生模式。Card 玻璃模式下自定义描边仍可能呈直角。Mask 的内容层与原生条带分开绘制，不开放这两个属性。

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
