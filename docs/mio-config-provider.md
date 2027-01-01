# Mio UI 全局配置与 ConfigProvider 接入进度

2026-12-19 建立 · [总待办](./todo.md#开发顺序与工期) · [逐组件进度](#逐组件进度) · [五端记录](./mio-component-polish.md#五端记录) · [动效分工](./mio-component-motion.md#configprovider-如何接入)

目标是让 `createMio(options)` 和 `<mio-config-provider>` 共享类型与配置解析。开发者可以单独使用任一入口，也可以嵌套使用。未配置时保留组件原有外观、交互和事件顺序。使用方法见[组件 README](../components/mio-config-provider/README.md)，最新验证见[配置读取优化](#配置读取优化)。

## 多窗口进度

P0～P5 已完成。P6 是[逐组件打磨](./mio-component-polish.md#每批怎么做)的第三项工作。新窗口从[逐组件验收表](./mio-component-polish.md#逐组件验收表)找到当前组件，读[配置契约](#配置契约)，对尚未接入的组件，在[逐组件进度](#逐组件进度)认领对应行。按 [mio-config](../skills/mio-config/SKILL.md) 核对增强后的能力和实际动画路径，确定哪些默认偏好适合继承。

| 编号 | 任务及交付 | 前置 | 状态 | 窗口 | 验收证据或下一步 |
| --- | --- | --- | --- | --- | --- |
| P0 | 设计、优先级示例、任务与验收表 | 无 | 已完成 | 规划 | 配置契约与验收表 |
| P1 | 基础类型、公共配置、平台泛型 | P0 | 已完成 | Codex-P1 · 2026-12-20 | [类型用例](../scripts/mio-tests/config-types.mts)与两版检查通过。[验证记录](#p1-验证记录)含 AvatarGroup 回归失败 |
| P2 | 组件配置契约、能力清单、试点类型 | P1 | 已完成 | Codex-P2 · 2026-12-20 | 补充 round 和 theme，登记[四个试点类型](#p2-组件类型)，完成[59 项盘点](#逐组件进度)。[验证记录](#p2-验证记录)含严格类型检查、1249 项回归和两版五端编译 |
| P3a | 平台识别、作用域和按字段解析、单元测试 | P1 | 已完成 | Codex-P3 · 2026-12-20 | [纯解析测试](../scripts/mio-tests/config-resolve.mjs) 12/12，全量 1261/1261，严格类型与两版检查通过 |
| P3b | 注入契约、响应式读取、组件类型推导 | P2、P3a | 已完成 | Codex-P3 · 2026-12-20 | [验证记录](#p3-验证记录)含 Vue 注入、类型推导、两版五端编译和 Web 运行 |
| P4a | createMio、公共导出、统一打包 | P3b | 已完成 | Codex-P4 · 2026-12-20 | [应用入口](../shared/mio/config/create-mio.ts)、[公共 API](../shared/mio/config/index.ts)、[独立安装及五端编译](#p4-验证记录)通过。四端已运行，鸿蒙运行待验证 |
| P4b | mio-config-provider、独立示例、入口联调 | P3b | 已完成 | Codex-P4 · 2026-12-20 | [组件](../components/mio-config-provider/mio-config-provider.uvue)、[示例](../pages/component/config-provider.uvue)已登记。[四端联调](#p4-验证记录)通过，鸿蒙运行待验证 |
| P5a | Button 试点 | P4a、P4b | 已完成 | Codex-P5a · 2026-12-20 | [五项配置](../components/mio-button/core/button-config.ts)与[示例](../pages/component/button.uvue)已接入。[五端编译、四端运行](#p5a-验证记录)通过，鸿蒙运行待验证 |
| P5b | Switch 试点 | P4a、P4b | 已完成 | Codex-P5bc · 2026-12-20 | [开关配置](../components/mio-switch/core/switch-config.ts)与[示例](../pages/component/switch.uvue)已接入。[五端编译、四端运行](#p5b-与-p5c-验证记录)通过，鸿蒙运行待验证 |
| P5c | Avatar 与 AvatarGroup 试点 | P4a、P4b | 已完成 | Codex-P5bc · 2026-12-20 | [头像](../pages/component/avatar.uvue)、[头像组](../pages/component/avatar-group.uvue)支持专属尺寸和组内继承。[五端编译、四端运行](#p5b-与-p5c-验证记录)通过，鸿蒙运行待验证 |
| P5d | 汇总试点，固定接入规范与示例 | P5a～P5c | 已完成 | Codex-P5d · 2026-12-20 | [mio-config Skill](../skills/mio-config/SKILL.md)、[组件开发规范](../skills/create-component.md#配置继承)和[验证记录](#p5d-验证记录)已更新 |
| P5 回归 | 组合按钮、开关锁定、头像组计数和刷新率范围 | P5a～P5d | 已完成 | Codex-P5 · 2026-12-20 | [回归验证](#p5-回归验证)通过，五端编译、四端运行。鸿蒙待实测，P6 仍按组件认领 |
| P6 | 存量组件配置适配 | P5d | 进行中 | 按组件登记 | 随[15 批计划](./todo.md#开发顺序与工期)逐项认领，复用试点结果。全部批次完成后随[全库组合回归](./todo.md#全库组合回归)验证跨批继承及独立交付 |

### 认领与交接

2026-12-20 起按[统一发布包](./mio-ui.md#在新项目里使用)接入和验收。P1～P3 的两版记录保留当时的验证范围。

- 认领前刷新文件，确认任务未被占用。填写窗口简称和日期，将状态从「待认领」改为「进行中」。未满足前置时可以盘点现状，先别依赖尚未落地的接口。
- 状态还可用「待验证」「受阻」「已完成」。离开窗口前写清已改范围、测试命令与结果、未测平台、阻塞原因或下一步。较长记录链接到专项文档或测试文件。仅编译通过的任务保留「待验证」。
- 各窗口只改自己认领的行和文件，保留其他窗口未提交的工作。P1 维护基础类型，P2 维护组件类型索引，P3 维护解析与上下文。P4a 汇总公共导出、构建和发布清单，P4b 维护组件、示例与路由。P5 起指定一个集成窗口统一登记新增导出、类型索引、测试入口及发布清单。组件窗口在自己的行写明待登记项。
- 改动公共契约时先在本文记录决定和受影响任务。本文只跟踪配置字段、排除项和配置验证。整体验收状态写入[逐组件验收表](./mio-component-polish.md#逐组件验收表)，平台证据写入[五端记录](./mio-component-polish.md#五端记录)。

## 配置契约

### P1 基础类型

2026-12-20 确认。公共字段只在 `shared/mio/config/types/global.ts` 声明一次。P2 的组件类型通过 `Pick<MioGlobalConfig, ...>` 选择支持的字段并追加专属字段。只有最终配置索引引用组件，公共类型和组件都不反向导入索引。

- P3 按字段解析，尺寸省略或为 `undefined` 时继续继承。显式传入旧名 `default` 或未知名称时直接回退 `medium`，即使父级为 large。特殊组件先识别自己的合法值，如 Avatar 的 xl 和数值尺寸。
- P5、P6 逐组件迁移中档名称、尺寸表、调用与示例，保留原有视觉尺度和非尺寸用途的 default。P1 不改变现有组件行为。
- 只读与禁用独立继承，同时开启时优先表现禁用态。动效强度与刷新率独立选择，未指定时保留现有行为。P5、P6 将刷新率偏好传给支持的 Motion 单次调用，不修改引擎全局设置。曲线由各组件维护。

```ts
// types/base.ts
import type { MotionFrameRate } from '../../motion/types'

export type MioSize = 'small' | 'medium' | 'large'
export type MioMotion = 'full' | 'essential'
export type MioFrameRate = MotionFrameRate

// types/theme.ts
export interface MioThemeConfig {
  primary?: string
  success?: string
  warning?: string
  danger?: string
}

// types/global.ts（含 P2 增补）
import type { MioFrameRate, MioMotion, MioSize } from './base'
import type { MioThemeConfig } from './theme'

export interface MioGlobalConfig {
  size?: MioSize
  round?: boolean
  disabled?: boolean
  readonly?: boolean
  motion?: MioMotion
  frameRate?: MioFrameRate
  haptic?: boolean
  theme?: MioThemeConfig
}

// types/platform.ts
export interface MioPlatform<T> {
  app?: T
  'app-ios'?: T
  'app-android'?: T
  'app-harmony'?: T
  web?: T
  mp?: T
  'mp-weixin'?: T
}
export type WithPlatform<T> = T & { platform?: MioPlatform<T> }
```

先覆盖仓库现有五端。其他小程序目标在能识别和验证后补入。国际化与日期时间的 locale、timeZone、dateFormat、timeFormat、weekStartsOn、hourCycle 暂不开放，显示格式不改变绑定值和事件的 valueFormat。Mio UI 不引入宿主状态、路由、业务文案或 `@uni-ku/root` 依赖。

### P2 公共契约增补

2026-12-20 确认。P2 只声明类型，现有组件 Props、默认外观、主题生成脚本和实验室插件保持原样。

- `round` 是胶囊偏好。P3 保留省略和显式 false 的区别。P5、P6 按各组件的轮廓能力映射，普通控件关闭后用标准圆角。Switch 和 Slider 自绘把手在 true 时用 capsule，false 时用 circle。WheelPicker 映射到普通滚轮的 indicatorCapsule。显式形状优先。Avatar 保留独立 shape。
- `theme` 仅在应用、Provider 及其公共平台覆盖上提供四个可选颜色。P3 按颜色字段独立继承，局部只传 primary 时保留上层其余颜色。组件通过共享主题上下文消费，无需逐个声明 theme。宿主负责明暗模式，保留媒体查询和 useMioTheme，不提供 theme.mode。
- 正式颜色计算和注入留给主题专项。参考[跨页同步实测](../skills/cross-platform-pitfalls/references/shared.md#安装实验插件后的跨页同步)，四端同页覆盖和撤销通过，入口安装一次后四端组件注入跨页正常。页面根节点写入在 Android 转场先蓝后紫，微信未生效。
- P2 只登记 Button、Switch、Avatar 和 AvatarGroup。P2 最初只给头像配置开放公共三档，P5c 已按[接入约定](#p5b-与-p5c-接入约定)扩展专属尺寸。组内 `avatarProps` 仅含 shape、radius、borderWidth 和 borderColor。

### P1 验证记录

- TypeScript 7.0.2 严格检查通过。P1 用例覆盖公共字段、七个平台键、两种组件组合与 11 个预期报错。P2 换用实际组件索引，当前命令见 [P2 验证记录](#p2-验证记录)。
- `npm run mio:check` 通过，Lite、标准版各 56 个组件。`npm run mio:test` 两次均通过 1212/1232，20 个失败均为 AvatarGroup 测试中无法解析 @dcloudio/uni-app 或缺少 uni.getWindowInfo。未修改该窗口文件。
- P1 只交付类型。未做 Web、微信、Android、iOS、鸿蒙编译或实测。P2 验证 Vapor，P3a 验证运行时兜底。

### P2 组件类型

[ButtonConfig](../components/mio-button/types.ts)、[SwitchConfig](../components/mio-switch/types.ts)、[AvatarConfig](../components/mio-avatar/types.ts) 和 [AvatarGroupConfig](../components/mio-avatar-group/types.ts) 在各自的 `types.ts` 中定义。用两次 `Pick` 选取[公共字段](../shared/mio/config/types/global.ts)和已有 Props 中可继承的专属字段。字段明细见[逐组件进度](#逐组件进度)。

```ts
export interface ButtonConfig extends
  Pick<MioGlobalConfig, 'size' | 'round' | 'disabled'>,
  Pick<ButtonProps, 'opticalAlignment' | 'color'> {}
```

2026-12-20，P5a 方案确认时移除 `ButtonConfig` 中的 `motion`。Button 不消费动效强度，组件配置、对应平台覆盖和读取器均不开放该字段。公共 `motion` 与其他组件配置保持不变。

[组件索引](../shared/mio/config/types/components.ts)用 `import type` 引入四个试点，每个键独立套用 `WithPlatform`。[总配置](../shared/mio/config/types/index.ts)为 `WithPlatform<MioGlobalConfig> & MioComponentConfig`。公共类型和组件均不引用索引。公共平台覆盖只允许公共字段，组件平台覆盖只允许本组件字段。禁止 `platform.mp.button` 和多层 `platform`。

```ts
// 类型示例，应用入口在 P4a 实现
const options: MioConfig = {
  size: 'medium', round: true, theme: { primary: '#3b82f6' },
  platform: { mp: { theme: { primary: '#07c160' } } },
  button: { opticalAlignment: false, platform: { web: { round: false } } },
  switch: { maxStretch: 0, platform: { 'app-ios': { haptic: false } } }
}
```

### P2 验证记录

2026-12-20，检查范围为类型、编译产物和既有回归。P3a 继续验证解析与尺寸兜底，P3b 验证响应式注入，P5 验证组件运行行为。

- `tsc -p scripts/mio-tests/tsconfig.config-types.json`（TypeScript 7.0.2）通过。[用例](../scripts/mio-tests/config-types.mts)直接引用真实配置及四个 Props，覆盖七个平台键、部分颜色覆盖、false、0、空字符串、undefined 和 28 个预期报错。分别将导入路径改为 Lite、标准版独立工程内的包路径，复测均通过。
- `npm run mio:test` 改动前后均通过 1249/1249，含 AvatarGroup。`npm run mio:check` 通过，Lite 和标准版各 56 个组件。清单外三项仅盘点。
- HBuilderV 5.38.2026112503-alpha 下，两版各建独立工程，分别用 `defineProps<T>()` 读取四种组件配置、公共配置及 `{ config?: MioConfig }`。Android、iOS 模拟器、鸿蒙（未签名）Vapor、微信小程序和 Web 本地 VDOM 构建通过。每版每端核对 6 个示例共 40 个字段及布尔声明。未做真机运行、界面或注入验收。

### P3 配置解析与测试

`platform.ts` 识别当前目标，纯解析函数可传入测试平台。`context.ts` 保存配置入口及父作用域。`resolve.ts` 按字段查找，按需记录来源层级。`use-config.ts` 提供 `useMioConfig()` 和 `useMioComponentConfig('button')` 等读取能力。布局、动效和手势模块只消费解析结果。

1. 先看组件显式 Props。已有组组件的显式设置按该组件契约排在子项 Props 之后。
2. 从最近的 Provider 逐层向上，最后检查 createMio。每层先查组件专属配置，再查该组件支持的公共配置。
3. 每个对象内部按具体平台、平台类别、通用字段依次读取。Web 只查 web 和通用字段。未命中再进入下一层，最后回退组件内置默认值。
4. 仅 `undefined` 表示未指定，保留类型允许的 `false`、`0` 和空字符串。可继承字段避免被 withDefaults 提前填满，特别测试 Boolean 属性省略和显式 false。不得回写父级或修改传入对象。

以下是同一套测试输入。假设 Button 支持 size 和 round。

```ts
createMio({
  size: 'medium',
  motion: 'full',
  platform: { mp: { size: 'small', motion: 'essential' } },
  button: {
    round: true,
    platform: { mp: { size: 'large' }, 'mp-weixin': { round: false } }
  }
})
```

| 场景 | 预期 |
| --- | --- |
| Web，无 Provider | Button 为 medium、round 为 true |
| 微信，无 Provider | Button 为 large、round 为 false。公共读取器单独读取 motion，结果为 essential |
| 微信，最近 Provider 只传 size 为 small | Button 为 small，round 仍为 false |
| 同一 Provider 增加 button.size 为 medium | Button 为 medium |
| 同层再配置 button.platform.mp.size 为 large、button.platform.mp-weixin.size 为 small | 微信取 small，组件显式 size 仍能覆盖 |
| 动态撤销某字段并设为 undefined | 恢复下一级来源，兄弟子树和其他页面不受影响 |
| 无插件、无 Provider，或只装其中一个 | 可独立工作，缺省值与迁移前一致 |

补测 App 三端与 app 类别覆盖、同层组件通用值和公共平台值冲突、跨层同名字段、嵌套局部更新及卸载。不要先把各作用域合成一个对象再决定优先级。

#### P3 读取约定

两个入口共用 [MIO_CONFIG_KEY](../shared/mio/config/context.ts)。应用层省略父级，局部层在 setup 中用 `useMioConfigScope()` 取得父级。通过 `getConfig` 读取响应式来源，保留整体替换和撤销能力。普通对象原地修改不会触发 Vue 更新。

P5、P6 在 setup 中取得[读取器](../shared/mio/config/use-config.ts)，在 computed 或 watch 的取值函数里调用 `get`。字段名和返回值由 P2 索引推导，不另建组件 Props 清单。显式 Props、显式组设置和内置默认值由组件接入时处理。可继承布尔值要保留省略态，测试节点使用 `default: undefined`。

```ts
const button = useMioComponentConfig('button')
const global = useMioConfig()
const size = computed(() => normalizeMioSize(props.size) ?? button.get('size') ?? MIO_DEFAULT_SIZE)
const primary = computed(() => global.get('theme')?.primary)
```

[内部解析器](../shared/mio/config/resolve.ts)的 `resolveMioConfigField(scope, 'button', 'size', 'mp-weixin')` 返回 `{ value, source }`，省略平台时使用[编译目标](../shared/mio/config/platform.ts)。来源记录距离当前作用域的层数、组件键和平台键。四个语义色和 `avatarGroup.avatarProps` 中的四项外观各自继承并记录来源。公开读取器直接取值，未命中返回 `undefined`。

#### P3 验证记录

- `node --test scripts/mio-tests/config-resolve.mjs scripts/mio-tests/config-context.mjs` 通过 16/16。[纯解析](../scripts/mio-tests/config-resolve.mjs)覆盖五端与未知目标、同层和跨层优先级、尺寸容错、特殊值和独立来源。[Vue 3.5.45 注入](../scripts/mio-tests/config-context.mjs)覆盖无注入、单独和叠加注入、嵌套更新、删除、整层撤销、卸载重挂、兄弟与应用隔离，以及测试节点的显式 Props 和组优先级。
- `tsc -p scripts/mio-tests/tsconfig.config-types.json`（TypeScript 7.0.2）通过。[读取用例](../scripts/mio-tests/config-reader.mts)含四个试点及 10 个预期报错。两版独立工程改用包内路径复测通过。`npm run mio:test` 从 1249/1249 增至 1265/1265，`npm run mio:check` 通过，两版各 56 个组件。
- 用仓库构建脚本在临时目录分别组装 Lite、标准版。HBuilderV 5.38.2026112503-alpha 本地编译器完成两版 Web VDOM、微信小程序、Android、iOS、鸿蒙 Vapor 字节码构建。共 10 组产物，逐一核对平台键、注入调用和可选布尔默认值。
- 两版 Web 在 Chrome 运行，测试节点直接注入应用与局部作用域。尺寸依次为 small、large、medium，撤销后恢复上层主题，显式 false 和零值保留。微信和三个 App 端只做编译与产物检查，运行待联调。P4 验证正式入口和跨页行为，P5 验证真实组件。未修改现有组件行为。

### P4 两个入口

2026-12-20 确认。两个入口沿用 P3 的作用域与按字段读取契约。P5 起逐组件消费配置。P4 不改变现有组件行为，不计算色板或写入页面样式。

- `shared/mio/config/create-mio.ts` 提供 `app.use(createMio(options))`。可省略配置、传入普通或响应式 `MioConfig`、传入值为 `MioConfig | undefined` 的 ref 或 computed。每次安装创建独立根作用域，保留传入引用。
- `shared/mio/config/index.ts` 统一导出插件、两个读取器和配置类型，完整包从 `@/uni_modules/mio-ui` 导出，保留按需路径。注入键、作用域和来源解析留在库内。
- `components/mio-config-provider/mio-config-provider.uvue` 只接收 `config?: MioConfig`，渲染默认插槽。读取最近父作用域，按需访问当前 props。可单独使用、嵌套或与应用配置叠加。
- `pages/component/config-provider.uvue` 用专用子节点展示读取结果。独立工程验证安装、跨页、缓存和卸载重挂。页面根组件可按需包裹 Provider，库不依赖宿主路由或 `@uni-ku/root`。

见[安装与使用](./mio-ui.md#应用与局部配置)。按需从 `shared/config/create-mio` 和 `shared/config/use-config` 导入时，使用同一份包内上下文。应用插件不注册组件。创建多个应用时分别传入独立的配置对象，主动传入同一份响应式对象时更新会共享。

#### P4 验证记录

2026-12-20。P4a 先通过 1270 项回归，独立 Web 工程从包根安装、按需读取，得到 large 和 false。P4b 接入后复测如下。

- `node --test scripts/mio-tests/config-*.mjs` 通过 23/23。[插件测试](../scripts/mio-tests/config-install.mjs)验证 Vue 应用隔离、输入引用、computed 延迟求值和字段依赖。[组件测试](../scripts/mio-tests/config-provider.mjs)编译真实 setup 和插槽模板，验证多子节点、嵌套更新、兄弟隔离、整体替换、撤销、旧对象失效、KeepAlive、卸载和重挂。
- TypeScript 7.0.2 执行 `tsc -p scripts/mio-tests/tsconfig.config-types.json` 通过。将三份类型用例的源码引用替换为独立工程的包路径复测通过。[入口类型用例](../scripts/mio-tests/config-api.mts)覆盖包根、按需引用、Provider Props 和非法输入。
- `npm run mio:test` 通过 1274/1274，含[临时组包与根入口回归](../scripts/mio-tests/package.mjs)。`npm run mio:check`、`npm run mio:build` 通过。完整包 57 个组件、554 个文件，独立 Motion 94 个文件。最终完整包与用于编译的安装副本逐文件一致。
- HBuilderV 5.38.2026112503-alpha 分别构建三个独立工程，覆盖双页联调、未装应用插件的布局对照和包含全部标签的示例。Web VDOM、微信小程序、Android、iOS、鸿蒙 Vapor 字节码共 15 组编译通过。双页工程仅使用配置及 Provider，五端 JS 产物各一处配置键，不含 Button 或 Motion 原生依赖。全标签工程的微信 `usingComponents` 57/57 指向同名入口。

| 环境 | 运行证据 | 未覆盖 |
| --- | --- | --- |
| Web，Chrome 159 | 双页与布局对照通过。源码单独使用 Provider、完整包叠加应用插件两种示例均完成 375px 亮色、320px 暗色下的四个操作 | 移动 Safari |
| 微信小程序，开发者工具基础库 3.18.2 | 双页与布局对照通过。核对最终画面、生命周期和 WXML 的纯插槽 | 微信真机 |
| Android 12 真机，标准调试基座 | 双页与布局对照通过，核对注入读数、生命周期和节点尺寸 | 发行包 |
| iOS 26.5，iPhone 17 Pro 模拟器 | 双页与布局对照通过，核对注入读数、生命周期和节点尺寸 | iOS 真机 |
| 鸿蒙 | 编译通过，核对平台键、作用域和默认插槽产物 | 运行待验证，HDC 和模拟器列表均为空 |

**复测步骤**

1. 在独立工程安装 `dist/mio/uni_modules/`，从包根安装 ref 配置。从子节点按需读取公共主题、Button 尺寸与 round、Switch 拉伸量。内层覆盖为 medium、false、0、空主色，保留上层 success。撤销 size 后继承外层 small，整体替换后读到 large 和新主色，撤销整层后恢复外层。卸载内层，修改外层后重挂，检查新值和兄弟读数。
2. 让外层撤销尺寸但保留主色，连续两次 `navigateTo` 新页并 `navigateBack`。新页只读到应用主色，分别将应用尺寸改为 medium 和 small。原页只挂载一次，两次返回均保留局部主色并读到最新应用尺寸。新页两次卸载，重进没有旧的局部覆盖。
3. 不安装插件。两行均宽 240px，三个 48×24px 子项按 `space-between` 横排，第二行用 Provider 包住前两项。四端两行横坐标均为 8、104、200px，宽高一致。省略配置的嵌套 Provider 随父级从 small 更新为 medium，外部节点保持未配置。

另在 Chrome 用 `switchTab` 往返两轮。A、B 常驻页各挂载一次，B 改动应用尺寸后，A 依次读到 medium、small，同时保留局部 round 和主色。未验证其他端的 tabBar 常驻页、真实 `@uni-ku/root` 集成或 P5 控件行为。宿主主题实验保持原样。

### P5 试点与 P6 逐项适配

- Button 验证 size、round，确认省略和显式 false 可区分。Switch 验证 maxStretch 为 0、elastic、haptic 和异步确认。Avatar 与 AvatarGroup 验证显式子项、显式组设置、配置与默认值的顺序。复用原有组上下文。
- `full` 保留完整表现，`essential` 保留状态表达、跟手与必要过渡。按组件成组处理增强效果，优先复用已有属性。记录直接效果开关和 motion 冲突时的行为。不得通过关闭交互改变热区、布局或事件。Switch 的 maxStretch 为 0 仍有撞边压缩，Slider 已移除 elastic 和 inertia，按现有实现分别验证。
- 试点经验见[组件开发规范](../skills/create-component.md#配置继承)与[接入文档](./mio-ui.md#应用与局部配置)。组件顺序以[逐组件验收表](./mio-component-polish.md#逐组件验收表)为准。每个组件记录支持字段、无配置对照、嵌套和平台覆盖、运行时更新及动效取舍。无需接入的写明原因。
- 对适配范围执行 `npm run mio:test` 和 `npm run mio:check`，核对 Mio UI 完整包的独立安装及导出。区分 Web、微信小程序、Android、iOS、鸿蒙的编译与实测证据。未覆盖项保留待验证，已验证的试点不重复迁移。

### P5a Button 接入约定

2026-12-20。[Button](../components/mio-button/mio-button.uvue) 在 setup 中调用一次 [useButtonConfig](../components/mio-button/core/button-config.ts)。每个字段用一个 computed，先读对应的 Props，缺省才调用 `config.get(...)`，最后使用组件默认值。布局、视觉层和原生按钮复用同一组计算结果。无需复制配置、监听整棵对象或新增公共 API。

- `ButtonSize` 复用 `MioSize`。中档改为 `medium`，高度仍为 44px，图标仍为 18px。省略尺寸可继承，显式旧值 `default` 和非法值在运行时直接回到中档。`type="default"` 保留。复用 ButtonProps 的 ButtonMenu 仅同步原生图标的中档映射，其配置适配仍在 P6。
- `round`、`disabled`、`opticalAlignment` 在 Props 中显式设 `default: undefined`，最终默认值依次为 false、false、true。背景、按压层和 Android 水波纹由按钮外壳按实际圆角统一裁切。光学对齐仍受铺满、内容型变体及自定义插槽约束。
- `color` 只从显式属性和 `button.color` 取值，两者均省略时沿用 type 对应的颜色。空字符串可覆盖上层。组件不读取 `motion`，不修改按压动效或主题生成。
- 禁用偏好与倒计时冷却共同决定禁用外观，再叠加 loading 阻止交互。显式 `:disabled="false"` 可覆盖继承的禁用偏好，冷却和加载仍会拦截按压、点击、表单与开放能力。
- Modal 内置操作与 Sheet 内置关闭按钮由弹层管理，避免继承 `disabled` 或 `button.disabled` 后无法退出。确认加载期间仍拦截操作，`closable` 仍控制关闭按钮是否显示。自定义插槽里的普通按钮继续继承。

### P5a 验证记录

2026-12-20。仅验收 Button 的配置接入，保留[原打磨计划](./mio-component-polish.md#输入与操作)的其他验收项。

- [Button 用例](../scripts/mio-tests/config-button.mjs) 在 Vue 中挂载实际插件、Provider 和 Button 的 Props 与 setup。核对无配置对照、按字段缓存、平台覆盖、显式值、嵌套与兄弟隔离、动态更新、按压取消、冷却及恢复。配置、倒计时与 ButtonMenu 专项共 44/44，`npm run mio:test` 通过 1279/1279。
- TypeScript 7.0.2 执行 `tsc -p scripts/mio-tests/tsconfig.config-types.json`，并在独立工程改用发布路径复测通过。检查只读计算结果、尺寸和颜色推导、禁止 Button 的 motion 及旧尺寸名。另对布局、样式、ButtonMenu 原生映射与示例中布尔值的回写执行严格检查通过。
- `npm run mio:check` 与 `npm run mio:build` 通过。Mio UI 完整包 57 个组件、555 个文件，Motion 独立包检查 94 个文件。独立安装后验证包根与按需路径。
- HBuilderV 5.38.2026112503-alpha 编译两个独立工程。一个联调应用与嵌套配置，另一个不安装插件，包含两个示例页和全标签页。共 10 组编译通过，逐端检查三个布尔值的缺省态和尺寸声明，微信示例的 57 个 easycom 路径均匹配。

四端用同一组独立工程按钮测量。应用设 large，外层设 small，内层按钮设 large。撤销内层尺寸、整层换成 medium、撤销内层、撤销应用后，内层高度依次为 52 → 32 → 44 → 32 → 32px。显式 medium 和旧尺寸名始终为 44px，外层保持 32px，应用按钮最后由 52px 恢复到 44px。

| 平台 | 运行结果 | 未覆盖 |
| --- | --- | --- |
| Web，Chrome 159 | 尺寸、圆角、禁用、加载和点击通过。未安装插件时在 375px 亮色与 320px 暗色切换三档尺寸和两项偏好，验证点击计数。配置示例依次撤销、替换、继承和恢复，B 始终为 44px | 移动 Safari |
| 微信小程序，开发者工具基础库 3.18.2 | 尺寸通过。重新覆盖后图标插槽从 16 变为 20，核对原生按钮禁用和圆角。点击禁用、显式放行、加载三个按钮，仅放行按钮触发一次 | 微信真机、真实授权与表单提交 |
| Android 12 真机，标准调试基座 | 五组尺寸及动态继承通过 | 真机触摸、水波纹观感与发行包 |
| iOS 26.5，iPhone 17 Pro 模拟器 | 五组尺寸及动态继承通过，核对最终颜色、圆角和图标插槽 | 真机、触摸与原生玻璃 |
| 鸿蒙 | Vapor 字节码编译和产物检查通过 | HDC 无在线设备，本机无可用模拟器，待运行 |

### P5b 与 P5c 接入约定

2026-12-20 确认。三个组件沿用 P5a 的 `computed` 写法，每个实例在 setup 中注入一次，按字段读取并缓存。未设置的字段才向上查找，保留 `false`、`0` 和空字符串。中档名统一为 `medium`，旧值 `default` 在运行时仍落到原中档。公共入口和组件索引不变。

- [Switch](../components/mio-switch/core/switch-config.ts) 的自绘高度为 24、28、32px。显式 `thumbShape` 优先，其次按 `round` 映射。四个可继承布尔属性在 Props 层保留 `undefined`。加载与异步等待仍拦截操作。切到只读或禁用会取消手势并使在途确认失效，解除限制后旧结果也不能提交。修改外观、动效、轻震或实例的 `loading` 不会撤销业务确认。
- `maxStretch: 0` 只关闭拉长，`elastic: false` 关闭越界牵引。必要动效优先于两项设置，保留跟手、落位和加载提示，停止拉伸、牵引和碰撞。恢复完整动效时旧形变不会重现。轻震独立控制，同一次拖到端点并松手只反馈一次。UIKit 接管时不追加轻震。
- `beforeChange` 期间一旦观察到禁用或只读，立即撤销本次操作并清除按压形变。同一轮加锁再解除，或回调同步加锁并返回 true，都不会提交旧请求。
- `frameRate` 仅用于 [Switch 的 App 自绘原生跟手](./mio-ui.md#开关)。触下时采用当次偏好，省略时沿用引擎策略，`system` 不主动申请高刷，`maximum` 申请可用上限。实际刷新率由平台决定。脚本手势与数值轨道、Web、微信 WXS 和 UIKit 系统开关沿用原调度。
- [Avatar](../components/mio-avatar/core/avatar-config.ts) 和 [AvatarGroup](../components/mio-avatar-group/core/config.ts) 的专属尺寸及平台覆盖支持 `xl`（96px）和正有限像素值。公共尺寸仍限三档，映射为 48、64、80px。默认成员跟随组实际直径，独立 `avatar.size` 不改变组布局。省略尺寸和间距才启用原有自动尺寸，`gap: 0` 表示相接。`stackOrder` 沿用数据模式语义。
- 组的 `avatarProps` 不开放尺寸。[四项外观](../shared/mio/avatar-appearance.ts)逐项比较单头像显式值、组显式值、最近作用域和默认值。同层先读 `avatarGroup.avatarProps`，再读 `avatar`。高优先级形状屏蔽低优先级半径，同一来源半径优先。组内共享计算结果，插槽另设 Provider 时按子项作用域读取。
- Avatar 默认插槽提供解析后的前景色 `color`。AvatarGroup 的默认 `+N` 随头像配色更新和撤销，保留计数字号和行高。自定义溢出插槽仍由调用方控制。
- 组的 `motion` 控制收展、重排和聚焦，头像的 `motion` 控制圆角和内容过渡。两者保留已有系统减少动态效果判断。切到必要动效时立即落位，保留选中、展开和提示。恢复完整动效时，打开的名片与头像一起恢复聚焦轮廓。

### P5b 与 P5c 验证记录

2026-12-20。验收配置接入。其他打磨项继续按[五端记录](./mio-component-polish.md#五端记录)跟进。

- [Switch 用例](../scripts/mio-tests/config-switch.mjs)和[头像用例](../scripts/mio-tests/config-avatar.mjs)用真实 Vue 插件、Provider、组件 Props、setup 和生命周期，检查显式覆盖、动态撤销、兄弟隔离、等待中的只读与禁用、拖动及动画中切换动效、组内优先级、自动尺寸和名片锚点。配置与相关组件专项 155/155，`npm run mio:test` 1292/1292。
- TypeScript 7.0.2 执行 `tsc -p scripts/mio-tests/tsconfig.config-types.json` 通过。两个独立工程从发布包根和按需路径复测通过。检查组件字段、只读结果、专属尺寸、平台覆盖，拒绝公共扩展尺寸、组内 `avatarProps.size` 和业务字段。
- `npm run mio:check`、`npm run mio:build`、`npm run motion:build` 通过。Mio UI 完整包 57 个组件、558 个文件，Mio Motion 独立包 94 个文件。HBuilderV 5.38.2026112503-alpha 分别编译应用与局部联调工程、未装插件的三组件示例及全标签工程。五端共 10 组编译通过，核对尺寸、间距、四个布尔属性缺省态、跟手计划与微信端 57 个 easycom 路径。
- `npm run motion:test:android` 在 Android 12 真机通过，含 6103 个 TypeScript 采样点。`npm run motion:test:ios` 在 iOS 26.5 模拟器通过，含触下时读取刷新率偏好。`npm run motion:test:harmony` 的模拟平台接口测试 11/11。未测物理屏幕刷新率和轻震手感。

四个运行环境都量取同一套独立页面。应用设置大档、独立头像 xl、组 52px。局部设置小档、头像 56px、组 40px。撤销两个专属尺寸后继承本层小档，整体替换后再依次撤销局部和应用配置。每一步都有独立兄弟和显式尺寸作对照。

| 测量对象（px） | 初始 | 撤销专属尺寸 | 替换局部配置 | 撤销局部 | 撤销应用 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 局部 Switch | 24 | 24 | 28 | 32 | 28 |
| 局部 Avatar | 56 | 48 | 96 | 96 | 64 |
| 局部 AvatarGroup，插槽与数据模式 | 40 | 48 | 52 | 52 | 64 |
| 应用下的 Switch / Avatar / AvatarGroup | 32 / 96 / 52 | 32 / 96 / 52 | 32 / 96 / 52 | 32 / 96 / 52 | 28 / 64 / 64 |
| 显式 Switch / Avatar | 28 / 36 | 28 / 36 | 28 / 36 | 28 / 36 | 28 / 36 |

| 平台 | 运行结果 | 未覆盖 |
| --- | --- | --- |
| Web，Chrome 159 | 五轮尺寸通过。验证异步确认中只读、显式 false 放行和撤销后单次提交。375px 亮色、320px 暗色验证三个示例的确认、xl 与数值、直角与固定圆形、组间距、形状继承和七人展开 | 移动 Safari |
| 微信小程序，开发者工具基础库 3.18.2 | 五轮尺寸通过。模拟触摸，等待中改为只读及只读期间再次点按均未提交。撤销后重新确认只触发一次 change | 微信真机、原生拖动手感 |
| Android 12 真机，标准调试基座 | 五轮尺寸、两种组模式及动态继承通过，另跑原生 Motion 回归 | 组件实际拖动、震感和发行包 |
| iOS 26.5，iPhone 17 Pro 模拟器 | 五轮尺寸、两种组模式及动态继承通过，另跑原生 Motion 回归 | 真机、UISwitch 实际触摸与触感 |
| 鸿蒙 | Vapor 字节码编译和产物检查通过 | HDC 和本机模拟器列表都为空，待运行 |

### P5d 验证记录

2026-12-20。项目通过 `.agents/skills/mio-config` 发现 `$mio-config`，源文件放在 [skills/mio-config](../skills/mio-config/SKILL.md)。新建组件时先筛选偏好，没有独立偏好可跳过接入。首次接入只需在组件索引和公共出口登记一次。存量组件按[迁移清单](../skills/mio-config/references/migration.md)核对旧行为，涉及组约束、动效和异步交互时查[复杂场景](../skills/mio-config/references/advanced.md)。

| 试点 | 可复用的做法 | 对照用例 |
| --- | --- | --- |
| Button | 从公共类型和 Props 各取所需字段，按字段用 computed 保留省略、显式 false 和颜色预设 | [基础接入](../scripts/mio-tests/config-button.mjs) |
| Switch | 分开处理动效、轻震和操作锁定，验证等待期间变更配置及过期确认 | [交互与确认](../scripts/mio-tests/config-switch.mjs) |
| Avatar | 专属尺寸保留合法扩展值，按来源处理形状和半径 | [外观与覆盖](../scripts/mio-tests/config-avatar.mjs) |
| AvatarGroup | 组内共享实际直径和外观，插槽另设 Provider 时按子项作用域解析 | [嵌套和名片](../scripts/mio-tests/config-avatar.mjs) |

- `quick_validate.py` 对源码目录和项目发现链接均通过。提取 Skill 与接入文档示例在临时目录检查，Button 读取、Vue 逐层撤销、Badge 候选上限计算、微信平台查找顺序共 4 项通过。Badge 只模拟候选输入，未加入配置索引。
- TypeScript 7.0.2 严格检查通过。配置专项 40/40，`npm run mio:test` 1292/1292，`npm run mio:check` 通过。临时工程执行 `npm run mio:build` 和 `npm run motion:build` 通过，UI 完整包 57 个组件、558 个文件，Motion 独立包 94 个文件。独立安装后复核包根、按需路径和配置类型通过。
- 本次只改规范和文档。五端证据沿用 [P5a](#p5a-验证记录) 和 [P5b、P5c](#p5b-与-p5c-验证记录) 的记录。五端编译通过，Web、微信开发者工具、Android 真机和 iOS 模拟器有运行记录，鸿蒙运行和各组件未覆盖项保留在[验收表](./mio-component-polish.md#逐组件验收表)。P5d 未重跑端侧编译或设备验证。

P6 继续复用 `configNode` 和 `mountConfigTree`。首批简单组件接入后，再根据实际重复用例评估是否需要通用测试辅助函数。

### P5 回归验证

2026-12-20。新增 8 项回归，覆盖[弹层内置按钮](../scripts/mio-tests/config-button.mjs)、[开关锁定时序与刷新率传递](../scripts/mio-tests/config-switch.mjs)和[头像组默认计数](../scripts/mio-tests/config-avatar.mjs)。弹层只核对与 Button 的组合，保留 P6 的逐组件适配。

- Vue 配置专项 49/49，`npm run mio:test` 1300/1300，`npm run mio:check` 通过。TypeScript 7.0.2 严格检查通过。临时副本执行 `npm run mio:build` 和 `npm run motion:build` 通过，UI 完整包 57 个组件、558 个文件，Motion 独立包 94 个文件。独立安装后复核包根、按需引入和类型。
- Motion 专项在 Android 12 真机和 iOS 26.5 模拟器通过，鸿蒙模拟接口 11/11。验证偏好传递、撤销和不适用路径。未量测物理刷新率、拖动手感和震感。
- HBuilderV 5.38.2026112503-alpha 独立工程五端编译通过。应用禁用普通按钮，局部放行开关。四个运行环境均验证单按钮弹窗确认、抽屉关闭、同步确认加锁不提交，以及头像与 `+2` 从深底白字一起恢复默认配色。

| 平台 | 补充验证与边界 |
| --- | --- |
| Web，Chrome 159 | 按压时把手宽度从 37px 变为约 40.3px，同步加锁后回到 37px。异步等待时同一轮加锁再解除，旧请求未提交，重试仅提交一次 |
| 微信小程序，开发者工具基础库 3.18.2 | 旧请求失效，重试提交一次。修复 [Sheet 间接引入 RefreshScroll 时入口文件缺失](../skills/cross-platform-pitfalls/references/weixin.md)后复核 JS、WXSS 和实际点击。待真机 |
| Android 12 真机，标准调试基座 | 同步加锁后把手复位，解除后异步确认提交一次。另测无正文弹窗关闭与重开。未测发行包 |
| iOS 26.5 模拟器 | XCTest 点击验证等待中加锁再解除后旧确认失效，普通开关仍可切换，抽屉关闭按钮和蒙层均可退出。待真机 |
| 鸿蒙 | Vapor 字节码编译通过。无在线 HDC 设备或可用模拟器，未运行 |

## 配置读取优化

2026-12-22，公开入口、类型、覆盖顺序和默认值保持不变。新增[组件用法](../components/mio-config-provider/README.md)与[共享配置演示](../pages/component/config-provider.uvue)。开发工程用 `createLabTheme` 标识主题实验，正式插件仍叫 `createMio`。

- [节点检查](../shared/mio/config/nodes.ts)只在读取路径上检查配置对象。遇到 `null`、数组或非对象时跳过该分支。同一作用域的同一路径在开发环境最多提示一次。仅 `undefined` 表示撤销字段，非法尺寸仍按原约定回到中档。
- [字段读取器](../shared/mio/config/use-config.ts)按作用域、组件和字段共享惰性计算。父级只在局部缺省时参与查找，兄弟分支能复用同一父级的结果。缓存按作用域弱引用管理，普通对象和浅层响应式对象保留直接读取。没有增加轮询或深度监听。
- [应用入口](../shared/mio/config/create-mio.ts)与局部 Provider 各自管理共享计算的生命周期。修复了本轮初版在 [Vue 3.4 下首次读取的组件卸载后，其他实例停止更新](../skills/cross-platform-pitfalls/references/shared.md#多个组件共享-computed-时首个读取者卸载后值停在旧状态)的问题。旧运行时缺少 `app.onUnmount` 时，最后一个使用者离开即释放订阅。
- [组合解析](../shared/mio/config/resolve.ts)每层只读一次，按优先级补齐 `theme`、`avatarGroup.avatarProps` 尚未命中的子项。每次返回独立结果，避免调用方修改影响其他实例。普通 `get` 省去来源记录，[头像外观](../shared/mio/avatar-appearance.ts)等需要比较优先级的内部查询仍保留每一项的来源。

| 同一输入的观测项 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 同层 100 个静态 search 图标，首次读取对齐字段 | 100 次 | 1 次 |
| 只改 Switch，逐次替换配置 20 次，对齐字段读取 | 2000 次 | 20 次 |
| 同上，图标样式计算和 Vue 宿主样式提交 | 各 2000 次 | 各 0 次 |
| 三层配置，仅最外层指定一个颜色或一项组内外观，读取一次组合字段 | 12 次作用域读取 | 3 次作用域读取 |

计数基于 Node 22.18 与 Vue 3.5 的真实组件模板、内存渲染宿主。逐次更新之间等待 `nextTick`。对照组原地修改 Switch 时，优化前后图标样式计算均为 0 次。实际切换对齐开关 20 次时，100 个图标均按预期更新。计数用于说明工作量，未测量设备温度或耗电。

在 Node 中分别用 Vue 3.4.21 和 3.5.45 对照优化前的解析器。每个版本按五个平台的优先级比较 6 万次字段值及来源，再对三层配置混合执行原地修改、删除和整组替换。两个读取者合计 12 万次动态取值均与原实现一致。保留外部配置引用并连续创建、卸载应用 100 次，主动回收后两个版本均未观察到残留的作用域或读取器。

回归用例见[配置与缓存](../scripts/mio-tests/config-provider.mjs)、[应用生命周期](../scripts/mio-tests/config-install.mjs)、[字段与来源](../scripts/mio-tests/config-resolve.mjs)。编译与实测范围见[五端记录](./mio-component-polish.md#配置入口)。

## 逐组件进度

按[15 批打磨顺序](./mio-component-polish.md#逐组件验收表)保留原有 60 个组件的编号。第 1 批的 ConfigProvider 是配置入口，在[入口记录](./mio-component-polish.md#配置入口)单独复核。已有组件全部纳入[首发](./todo.md#mio-ui-首发范围)。ButtonMenu 和 ContextMenu 在[第九批](./mio-component-polish.md#第九批-菜单与预览)补测独立安装后的配置行为。

- 批次列对应本轮打磨，适配状态只反映配置进度。四个试点保留原验证记录，Button 与 Avatar 在第 5 批复测，AvatarGroup 在第 7 批，Switch 在第 13 批。
- TagGroup 复用 Tag 和 Space 的偏好，无独立配置。其余组件的候选字段见下表。确认后在末列追加验收依据或无需接入的原因。公共字段列记录可承接的偏好，专属字段列记录可复用的 Props。空栏表示本轮没有候选项。
- 中档在现有三档 Props 中通常叫 `default`，配置中叫 `medium`。不传时保留组件默认行为，尤其是数值尺寸和自适应布局。禁用、只读默认关闭，组内约束单列。未指定 `motion`、`frameRate` 时保留当前动效与刷新策略。
- 颜色默认值指现有表现。四个语义色由公共 `theme` 提供，背景、灰阶等沿用现有 Token。组件自己的颜色字段按其原有规则解释。
- 从表内候选中选择实际生效的字段。能力增强或动效迁移改变候选范围时，先更新本行并记录依据。实例数据、事件、回调、插槽、根节点样式、播放实例、驱动节点以及原生或玻璃选项统一排除，末列另列易混项。

| 组件 | 批次 | 窗口 | 公共字段 | 专属字段 | 现有默认值与映射 | 适配状态 | 排除项与下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `icon` | 1 | Codex-Icon · 2026-12-21 | `motion` `frameRate` | `opticalAlignment` | 默认光学对齐。essential 停止连续旋转，起播读取刷新率 | 待验证 | [已验证逐层撤销和 Chrome 播放偏好](./mio-component-polish.md#icon-初评)，待真机与组合回归。排除 name、字库、颜色、具体字号及 rotate、flip、spin |
| `divider` | 1 | Codex-Divider · 2026-12-22 | — | `type` `hairline` | 默认 solid、细线，文字居中 | 待验证 | [覆盖与撤销](./mio-component-polish.md#divider-分割线)已验证，待真机回归。排除方向、位置、边距、文案、插槽与溢出策略。滚动偏好由 Text 读取 |
| `space` | 1 | Codex-Space · 2026-12-22 | — | `gap` | 默认 sm，横向起始对齐 | 待验证 | [单值与双轴间距整体继承](./mio-component-polish.md#space-间距布局)，已测显式 0、嵌套覆盖和撤销，待真机。排除方向、换行、对齐与 inline |
| `badge` | 2 | Codex-Badge · 2026-12-24 | `motion` `frameRate` | `max` `showZero` `bordered` | 上限 99，隐藏零值，默认无描边 | 待验证 | [覆盖与撤销](./mio-component-polish.md#badge-徽标)保留显式 0 和 false，待真机。位置、偏移、颜色、内容和圆点由实例控制 |
| `tag` | 2 | Codex-Tag · 2026-12-24 | `size` `round` `motion` | `variant` `color` `opticalAlignment` | 中档，标准圆角，filled，默认空色，光学对齐开启 | [待验证](./mio-component-polish.md#tag-标签) | 排除内容、选择、关闭、显隐与锁定状态。空色、false、局部与应用平台配置逐层撤销通过。数值轨道不请求刷新率 |
| `tag-group` | 2 | Codex-TagGroup · 2026-12-24 | — | — | Tag 的默认外观和动效，Space 的默认间距，自动换行、起始对齐 | [复用已有配置](./mio-component-polish.md#taggroup-标签组) | 按选项、组、局部、应用逐级覆盖与撤销。无独立配置键，选择、数量限制、锁定和对齐由实例决定 |
| `text` | 2 | Codex-Text · 2026-12-22 | `motion` `frameRate` | — | 独立字号 2xs 至 3xl，默认 base，换行显示 | 待验证 | [收展与循环动效](./mio-component-polish.md#text-分阶段打磨)读取公共和组件偏好。`essential` 直接收展并停止跑马灯和扫光，起播读取刷新率。文案、字号、溢出策略、效果和播放状态由实例管理 |
| `loading` | 3 | Codex-Loading | — | `color` | 数值尺寸默认 16px，跟随强调文本色 | 已完成 | [实例颜色和主色优先](./mio-ui.md#加载指示器)，空串跳过继承。暂停、尺寸和主色开关由实例控制。雪花与弧线共用色值 |
| `empty` | 3 | Codex-Empty | `size` | — | medium。small 用于紧凑布局，large 沿用 medium | 已完成 | [配置和回归](./mio-component-polish.md#empty-空状态)。旧值 default 仅限实例。图形、文案与操作由实例提供 |
| `load-more` | 3 | Codex-LoadMore | — | — | 默认 idle，指示器复用 Loading 配置 | 已完成 | [状态、文案和操作](./mio-ui.md#加载更多)由实例提供，无独立配置 |
| `refresh-scroll` | 3 | Codex-RefreshScroll · 2026-12-24 | `motion` `haptic` | `showScrollbar` | 默认显示滚动条，箭头跟手，首次达到刷新阈值时轻震 | [待验证](./mio-component-polish.md#refreshscroll-刷新与滚动) | [refreshScroll](./mio-ui.md#下拉刷新与分页) 的应用、局部、显式 false 和逐层撤销通过。排除请求、滚动位置与阈值，待真机触感验证 |
| `count-to` | 4 | Codex-CountTo · 2026-12-23 | `motion` `frameRate` | `direction` `tabularDigits` `separator` `decimalSeparator` `trimTrailingZeros` | 默认 count 模式、方向自动、非等宽、不分组、小数点为 `.`、保留小数末尾零 | 待验证 | [平台覆盖、撤销与组合联测](./mio-component-polish.md#数值与互动)，待真机。排除起止值、模式、精度、补零、前后缀、时长与根样式 |
| `count-down` | 4 | Codex-CountDown · 2026-12-24 | `motion` | `tabularDigits` | 默认向下滚动，非等宽数字，显示 HH:mm:ss | [待验证](./mio-component-polish.md#countdown-倒计时) | [默认数字](./mio-count-down.md#默认数字的配置)已测应用、平台、局部、显式 false 和逐层撤销，待真机。时长、截止时间、格式、自动启动和 animated 由实例决定 |
| `progress` | 4 | Codex-Progress · 2026-12-25 | `size` `motion` | `color` `trackColor` `thick` `pressable` `showValue` `pulse` | 中档细条，主色，允许按压，显示文字读数，默认关闭脉冲 | [待验证](./mio-component-polish.md#progress-进度条) | [范围、进度、阶段、格式化、读数插槽和自定义高度](./mio-ui.md#进度条)由实例提供 |
| `progress-circle` | 4 | Codex-ProgressCircle · 2026-12-26 | `motion` | `variant` `color` `trackColor` `showValue` | 默认 ring、primary。独立显示读数，图片遮罩保留白色，环心插槽优先保留圆环 | [待验证](./mio-component-polish.md#progresscircle-环形进度条) | [`progressCircle` 继承与撤销](../scripts/mio-tests/progress-circle-config.mjs)已覆盖。[范围、进度、阶段、状态、遮罩、格式化和自适应尺寸](./mio-ui.md#环形进度条)由实例提供 |
| `button` | 5 | Codex-P5a | `size` `round` `disabled` | `opticalAlignment` `color` | medium，标准圆角，光学对齐开启，颜色随 type（默认 primary） | 已完成 | [验证记录](#p5a-验证记录)。排除 motion、type、loading、countdown、表单与开放能力，保留冷却锁定 |
| `motion-transition` | 5 | Codex-MotionTransition · 2026-12-26 | `motion` `frameRate` | — | 默认 modal，进退场均开启，起播时读取刷新率 | [待验证](./mio-component-polish.md#motiontransition-显隐过渡) | [应用、局部、平台与实例逐层撤销](../scripts/mio-tests/motion-transition.mjs)通过。显示状态、预设、全屏、进退场开关及驱动由实例控制 |
| `mask` | 5 | Codex-Mask · 2026-12-26 | `motion` | — | 默认覆盖 tabBar，200ms 匀速渐变 | [待验证](./mio-component-polish.md#mask-遮罩) | [MaskConfig](../components/mio-mask/types.ts) 只继承动效强度。显隐、透明、零进度拦截、局部布局、覆盖范围、时长、曲线和跟手进度由宿主控制。数值轨道不读帧率。已测逐层撤销、在播切换与外部接管，待真机 |
| `modal` | 5 | Codex-Modal · 2026-12-26 | `motion` | `buttonLayout` `confirmVariant` `reverseButtons` | 默认自动排布，确认按钮 primary，横排在右、竖排在上 | [待验证](./mio-component-polish.md#modal-对话框) | [ModalConfig](../components/mio-modal/types.ts) 由模板和静态调用共用。局部配置包裹 ModalHost，文案、显隐、加载、回调与关闭策略留给实例 |
| `avatar` | 5 | Codex-P5bc | `size` `motion` | `shape` `radius` `color` `background` `borderColor` `borderWidth` | 公共三档 48/64/80px，默认 64px 圆形，半径自算，secondary 配色，描边 0px | 已完成 | [验证记录](#p5b-与-p5c-验证记录)。专属尺寸还支持 xl 和像素值。排除 src、text、icon、maxLength |
| `ripple` | 6 | Codex-Ripple · 2026-12-26 | — | — | 跟随触区轮廓和底色，Android 波纹默认透明度 0.2 | [复用已有配置](./mio-component-polish.md#ripple-按压反馈) | 宿主负责形状、底色和交互状态。触点、节点及单次波纹参数不入配置 |
| `list` | 6 | Codex-List · 2026-12-27 | — | `variant` `overflowVisible` | 默认圆角卡片，允许内容溢出 | [待验证](./mio-component-polish.md#list-与-listitem) | ListConfig 继承卡片、平铺或透明外观。数据、虚拟滚动、标识和回调归实例 |
| `list-item` | 6 | Codex-List · 2026-12-27 | `motion` | `hover` `divider` `dividerInset` | 默认有按压反馈和分隔线，缩进随前缀自算 | [待验证](./mio-component-polish.md#list-与-listitem) | ListItemConfig [逐层撤销测试](../scripts/mio-tests/list.mjs)保留 false 和 0。菜单显式指定反馈和分隔线。标题、布局、禁用和操作归实例 |
| `menu` | 6 | Codex-Menu · 2026-12-27 | `motion` | — | 默认播放异步揭示，必要动效下直接显示 | [待验证](./mio-component-polish.md#menu-异步加载) | [MenuConfig](../components/mio-menu/types.ts) 已测应用、局部覆盖、实例撤销和子菜单继承。`reveal` 可覆盖时长和弹簧参数，轻震待核对 |
| `popover` | 6 | Codex-Popover · 2026-12-27 | `motion` | `contentWidth` `elastic` `duration` | 宽度自适应，入场 250ms，默认开启回弹。时长 0 仅跳过面板入场 | [待验证](./mio-component-polish.md#popover-弹出层) | [PopoverConfig](../components/mio-popover/types.ts) 已测逐层覆盖与撤销、兄弟隔离、子菜单继承、打开时改宽和切换动效。锚点布局、控制器、预览、玻璃和根样式由实例控制 |
| `avatar-group` | 7 | Codex-P5bc | `size` `motion` | `gap` `stackOrder` `avatarProps` | 默认 64px，堆叠时重叠直径的 1/4，右侧在上，组内默认描边 2px | 已完成 | [P5c 验证](#p5b-与-p5c-验证记录)及[第七批复测](./mio-avatar-group.md#第七批打磨回归)。支持 xl、像素值和自适应。系统减少动态效果与 `essential` 任一生效即停动效。排除 items、max、展开、聚焦与弹层控制 |
| `swiper` | 7 | Codex-Swiper · 2026-12-27 | `motion` `frameRate` `haptic` `bounce` `indicatorDraggable` | — | 默认横向平移 260ms，首尾回弹、指示器拖动和跨页轻震默认开启 | [待验证](./mio-component-polish.md#swiper-轮播) | [SwiperConfig](./mio-swiper.md#属性与配置) 将刷新率偏好传给 Motion 场景。轻震只用于拖动内置指示器换页。Layer 共用所属轮播的策略。页间距、指示器样式与位置、页号、播放、单次时长和图层参数留给实例 |
| `tabs` | 7 | Codex-Tabs · 2026-12-27 | `motion` `disabled` | `variant` `activeColor` `edgeFade` | 默认 full、可点选、line、primary，边缘渐隐开启 | [待验证](./mio-component-polish.md#导航与翻页) · 2026-12-27 | [TabsConfig](../components/mio-tabs/types.ts) 和[覆盖与撤销测试](../scripts/mio-tests/tabs.mjs)已补齐。整组禁用保留横滑，实例可显式关闭禁用或渐隐。选项、选中值、联动进度、玻璃、居中和指示条尺寸留给实例 |
| `image-cropper` | 7 | Codex-ImageCropper · 2026-12-27 | `motion` `frameRate` | — | 默认开启入场动画，必要动效保留手势，显隐和固定选区原生联动读取刷新率 | [待验证](./mio-component-polish.md#imagecropper-图片裁剪) | [ImageCropperConfig](./mio-ui.md#图片裁剪) 已测应用、平台、局部、实例覆盖与撤销。图片、比例、入场开关、输出尺寸和质量归实例 |
| `sheet` | 8 | Codex-Sheet · 2026-12-29 | `motion` | `inset` `radius` | 默认 drawer，卡片模式边距 8px，圆角自算 | [待验证](./mio-component-polish.md#弹层与提示) | [SheetConfig](../components/mio-sheet/types.ts) 支持边距为 0。贴底卡片保留同心底角，居中四角等大。模式、档位、尺寸、玻璃、手势和关闭策略归实例 |
| `floating-panel` | 8 | Codex-Sheet · 2026-12-29 | `motion` | — | 默认露出头部，遮罩关闭 | [待验证](./mio-component-polish.md#弹层与提示) | [FloatingPanelConfig](../components/mio-floating-panel/types.ts) 只继承动效。必要动效保留跟手与选档，取消越界拉伸和回弹。露出量、档位、遮罩和手势归实例 |
| `sheet-stack` | 8 | Codex-Sheet · 2026-12-29 | — | `edgeOffset` | 默认层间偏移 10px | [待验证](./mio-component-polish.md#弹层与提示) | [SheetStackConfig](../components/mio-sheet-stack/types.ts) 支持间距为 0。[三层展开时切换和撤销](../scripts/mio-tests/sheet.mjs)保持层序、遮罩和返回处理。各层自行解析动效 |
| `tooltip` | 8 | Codex-Tooltip · 2026-12-29 | `disabled` `motion` `frameRate` | `placement` `offset` `arrow` `color` `maxWidth` | 默认上方，间距 8px，显示箭头，主题反差色，最大宽度 240px | [待验证](./mio-component-polish.md#tooltip-文字提示) | [TooltipConfig](./mio-tooltip.md#应用与局部配置) 已测[覆盖与撤销](../scripts/mio-tests/config-tooltip.mjs)、兄弟隔离、显式 false、0 和空颜色。触发与计时、显隐、锚点、内容、定位方式、滚动、移动量、动画开关、玻璃和根样式归实例 |
| `transition` | 8 | — | — | — | 保留原版默认行为 | [仅兼容](./mio-component-polish.md#第八批-弹层与提示) | 正式调用方已迁完，动效和刷新率由 `motionTransition` 读取 |
| `popover-trigger` | 9 | Codex-Popover · 2026-12-29 | `disabled` `motion` `haptic` `holdDuration` | — | 自绘默认长按 500ms，按下时确定时长，原卡放大到 1.07 倍，宿主接受时轻震 | [待验证](./mio-component-polish.md#popovertrigger-长按触发器) | [PopoverTriggerConfig](../components/mio-popover-trigger/types.ts) 已登记。[回归](../scripts/mio-tests/config-popover-trigger.mjs)覆盖继承与撤销、显式 false、系统减少动效和 iOS 绑定。禁用只限制长按。控制器、条目和根样式由实例提供 |
| `button-menu` | 9 | Codex-ButtonMenu · 2026-12-29 | `size` `round` `disabled` | `color` | 复用 Button，空菜单或按钮加载时不可用 | [待验证](./mio-component-polish.md#buttonmenu-按钮菜单) | 两条路径共用 `button` 配置，已测[应用、平台、两层 Provider、显式 false 与撤销](../scripts/mio-tests/native-button-menu.mjs)。自绘时由 Button 读取光学对齐，Popover 和 Menu 各自读取动效。选项、加载、原生和玻璃开关由实例提供 |
| `context-menu` | 9 | Codex-ContextMenu · 2026-12-29 | — | `contentWidth` | 自绘菜单默认宽 250px，0 自适应 | [待验证](./mio-component-polish.md#contextmenu-长按菜单) | [ContextMenuConfig](../components/mio-context-menu/types.ts) 只继承 `contextMenu.contentWidth`，与 `popover.contentWidth` 分开。[回归](../scripts/mio-tests/submenus.mjs)覆盖应用、平台、局部和实例改宽、逐层撤销与兄弟隔离。控制器、选项、原生开关、玻璃、根样式和回调归实例 |
| `card` | 10 | Codex-Card · 2026-12-30 | `motion` | `hover` `overflowVisible` `divider` `radius` `bodyPadding` | 默认允许溢出，按压反馈关闭，分隔线 0.5px，圆角 20px，正文内距 12px | [待验证](./mio-component-polish.md#输入与操作) | [CardConfig](../components/mio-card/types.ts) 保留显式 0 与 false。内容、布局、禁用、选中、玻璃与根样式归实例 |
| `swipe-action` | 10 | Codex-SwipeAction · 2026-12-30 | `disabled` `motion` `haptic` | `divider` | 默认可侧滑，显示行底线，首次全滑越线轻震。省略策略只展开 | [待验证](./mio-component-polish.md#列表与行内操作) | [SwipeActionConfig](../components/mio-swipe-action/types.ts) 以 `swipeAction` 登记。[用例](../scripts/mio-tests/swipe-action.mjs)覆盖应用、平台、局部、显式 false、展开中撤销和兄弟隔离。操作、确认与全滑策略、加载状态由实例决定 |
| `segmented` | 10 | Codex-Segmented · 2026-12-30 | `size` `round` `disabled` `motion` `haptic` | `hover` `elastic` | 中档、标准圆角、可交互、完整动效，按压高亮、轨道拉伸和拖动轻震开启 | [待验证](./mio-component-polish.md#导航与翻页) · 2026-12-30 | [SegmentedConfig](../components/mio-segmented/types.ts) 和[覆盖与撤销测试](../scripts/mio-tests/segmented.mjs)保留显式 `false` 和旧尺寸 `default`。实例 `shape` 优先于 `round`。原生与自绘共用禁用态。选项、绑定值、方向、布局、原生与玻璃开关由实例决定 |
| `illustration` | 10 | Codex-Illustration · 2026-12-31 | `size`、`motion` | — | [中号画框](./mio-illustration.md#尺寸与布局)，完整播放，必要动效保留最终画面 | [待验证](./mio-component-polish.md#illustration-插画播放) | [IllustrationConfig](../components/mio-illustration/types.ts) 支持应用、平台、局部与实例覆盖。[回归](../scripts/mio-tests/illustration-player.mjs)验证尺寸切换、撤销、兄弟隔离与系统减少动态效果。文件、播放策略和根样式由实例提供 |
| `steps` | 10 | Codex-Steps · 2027-01-01 | `size`、`motion`、`disabled` | `variant` | 中号、完整动效、序号 | [待验证](./mio-component-polish.md#导航与翻页)（真机） | [StepsConfig](../components/mio-steps/types.ts) 已验证[覆盖与撤销](../scripts/mio-tests/steps.mjs)，排除数据、点选授权与当前步骤 |
| `reaction` | 11 | — | `size` `disabled` `readonly` `motion` `haptic` | `color` `burst` | 中档，点赞默认 danger，收藏默认 gold，粒子、动画和轻震开启 | 待认领 | 排除类型、选中值及业务内容 |
| `tree` | 11 | — | `readonly` `motion` | `searchSize` `searchHeight` | 搜索框中档，高度自适应，显式胶囊形 | 待认领 | 排除 data、筛选和加载状态。搜索框尺寸不作用于树行 |
| `collapse` | 11 | Codex-Collapse · 2026-12-27 | `motion` | `duration` `stiffness` `damping` `velocity` | 默认 360ms，刚度 360、阻尼 38、初始速度 0，时长为 0 时直接落位 | [弹簧配置验证](./mio-component-polish.md#collapse-折叠容器) | [CollapseConfig](../components/mio-collapse/types.ts) 排除展开状态、高度、刷新键和插槽生命周期 |
| `resize-transition` | 11 | — | `motion` | — | 默认按内容高度过渡，不逐帧同步 | 待认领 | 排除测量高度、刷新键和联动控制 |
| `wheel-picker` | 12 | — | `size` `round` `haptic` | `selectedColor` | 默认 5 行，省略尺寸时 44px，显式中档 42px。indicatorCapsule 与 haptics 均开启，选中色随主题 | 待认领 | 显式 itemSize 优先。排除选项和选中值，只有普通滚轮映射胶囊 |
| `wheel-picker-view` | 12 | — | `haptic` | — | 默认 5 行，每行 44px，haptics 开启 | 待认领 | 排除数据、级联回调和行高。选中条交给子滚轮 |
| `time-picker` | 12 | — | `size` | — | 中档，默认精确到秒 | 待认领 | 排除精度、时间范围、格式。轻震由滚轮处理 |
| `calendar` | 12 | — | `size` `motion` | `shape` `color` | 中档，选中日默认为圆形、primary，另支持圆角矩形 | 待认领 | 排除日期、禁用规则、标记、周起始日和格式。独立 shape |
| `datetime-picker` | 12 | — | `size` `motion` | `shape` `color` | 中档，日历选中日默认为圆形、primary，时间精确到秒 | 待认领 | 排除日期、禁用规则和各类格式。分别核对日历与时间子项 |
| `switch` | 13 | Codex-P5bc | `size` `round` `disabled` `readonly` `motion` `frameRate` `haptic` | `elastic` `maxStretch` `checkedColor` `uncheckedColor` `thumbColor` | medium，胶囊把手，弹性和轻震开启，拉长 12px，轨道 primary / 非激活色，浅色把手 | 已完成 | [验证记录](#p5b-与-p5c-验证记录)。排除业务值、loading、beforeChange。自绘 thumbShape 优先，0 仅关闭拉长 |
| `slider` | 13 | — | `size` `round` `disabled` `readonly` `motion` `frameRate` `haptic` | `color` `trackColor` `thumbColor` | 中档，胶囊把手，轻震开启。默认 primary、自动轨道色、白色把手 | 待认领 | 显式 thumbShape 优先。排除值、刻度、范围和步长，保留现有手势 |
| `rate` | 13 | — | `size` `disabled` `readonly` `motion` `haptic` | `color` `burst` | 中档，默认 gold，粒子、动画和轻震开启 | 待认领 | 排除评分、数量、步长、滑动策略和触发阈值 |
| `checkbox` | 14 | — | `size` `disabled` `motion` | — | 子项尺寸优先，其次组设置，默认中档。组禁用时子项禁用 | 待认领 | 排除勾选值、标签。只读由组控制 |
| `checkbox-group` | 14 | — | `size` `disabled` `readonly` | `direction` | 中档，纵向排列 | 待认领 | 排除选中集合，核对子项覆盖与组锁定 |
| `radio` | 14 | — | `size` `disabled` `motion` | — | 子项尺寸优先，其次组设置，默认中档。组禁用或值无效时禁用 | 待认领 | 排除选中值、标签。只读由组控制 |
| `radio-group` | 14 | — | `size` `disabled` `readonly` | `direction` | 中档，纵向排列 | 待认领 | 排除绑定值，核对子项覆盖与组锁定 |
| `input` | 15 | — | `size` `round` `disabled` `readonly` `motion` | — | 中档，标准圆角，round 映射 shape，高度自适应 | 待认领 | 排除输入值、password、placeholder、maxlength。保留密码强度反馈 |
| `code-input` | 15 | — | — | `variant` | 默认 box，另支持下划线 | 待认领 | 排除输入值、length、masked，格子按位数布局 |
| `stepper` | 15 | — | `size` `round` `disabled` `readonly` `motion` `haptic` | `variant` `color` | 中档，默认 split、primary，动画开启。仅连体样式映射 shape | 待认领 | 排除值、上下限、步长、单位与编辑策略 |
