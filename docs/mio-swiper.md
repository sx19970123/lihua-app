# Swiper 轮播与视差图层

[组件](../components/mio-swiper/mio-swiper.uvue) · [图层](../components/mio-swiper-layer/mio-swiper-layer.uvue) · [全屏示例](../pages/component/swiper.uvue) · [Tabs 联动](../pages/component/tabs.uvue) · [HTML 对照](./prototypes/swiper.html)

打开「组件 → 轮播翻页」。顶部点「视差」切换转场，每次会预览下一部。拖动时试着停在半屏、向回拖、松手后重新抓住。点「1×」延长松手后的动画，手指拖动的距离保持不变。点「收起」可测试局部动效配置、月份与 Tabs、纵向翻页和指示器。

## 首页 Hero

只用一个 Swiper。背景铺满容器，标题和简介仍按页面原有的布局排列。将需要独立运动的部分包在 `mio-swiper-layer` 中。导航和操作按钮可放在固定的 `#overlay` 内。下面的 `shows` 由页面提供，每项有 `poster`、`title` 和 `summary`，`current` 初始为 0。

```vue
<mio-swiper v-model="current" :count="shows.length" fullscreen circular indicator="line" indicator-position="right">
  <template #default="{ index }">
    <view class="hero">
      <mio-swiper-layer fill :factor="0.36" :scale="[1, 1.09]">
        <image class="poster" :src="shows[index].poster" mode="aspectFill" />
      </mio-swiper-layer>
      <view class="copy">
        <mio-swiper-layer :factor="1.15">
          <text class="mio-t-3xl mio-w-bold title">{{ shows[index].title }}</text>
        </mio-swiper-layer>
        <mio-swiper-layer :factor="1.22">
          <text class="mio-t-base title">{{ shows[index].summary }}</text>
        </mio-swiper-layer>
      </view>
    </view>
  </template>
  <template #overlay><text class="mio-t-xl title discover">发现</text></template>
  <template #empty><text class="mio-t-base mio-c-secondary">今天暂无更新</text></template>
</mio-swiper>
```

```scss
.hero { flex: 1; position: relative; justify-content: flex-end; }
.poster { width: 100%; height: 100%; }
.copy { padding: 80px 20px 64px; background-image: linear-gradient(to bottom, transparent, rgba(0,0,0,.82)); }
.title { color: #fff; }
.discover { position: absolute; left: 20px; top: 20px; }
```

| 示例 | 整页过渡 | 图层用法 |
| --- | --- | --- |
| 平移 | `slide`，默认 | 内容跟着页面移动，可省略图层 |
| 视差 | `slide` | 拖动 100px，`:factor="0.36"` 对应背景移动 36px，标题可快于页面 |
| 叠化 | `fade` | 新页渐显，海报可从轻微放大回到原尺寸 |
| 斜切 | `wipe` | 斜向裁切新页，内容保持正立 |
| 叠卡 | `stack` | 当前页缩小后退，新页倾斜入场 |

[Layer 属性](../components/mio-swiper-layer/types.ts)中，`fill` 默认关闭，开启后绝对定位并铺满最近的定位容器。`factor` 默认 1，只作用于平移。设为 0 时内容仍会被页边裁切。`scale` 和 `opacity` 均为 `[居中, 离开一页]`，默认 `[1, 1]`，缩放大于 0，透明度限制在 0～1。叠化和斜切中设置 `:opacity="[1, 0]"` 可让前后两段文字错开。图层提供默认插槽，`root-class`、`root-style` 设置布局和层级，变换与透明度由 Motion 写入。

## 普通轮播与日历

图片列表传 `:count="items.length"`。有界区间沿用日历的调用方式。最少只需提供逻辑页、区间、高度和默认插槽。

```vue
<mio-swiper v-model="month" :min="1" :max="12" :height="144">
  <template #default="{ index }">
    <text class="mio-t-3xl">{{ index }} 月</text>
  </template>
</mio-swiper>
```

[日历](../components/mio-calendar/mio-calendar.uvue)的日期主网格和年份列表均按 `position` 缓存数据，点击时按 `index` 校验。窗口同时最多保留三个页位，内容复用时同一位置可能显示别的项目。需要重置内部状态时，将业务键放在插槽中的子组件上。视频等高开销内容可让邻页仅展示封面，落稳且页面可见时再起播。

## Tabs 联动

为每个轮播调用一次 [`usePagerLink()`](../shared/mio/pager-link.ts)，把同一个对象传给两个组件的 `pager`。保持两边的 `v-model` 指向同一份选中状态，标签值和数字页号的转换由页面决定。无须包裹组件，也无须在页面中转动画进度。

下面使用发布包的入口。本仓库的[月份示例](../pages/component/swiper.uvue)从 `@/shared/mio/pager-link` 导入。

