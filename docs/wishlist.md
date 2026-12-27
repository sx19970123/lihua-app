# Mio UI 愿望池

[首发范围与验收](./todo.md)单独维护。这里记录后续版本的候选需求，暂不承诺版本或日期。每次更新优先选有实际调用场景、现有组件组合难以满足的需求。选定后再写入当期计划，补示例、测试与接入说明。

## 已有源码的候选项

第 9 批的 ButtonMenu、ContextMenu 已有仓库示例。保留[检查场景](./mio-component-polish.md#第九批-菜单与预览)，后续按需评估独立发布。[PopoverTrigger](./mio-ui.md#长按预览) 已提前纳入首发。

## 首发组件的扩展

- 表格固定列、合并单元格、树表、虚拟滚动和独立分页器。先用基础表格和已有分页加载验证实际需求。
- StatusBar、SafeArea、Page、BottomBar 独立封装。首发导航组件自行处理安全区。
- Select 的多级联动、独立弹出选择器、上传业务适配示例。请求、权限和路由始终由宿主负责。
- Motion 的逐字编排、变位数融合和多节点注册优化。保留[专项记录](./todo.md#当前专项-mio-motion)以便复评。

## 其他候选

| 场景 | 候选组件或功能 |
| --- | --- |
| 选择与日期 | Cascader、Picker、DateStrip、ColorPicker、农历标记。评估复用现有滚轮和日期控件 |
| 输入与上传 | PasswordInput、PopoutInput、Signature、Keyboard、NumberKeyboard、KeyboardPopout |
| 行内和弹出选择 | Checkbox、Radio、Picker、Select、Calendar、DatetimePicker、Cascader、ColorPicker 的输入或弹出组合。先验证共用容器 |
| 页面与导航 | Sticky、BackTop、Sidebar、Indexes、ScrollSpy、Dropdown、Fab、FloatingBubble |
| 弹层与反馈 | Popout、ShareSheet、Notify、Guide。优先核对系统能力和 Sheet 的可复用部分 |
| 布局与长列表 | Grid、Layout、Row、Col、Compact、Waterfall、Accordion、Collapse、ScrollList、TreeSelect |
| 展示 | NoticeBar、Timeline、纵向步骤条、Skeleton、Alert、Result、Watermark、SwiperDot。现有 Steps 用于横向流程，Text 已覆盖部分 Ellipsis、ReadMore 和 Marquee 场景 |
| 工具与交互 | Dnd、Qrcode、Barcode、CoolIcon、ResizeSensor、SlideVerify、PuzzleVerify、RotateVerify、LuckyDraw |
| 库级能力 | 手动切换主题、国际化、文档站、npm 分发、更多设备回归 |

候选来源包括 sard-uniapp 1.30.6、2026-12-02 的多库盘点和 App 需求。子项、插槽与变体是否独立发布，按实际接口决定。

## 历史方案与平台增强

已有 Steps 用于横向指引流程，常规步骤条另定名。Timeline、Table、Skeleton 等组件的子项拆分可参考 sard 的 timeline-item、table-row、table-cell 和 skeleton-block。组合组件的公开标签按实际用法确定。

## 鸿蒙屏幕圆角适配

- [ ] 为 `mio-native-corner` 实现鸿蒙端 `readScreenRadius()`。HarmonyOS 6.1.0（API 23）起调用 [Display.getRoundedCorner()](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-display/)，参考 [Android 实现](../uni_modules/mio-native-corner/utssdk/app-android/ScreenCorner.kt) 取四角最大半径并转为逻辑 px。旧系统、空数组或调用失败时返回 0。
- [ ] 让 `mio-sheet` 卡片复用 [fitRadiusOf()](../utils/mio/corner-curve.ts) 计算底角并沿用现有兜底。参考 [Android 连续曲率算法](../uni_modules/mio-native-corner/utssdk/app-android/CornerLayer.kt) 适配鸿蒙绘制。真机对照不同边距下的底角与屏幕轮廓，验证折叠屏切换内外屏时刷新半径缓存。
