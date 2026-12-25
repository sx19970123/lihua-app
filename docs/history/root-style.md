# 组件外壳样式验收记录

原有批次按样式接入顺序编号。后续维护见[样式入口](../todo.md#公共组件的样式入口)，组件整体进度见[逐组件验收表](../mio-component-polish.md#逐组件验收表)。

## 展示与菜单

- [`mio-progress`](../../pages/component/progress.uvue) 作用于包住触区和轨道的外壳。存储空间示例可单独切换底色和宽度。
- [`mio-progress-circle`](../../pages/component/progress-circle.uvue) 作用于独立圆环或包住图片的外壳。阅读进度示例可单独切换底色和透明度。
- [`mio-empty`](../../pages/component/empty.uvue) 作用于图形、文字和操作共用的外壳。示例可分别切换底色和宽度。
- [`mio-stepper`](../../pages/component/stepper.uvue) 三种外观均作用于包住数值、单位和加减键的整组外壳。行李重量示例可分别切换描边和透明度。
- [`mio-rate`](../../pages/component/rate.uvue) 作用于整组评分的外壳，单颗星的内容由 `#icon` 定制。示例可分别切换描边和透明度。
- [`mio-reaction`](../../pages/component/reaction.uvue) 作用于包含图标和可选文字的按钮外壳。点赞和收藏共用这两个入口，示例可分别切换描边和透明度。
- `mio-slider` 的两个属性作用于包含轨道、把手和标记的外壳。音量示例可分别切换描边和宽度。
- `mio-tooltip` 的两个属性作用于普通气泡外壳或原生玻璃外壳。锚点、箭头和定位层独立。Demo 可切换描边与大圆角。
- `mio-popover` 的根样式作用于普通或玻璃面板外壳，预览副本由业务插槽渲染。`mio-popover-trigger` 的根样式作用于保留占位的外层，内部内容单独缩放。
- `mio-context-menu` 的根样式只作用于自绘菜单面板。原卡片仍由 `mio-popover-trigger` 管理。
- `mio-menu` 的根样式作用于菜单外壳，行高亮共用列表按压底色。
- `mio-button-menu` 的根样式传给触发按钮，普通模式作用于按钮外壳，玻璃模式作用于按钮的玻璃表面，菜单面板独立布局。

### 首批（2 项）

- `mio-card` 提供 `root-class` 和 `root-style`，普通模式绑定卡片外壳，液态玻璃模式绑定原生玻璃外壳。
- `mio-card` 的自定义样式 Demo 已有圆角、描边和液态玻璃开关。真机对照确认：关闭液态玻璃时，自定义描边沿圆角绘制。开启后，描边画成直角。按当前玻璃模式的渲染限制记录。
- 单独核对 `mio-card` 玻璃外壳的 `root-class` 圆角效果，关闭自定义描边后切换圆角开关。
- `mio-divider` 已注册 `root-class`。两个属性都作用于 `.mio-divider` 外层容器，`root-style` 的 `border-color` 也用于内部线段。Demo 可用页面类加高竖线，并通过内联样式切换线色。
- 真机验证 `mio-divider` 的竖线高度和各方向、线型的线色切换，取消自定义后应恢复默认高度和线色。

### 第二批（4 项）

- `mio-radio` 的两个属性作用于 `.mio-radio` 选项容器，包含图标和标签。
- `mio-radio-group` 的两个属性作用于 `.mio-radio-group` 组容器。
- `mio-checkbox` 的两个属性作用于 `.mio-checkbox` 选项容器，包含图标和标签。
- `mio-checkbox-group` 的两个属性作用于 `.mio-checkbox-group` 组容器。
- 单选和复选 Demo 分别展示独立选项和组容器的底色与描边。真机核对独立选项、组的横排和纵排、取消自定义后的恢复，并确认选择交互正常。

### 第三批（3 项）

- `mio-button` 的两个属性在普通模式下作用于 `.mio-button`，玻璃模式下作用于原生玻璃外壳。Demo 展示不透明度和上下内距，可切换玻璃模式。
- `mio-input` 的两个属性在普通模式下作用于 `.mio-input-card`，玻璃模式下作用于原生玻璃外壳。密码强度条在外壳之外。Demo 展示不透明度和宽度，可切换玻璃模式。
- `mio-code-input` 的两个属性作用于 `.mio-code-input` 外层容器。Demo 展示整组底色和上下内距，可切换格子样式与位数。
- 真机核对三个 Demo 的样式切换和默认样式恢复，覆盖按钮、输入框的普通外壳与玻璃外壳，并验证点击、输入与聚焦。

### 第四批（2 项）

- `mio-wheel-picker` 的两个属性作用于单列滚轮宿主。普通模式和回退时绑定 `.mio-wheel-builtin`，iOS 系统滚轮绑定 `.mio-wheel-native`。
- `mio-wheel-picker-view` 的两个属性作用于包住全部列的 `.mio-wheel-picker-view`，包括加载和错误状态。
- 滚轮 Demo 分别展示单列和整组的不透明度与宽度切换。核对 iOS 两种模式及其他平台的普通滚轮，验证样式恢复、滚动选中与多列联动。

### 第五批（2 项）

- `mio-list` 的两个属性作用于承载所有行的内容卡片 `.mio-list-content`，组标题位于卡片外。Demo 可切换整张卡片的描边和宽度。
- `mio-list-item` 的两个属性作用于接收点击和按压的整行 `.mio-list-item`。Demo 可单独切换「个人资料」行的底色和上下内距。
- 真机核对列表和单行的样式切换、恢复，以及按压反馈和行间分隔线。

### 第六批（2 项）

- `mio-space` 的两个属性作用于整组外壳 `.mio-space`，内部布局层负责排列和间距补偿。Demo 可切换整组描边和宽度。
- `mio-space-item` 的两个属性作用于承载插槽内容的 `.mio-space-item`。Demo 可单独切换第一项的描边和内距。项间距由父组的 `gap` 设置。
- 真机核对横排、竖排和换行时的间距，验证整组和单项关闭自定义样式后的恢复。

### 第七批（2 项）

- `mio-badge` 的两个属性作用于 `.mio-badge` 外层容器，锚定模式下包含目标元素和角标。Demo 可在独立、锚定和自定义插槽模式下切换外壳描边和内距。
- `mio-icon` 的两个属性作用于渲染字形的 `text` 节点。Demo 可切换字形底色和不透明度。
- 真机核对徽标外壳、角标定位和图标样式，关闭开关后应恢复默认外观。

### 第八批（2 项）

- `mio-tag` 的两个属性作用于当前标签外壳，普通模式为 `view`，液态玻璃模式为原生 `glass-effect-view`。独立标签 Demo 可切换不透明度、直角和液态玻璃。
- `mio-tag-group` 的两个属性作用于包住全部选项的 `.mio-tag-group`。单选组 Demo 可切换整组描边和内距。
- 真机核对普通与玻璃标签的外观及样式恢复，并验证标签的选择、关闭和标签组换行。

### 第九批（2 项）

- `mio-steps` 的两个属性作用于包住横向轨道的可视窗口 `.mio-steps-viewport`。Demo 可调低窗口不透明度和收窄窗口，切换步骤时按窗口宽度定位。
- `mio-tree` 的两个属性作用于包含筛选框和节点滚动区的 `.mio-tree-panel`。交互树 Demo 可切换面板描边和直角。
- 真机核对步骤窗口收窄和恢复后的翻页位置，以及树面板切换样式后的筛选、展开和选择。

### 第十批（2 项）

- `mio-text` 的两个属性作用于换行和跑马灯共用的 `.mio-text` 可视窗口。Demo 可切换窗口底色和宽度；字号、字重和文字颜色由专用属性设置。
- `dict-tag` 的两个属性透传给 `mio-tag`，作用于可见的标签外壳。原有 `style` 作用于外层 `.dict-tag` 布局容器。Demo 可切换标签不透明度和内距。
- 真机验证窗口宽度切换与恢复后的换行和滚动，并核对平面、树形字典标签的外壳样式。

### 第十一批（2 项）

- `mio-loading` 的两个属性作用于包住原生指示器的 `.mio-loading`。Demo 可切换外壳描边和不透明度，图标尺寸与颜色由专用属性设置。
- `mio-load-more` 的两个属性作用于所有状态与插槽共用的 `.mio-load-more` 提示行外壳。[加载更多 Demo](../../pages/component/load-more.uvue) 可切换整行描边、底色和四种状态。
- 真机核对指示器旋转与暂停、提示行加载与重试，以及取消自定义后的外观。

### 第十二批（1 项）

- `mio-modal` 的两个属性作用于普通和液态玻璃模式的可见面板，模板与 `Modal.show` 共用。宽度由 `width` 设置在外层。[对话框 Demo](../../pages/component/modal.uvue) 可分别切换内距与圆角。
- 真机核对模板和静态弹窗在普通、液态玻璃模式下的样式切换与恢复。

`mio-mask` 不开放 `root-class` / `root-style`。App 的全窗口遮罩由页面内容层和 UTS 绘制的原生条带共同组成，自定义样式只作用于内容层，会造成两处外观不一致。

### 第十三批（2 项）

- `mio-refresh-scroll` 的两个属性作用于最外层的 `scroll-view` 滚动窗口，全屏、局部和 Sheet 共用。[局部刷新 Demo](../../pages/component/refresh-scroll-local.uvue) 可切换窗口描边和宽度。
- `mio-resize-transition` 的两个属性作用于测量层内包住插槽的内容容器。描边和内距计入自然高度，外层负责裁切与高度动画。[高度过渡 Demo](../../pages/component/resize-transition.uvue) 的「增删行平滑过渡」可分别切换描边和内距。
- 真机核对收窄与恢复后的下拉刷新和触底加载，以及切换内容样式、增删行时的测量高度与过渡。

### 第十四批（2 项）

- `mio-segmented` 的两个属性作用于普通与系统分段器共用的 `.mio-segmented` 外壳。[分段器 Demo](../../pages/component/segmented.uvue) 可分别切换整组左右内距和透明度。
- `mio-sheet` 的两个属性作用于贴底、露头、卡片和宽屏居中形态共用的 `.mio-sheet-panel`，包含背景、标题和正文。遮罩为独立节点，面板位移、高度和原生圆角由组件维护。[抽屉 Demo](../../pages/component/sheet.uvue) 的基础抽屉可切换顶部投影、透明度和液态玻璃。
- 真机核对分段器样式切换后的点选和拖动，以及普通和玻璃抽屉的投影、透明度、拖动与关闭。

### 第十五批（2 项）

- `mio-swipe-action` 的两个属性作用于 `.mio-swipe-action` 整行外壳，包含内容、左右操作区和分隔线。操作按钮的配色仍由各项 action 设置。[侧滑操作 Demo](../../pages/component/swipe-action.uvue) 可独立切换整行侧边线和底色。
- `mio-tabs` 的两个属性作用于 `.mio-tabs` 标签栏，包含左右固定插槽和横向滚动窗口。横条、胶囊（含玻璃）和简洁模式共用这个节点。[标签页 Demo](../../pages/component/tabs.uvue) 的「轮播联动」可切换标签栏描边和左右内距。
- 真机核对侧滑行展开、确认和移除，以及标签栏切换样式后的滚动居中、指示器和轮播联动。

### 第十六批（1 项）

- `mio-image-cropper` 的两个属性作用于全屏编辑器外壳 `.mio-cropper`，包住操作栏、裁剪舞台和底部工具栏。通用裁剪、头像裁剪及各端图片预览共用该节点。窗口决定外壳高度，舞台按实际位置与尺寸计算手势坐标。[图片裁剪 Demo](../../pages/component/image-cropper.uvue) 可在打开编辑器前分别切换描边和底部留白。
- 真机核对开启及关闭样式时的安全区、拖动裁剪框、缩放、旋转和导出结果。

### 日历、时间与轮播（4 项）

- `mio-calendar`、`mio-time-picker`、`mio-datetime-picker`、`mio-swiper` 的 `root-class` / `root-style` 作用于各自的外层容器。
- 真机核对 [日历](../../pages/component/calendar.uvue) 的日期插槽、二级面板、同日时段和滚轮回退，以及 [轮播](../../pages/component/swiper.uvue) 的连续翻页、反向手势和边界表现。

### 按需开放的组件

`mio-ripple`、`mio-transition` 和 `mio-sheet-stack` 当前按绘制或协调层处理，按需开放。`captcha` 保持组件自身的外观配置。业务专用的 `user-setup` 另随业务维护。