```vue
<template>
  <mio-tabs v-model="tab" :options="months" :pager="pager" />
  <mio-swiper v-model="month" :pager="pager" :min="1" :max="12" :height="144"
    :page-gap="12" indicator="dots" indicator-position="bottom">
    <template #default="{ index }">
      <text class="mio-t-xl">{{ index }} 月</text>
    </template>
  </mio-swiper>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePagerLink } from '@/uni_modules/mio-ui/index'

const pager = usePagerLink()
const month = ref(6)
const months = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: (i + 1) + ' 月' }))
const tab = computed({
  get: () => String(month.value),
  set: (value: string) => { month.value = Number(value) }
})
</script>
```

[Tabs](./mio-ui.md#标签栏动效与轮播联动) 的可选项按顺序对应各页。禁用项保留宽度并跳过编号，可用数量要与轮播页数一致。页数不符、尚未量测或移除轮播时，Tabs 使用自身的选中值和独立场景。动态频道按稳定的 `value` 保留选中项。页数变化会自动重设窗口，等量重排或替换时请像 [Tabs 示例](../pages/component/tabs.uvue) 那样更新 `reset-key`。仅改标题可继续当前手势。

共享场景以第一页为 0，6 月到 7 月的中点是 5.5。跨多页和循环首尾在实际序号间插值，内容只移动一屏。拖动内置指示器时，`pager.preview` 给出从 0 开始的整数预览序号，松手后恢复为 `null`。只需显示临时读数时可直接用它。

默认标题跟随页面在同一场景着色。自定义 `#item` 的 `weight` 和 `color` 需要向模板回传位置。需要自行处理连续进度时，仍可显式监听 `@progress`。旧接法继续支持 `@progress="progress = $event"`、`@settled="progress = null"` 和 Tabs 的 `:progress="progress"`。传入有限数值期间优先使用该位置，清空后恢复共享场景。

## 页间距与边界

卡片有圆角时可以设 `:page-gap="12"`。停下时页面仍占满窗口，拖动时相邻两页之间露出 12px 的底色。给每页内容设置圆角，外层用 `root-class` 或 `root-style` 裁切即可。全屏海报和日历默认相接。页间距作用于平移及其视差图层，叠化、斜切、叠卡保持覆盖。

非循环首尾向外拖时，当前页随手指移动并逐渐增加阻力，松手回弹，可以中途反抓。Tabs 和指示器停在边界，不会请求不存在的页。用 `:bounce="false"` 关闭。

## 翻页指示器

- `indicator="dots"` 和 `indicator="line"` 随页面进度伸缩。循环首尾或远跳时在两端淡入淡出。`indicator="number"` 复用 CountTo 滚动当前页，快速预览时数字直接跟随。
- `indicator-position` 选 `top`、`bottom`、`left`、`right`。两侧的刻度竖排，数字保持正向可读，拖动方向由指示器位置决定，与页面翻页方向独立。
- 最多完整展示 12 个刻度。容不下时按可用长度显示 7 格或 5 格的移动窗口，继续缩短会切到数字。数字宽度仍不够时只显示当前页。
- 按住指示器后沿排列方向拖动，跨档立即预览，松手只请求最终页。按下会暂停自动播放，取消则恢复原页。关闭 `indicator-draggable` 后仍可滑动画面。自定义 `#indicator` 由调用方处理布局和交互。
- 到首尾后继续向外拉，指示器整体随手指移动，受力端伸得更远，刻度间距随之拉开。松手后一起回弹。圆点保持正圆，短条保持原长，高亮与对应刻度对齐。数字模式下读数跟随背景移动，字形不变。循环轮播的指示器也有首尾。关闭 `bounce` 或启用减少动态效果时停用越界反馈。
- 仅在拖动内置指示器切换预览页时轻震一次。停留在同一页、越界继续拉、松手确认同一页、滑动画面和自动播放都不会触发。可用 `:haptic="false"` 关闭。Web 无震动，其他端以设备支持和系统设置为准。

## 原生跟手与回退

更新 `mio-native-motion` 后，重新编译并安装包含新版原生插件的基座或 App。页面不需要新增属性或监听触摸事件。

在支持的 Android、iOS 和鸿蒙基座上，Motion 跟踪首指、判定方向、采样速度，并将位移直接交给页和图层共用的场景。轻点和垂直于翻页方向的滚动不会打断吸附。松手后仍由 Swiper 处理边界、受控确认和回位。Web、微信小程序及缺少相应能力的旧基座沿用原来的脚本输入。

在原生跟手路径上，默认标题配合 `pager` 且未订阅 `progress` 时，拖动画面的轮播手势只回传操作阶段。内置指示器用独立触摸区跟踪按压和位移，跨页时通知脚本替换预览内容。若旧基座拒绝组合场景，页面和标题一起回到脚本时钟。加载内容等工作放到 `change` 或 `settled`。

HBuilderV 5.41 的 Android 运行时仍需由元素监听转交首指坐标。默认联动省去的是逐帧 `progress` 和标题栏 `scroll` 回传。横向视口支持同步滚动时，标题栏和指示条在同一帧更新。详见 [Android 真机对照](./mio-component-polish.md#android-低端机对照)。

## 属性与配置

[类型定义](../components/mio-swiper/types.ts)包含 `MioSwiperProps`、插槽参数、事件负载和 `MioSwiperExpose`。

| 属性 | 默认与约定 |
| --- | --- |
| `v-model` | 数字逻辑页号。省略时由组件维护，初始为起始页。外部越界值按最近合法页显示 |
| `pager` | 可选的 `MioPagerLink`，用于与 Tabs 共享场景。一个连接对应一个 Swiper |
| `count` 或 `min`、`max` | `count` 优先，从 0 起，0 仅挂载空态。区间含两端，`min` 默认 0，允许负数。`max < min` 时保留起始页 |
| `reset-key` | 可选的字符串或数字。值变化时取消旧手势和过渡，直接定位当前页并重新计算自动播放等待时间。不会发出改选请求 |
| `height`、`fullscreen` | 常规模式传 px 数字或 `'100%'`，百分比需父级有明确高度。全屏优先，采用当前页面可用窗口高度，保留系统栏，安全区留白由页面处理 |
| `vertical`、`circular`、`swipeable` | 默认横向、有界、可拖动。关闭手势仍能由外部值、实例方法和自动播放翻页 |
| `bounce`、`page-gap` | 首尾回弹默认开启，作用于非循环画面和内置指示器。页间距默认 0，单位 px，最大一页 |
| `effect`、`duration` | 默认 `slide`、260ms，时长 0 立即落稳。松手按剩余距离缩短吸附时间 |
| `autoplay`、`interval`、`paused` | 默认不开启，落稳后停留 3000ms。按住、翻页、离屏、隐藏和暂停时停止计时，恢复后重新计时。非循环末页停止 |
| `indicator` | 默认 `none`。`dots` 圆点、`line` 短条、`number` 数字。少于两页时不显示 |
| `indicator-position` | 上下左右分别为 `top`、`bottom`、`left`、`right`。省略时点线在底部居中，数字在右下角 |
| `indicator-draggable` | 默认开启。`swipeable` 关闭时同时停用 |
| `haptic` | 默认开启。拖动内置指示器换页时轻震，继承公共和 Swiper 配置 |
| `motion`、`frame-rate` | 继承应用及最近局部配置。`full` 或 `essential`，刷新率偏好为 `system` 或 `maximum` |
| `root-class`、`root-style` | 应用于最外层容器，高度通过 `height` 或 `fullscreen` 设置 |

应用在 `createMio` 中设置，局部通过 [ConfigProvider](../components/mio-config-provider/README.md) 覆盖，实例显式属性优先。

```ts
app.use(createMio({
  swiper: {
    motion: 'full', bounce: true, indicatorDraggable: true, haptic: true,
    platform: { 'app-ios': { frameRate: 'maximum' } }
  }
}))
```

系统减少动态效果或 `motion="essential"` 生效时保留跟手平移与吸附，停用回弹、特殊转场、图层动画以及指示器的装饰动效。刷新率传给支持该偏好的 Motion 场景，实际帧率受系统和设备影响。布局、单次时长、自动播放、页码和图层参数由实例决定。

## 插槽、事件和方法

| 插槽 | 参数 |
| --- | --- |
| 默认 | `{ index, position, active }`，逻辑页号、复用位置、是否正在展示。拖动指示器时 `active` 和 `#overlay` 跟随预览 |
| `#overlay` | `{ index, count }`，固定在翻页区上方，整个轮播一份 |
| `#indicator` | `{ index, current, count, goTo }`，优先于内置指示器。`current` 从 1 开始，`goTo` 接收逻辑页号 |
| `#empty` | 无参数，数据为空时保留容器尺寸 |

| 事件 | 触发时机及参数 |
| --- | --- |
| `drag-start`、`drag-end` | 确认主轴后发出起拖时的页号。结束发 `{ index, cancelled }`，`index` 为起拖页 |
| `update:modelValue`、`change` | 请求换页时依次发出同一个数字页号，外部修改页码不回发。父级未接受时回到受控页 |
| `progress` | 以 0 为起点。滑动画面时连续变化，拖动指示器时按预览档变化。避免在回调中重建页面内容 |
| `settled` | 最终落稳的逻辑页号，含取消、拒绝回位及外部定位。被新操作接管的旧动画不再通知 |

通过 `ref` 调用 `prev()`、`next()` 或 `goTo(index, animated = true)`。非循环边界不前进，`goTo` 越界时取最近合法页。外层布局改变或隐藏后重新显示时，可调用 `refresh()` 主动量测。
