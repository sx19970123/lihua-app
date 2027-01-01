# lihua-app 文档导航

接手开发先看[当前组件和下一步](./mio-component-polish.md)。查看[首发范围](./todo.md#mio-ui-首发范围)、[发布验收](./todo.md#独立交付)或[后续版本愿望池](./wishlist.md)。

[组件补齐计划](./mio-component-priorities.md)整理了四类缺口、26 个优先组件和建议开发批次。

## 按任务查阅

| 要做的事 | 入口 |
| --- | --- |
| 在 App 中使用组件 | [Mio UI 接入与迁移](./mio-ui.md) · [应用与局部配置](./mio-ui.md#应用与局部配置) · [示例页](../pages/component/) |
| 在其他项目安装或发布 | [安装 Mio UI](./mio-ui.md#在新项目里使用) · [发布清单](../scripts/mio-components.json) · [发布前验收](./mio-ui.md#发布前验收) |
| 开发组件 | [仓库约定](../AGENTS.md) · [组件开发规范](../skills/create-component.md) · [设计语言](../skills/mio-design/SKILL.md) · [图标维护](../skills/create-icon/SKILL.md) |
| 接入配置继承 | [字段选择与实现](../skills/mio-config/SKILL.md) · [逐组件配置表](./mio-config-provider.md#逐组件进度) |
| 开发动画 | [Motion 使用指南](../shared/mio/motion/README.md) · [安装与 API](./mio-motion-api.md) · [组件迁移](./mio-component-motion.md) · [共享运动值与联动](./mio-motion-scene.md) |
| 排查平台差异 | [跨端排障](../skills/cross-platform-pitfalls/SKILL.md) · [组件五端记录](./mio-component-polish.md#五端记录) · [Motion 实现与功耗验证](./mio-motion.md) |

## 组件专题

- 基础与布局　[ConfigProvider](../components/mio-config-provider/README.md) · [Icon](../components/mio-icon/README.md) · [Space](../components/mio-space/README.md) · [Tooltip](./mio-tooltip.md)
- 数值与反馈　[CountDown](./mio-count-down.md) · [Stepper](./mio-stepper.md) · [Rate 与 Reaction](./mio-rate.md) · [Progress](./mio-ui.md#进度条) · [ProgressCircle](./mio-ui.md#环形进度条)
- 步骤导航　[Steps 步骤条、头像记录与旧版迁移](./mio-steps.md)
- 列表与滚动　[分组与行内操作](./mio-ui.md#列表与列表项) · [动态高度虚拟滚动](./mio-ui.md#动态高度虚拟滚动) · [下拉刷新与分页](./mio-ui.md#下拉刷新与分页)
- 图片与头像　[头像与头像组](./mio-ui.md#头像与头像组) · [头像组交互与手势](./mio-avatar-group.md) · [SVG 插画播放与设计稿导出](./mio-illustration.md)

## 历史与对照

旧记录中的 Lite 和标准版已合并。编译、模拟器和真机结果按各自的测试环境解读。

- [App 迁移笔记](./uniappx-learning.md) · [头像原始需求](./mio-avatar-brief.md) · [划卡验证](./mio-motion-swipe-deck.md)
- [基础组件与 UIKit 验收](./history/component-checks.md) · [组件外壳样式验收](./history/root-style.md) · [统一发布验证](./mio-ui.md#统一发布验证)
