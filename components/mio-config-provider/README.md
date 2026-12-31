# ConfigProvider 配置继承

`mio-config-provider` 为一组后代组件设置默认值。比如让工具栏里的按钮都使用小号，保留其中一个按钮的显式尺寸。Provider 只渲染默认插槽，多个子节点仍由原来的父容器排版。

## 在局部使用

安装 Mio UI 完整包后，可以直接使用下面的示例。无需先安装应用插件。

```vue
<template>
  <mio-config-provider :config="local">
    <mio-button text="跟随配置" />
    <mio-button text="恢复继承" size="medium" :disabled="false" @click="local = undefined" />
  </mio-config-provider>
  <mio-button text="区域外" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { MioConfig } from '@/uni_modules/mio-ui'

const local = ref<MioConfig | undefined>({
  size: 'small',
  button: { disabled: true }
})
</script>
```

第一个按钮使用小号并禁用。第二个按钮始终使用中号且允许点击。点击它会撤销整层配置，第一个按钮恢复上层设置。区域外的按钮始终读取自己的上层配置。

| 接口 | 类型 | 作用 |
| --- | --- | --- |
| `config` | `MioConfig \| undefined` | 唯一可选属性，省略时继续向上继承 |
| 默认插槽 | 无参数 | 直接渲染一个或多个子节点 |

组件不提供额外的布局元素、事件或实例方法。需要设置留白、背景或排列方向时，将样式放在实际容器上。

## 设置应用默认值

在 `main.ts` 中安装一次。各页面可以读取应用配置，局部 Provider 的覆盖范围沿组件树传递，打开新页面不会带走原页面的局部配置。

```ts
import { createSSRApp, ref } from 'vue'
import { createMio, type MioConfig } from '@/uni_modules/mio-ui'
import App from './App.uvue'

export function createApp() {
  const app = createSSRApp(App)
  const options = ref<MioConfig | undefined>({
    size: 'medium',
    button: { size: 'large', platform: { 'mp-weixin': { round: true } } },
    switch: { maxStretch: 0 },
    theme: { primary: '#2563eb', success: '#16a34a' }
  })
  app.use(createMio(options))
  return { app }
}
```

需要在其他模块修改配置时，将 `options` 放在应用自己管理的响应式状态中。传给 `createMio` 时保留 ref 本身。多应用需要独立更新时分别创建配置。

## 一个字段如何取值

1. 先看组件的显式属性。支持分组的组件再看组的显式设置，例如头像组的 `avatarProps`。
2. 从最近的 Provider 查到应用。每一层先查组件专属配置，再查该组件支持的公共字段。
3. 每个对象内先用具体平台，再用平台类别，最后用通用值。例如微信小程序依次查 `platform['mp-weixin']`、`platform.mp` 和对象本身。Web 只查 `platform.web` 和通用值。
4. 都没有指定时，保留组件内置默认值。

例如应用指定 `button.size = 'large'`，局部指定 `size = 'small'`，其中的按钮使用小号。再给按钮显式传入 `size="medium"`，它就用中号。撤销实例属性后回到小号，撤销局部尺寸后回到大号。

