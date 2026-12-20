---
name: mio-config
description: 为 Mio UI 新组件设计可继承属性，迁移或评审存量组件的 createMio 与 ConfigProvider 接入。用于筛选字段、登记配置类型、按需读取、处理覆盖和撤销、验证默认行为。只在业务页面使用现有配置时查接入文档即可。
---

# Mio 组件配置接入

新组件在设计 Props 时一起决定可继承字段，按下文接入。评审时沿字段从类型查到实际表现，指出能复现的偏差。只讨论方案时保留工作区原样。

- 迁移已有组件，先读[存量迁移](references/migration.md)，查原默认值、调用方和已有测试。
- 涉及父子约束、自适应布局、动效、异步确认或原生分支，按需读[复杂场景](references/advanced.md)的对应小节。
- 只需要在应用或页面设置偏好，参照[安装与用法](../../docs/mio-ui.md#应用与局部配置)。页面特例留给调用方。

## 哪些字段可以继承

选择适合给同类组件统一设默认值、组件确实会用到、单个实例覆盖后仍符合交互约定的属性。

| 归属 | 选择依据 |
| --- | --- |
| 公共偏好 | 从 [MioGlobalConfig](../../shared/mio/config/types/global.ts) 按能力选择 `size`、`round`、`disabled`、`readonly`、`motion`、`frameRate`、`haptic`。Button 不消费 `motion`。公共 `theme` 按颜色传递，组件不重复声明 |
| 组件专属 | 从 Props 选能统一设置的展示或交互偏好，如 Switch 的 `maxStretch`。Badge 的 `max` 只影响显示，适合作为候选 |
| 实例输入 | Slider 的 `max` 决定业务范围。值、数据、文案、回调、插槽、加载和展开状态、根样式、原生与玻璃选项都留在实例 |

没有独立偏好就结束配置工作。例如 List 只承载内容，行样式归 ListItem。迁移时记下原因，省去空类型、空配置函数和无效注入。

## 先声明类型，再按字段读取

1. 在组件 `types.ts` 定义 `XxxConfig`，字段保持可选。用 `Pick` 明确开放范围，避免新增 Props 自动进入配置。只有专属项时只需一次 `Pick`。同时支持两类字段时参考 [Button](../../components/mio-button/types.ts)。

   ```ts
   import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

   export interface ButtonConfig extends
     Pick<MioGlobalConfig, 'size' | 'round' | 'disabled'>,
     Pick<ButtonProps, 'opticalAlignment' | 'color'> {}
   ```

2. 首次接入在两个公共文件登记。后续增减普通字段时，索引与公共出口自动沿用更新后的组件类型。

   | 文件 | Button 的实际写法 |
   | --- | --- |
   | [组件索引](../../shared/mio/config/types/components.ts) | 用 `import type` 引入组件配置，在 `MioComponentConfig` 加 `button?: WithPlatform<ButtonConfig>`。多词键用小驼峰，如 `avatarGroup` |
   | [公共出口](../../shared/mio/config/index.ts) | `export type { ButtonConfig } from '@/components/mio-button/types'`。构建时自动转发到包根 |

   组件配置类型只依赖公共基础类型和自身 Props。平台包装只加在索引层，组件覆盖写在 `button.platform.mp` 下，公共 `platform.mp` 只放公共字段。核对[发布清单](../../scripts/mio-components.json)，公共导出引用的组件必须随包交付。多窗口协作时按[认领与交接](../../docs/mio-config-provider.md#认领与交接)统一登记。

3. 在 setup 中只取一次读取器。简单组件直接在 `.uvue` 写 `computed`。多个模块共用结果时再抽取 [useButtonConfig](../../components/mio-button/core/button-config.ts) 这样的函数，返回计算属性，由布局、样式和交互共用。

   ```ts
   import { computed } from 'vue'
   import { MIO_DEFAULT_SIZE, normalizeMioSize } from '@/shared/mio/config/resolve'
   import { useMioComponentConfig } from '@/shared/mio/config/use-config'

   const config = useMioComponentConfig('button')
   const size = computed(() => normalizeMioSize(props.size) ?? config.get('size') ?? MIO_DEFAULT_SIZE)
   const disabled = computed(() => props.disabled ?? config.get('disabled') ?? false)
   const color = computed(() => props.color ?? config.get('color'))
   ```

   这里的 `props` 来自组件入口。可继承字段的最终默认值留在读取之后。布尔值在 `withDefaults` 显式写 `disabled: undefined`，否则 Vue 会把省略转成 `false`。颜色未指定时保留 `undefined`，交给原有样式预设。

## 覆盖与撤销

显式 Props 优先，其次是组件约定的显式组设置。之后交给[读取器](../../shared/mio/config/use-config.ts)从最近 Provider 逐层查到应用。每层先组件、后公共，每个对象按具体平台、平台类别、通用值的顺序查找。全部缺省才使用组件默认值。局部公共尺寸因此可以覆盖应用的组件尺寸。

只有 `undefined` 表示未指定。用 `??` 保留合法的 `false`、`0` 和空字符串。把 `get` 放在计算函数里，显式值命中后就停止读取。保留原始引用，避免展开整棵配置、深拷贝、深度监听、回写父级或建立模块级可变默认值。

## 按风险验证

- 用[现有 Vue 测试工具](../../scripts/mio-tests/config-fixture.mjs)的 `configNode` 和 `mountConfigTree`，在同一次挂载中验证原默认值、配置生效、显式覆盖、撤销 Props、撤销配置。断言实际使用的样式、布局、文本或事件。新增用例文件时在[测试入口](../../scripts/test-mio.mjs)登记。
- 复用公共层已有的平台顺序、兄弟隔离和生命周期测试。组件只补自己的分支和特殊值。用[类型用例](../../scripts/mio-tests/config-types.mts)、[读取推导](../../scripts/mio-tests/config-reader.mts)和[公共导出](../../scripts/mio-tests/config-api.mts)检查有效配置、禁配字段与返回值。
- 运行 `tsc -p scripts/mio-tests/tsconfig.config-types.json`、`npm run mio:test`、`npm run mio:check`。涉及交付时运行 `npm run mio:build`，按[发布前验收](../../docs/mio-ui.md#发布前验收)在独立工程核对包根与按需引用。
- 在组件示例展示继承与撤销，保留无配置对照。按[五端验收表](../../docs/mio-component-polish.md#逐组件验收表)分开记录编译、运行环境、实测场景与未覆盖项。
