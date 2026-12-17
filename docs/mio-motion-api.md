# Mio Motion API

0.1.0 · iOS 打样 · [实施与验证](./mio-motion.md) · [类型定义](../shared/mio/motion/types.ts) · [调试页](../pages/component/motion.uvue)

Mio Motion 将一组目标、时间关系和结束条件交给同一个执行器。iOS 标准版优先提交 Core Animation，手势在 UIKit 里联动多个图层。需要真实布局、格式化或绘制时共用脚本时钟。调用方可以查询实际路径。

## 安装与入口

本仓库直接使用源码，不需要构建或安装生成包。

```ts
import { createMotion, motion } from '@/shared/mio/motion/index'
import type { Playback, MotionProps } from '@/shared/mio/motion/index'
```

使用 [Mio UI 发布包](./mio-ui.md#在新项目里使用)时，`npm run mio:build` 已随 UI 生成同版的 `mio-motion`。完整复制该版的 `uni_modules/` 即可。单独使用 Motion 时执行 `npm run motion:build`，从下表选择一个版本，将其中的模块复制到目标工程同名目录。

| 版本 | 生成目录 | 内容 |
| --- | --- | --- |
| Lite | `dist/motion/lite/uni_modules/` | 只需 `mio-motion`，走通用实现 |
| 标准版 | `dist/motion/standard/uni_modules/` | `mio-motion` 与 `mio-native-motion`。iOS 首次使用和原生源码变更后重新编译包含插件的基座 |

外部工程改从 `@/uni_modules/mio-motion/index` 导入。同一个应用只使用一个入口，确保节点写入权由同一份模块管理。Motion 不依赖 Vue、业务代码或 Mio UI。标准版需要插件源码参与构建。即使编译时带上了插件源码，运行基座也可能尚未包含插件，这时会自动改用通用实现。

## 最小用法

一次性调用用 `motion`。组件、页面和弹层优先 `createMotion()`，使批量清理只影响自己的播放和手势。所有示例中的节点均指已挂载的 `UniElement`。在 Vue 工程可从模板引用取得。

```vue
<template>
    <view ref="panel" :flatten="false">
        <text>已保存</text>
    </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { createMotion } from '@/shared/mio/motion/index'

const fx = createMotion()
const panel = shallowRef<UniElement | null>(null)

onMounted(() => {
    if (!panel.value) return
    fx.fromTo(panel.value, { y: 16, opacity: 0 }, {
        y: 0, opacity: 1, duration: 240, ease: 'ease-out'
    })
})
onBeforeUnmount(() => fx.dispose())
</script>
```

把变换交给独立的外层 `view`。避免模板、CSS 动画和 Motion 同时写它的 `transform` 或 `opacity`。iOS 的阴影可能挂在独立图层上，建议将 `box-shadow` 放在运动容器内部。隐去页面时根据交互需要暂停播放或销毁实例。示例页离开时直接卸载当前组，返回时重新初始化。

## 显隐组件试用

[`mio-motion-transition`](../components/mio-motion-transition/mio-motion-transition.uvue) 已加入 Mio UI 两版清单，供 [Modal](../components/mio-modal/mio-modal.uvue)、`Modal.show()` 和 [Calendar](../components/mio-calendar/mio-calendar.uvue) 共用。可在「组件 → 基础 → 显隐过渡」与原版对照。单独构建的 Motion 包只提供引擎及对应平台实现。

```vue
<mio-motion-transition :show="visible" name="modal"
    @enter="onEnter" @after-leave="finishClose">
    <view><text>已保存</text></view>
</mio-motion-transition>
```

- `show` 默认为 `false`，由外层控制。容器按需挂载默认插槽，退场中重开保留同一份内容，从当前画面折返。完成退场才移除内容。
- `name` 在本次挂载时确定。默认 `modal` 入场 320ms、退场 280ms，退场缩放在前 120ms 完成。`fade` 为 200ms / 180ms，`slide-bottom` 为 360ms / 300ms，滑动距离取容器实际高度。需要切换预设时先结束这一轮或切换组件的 `key`。
- `enter` 和 `leave` 默认均为 `true`，可分别设为 `false` 跳过动画。`fullscreen` 默认关闭，开启后容器固定铺满页面。定位、触摸拦截和业务关闭逻辑由外层处理。
- **`enter` 事件在入场起播时发出**，跳过时立即发出。可用于开放交互和同步启动遮罩。`after-leave` 只在当前退场完成或直接移除时发出一次。卸载组件时取消播放，旧的量测、完成和失败通知失效。

实际播放路径和遮罩同播开关仅供[对照页](../pages/component/motion-transition.uvue)使用。普通用法无需单独创建 Motion 实例。详见[弹窗验证记录](./mio-motion.md#弹窗与显隐过渡)。

同一张[内部策略表](../components/mio-motion-transition/presets.ts)还提供 `rotate`、`mirror`、`move` 和 `reset`。这四个预设通过 `playMotion(fx, name, render)` 把缓动后的进度交给调用方，返回取消函数。组件的 `name` 属性仍只接受 `modal`、`fade` 和 `slide-bottom`。

## 描述动作

| 调用 | 返回 | 语义 |
| --- | --- | --- |
| `fx.set(target, props)` | `Playback` | 同步设置并记住状态，路径为 `instant` |
| `fx.to(target, to)` | `Playback` | 从 Motion 掌握的当前值开始 |
| `fx.fromTo(target, from, to)` | `Playback` | 显式起点，适合首次出场或使用外部量测值 |
| `fx.keyframes(target, frames, timing?)` | `Playback` | 至少两帧。默认等距，指定 `offset` 时从 0 严格递增至 1，每一帧的 `ease` 控制到达该帧的区间 |
| `fx.timeline(options?)` | `Timeline` | 链式编排，调用 `play()` 才提交，可再次播放 |
| `fx.bindDrag(area, options)` | `DragHandle` | 在命中区域绑定单指拖动，联动一个或多个目标 |
| `fx.effect(initial, write)` | `MotionEffect` | 给可复用的数值、文字或绘制适配器登记写入函数 |
| `fx.dispose()` | `void` | 取消本实例的在途播放，解除手势和时钟订阅。可重复调用，之后可以开始新一轮 |

`target` 支持单节点、数值效果或非空目标数组。时间用毫秒，位置与尺寸用逻辑 px，角度用度。所有时长和位置参数要求有限数字，时长不能为负。

| 属性 | 取值与初始值 |
| --- | --- |
| `x`、`y`、`rotate` | 默认 0，按平移、旋转、缩放的顺序合成变换 |
| `scale`、`scaleX`、`scaleY` | 默认 1。`scale` 同时设置两个轴，显式轴值优先 |
| `opacity` | 限制在 0 到 1，先读已知值，再读样式，缺省为 1 |
| `width`、`height`、`borderRadius` | 非负像素。首次写入时可用 `set` 或 `fromTo` 指定起点 |
| `color`、`backgroundColor` | 十六进制 RGB / RGBA，支持 3、4、6、8 位。按通道插值 |
| `value` | 只用于数值效果。样式与数值效果可以编排在同一时间线上 |

Motion 不解析已有的任意变换矩阵，不自动量测 `auto`、百分比或整页布局。首次调用时已有变换需要显式告知 Motion。布局变化可在外部异步量测后传入数值。收展样例把内容裁切在外层，过渡外层的真实 `height`，下方节点按文档流移动。布局成本需要单独核对。

### 时间与曲线

- `duration` 默认 300，`delay` 和 `stagger` 默认 0。`stagger` 为数组中相邻目标起跳的间隔，单轮时长包含最后一个目标的延时。
- `ease` 默认为 `'ease-out'`。可选 `'linear'`、`'ease'`、`'ease-in'`、`'ease-in-out'`、`'outCubic'`，或四个控制点数值组成的贝塞尔数组，两个横坐标均须落在 0 到 1。
- 弹簧用 `ease: { stiffness: 260, damping: 18, velocity: 0 }`。单位质量，刚度为正，阻尼非负，速度是每秒运动的归一化距离。按显式时长结束，最后 20% 平滑消除弹簧尚未衰减的位移，避免末帧跳变。强阻尼、低刚度时需要给足时间。
- `repeat` 表示额外重复几轮，默认 0，-1 为无限循环。`yoyo: true` 让奇数次重复反向。一次往返写成 `repeat: 1, yoyo: true`。零时长不允许无限重复。

### 串行、并行和交错

```ts
const intro = fx.timeline({ onComplete: entered, onCancel: interrupted })
    .set(mask, { opacity: 0 })
    .to(mask, { opacity: 1, duration: 200 }, 0)
    .fromTo(panel, { scale: 1.18 }, {
        scale: 1, duration: 320, ease: [.33, .9, .6, 1]
    }, 0)
    .keyframes(stars, [
        { y: 0, scale: 1 },
        { y: -7, scale: 1.15, offset: .4 },
        { y: 0, scale: 1 }
    ], { duration: 420, stagger: 70 })

const playback = intro.play()
```

链式方法的最后一个参数 `at` 是从整条时间线起点算起的毫秒位置。省略时从已编排的最远终点串接。上例遮罩与面板同时开始，第一个星标在 320ms 时起跳。重复、往返和回调属于整条时间线。独立的 `to`、`fromTo` 与 `keyframes` 可以把它们直接写进目标参数或时间参数。

同一条时间线同一属性不能重叠。不同轴可以并行。跨播放任务时，位置、旋转和缩放算同一个变换通道。新任务占用旧任务的任一通道时，整组旧任务取消，隐式起点取交接时的位置。仅改变透明度可以和另一条只做变换的任务共存。程序参数不合法时同步抛错，先校验再接管。

## 播放控制和诊断

```ts
const job = fx.to(panel, {
    x: 160, duration: 480, ease: { stiffness: 260, damping: 18 },
    onFallback: reason => console.log(reason),
    onError: reason => console.error(reason)
})
job.pause()
job.seek(120)
job.reverse()
job.resume()
```

- `pause()` 保留位置，`resume()` 继续，`reverse()` 翻转方向。已暂停时反向仍保持暂停。`seek(ms)` 传入包含重复轮次的绝对毫秒数，维持原先的暂停或运行状态。
- `cancel()` 保留当前画面，只触发 `onCancel`。`finish()` 立即到当前方向的终点，只触发 `onComplete`。无限循环手动收尾时，正放去单轮终点，反放回单轮起点。终态不能再操控，重播从时间线重新 `play()`。
- `state` 为 `running`、`paused`、`finished`、`cancelled` 或 `failed`。`duration` 是单轮时长，`time` 是考虑往返方向的当前轮位置。零时长可能同步完成，回调中避免读取尚未完成赋值的句柄变量。
- `path` 为 `ios`、`script` 或 `instant`。`reason` 提供选择通用路径或失败的原因。自动选择通用路径会通知 `onFallback`。写入不可恢复地失败会通知 `onError`。指定 `createMotion({ driver: 'script' })` 可做对照，主动选择通用实现不报回退。

iOS 可以整组执行已知的变换和透明度，普通补间提交端点和曲线。弹簧、多轴异步和大角度旋转按需要预采样。单通道超过 600 个关键点、存在中段离散跳变、负缩放或相邻采样角度相差至少 180°，都会整组使用通用时钟。需要数值绘制、颜色、圆角、布局或插件不可用时也走通用时钟。原生执行过程中丢失图层时按经过时间接续。已回退的任务不会因暂停、反向或跳转再次试探同一个插件。启动新任务时会重新选择。

首版保留整组回退，范围限定在一次播放任务。例如一次 `timeline.play()` 同时改变遮罩透明度和内容高度，两者都会由 Motion 内部的脚本时钟推进。其他独立任务仍可走原生路径。页面无需判断平台或另写一套逐帧逻辑。

## 拖动联动

```ts
const drag = fx.bindDrag(hitArea, {
    axis: 'x',
    range: [0, travel],
    initial: travel * .6,
    step: travel / 100,
    inertia: true,
    bindings: [
        { target: thumb, property: 'x', output: [0, travel] },
        { target: fill, property: 'x', output: [-travel, 0] }
    ],
    onChange(px) { showNumber(Math.round(100 * px / travel)) },
    onComplete(px) { commit(Math.round(100 * px / travel)) }
})
```

`travel` 是正的实际行程。把色条放在等宽的裁切容器里，使用同一个连续位置驱动把手与色条。拖动按手指位移相对抓取点计算。首版处理单指增量拖动和松手，不处理点轨跳转或多指缩放。

| 参数或回调 | 语义 |
| --- | --- |
| `axis`、`range` | 横向 `x` 或纵向 `y`。输入范围为递增的逻辑像素区间，反向输出可以交换 `output` 两端 |
| `bindings` | 指定节点、属性和输出区间。支持 `x`、`y`、`scale`、`rotate`、`opacity`，同节点的变换会合成 |
| `initial`、`step` | 默认从范围起点开始。步长默认为 0，按连续位置通知。指定步长后，画面依旧连续，值按档位通知 |
| `inertia`、`overshoot` | 默认不滑行、不越界。前者按 px/s 速度推算落点，后者为允许拉伸的最大像素数。越界拖动有阻尼，松手弹回 |
| `onStart`、`onChange` | 开始拖动、档位变化。没有实时读数需求时可不传 `onChange`，避免在手指移动时跨层传值 |
| `onRelease(value, velocity)` | 抬手时的位置对应值和速度，速度为 px/s。后续仍可能滑行 |
| `onComplete`、`onCancel` | 最终落位或系统取消。重新抓住滑行中的把手会中断旧提交，系统取消时复原抓取时的档位 |

`drag.active` 表示绑定仍有效，`drag.value` 是最近一次通知或外部设置的值。用 `drag.set(px)` 同步受控值，回写相同档位不会中断拖动。宽度变化时先用 `drag.dispose()` 解除绑定，再从 `drag.value` 取最后的档位并按新行程折算位置。手指移动阶段 iOS 在 UIKit 触摸回调中写入。只有松手后还有运动，才启动原生显示时钟。直接交给新的补间时，Motion 内部取回未按步长取整的连续位置。

## 数字、文字和自绘

```ts
// 在可复用的效果适配器里保存输出端，页面只需要更改目标。
const amount = fx.effect(25, value => painter.draw(value))
fx.to(amount, { value: 90, duration: 380, ease: 'outCubic' })
```

`effect` 保留当前数值，通过 `amount.value` 可读。初始值只做登记，首次显示由适配器或 `set` 完成。改目标时复用同一个效果对象。异步画布就绪后补画最新值。通用路径会在脚本中执行适配器，避免在里面量测布局、发起请求或派发重复的文案。参见[滚字和圆环适配器](../pages/component/motion/outputs.ts)及[评分接力](../pages/component/motion/recipes.ts)。

## 验证

- `npm run mio:test` 验证共享逻辑与页面生命周期，`npm run mio:check` 检查 Motion、UI 两套交付物各自的 Lite 和标准版。
- Mac 上安装 Xcode 并启动一个 iOS 模拟器后，运行 `npm run motion:test:ios -- booted`。也可以将 `booted` 换成目标模拟器 UDID。命令通过真实 API 生成参数，用 UIKit 宿主检查图层和手势逻辑，结束后卸载临时测试应用。该命令不覆盖 DCloud 桥接，完整链路另见[调试页验证记录](./mio-motion.md#验证记录)。
- 在组件菜单搜索 `motion`，同一组场景分别勾选参数、重复触发、切换路径和复位。脚本调用次数与真机触摸延迟分开记录。

## 待定取舍

1. **旧组件退役。** `mio-transition` 暂时保留，等裁剪器和验证码完成迁移及回归后再移除。
2. **覆盖与控制。** 同一节点的变换由一个任务独占，冲突取消旧任务整组。终态重播需要再次调用 `play()`。时间和位置沿用毫秒与逻辑 px。
3. **效果扩展。** 首版用数值适配器支撑滚字和绘制。淡入、弹窗和底部滑入先作为 UI 组件内部预设，供对照页复用。布局协调与 Tree 通知留给 Mio UI 内部，独立 API 仅处理明确给出的目标。
4. **遮罩同步。** 默认保留 iOS 图层播放面板，遮罩沿用自身进度。将遮罩数值轨道加入同一时间线需要整组走通用时钟。真机比较后再决定是否需要为遮罩增加原生联动能力。
