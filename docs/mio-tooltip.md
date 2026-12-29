# Tooltip 文字提示

[组件入口](../components/mio-tooltip/mio-tooltip.uvue) · [公开类型](../components/mio-tooltip/types.ts) · [文字提示 Demo](../pages/component/tooltip.uvue)

`mio-tooltip` 在图标、文字或移动目标旁显示一段简短说明。气泡不占布局空间，不接收点击，不挂遮罩，不接管返回键。需要按钮、菜单或滚动内容时使用 [Popover](./mio-ui.md#普通弹出层与动态锚点)。

## 从三个用法看接口

```vue
<mio-tooltip content="仅用于接收订单通知">
  <template #anchor>
    <mio-icon name="help" />
  </template>
</mio-tooltip>
```

| 场景 | 调用方提供 | 用户看到的效果 |
| --- | --- | --- |
| 表单帮助 | 在 `#anchor` 放帮助图标，`content` 传入「仅用于接收订单通知」 | 点图标显示，再点关闭。提示显示时仍能点击旁边的输入框 |
| 图标工具栏 | 在 `#anchor` 放按钮，选用 `trigger="hover"`，默认插槽放图标和文字 | 鼠标快速划过时不显示，停留 150ms 或键盘聚焦后显示。按钮原来的点击行为保留 |
| 拖动中的数值 | 把整个 Tooltip 放进移动容器，`#anchor` 放把手，用 `trigger="manual"` 和 `visible` 控制 | 按住显示，移动时只更新位置和文字，松开隐藏。换成可拖动的地图标记也适用 |

## 视觉与定位

```text
     常规居中             靠近左边缘            上方空间不足
    ╭────────╮         ╭──────────╮               ⓘ
    │  45%   │         │   0%     │               ▲
    ╰───▼────╯         ╰─▼────────╯         ╭────────────╮
        ●                ●                  │ 仅自己可见 │
                                            ╰────────────╯
```

- 普通气泡用主题反差色，亮色主题下深底浅字，暗色主题下浅底深字。默认文字 13px，行高 17px，水平内距 8px，垂直内距 6px，圆角 8px。文案超过最大宽度时换行。
- 默认在上方居中。先试指定方向，再试相反方向，仍放不下时选择剩余空间更多的侧边。气泡与可用区域边缘至少留 8px。
- 箭头对准锚点中心。贴边时若箭头底边会露出圆角，暂时隐藏箭头并保留 6px 空间，外壳位置不变。`layout` 只报告可见范围。主动关闭箭头、使用玻璃、整条边太短或四向都放不下带箭头的气泡时，直接按无箭头尺寸定位。
- 气泡从实际箭头尖端展开，文字、外壳和箭头一起从 25% 放大到 103%，再轻轻回到原尺寸，全程 240ms。收起时向同一点缩至 72% 并淡出，耗时 120ms。箭头靠左或靠右时，原点跟随尖端。隐藏箭头、启用玻璃或边缘空间不足以绘制箭头时，原点取锚点中心在气泡近边上的投影。
- 定位层始终按完整尺寸避让。锚点平移时继续播放，换边或原点改变时直接落位。更新数值、滚动和旋转屏幕不会反复触发入场。移动期间优先保持当前可用方向。横竖屏切换后，等新窗口下的锚点位置和气泡尺寸都量好再更新定位。锚点离屏或失去有效布局时立即隐藏。
- 普通模式的单色通过 `resolveColors` 适配亮暗，用 `color` 同时设置箭头和气泡的底色，`root-style` 的背景色只影响外壳。支持时可启用非交互玻璃，玻璃模式隐藏箭头，避免拼接痕迹。无法使用玻璃时恢复普通外观和箭头设置。
- 四向箭头由组件自带的 [矢量字体](../components/mio-tooltip/assets/arrow.ttf) 绘制，尖端外露 6px，底边伸入气泡 3px。通过 `root-style` 设置统一圆角（如 `borderRadius: '20px'` 或 `50%`）时，箭头底边任一端进入圆角时使用弧形轮廓，刚好相切时保留直边。仅通过 `root-class` 设置圆角时使用直边轮廓。修改轮廓后使用安装了 FontTools 的 Python 运行 `python3 scripts/build-tooltip-font.py` 重新导出。日常构建直接使用字体文件。

## 公开 API

### 属性

| 属性 | 类型 | 默认值 | 用途 |
| --- | --- | --- | --- |
| `content` | `string` | 空 | 提示文字。提供默认插槽时优先渲染插槽 |
| `visible` | `boolean` | 未传 | 传入后由父级控制，支持 `v-model:visible` |
| `trigger` | `click`、`longpress`、`hover`、`manual` | `click` | 锚点的触发方式 |
| `duration` | `number` | `2000` | 点击显示后的停留毫秒数，0 表示不定时关闭 |
| `disabled` | `boolean` | `false` | 隐藏并停用提示，保留锚点本身的交互 |
| `placement` | `top`、`bottom`、`left`、`right` | `top` | 首选方向，空间不足时自动避让 |
| `position` | `absolute`、`fixed` | `absolute` | 默认随锚点原位移动。需要跨层显示时可选 `fixed`，按视口坐标定位 |
| `close-on-scroll` | `boolean` | 原位时 `false`，固定时 `true` | 页面滚动时是否请求关闭。不影响拖动时传入的 `movement` |
| `offset` | `number` | `8` | 锚点边缘到箭头尖端的距离，单位 px。贴边暂时隐藏箭头时保留尖端空间。无箭头模式下量到外壳 |
| `movement` | `{ x: number, y: number }` | 未传 | 连续拖动时传入外层已经施加的累计位移（px），让边缘避让和 `layout` 坐标同步更新。页面滚动无需传入 |
| `anchor-block` | `boolean` | `false` | 与 Popover 一致，开启后锚点占满可用宽度 |
| `max-width` | `number` | `240` | 气泡外壳最大宽度，单位 px，受实际可用空间限制。非正数或非有限值恢复 240px |
| `arrow` | `boolean` | `true` | 普通模式显示指向锚点的小三角 |
| `color` | `string` | 主题反差色 | 普通气泡的语义色、预设色或十六进制单色，自动匹配文字颜色 |
| `animated` | `boolean` | `true` | 实例动画开关。关闭后立即显隐，重新开启不重播 |
| `motion` | `full`、`essential` | `full` | 必要动效模式或系统开启减少动态效果时跳过缩放和淡入淡出，正在播放的动画立即到达终态 |
| `frame-rate` | `system`、`maximum` | 跟随 Motion | 每次开始显隐时读取[刷新率偏好](./mio-motion-api.md#刷新率策略)，实际刷新率由执行平台决定 |
| `glass` | `enabled`、`tintColor` | 关闭 | 沿用 Mio 的玻璃配置，不开启按压交互 |
| `root-class`、`root-style` | `string`、`StyleValue` | 未传 | 作用于普通或玻璃气泡外壳。定位层、箭头和锚点单独管理 |

### 插槽、事件与方法

| 名称 | 约定 |
| --- | --- |
| `#anchor` | 放触发元素。只包裹一次，显示或隐藏提示时保留同一个节点，避免丢失焦点或打断拖动 |
| 默认插槽 | 自定义只读内容，可放图标和文字。无插槽且文字为空时不显示空壳 |
| `update:visible(boolean)` | 触发器或页面滚动请求改变显隐。父级直接修改 `visible` 不回发 |
| `show`、`hide` | 首次定位成功、收起完成时各发一次。首次量测期间取消不发。退场结束前重新定位成功，沿用当前大小和透明度，视为同一次展示。若退场先结束，仍发出 `hide`，再显示时重新发出 `show` |
| `layout` | 通知调用方实际方向 `placement` 和气泡完整尺寸下的外接矩形 `rect`。矩形以视口逻辑像素表示 `left`、`top`、`width`、`height`，包括可见箭头，不含阴影。首次显示或定位结果变化时通知，缩放不逐帧触发 |
| `refresh()` | 通过组件引用请求重算位置，供外部布局变化或平台无法自动观察时使用 |

## 应用与局部配置

通过 [`createMio` 与 ConfigProvider](./mio-ui.md#应用与局部配置) 传入 `tooltip`。[`TooltipConfig`](../components/mio-tooltip/types.ts) 描述组件配置，按平台覆盖时使用 `WithPlatform<TooltipConfig>`。

```ts
import { createMio, type TooltipConfig, type WithPlatform } from '@/uni_modules/mio-ui'

const tooltip: WithPlatform<TooltipConfig> = {
  placement: 'bottom', offset: 12, maxWidth: 200, arrow: true, color: 'primary',
  platform: { 'mp-weixin': { maxWidth: 168 } }
}
app.use(createMio({ motion: 'full', frameRate: 'system', tooltip }))
```

下例沿用应用的宽度、颜色和方向。在帮助区关闭动画和箭头，单个提示仍能通过 `arrow` 打开箭头并用 `:offset="0"` 贴近锚点。

```vue
<mio-config-provider :config="{ tooltip: { motion: 'essential', arrow: false } }">
  <mio-tooltip content="仅用于接收订单通知" arrow :offset="0">
    <template #anchor><mio-button icon="help" round aria-label="通知说明" /></template>
  </mio-tooltip>
</mio-config-provider>
```

- 实例属性优先，省略或改回 `undefined` 后从最近的 Provider 逐层查到应用。`disabled`、`motion` 和 `frameRate` 在每层先读 `tooltip`，再读公共配置。`placement`、`offset`、`maxWidth`、`arrow` 和 `color` 只读 `tooltip`。每层都支持[平台覆盖](./mio-config-provider.md)。
- 显式 `false`、`0` 和 `color=""` 均生效。空颜色恢复主题反差色。切换最大宽度会重新量取换行结果。切换刷新率留到下一次起播。
- `animated` 是实例开关，设为 `false` 时即使继承 `full` 也立即显隐。触发方式、停留时间、显隐、锚点、内容、定位方式、滚动策略、移动量、玻璃和根样式由实例决定。

## 触发与关闭

| 触发方式 | 打开 | 关闭 |
| --- | --- | --- |
| `click` | 轻点锚点 | 再点锚点或计时结束。点击其他控件正常执行其操作，不靠透明蒙层捕获外部点击 |
| `longpress` | 按住 400ms。移动超过 5px、第二指加入或系统取消时停止等待 | 松手、超出容差或系统取消。长按后的合成点击不再次触发提示 |
| `hover` | 鼠标停留 150ms 后显示。键盘聚焦立即显示，触屏轻点沿用点击规则 | 指针和焦点都离开后关闭。Web 支持 Esc 取消等待或关闭提示 |
| `manual` | 由父级设置 `visible` | 由父级关闭。无自动计时，不额外监听锚点手势 |

- 未传 `visible` 时内部管理显隐，显式传入 `false` 时尊重父级。受控模式下内部请求先发 `update:visible`，等父级回传后再显示或隐藏。定时从实际显示开始，内容更新不重置计时。
- 鼠标移入后在等待期内移出，不发出显隐请求，也不挂载气泡。等待中按 Tab 聚焦锚点会立即显示。触摸接管、窗口失焦、禁用、离页或卸载都会取消等待。鼠标和键盘触发的提示不受 `duration` 计时影响。
- 需要点击切换并同步页面状态时使用 `v-model:visible`。仅由外部状态控制时使用 `trigger="manual"` 配合 `:visible`，例如拖动期间显示、松手即隐藏。手动模式未传 `visible` 时保持隐藏。
- 禁用、页面隐藏、锚点失效时停止显示，清理计时器并作废过期量测。非受控实例清空打开状态，受控实例恢复条件后按最新 `visible` 渲染。卸载后不再回调。
- 气泡可同时存在，各自管理状态。Web 能力允许时将提示内容关联到可聚焦的锚点，不转移焦点。图标按钮仍由业务提供可访问名称。

## 跟随与裁切

| 场景 | 用法 | 页面滚动时 |
| --- | --- | --- |
| 拖动目标、一般提示 | 默认 `position="absolute"` | 气泡随锚点一起移动 |
| 卡片中的帮助图标，需要跨层显示 | `position="fixed"` | 收起气泡，页面仍可操作 |
| 跨层且需要继续显示 | `position="fixed" :close-on-scroll="false"` | 重测锚点并更新视口坐标，快速滚动时可能滞后 |
| 原位显示的临时提示 | `close-on-scroll` | 收起气泡 |

普通与玻璃气泡共用上述规则。滚动无需传入 `movement`。当前方向放不下时立即避让。滚回来时，首选方向能放下整个气泡并多出 6px 才切回，避免在临界位置反复翻面。传入 `movement` 连续拖动时，只要当前方向仍可用就保持。重新打开或主动修改方向、间距、箭头开关时重新选边。

锚点离开视口后，非受控提示收起，受控提示仍以父级状态为准。

Web 监听滚动、尺寸和可见区域变化。App 与微信还会校正内部滚动容器中的锚点坐标。原位气泡静止后，校正间隔从 120ms 逐步放宽到 600ms，页面滚动或测到锚点变化后恢复短间隔。固定定位保留 120ms 校正。外部布局刚改变且需要立即重算时，可以调用 `refresh()`。

滚动关闭遵循受控规则。传了 `visible` 时，用 `v-model:visible` 或处理 `update:visible` 接受关闭请求。App 和微信小程序的页面滚动事件不包含内部 `scroll-view` 的独立滚动。Web 同时监听锚点的滚动祖先。

微信小程序需在页面中声明一次 [`onPageScroll`](https://doc.dcloud.net.cn/uni-app-x/page.html#onpagescroll)，子组件才能收到页面滚动事件。页面已有监听时无需重复声明。

```ts
import { onPageScroll } from '@dcloudio/uni-app'
onPageScroll(() => {})
```

### 裁切与层级

气泡被截断时，从 Tooltip 的父容器开始逐层向外检查。给每一层需要放开裁切的容器加 `mio-overflow-visible`。Tooltip 内部已处理自身的节点。

```vue
<template>
  <view class="mio-overflow-visible">
    <mio-tooltip content="更新提醒">
      <template #anchor><mio-button icon="bell" round /></template>
    </mio-tooltip>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/mio/overflow-visible.scss';
</style>
```

示例使用仓库路径。安装版改用 `@/uni_modules/mio-ui/styles/overflow-visible.scss`。这个类只影响应用它的节点。若 Card 需要保留圆角裁切，可将 `placement` 设为朝向卡片内部的方向，并预留气泡空间。自动避让只考虑视口，无法识别卡片的裁切边界。

如果气泡被另一行文字盖住，`mio-overflow-visible` 无法改变两行的绘制顺序。可以给按钮行设置 `position: relative; z-index: 1`，或直接使用 `fixed`。后者不挂遮罩，也不需要指定挂载节点。若 Web 祖先使用了 `transform` 等样式，仍需检查固定定位的参照和层级。

```vue
<mio-tooltip position="fixed" :offset="0" content="昵称将显示在你的评论旁">
  <template #anchor><mio-button icon="help" type="text" aria-label="昵称说明" round /></template>
</mio-tooltip>
```

### 拖动中的数值

拖动时移动整个 Tooltip，锚点和气泡就会一起移动。连续拖动中需要实时避让或判断碰撞时，将外层已施加的累计位移 `point` 同步传给 `movement`。Tooltip 用它更新视口坐标和 `layout` 事件，不会重复移动气泡。

```vue
<view class="mio-overflow-visible" :style="{ left: point.x + 'px', top: point.y + 'px' }" style="position: absolute">
  <mio-tooltip trigger="manual" :movement="point" :visible="dragging"
    :content="percent + '%'" :animated="false">
    <template #anchor><mio-icon name="circle" /></template>
  </mio-tooltip>
</view>
```

只移动插槽内的子节点不会改变锚点边界。外层布局重排后，可调用 `refresh()` 重新量测。

## Demo 与验收

从「我的 → Mio UI 组件示例 → 弹层 → 文字提示」进入，或搜索「Tooltip」「气泡」「帮助」。两个可拖动圆点各自显示坐标。拖到一起时，页面通过 `layout` 判断重叠，气泡仍各自独立。

以下为各端真机回归清单。

- [ ] 普通点击、长按取消、手动常驻。鼠标扫过「悬停」后再停住，分别验证等待期间按 Esc、切换键盘焦点、改用轻点。悬停已打开时触屏滑动，确认触摸被取消后移出鼠标、移走焦点能关闭提示。验证外部输入框第一次点击即可聚焦，页面返回不被提示拦截。
- [ ] 父级拒绝显示、快速开关、禁用后恢复、离开页面、多个实例独立计时。核对事件顺序与过期回调。
- [ ] 四向避让、四角贴边、单字圆形和大圆角的箭头接缝、横竖屏、安全区、长文字换行、动态插槽、关闭箭头。切换与清除 `root-class` 和 `root-style` 后恢复默认样式。
- [ ] 在「方向与外观」切换四个方向。连续轻点铃铛，观察尖端是否固定、退场中重开是否连贯。取消「缩放回弹」或开启系统减少动态效果，核对即时显隐。
- [ ] 在「贴边与配置继承」打开提示，切换「实例覆盖」，再依次取消「实例覆盖」与「局部配置」。核对偏心箭头、方向、间距、颜色和换行随配置恢复。
- [ ] 打开铃铛提示，切换「跨层跟随」，快速滚动并反向滑动。靠近换向位置时来回微调，核对气泡是否保持方向。横移至圆角无法容纳箭头时，外壳不应跳动。
- [ ] 把「轻点」滚到导航栏下方，确认向下翻转的气泡能覆盖说明文字。点「表单帮助」的问号，确认气泡能覆盖卡片标题、页面滚动时收起，显示时输入框仍能聚焦。
- [ ] 在 Card、Sheet、滚动容器中拖动，覆盖水平和垂直方向、触摸取消、快速折返、双目标靠近及分离。检查裁切、箭头指向、手势连续性及位置事件。
- [ ] 亮暗切换、自定义颜色、玻璃效果与普通回退。分别验证 Web、微信小程序和 App，尤其检查触摸穿透与移动跟随。