| 配置位置 | 可设置的偏好 |
| --- | --- |
| 公共 | `size`、`round`、`disabled`、`readonly`、`motion`、`frameRate`、`haptic`、`theme`。各组件按能力选用 |
| [Icon](../mio-icon/README.md) | `opticalAlignment`、`motion`、`frameRate`。旋转开关 `spin` 由实例决定 |
| [Text](../mio-text/types.ts) | `motion`、`frameRate`。仅必要动效时直接收展，跑马灯和整段扫光保持静态 |
| [MotionTransition](../mio-motion-transition/types.ts) | `motionTransition.motion`、`frameRate`。仅必要动效时直接显隐，刷新率在起播时读取。预设、进退场开关、显隐和全屏由实例控制 |
| [Collapse](../../docs/mio-ui.md#折叠容器) | `collapse.motion`、`collapse.duration`、`collapse.stiffness`、`collapse.damping`、`collapse.velocity`。展开状态、保留高度、首次播放和插槽销毁由实例控制 |
| [Swiper](../../docs/mio-swiper.md#属性与配置) | `swiper.motion`、`frameRate`、`bounce`、`indicatorDraggable`、`haptic`。必要动效保留平移与吸附。轻震只用于拖动内置指示器换页。图层沿用所属轮播的策略，自动播放与转场由实例控制 |
| [Tabs](../../docs/mio-ui.md#标签栏动效与轮播联动) | `tabs.motion`、`disabled`、`variant`、`activeColor`、`edgeFade`。整组禁用保留横向浏览，必要动效仍跟随轮播进度 |
| [Mask](../mio-mask/types.ts) | `mask.motion`。仅必要动效时跳过自动渐变，保留跟手进度和点击拦截。显隐、透明、零进度拦截、覆盖范围、时长和曲线由实例控制 |
| [Popover](../../docs/mio-ui.md#普通弹出层与动态锚点) | `popover.contentWidth` 以 px 设置，0 恢复自适应。`popover.elastic` 默认开启，`popover.duration` 默认 250ms，0 仅跳过面板入场。子菜单共享这两项设置。`popover.motion` 为 `essential` 时跳过开合和预览动效，保留滑选和原卡交接 |
| [PopoverTrigger](../../docs/mio-ui.md#长按预览) | `popoverTrigger.disabled` 只关闭长按，`popoverTrigger.haptic` 控制自绘长按确认时的轻震，`popoverTrigger.motion` 控制原卡浮起和回落。卡片和弹层可通过公共 `motion` 一起减少动效 |
| [Tag](../mio-tag/types.ts) | `size`、`round`、`variant`、`color`、`opticalAlignment`、`motion`。显式空色和 false 优先，选中、关闭与显隐由实例控制 |
| [TagGroup](../mio-tag-group/types.ts) | 子项继承 `tag`，间距继承 `space.gap`。没有独立的 `tagGroup` 配置键。选项和组的显式外观依次优先，数量限制和锁定状态由实例管理 |
| [Badge](../mio-badge/types.ts) | `motion`、`frameRate`、`max`、`showZero`、`bordered`。默认上限 99、隐藏数字零、关闭描边，显式 0 和 false 优先 |
| [Loading](../mio-loading/types.ts) | `color`。显式颜色和主色开关优先，尺寸与暂停由实例决定 |
| [Empty](../mio-empty/types.ts) | `size`。图形、文案及操作由实例提供 |
| [RefreshScroll](../mio-refresh-scroll/types.ts) | `refreshScroll.showScrollbar`、`motion`、`haptic`。精简模式只切换箭头方向，滚动定位、阈值和请求由实例决定 |
| [CountTo](../mio-count-to/types.ts) | `motion`、`frameRate`、`direction`、`tabularDigits`、`separator`、`decimalSeparator`、`trimTrailingZeros`。仅必要动效时直接显示目标值 |
| [CountDown](../mio-count-down/types.ts) | `countDown.motion`、`tabularDigits`。只影响默认数字。时长、截止时间、格式、自动启动和滚动开关由实例控制 |
| [Progress](../mio-progress/types.ts) | `progress.size`、`motion`、`thick`、`pressable`、`showValue`、`pulse`、`color`、`trackColor`。范围、阶段、格式化与轨道像素高度由实例提供 |
| [ProgressCircle](../mio-progress-circle/types.ts) | `progressCircle.variant`、`motion`、`color`、`trackColor`、`showValue`。遮罩默认保留白色，环心插槽默认保留圆环。尺寸、遮罩、数值范围、阶段和格式化由实例决定 |
| [Divider](../mio-divider/types.ts) | `type`、`hairline`。默认细实线，文案、溢出策略、方向和间距由实例决定 |
| [List](../../docs/mio-ui.md#列表与列表项) | `list.variant` 选择 `card`、`plain` 或 `transparent`。数组、虚拟滚动、定位和请求由实例控制 |
| [ListItem](../mio-list-item/types.ts) | `listItem.hover`、`divider`、`dividerInset`、`motion`。显式 `false` 和 `0` 优先，禁用状态和行内操作由实例提供 |
| [Space](../mio-space/README.md) | `gap`。省略时继承，成对间距按水平、垂直整体替换。实例显式传 0 或 `none` 可关闭间距 |
| [Button](../mio-button/types.ts) | `size`、`round`、`disabled`、`opticalAlignment`、`color` |
| [Switch](../mio-switch/types.ts) | 公共尺寸、圆角、禁用、只读、动效、帧率与触感，以及 `elastic`、`maxStretch`、`checkedColor`、`uncheckedColor`、`thumbColor` |
| [Avatar](../mio-avatar/types.ts) | `size`、`motion`、`shape`、`radius`、`background`、`color`、`borderWidth`、`borderColor` |
| [AvatarGroup](../mio-avatar-group/types.ts) | `size`、`motion`、`gap`、`stackOrder`、`avatarProps` |

组件平台覆盖放在 `button.platform.app` 等位置。公共 `platform.app` 只接收公共字段。App 的具体平台键是 `app-ios`、`app-android` 和 `app-harmony`。

`theme` 的 `primary`、`success`、`warning`、`danger` 分别继承。局部只提供主色时仍可读到上层的成功色。主题配置目前只传递颜色值，不会自动生成色板或改写页面 CSS 变量。头像组的 `avatarProps` 同样按 `shape`、`radius`、`borderWidth`、`borderColor` 分别继承。

## 在自己的子组件中读取

在 Provider **内部的子组件** 调用读取器。声明 Provider 的页面自身仍然只能读到它的上层。

```ts
import { computed } from 'vue'
import { useMioConfig, useMioComponentConfig } from '@/uni_modules/mio-ui'

const config = useMioConfig()
const toggle = useMioComponentConfig('switch')
const primary = computed(() => config.get('theme')?.primary)
const stretch = computed(() => toggle.get('maxStretch') ?? 12)
```

`get` 返回当前配置值，未命中返回 `undefined`。读取器看不到某个实例的显式属性或内置默认值。将读取放在 `computed` 或 `watch` 的取值函数里，才能随配置更新。

## 修改、撤销与性能

- 固定配置可以用普通对象。普通对象原地修改不会通知 Vue。需要修改单个字段时使用 `reactive` 或 `ref`，例如 `local.value.size = 'large'`，前提是局部配置仍存在。
- 用 `undefined` 或删除属性恢复该字段的继承。用 `local.value = undefined` 撤销整层。整组替换后，未再提供的字段自动回退。有效的 `false`、`0` 和空字符串会保留，设置默认值时使用 `??`。
- 从外部数据加载配置时，先按 `MioConfig` 校验。配置对象、组件节点或平台分支传入 `null` 等非配置对象时会跳过该节点。开发环境对同一作用域的同一路径提示一次。不要用 `null` 撤销字段。
- 同层组件按需共享响应式基础字段的计算。频繁修改时优先更新具体字段，避免在每次渲染时重建配置对象。将动画进度、滚动位置等高频状态留在实例内。
- 组合字段按需生成独立结果。修改读取结果不能更新配置，应修改传入的响应式来源。只关心某个颜色时，可像上例一样直接计算该颜色。
