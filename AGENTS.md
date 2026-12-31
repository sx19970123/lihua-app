# lihua-app 开发约定

本仓库同时承载 App 移植和 Mio UI 的开发验证。Mio UI 后续会独立拆出。先根据用户需求判断改动属于哪一侧，保持依赖方向为 App → Mio UI。

## 按任务读取规范

- **App 移植与业务开发**优先保持原有流程和交互。页面可以组合现有 Mio 组件。单个页面的特殊需求优先在调用处处理，避免把移植任务扩大为组件库重构。
- **新增、修改或评审 Mio 内置图标**按[图标维护流程](skills/create-icon/SKILL.md)执行，从 GPT 绘制 SVG 到导出字体、扫描偏移和生成字典。仅引用已有图标时无需生成。
- **新建、修改或评审 Mio 组件**先读[组件开发规范](skills/create-component.md)。打磨或精简时按[打磨与无损精简](skills/create-component.md#打磨与无损精简)界定通用需求、复用已有能力，明确本轮要保留的行为与动效。
- **组件收尾检查**在新建或打磨 Mio 组件时自动执行。每个组件交付前使用项目内的 `$component-final-review` 复查可读性、性能、发热与功耗、Bug，完成无损精简验收。用户要求「最后再检查一遍组件」「最后再扫描一下这个组件」或在组件开发上下文中说「最后再检查一遍」时也使用该技能。未识别时直接读[组件收尾检查清单](skills/component-final-review/SKILL.md)。单项修复按改动范围验证，用户限定范围或要求只报告时按其要求执行。
- **为 Mio 组件设计、迁移或评审配置继承**使用项目内的 `$mio-config`。未识别时直接读[配置接入规范](skills/mio-config/SKILL.md)。仅在业务页面使用已有配置时查[应用与局部配置](docs/mio-ui.md#应用与局部配置)。
- **排查或评审平台差异**使用项目内的 `$cross-platform-pitfalls`。未识别时直接读[跨端排障](skills/cross-platform-pitfalls/SKILL.md)，按症状选读相关平台。确认新差异后补到对应分册，注明验证环境、处理方式和复测边界。
- **涉及 Mio 视觉、交互或页面组合**使用项目内的 `$mio-design`。以仓库中的 [Mio 设计语言](skills/mio-design/SKILL.md) 为准。若未识别到项目 Skill 或存在同名全局版本，直接读取该文件并按需查阅其引用。纯业务逻辑无需加载设计规范。

## Mio UI 的独立性

- 以另一个 uni-app x 项目能直接使用为判断标准。组件通过属性、事件和插槽与宿主协作。业务请求、权限、路由、业务文案及数据转换留给调用方。
- 组件库源码不依赖宿主的 `api/`、`stores/`、业务工具、页面、全局业务样式或资源。例如部门选择由 App 获取并转换部门数据，Mio 只处理通用选项的展示与选择。
- 保留现有字号和行高，除非用户明确要求调整。按用途复用公共 Token，组件专属尺度在组件内维护。用默认属性检查实际组合，关注相邻轮廓同心、内容对齐、操作层级和明暗主题。

## 当前仓库中的开发与验证

- 在 `components/mio-*/` 开发组件，共享实现放在 `shared/mio/`、`utils/mio/` 和 `styles/mio/`，原生插件在 `uni_modules/mio-native-*/`。构建脚本负责组装发布包，勿在生成的 `uni_modules/mio-ui/` 中维护源码。统一发布与安装见 [Mio UI 接入与迁移](docs/mio-ui.md)。
- 新组件在 `pages/component/` 提供独立示例，按需用[首页组合示例](pages/index/index.uvue)验证搭配。示例页只消费组件，组件默认效果应能脱离示例页样式成立。
- 按改动范围运行 `npm run mio:test` 和 `npm run mio:check`，核对行为、Mio UI 完整包和 Mio Motion 独立包的依赖。修改主题源后运行 `npm run theme` 和 `npm run theme:check`。说明已验证的平台、场景及未覆盖项。
