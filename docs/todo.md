# 待办

组件部分以 sard-uniapp@1.30.6 官方索引的 110 个组件为基准，2026-12-02 盘点。做完一项就勾选并提交；要提前的直接挪位置，要新增的直接加一行。新建组件的规范见 `skills/create-component.md`，落笔前先读 sard 源码的 `components/<名>/`（`npm pack sard-uniapp` 解包）。

已有对应、不在此清单的 29 个：自建的 Card、List、Checkbox、Input、Segmented、Badge、Tag、Space、Loading、Overlay、Popup / Popout、FloatingPanel、SwipeAction、Tree、PasswordInput、ResizeSensor 和验证码三件（Puzzle / Rotate / SlideVerify）；走官方的 Button、Icon、Image、Style、StatusBar、Tabbar / TabbarPit、ActionSheet、Toast。

## 组件：手搓（官方没有现成的）

- [ ] 分割线 — 拟名 `app-divider`，sard `divider`
- [ ] 头像 — 拟名 `app-avatar`，sard `avatar`、`avatar-group`
- [ ] 空状态 — 拟名 `app-empty`，sard `empty`
- [ ] 进度条 — 拟名 `app-progress`，sard `progress-bar`（条形）、`progress-circle`（环形）
- [ ] 时间轴 — 拟名 `app-timeline`，sard `timeline`、`timeline-item`
- [ ] 气泡 — 拟名 `app-popover`，sard `popover`、`popover-reference`
- [ ] 步骤条 — 名字待定，sard `steps`、`step`。`app-steps` 已被指引流程的横向步进容器占用
- [ ] 表格 — 拟名 `app-table`，sard `table`、`table-row`、`table-cell`、`table-fixation`
- [ ] 分页 — 拟名 `app-pagination`，sard `pagination`
- [ ] 警告提示 — 拟名 `app-alert`，sard `alert`
- [ ] 结果页 — 拟名 `app-result`，sard `result`
- [ ] 骨架屏 — 拟名 `app-skeleton`，sard `skeleton`、`skeleton-avatar`、`skeleton-block`、`skeleton-paragraph`、`skeleton-title`
- [ ] 浮动气泡 — 拟名 `app-floating-bubble`，sard `floating-bubble`
- [ ] 水印 — 拟名 `app-watermark`，sard `watermark`
- [ ] 图片剪裁 — 拟名 `app-crop-image`，sard `crop-image`、`crop-image-agent`

## 组件：自建，替换官方现成的

官方有内置或 uni-ui x 版本，但样式不满意，按 sard 形态自己实现。

- [ ] switch 开关 — 拟名 `app-switch`，sard `switch`，替换内置 `<switch>`
- [ ] radio 单选 — 拟名 `app-radio`、`app-radio-group`，sard `radio`、`radio-group`，替换内置 `<radio>`，形态对齐 `app-checkbox`
- [ ] picker 选择器 — 拟名 `app-picker`，sard `picker`、`picker-item`，替换内置 `<picker>`
- [ ] swiper 轮播 — 拟名 `app-swiper`，sard `swiper`、`swiper-dot`（`swiper` 不在官方索引里，有源码）
- [ ] 下拉刷新 — 拟名 `app-pull-down-refresh`，sard `pull-down-refresh`
- [ ] 加载更多 — 拟名 `app-load-more`，sard `load-more`
- [ ] tabs 标签页 — 拟名 `app-tabs`，sard `tabs`、`tab`
- [ ] rate 评分 — 拟名 `app-rate`，sard `rate`
- [ ] upload 上传 — 拟名 `app-upload`，sard `upload`、`upload-preview`
- [ ] form 表单 — 拟名 `app-form`、`app-form-item`，sard `form`、`form-item`（含校验）。和 `components/app-sheet/form/`（Sheet 的形态预设）不是一回事
- [ ] 日历类 — 拟名 `app-calendar`，sard `calendar`、`calendar-month`、`calendar-input`、`calendar-popout`。DatetimePicker 系列（日期时间、范围选择）算不算在内待定
- [ ] select 列表选择 — 拟名 `app-select`，sard `select`、`select-option`、`select-option-group`
- [ ] dialog 对话框 — 拟名 `app-dialog`，sard `dialog`、`dialog-agent`。推翻此前「弹窗用 `uni.showModal`、不封装」的决定，落地时同步改 `skills/create-component.md` 和 `docs/uniappx-learning.md` 补记 12

## 组件：未排期

需要时挪到上面两组。

- **官方有现成，暂用官方（25）**：Sticky、Waterfall（内置 `waterflow`，微信小程序不支持）、Slider、Stepper、Cascader 系列、DatetimePicker 系列（日期时间、范围，各有 Input / Popout）、Accordion、Collapse、Ellipsis、ReadMore、ScrollList、NoticeBar、Marquee、Indexes、Navbar、Sidebar、Dnd、Fab
- **官方也没有，暂不做（17）**：Grid 宫格、Layout 栅格、Compact、Search、Keyboard、Signature、PopoutInput、CountDown、CountTo、ScrollSpy、Barcode、Qrcode、CoolIcon、BackTop、Dropdown、Notify、ShareSheet
- **行内与弹出变体（8）**：CheckboxInput、CheckboxPopout、RadioInput、RadioPopout、PickerInput、PickerPopout、SelectInput、SelectPopout，做对应控件时顺带
