# Mio UI 全局配置与 ConfigProvider 开发计划

2026-12-19 建立 · [总待办](./todo.md#开发顺序与工期) · [逐组件进度](#逐组件进度) · [五端验收](./mio-component-polish.md#逐组件验收表) · [动效分工](./mio-component-motion.md#configprovider-如何接入)

目标是让 `createMio(options)` 和 `<mio-config-provider>` 共享类型与配置解析。开发者可以单独使用任一入口，也可以嵌套使用。未配置时保留组件原有外观、交互和事件顺序。以下接口是开发约定，实际可用范围以进度和发布文档为准。

## 多窗口进度

新窗口先读本表与[配置契约](#配置契约)，按任务编号认领。先做 P1。P1 完成后，P2 和 P3a 可并行。P4 联调通过后可分三个窗口试点。P5 汇总通过后，按原七批打磨计划逐个适配。

| 编号 | 任务及交付 | 前置 | 状态 | 窗口 | 验收证据或下一步 |
| --- | --- | --- | --- | --- | --- |
| P0 | 设计、优先级示例、任务与验收表 | 无 | 已完成 | 规划 | 本文，仅完成规划 |
| P1 | 基础类型、公共配置、平台泛型 | P0 | 已完成 | Codex-P1 · 2026-12-20 | [类型用例](../scripts/mio-tests/config-types.mts)与两版检查通过。[验证记录](#p1-验证记录)含 AvatarGroup 回归失败。P2、P3a 可接续 |
| P2 | 组件配置契约、能力清单、试点类型 | P1 | 已完成 | Codex-P2 · 2026-12-20 | 补充 round 和 theme，登记[四个试点类型](#p2-组件类型)，完成[59 项盘点](#逐组件进度)。[验证记录](#p2-验证记录)含严格类型检查、1249 项回归和两版五端编译。P3b 仍需 P3a |
| P3a | 平台识别、作用域和按字段解析、单元测试 | P1 | 已完成 | Codex-P3 · 2026-12-20 | [纯解析测试](../scripts/mio-tests/config-resolve.mjs) 12/12，全量 1261/1261，严格类型与两版检查通过 |
| P3b | 注入契约、响应式读取、组件类型推导 | P2、P3a | 已完成 | Codex-P3 · 2026-12-20 | [验证记录](#p3-验证记录)含 Vue 注入、类型推导、两版五端编译和 Web 运行。P4a、P4b 可接续 |
| P4a | createMio、公共导出、统一打包 | P3b | 待认领 | — | 独立工程验证应用注入与按需引用 |
| P4b | mio-config-provider、独立示例、入口联调 | P3b | 待认领 | — | 可与 P4a 并行，完成前联测两个入口 |
| P5a | Button 试点 | P4a、P4b | 待认领 | — | 尺寸、round、显式 false |
| P5b | Switch 试点 | P4a、P4b | 待认领 | — | 动效、轻震、maxStretch 为 0、异步确认 |
| P5c | Avatar 与 AvatarGroup 试点 | P4a、P4b | 待认领 | — | 组内优先级、尺寸映射、插槽和数据模式 |
| P5d | 汇总试点，固定接入规范与示例 | P5a～P5c | 待认领 | — | 更新组件规范与接入文档，记录五端结果 |
| P6 | 七批存量组件适配及发布回归 | P5d | 待认领 | — | 按下表逐项收口，复用试点结果 |

### 认领与交接

2026-12-20 起按[统一发布包](./mio-ui.md#在新项目里使用)接入和验收。P1～P3 的两版记录保留当时的验证范围。

- 认领前刷新文件，确认任务未被占用。填写窗口简称和日期，将状态从「待认领」改为「进行中」。未满足前置时可以盘点现状，先别依赖尚未落地的接口。
- 状态还可用「待验证」「受阻」「已完成」。离开窗口前写清已改范围、测试命令与结果、未测平台、阻塞原因或下一步。较长记录链接到专项文档或测试文件。仅编译通过的任务保留「待验证」。
- 各窗口只改自己认领的行和文件，保留其他窗口未提交的工作。P1 维护基础类型，P2 维护组件类型索引，P3 维护解析与上下文。P4a 汇总公共导出、构建和发布清单，P4b 维护组件、示例与路由。P5 起指定一个集成窗口统一登记新增导出、类型索引、测试入口及发布清单。组件窗口在自己的行写明待登记项。
- 改动公共契约时先在本文记录决定和受影响任务。组件进度在本文维护，平台实测证据写回[五端验收表](./mio-component-polish.md#逐组件验收表)，总待办只跟踪里程碑。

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
- P2 只登记 Button、Switch、Avatar 和 AvatarGroup。按[头像组动效分工](./mio-component-motion.md#configprovider-如何接入)，两种头像配置复用公共三档，xl 和数值留给直接传入的 size。组内 `avatarProps` 仅含 shape、radius、borderWidth 和 borderColor。P5 接入时再迁移中档和检查组内优先级。

### P1 验证记录

- TypeScript 7.0.2 严格检查通过。P1 用例覆盖公共字段、七个平台键、两种组件组合与 11 个预期报错。P2 换用实际组件索引，当前命令见 [P2 验证记录](#p2-验证记录)。
- `npm run mio:check` 通过，Lite、标准版各 56 个组件。`npm run mio:test` 两次均通过 1212/1232，20 个失败均为 AvatarGroup 测试中无法解析 @dcloudio/uni-app 或缺少 uni.getWindowInfo。未修改该窗口文件。
- P1 只交付类型。未做 Web、微信、Android、iOS、鸿蒙编译或实测。P2 验证 Vapor，P3a 验证运行时兜底。

### P2 组件类型

[ButtonConfig](../components/mio-button/types.ts)、[SwitchConfig](../components/mio-switch/types.ts)、[AvatarConfig](../components/mio-avatar/types.ts) 和 [AvatarGroupConfig](../components/mio-avatar-group/types.ts) 在各自的 `types.ts` 中定义。用两次 `Pick` 选取[公共字段](../shared/mio/config/types/global.ts)和已有 Props 中可继承的专属字段。字段明细见[逐组件进度](#逐组件进度)。

```ts
export interface ButtonConfig extends
  Pick<MioGlobalConfig, 'size' | 'round' | 'disabled' | 'motion'>,
  Pick<ButtonProps, 'opticalAlignment' | 'color'> {}
```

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

`platform.ts` 识别当前目标，纯解析函数可传入测试平台。`context.ts` 保存响应式配置及父作用域。`resolve.ts` 每个字段独立查找，保留来源层级。`use-config.ts` 提供 `useMioConfig()` 和 `useMioComponentConfig('button')` 等读取能力。布局、动效和手势模块只消费解析结果。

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
| 微信，无 Provider | Button 为 large、round 为 false，公共 motion 为 essential |
| 微信，最近 Provider 只传 size 为 small | Button 为 small，round 仍为 false |
| 同一 Provider 增加 button.size 为 medium | Button 为 medium |
| 同层再配置 button.platform.mp.size 为 large、button.platform.mp-weixin.size 为 small | 微信取 small，组件显式 size 仍能覆盖 |
| 动态撤销某字段并设为 undefined | 恢复下一级来源，兄弟子树和其他页面不受影响 |
| 无插件、无 Provider，或只装其中一个 | 可独立工作，缺省值与迁移前一致 |

补测 App 三端与 app 类别覆盖、同层组件通用值和公共平台值冲突、跨层同名字段、嵌套局部更新及卸载。不要先把各作用域合成一个对象再决定优先级。

#### P3 读取约定

2026-12-20，P4 两个入口共用 [MIO_CONFIG_KEY 和 createMioConfigScope](../shared/mio/config/context.ts)。应用层省略父级，局部层在 setup 中用 `useMioConfigScope()` 取得父级。通过 `getConfig` 读取响应式来源，保留整体替换和撤销能力。普通对象原地修改不会触发 Vue 更新。

P5、P6 在 setup 中取得[读取器](../shared/mio/config/use-config.ts)，在 computed 或 watch 的取值函数里调用 `get`。字段名和返回值由 P2 索引推导，不另建组件 Props 清单。显式 Props、显式组设置和内置默认值由组件接入时处理。可继承布尔值要保留省略态，测试节点使用 `default: undefined`。

```ts
const button = useMioComponentConfig('button')
const global = useMioConfig()
const size = computed(() => normalizeMioSize(props.size) ?? button.get('size') ?? MIO_DEFAULT_SIZE)
const primary = computed(() => global.get('theme')?.primary)
```

[纯解析器](../shared/mio/config/resolve.ts)的 `resolveMioConfigField(scope, 'button', 'size', 'mp-weixin')` 返回 `{ value, source }`，省略平台时使用[编译目标](../shared/mio/config/platform.ts)。来源记录距离当前作用域的层数、组件键和平台键。四个语义色和 `avatarGroup.avatarProps` 中的四项外观各自继承并记录来源。读取器只取值，未命中返回 `undefined`。

#### P3 验证记录

- `node --test scripts/mio-tests/config-resolve.mjs scripts/mio-tests/config-context.mjs` 通过 16/16。[纯解析](../scripts/mio-tests/config-resolve.mjs)覆盖五端与未知目标、同层和跨层优先级、尺寸容错、特殊值和独立来源。[Vue 3.5.45 注入](../scripts/mio-tests/config-context.mjs)覆盖无注入、单独和叠加注入、嵌套更新、删除、整层撤销、卸载重挂、兄弟与应用隔离，以及测试节点的显式 Props 和组优先级。
- `tsc -p scripts/mio-tests/tsconfig.config-types.json`（TypeScript 7.0.2）通过。[读取用例](../scripts/mio-tests/config-reader.mts)含四个试点及 10 个预期报错。两版独立工程改用包内路径复测通过。`npm run mio:test` 从 1249/1249 增至 1265/1265，`npm run mio:check` 通过，两版各 56 个组件。
- 用仓库构建脚本在临时目录分别组装 Lite、标准版。HBuilderV 5.38.2026112503-alpha 本地编译器完成两版 Web VDOM、微信小程序、Android、iOS、鸿蒙 Vapor 字节码构建。共 10 组产物，逐一核对平台键、注入调用和可选布尔默认值。
- 两版 Web 在 Chrome 运行，测试节点直接注入应用与局部作用域。尺寸依次为 small、large、medium，撤销后恢复上层主题，显式 false 和零值保留。微信和三个 App 端只做编译与产物检查，运行待联调。P4 验证正式入口和跨页行为，P5 验证真实组件。未修改现有组件行为。

### P4 两个入口

- `create-mio.ts` 负责应用级配置。用 `app.use(createMio(options))` 验证各端应用注入、不同应用实例隔离及响应式更新。公共导出与包路径通过独立安装工程确认。
- `components/mio-config-provider/mio-config-provider.uvue` 读取父作用域，按相同契约提供当前作用域。验证插槽、多层嵌套、动态撤销、无额外布局影响。不得修改模块级全局状态。
- 在 `pages/component/config-provider.uvue` 提供独立示例，演示 TS 单独使用、Provider 单独使用、两者叠加、并列隔离和按平台覆盖。P4 可先用读取结果验证，P5 换用真实组件补验。同步登记示例、测试和两个版本的构建入口。

### P5 试点与 P6 逐项适配

- Button 验证 size、round，确认省略和显式 false 可区分。Switch 验证 maxStretch 为 0、elastic、haptic 和异步确认。Avatar 与 AvatarGroup 验证显式子项、显式组设置、配置与默认值的顺序。复用原有组上下文。
- `full` 保留完整表现，`essential` 保留状态表达、跟手与必要过渡。按组件成组处理增强效果，优先复用已有属性。记录直接效果开关和 motion 冲突时的行为。不得通过关闭交互改变热区、布局或事件。Switch 的 maxStretch 为 0 仍有撞边压缩，Slider 已移除 elastic 和 inertia，按现有实现分别验证。
- 试点通过后更新[组件开发规范](../skills/create-component.md)与[接入文档](./mio-ui.md)，再沿用[原七批顺序](./todo.md#开发顺序与工期)。每个组件记录支持字段、无配置对照、嵌套和平台覆盖、运行时更新及动效取舍。无需接入的写明原因。
- 对适配范围执行 `npm run mio:test` 和 `npm run mio:check`，核对 Mio UI 完整包的独立安装及导出。区分 Web、微信小程序、Android、iOS、鸿蒙的编译与实测证据。未覆盖项保留待验证，已验证的试点不重复迁移。

## 逐组件进度

按[五端验收表](./mio-component-polish.md#逐组件验收表)盘点 59 项，与[发布清单](../scripts/mio-components.json)核对后，56 项在包内，3 项仅记录源码能力。窗口和适配状态留给 P5、P6，接入时在末列追加验收依据或无需适配的原因。

- **前四项已声明配置类型**。其余为 P6 候选，尚未加入索引。公共字段列记录可承接的偏好，专属字段列记录可复用的 Props。空栏表示本轮没有候选项。
- 中档在现有三档 Props 中通常叫 `default`，配置中叫 `medium`。不传时保留组件默认行为，尤其是数值尺寸和自适应布局。禁用、只读默认关闭，组内约束单列。未指定 `motion`、`frameRate` 时保留当前动效与刷新策略。
- 颜色默认值指现有表现。四个语义色由公共 `theme` 提供，背景、灰阶等沿用现有 Token。组件自己的颜色字段按其原有规则解释。
- 只选表内字段。实例数据、事件、回调、插槽、根节点样式、播放实例、驱动节点以及原生或玻璃选项统一排除，末列另列易混项。

| 组件 | 批次 | 窗口 | 公共字段 | 专属字段 | 现有默认值与映射 | 适配状态 | 排除项与下一步 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `button` | P5a | — | `size` `round` `disabled` `motion` | `opticalAlignment` `color` | 中档，标准圆角，光学对齐开启，颜色随 type（默认 primary） | 待认领 | 排除 type、loading、countdown、表单与开放能力，保留冷却锁定 |
| `switch` | P5b | — | `size` `round` `disabled` `readonly` `motion` `frameRate` `haptic` | `elastic` `maxStretch` `checkedColor` `uncheckedColor` `thumbColor` | 中档，胶囊把手，弹性和轻震开启，拉长 12px，轨道 primary / 非激活色，浅色把手 | 待认领 | 排除业务值、loading、beforeChange。自绘 thumbShape 优先，0 仅关闭拉长 |
| `avatar` | P5c | — | `size` `motion` | `shape` `radius` `color` `background` `borderColor` `borderWidth` | 三档 48/64/80px，默认 64px 圆形，半径自算，secondary 配色，描边 0px | 待认领 | 排除 src、text、icon、maxLength。xl 为 96px，也支持数值 |
| `avatar-group` | P5c | — | `size` `motion` | `gap` `stackOrder` `avatarProps` | 默认 64px，堆叠时重叠直径的 1/4，右侧在上，组内默认描边 2px | 待认领 | 保留省略尺寸与间距时的自适应。排除 items、max、展开、聚焦与弹层控制 |
| `tag` | 1 | — | `size` `round` `motion` | `variant` `color` `opticalAlignment` | 中档，标准圆角，filled，默认空色，光学对齐开启 | 待认领 | 排除内容、checked、closable。动效只影响可选标签反馈 |
| `tag-group` | 1 | — | `size` `round` | `variant` `justify` | 中档，标准圆角，filled，起始对齐 | 待认领 | 排除 options、multiple、allowDeselect，核对子项透传 |
| `badge` | 1 | — | — | `max` | 默认上限 99，非圆点，危险色 | 待认领 | 排除 value、dot。圆点与计数自定尺寸 |
| `input` | 2 | — | `size` `round` `disabled` `readonly` `motion` | — | 中档，标准圆角，round 映射 shape，高度自适应 | 待认领 | 排除输入值、password、placeholder、maxlength。保留密码强度反馈 |
| `code-input` | 2 | — | — | `variant` | 默认 box，另支持下划线 | 待认领 | 排除输入值、length、masked，格子按位数布局 |
| `checkbox` | 3 | — | `size` `disabled` `motion` | — | 子项尺寸优先，其次组设置，默认中档。组禁用时子项禁用 | 待认领 | 排除勾选值、标签。只读由组控制 |
| `checkbox-group` | 3 | — | `size` `disabled` `readonly` | `direction` | 中档，纵向排列 | 待认领 | 排除选中集合，核对子项覆盖与组锁定 |
| `radio` | 3 | — | `size` `disabled` `motion` | — | 子项尺寸优先，其次组设置，默认中档。组禁用或值无效时禁用 | 待认领 | 排除选中值、标签。只读由组控制 |
| `radio-group` | 3 | — | `size` `disabled` `readonly` | `direction` | 中档，纵向排列 | 待认领 | 排除绑定值，核对子项覆盖与组锁定 |
| `card` | 4 | — | — | `hover` | 按压反馈默认关闭，卡片使用固定圆角 | 待认领 | 排除标题、选中状态和交互模式 |
| `list` | 4 | — | — | — | 仅承载列表内容和标题 | 待认领 | 无独立配置，行样式归 ListItem |
| `list-item` | 4 | — | `motion` | `hover` `divider` `dividerInset` | 默认有按压反馈和分隔线，缩进随前缀自算 | 待认领 | 排除标题、值、箭头与图标 |
| `tree` | 5 | — | `readonly` `motion` | `searchSize` `searchHeight` | 搜索框中档，高度自适应，显式胶囊形 | 待认领 | 排除 data、筛选和加载状态。搜索框尺寸不作用于树行 |
| `swipe-action` | 6 | — | `disabled` `motion` | `divider` | 默认有分隔线，操作色随操作类型 | 待认领 | 排除左右操作、加载状态和确认逻辑 |
| `text` | 6 | — | `motion` | — | 独立字号 2xs 至 3xl，默认 base，换行显示 | 待认领 | 排除文案、字号、截断策略与播放状态。动效只考虑跑马灯 |
| `swiper` | 6 | — | `motion` | — | 默认切换 260ms，可拖动 | 待认领 | 排除索引、布局、滑动开关和单次时长 |
| `wheel-picker` | 6 | — | `size` `round` `haptic` | `selectedColor` | 默认 5 行，省略尺寸时 44px，显式中档 42px。indicatorCapsule 与 haptics 均开启，选中色随主题 | 待认领 | 显式 itemSize 优先。排除选项和选中值，只有普通滚轮映射胶囊 |
| `wheel-picker-view` | 6 | — | `haptic` | — | 默认 5 行，每行 44px，haptics 开启 | 待认领 | 排除数据、级联回调和行高。选中条交给子滚轮 |
| `icon` | 7 | — | — | `opticalAlignment` | 默认关闭光学对齐，尺寸为数值 | 待认领 | 排除 name、字库、颜色与具体字号 |
| `divider` | 7 | — | — | `type` `hairline` | 默认 solid、细线，文字居中 | 待认领 | 排除方向、边距和插槽内容 |
| `space` | 7 | — | — | `gap` | 默认间距 sm，横向起始对齐 | 待认领 | 排除排列方向、换行和对齐方式 |
| `space-item` | 7 | — | — | — | 间距来自父级 Space | 待认领 | 无独立配置，保留父级间距计算 |
| `segmented` | 7 | — | `size` `round` `disabled` `motion` `haptic` | `hover` `elastic` | 中档，标准圆角，悬停和弹性开启。自绘轮廓映射 shape | 待认领 | 排除选项、绑定值、方向和布局。核对原生分支 |
| `tabs` | 7 | — | `disabled` `motion` | `variant` `activeColor` `edgeFade` | 默认 line、primary，边缘渐隐开启 | 待认领 | 排除选项、索引、联动进度与指示条几何尺寸 |
| `steps` | 7 | — | `motion` | — | 默认过渡 300ms | 待认领 | 排除当前步骤和总数 |
| `calendar` | 7 | — | `size` `motion` | `shape` `color` | 中档，选中日默认为圆形、primary，另支持圆角矩形 | 待认领 | 排除日期、禁用规则、标记、周起始日和格式。独立 shape |
| `time-picker` | 7 | — | `size` | — | 中档，默认精确到秒 | 待认领 | 排除精度、时间范围、格式。轻震由滚轮处理 |
| `datetime-picker` | 7 | — | `size` `motion` | `shape` `color` | 中档，日历选中日默认为圆形、primary，时间精确到秒 | 待认领 | 排除日期、禁用规则和各类格式。分别核对日历与时间子项 |
| `mask` | 7 | — | `motion` | — | 默认覆盖 TabBar，淡入淡出 200ms | 待认领 | 排除可见性、透明模式、局部布局与外部驱动 |
| `modal` | 7 | — | `motion` | `buttonLayout` `confirmVariant` `reverseButtons` | 默认自动排布，确认按钮 primary，顺序正常 | 待认领 | 排除文案、可见性、确认回调、加载及关闭策略 |
| `sheet` | 7 | — | `motion` | `inset` `radius` | 默认 drawer，卡片模式边距 8px，圆角自算 | 待认领 | 排除锚点、可见性、尺寸、拖动和关闭策略 |
| `sheet-stack` | 7 | — | — | `edgeOffset` | 默认层间偏移 10px | 待认领 | 排除实例栈与返回处理 |
| `tooltip` | 7 | — | `disabled` `motion` | `placement` `offset` `arrow` `color` | 默认上方，偏移 8px，显示箭头，对比色背景，动画开启 | 待认领 | 排除锚点、内容、可见性、触发与计时 |
| `popover` | 7 | — | `motion` | `contentWidth` | 默认内容宽度自适应，无块级锚点 | 待认领 | 排除控制器、测量节点、预览与活动插槽 |
| `popover-trigger` | 7 | — | `disabled` `motion` `haptic` | — | 长按抬升默认放大到 1.07 倍，确认触发时轻震 | 待认领 | 发布清单外。禁用只限制长按。排除弹层实例和触发节点 |
| `menu` | 7 | — | `motion` `haptic` | — | 默认纵向，滑动切项时轻震，选中后关闭 | 待认领 | 排除选项及其禁用、加载状态 |
| `button-menu` | 7 | — | `size` `round` `disabled` | `color` | 沿用 Button 默认值，空菜单或加载时不可用 | 待认领 | 发布清单外。排除 menuOptions，核对透传和内部 Button 的优先级 |
| `context-menu` | 7 | — | — | `contentWidth` | 普通菜单默认宽 250px | 待认领 | 发布清单外。排除控制器、选项和回调 |
| `loading` | 7 | — | — | `color` | 数值尺寸默认 16px，跟随强调文本色 | 待认领 | 排除暂停状态、尺寸与 primary 开关。核对原生颜色输入 |
| `load-more` | 7 | — | — | — | 默认 idle，加载指示器交给 Loading | 待认领 | 排除状态和各状态文案，无独立配置 |
| `refresh-scroll` | 7 | — | `motion` `haptic` | `showScrollbar` | 默认显示滚动条，达到刷新阈值时轻震 | 待认领 | 排除刷新、加载、滚动位置与阈值 |
| `empty` | 7 | — | `size` | — | 仅有 small 与中档，large 拟映射到中档 | 待认领 | 排除图标、图片和文案 |
| `progress` | 7 | — | `size` `motion` | `color` `trackColor` `thick` | 中档，默认 primary，轨道自动配色，细条，失败态为 danger | 待认领 | 排除进度、阶段、格式化和轨道尺寸 |
| `progress-circle` | 7 | — | `motion` | `variant` `color` `trackColor` | 默认 ring、primary，轨道自动配色。独立时默认 48px，附着时取短边 | 待认领 | 排除进度、阶段、格式化和自适应尺寸 |
| `image-cropper` | 7 | — | `motion` `frameRate` | — | 默认开启入场动画，刷新率仅用于支持的播放调用 | 待认领 | 排除图片、裁剪比例、输出尺寸和质量 |
| `count-to` | 7 | — | `motion` | `tabularDigits` | 默认 count 模式，非等宽数字，方向自动 | 待认领 | 排除起止值、精度、分隔符和时长 |
| `count-down` | 7 | — | `motion` | `tabularDigits` | 默认开启动画，非等宽数字，显示 HH:mm:ss | 待认领 | 排除时间、截止点、格式和自动启动 |
| `slider` | 7 | — | `size` `round` `disabled` `readonly` `motion` `frameRate` `haptic` | `color` `trackColor` `thumbColor` | 中档，胶囊把手，轻震开启。默认 primary、自动轨道色、白色把手 | 待认领 | 显式 thumbShape 优先。排除值、刻度、范围和步长，保留现有手势 |
| `stepper` | 7 | — | `size` `round` `disabled` `readonly` `motion` `haptic` | `variant` `color` | 中档，默认 split、primary，动画开启。仅连体样式映射 shape | 待认领 | 排除值、上下限、步长、单位与编辑策略 |
| `rate` | 7 | — | `size` `disabled` `readonly` `motion` `haptic` | `color` `burst` | 中档，默认 gold，粒子、动画和轻震开启 | 待认领 | 排除评分、数量、步长、滑动策略和触发阈值 |
| `reaction` | 7 | — | `size` `disabled` `readonly` `motion` `haptic` | `color` `burst` | 中档，点赞默认 danger，收藏默认 gold，粒子、动画和轻震开启 | 待认领 | 排除类型、选中值及业务内容 |
| `ripple` | 7 | — | — | — | 默认裁剪半径 0px，非实心 | 待认领 | 绘制层由调用方控制，波纹数据和节点不入配置 |
| `transition` | 7 | — | `motion` | — | 默认 modal，入场离场均开启 | 待认领 | 排除显示状态、布局和具体过渡名 |
| `motion-transition` | 7 | — | `motion` `frameRate` | — | 默认 modal，入场离场均开启，刷新率仅用于支持的播放调用 | 待认领 | 排除显示状态、驱动、时间轴及回调 |
| `resize-transition` | 7 | — | `motion` | — | 默认按内容高度过渡，不逐帧同步 | 待认领 | 排除测量高度、刷新键和联动控制 |
