# Mio Motion 动效

Mio Motion 用同一套 TypeScript API 在 Android、iOS、鸿蒙、Web 和微信小程序上播放动画。调用方声明目标和时间关系，Motion 选择执行路径。引擎可独立于 Vue 和 Mio UI 使用。

## 选择入口

| 要实现的效果 | 建议用法 |
| --- | --- |
| 立即定位、复位 | `fx.set(node, props)` |
| 从当前位置继续移动，允许中途改目标 | `fx.to(node, props)` |
| 每次都从指定姿态开始 | `fx.fromTo(node, from, to)` |
| 弹跳、抖动、分段旋转 | `fx.keyframes(node, frames, timing)` |
| 多个动作串行、并行或交错 | `fx.timeline()` 编排后调用 `play()` |
| 滑块等单轴拖动 | `fx.bindDrag(area, options)` |
| 多个节点共享进度，按阈值响应或绑定二维手势 | `fx.value()` 与 `fx.scene()`，二维手势在场景中用 `s.pan()` |
| 渐变、遮罩、等长数字融合、定制绘制 | `fx.gradient()`、`fx.mask()`、`fx.morphText()`、`fx.effect()` |

## 安装与导入

Mio UI 完整包已包含 Motion。单独安装时，将 `mio-motion` 和 `mio-native-motion` 一起放入工程的 `uni_modules/`。App 需要编译原生插件，使用自定义基座时也要在插件更新后重新构建基座。

| 使用位置 | 导入路径 |
| --- | --- |
| 安装 Mio UI 或独立 Motion 的工程 | `@/uni_modules/mio-motion/index` |
| 本仓库开发与调试 | `@/shared/mio/motion/index` |

同一应用只引用一份引擎，确保所有实例共享节点写入记录。公开方法和类型都从 [index.ts](./index.ts) 导入，参数与返回值见 [types.ts](./types.ts)。

## 第一个动画

下面的 uni-app x 组件在挂载后让卡片上移 12px 并淡入。组件持有自己的实例，卸载时统一清理。

```vue
<template>
    <view ref="card" :flatten="false">
        <text>已保存</text>
    </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { createMotion } from '@/uni_modules/mio-motion/index'

const card = shallowRef<UniElement | null>(null)
const fx = createMotion()

onMounted(() => {
    const node = card.value
    if (!node) return
    fx.fromTo(node, { y: 12, opacity: 0 }, {
        y: 0, opacity: 1, duration: 220, ease: 'ease-out'
    })
})

onBeforeUnmount(() => fx.dispose())
</script>
```

- 需要直接操作样式的 App 节点建议设置 `:flatten="false"`。使用 `v-if` 时等新节点挂载后再播放，移除旧节点前先释放相关任务。
- 短时、独立的操作也可以使用共享实例 `motion`。组件只取消自己保存的播放句柄。调用 `motion.dispose()` 会清理所有使用该共享实例的任务。
- 时间用毫秒，位移和尺寸用逻辑 px，角度用度。默认时长 300ms，缓动为 `ease-out`。传入有限数值，`auto` 和百分比尺寸先由调用方量测并换算。

## 让多个动作正确配合

### 位置、旋转和缩放共用 transform

同一节点的 `x`、`y`、`rotate`、`scale`、`scaleX`、`scaleY` 共用一个变换通道。**新任务占用旧任务的任一通道，会取消整组旧任务**，包括其中的其他节点。只有透明度的任务可以和只有变换的任务并行。

下面的示例沿用上面的 `fx`，假设目标节点已挂载。位移和缩放同时开始，各自使用不同的时长。

```ts
fx.set(label, { opacity: 0 })
const intro = fx.timeline()
    .fromTo(panel, { y: 24 }, { y: 0, duration: 240 }, 0)
    .fromTo(panel, { scale: 0.96 }, { scale: 1, duration: 180 }, 0)
    .to(label, { opacity: 1, duration: 120 }, 120)

const job = intro.play()
```

最后一个参数是相对时间线起点的毫秒数，省略时接在已有动作之后。同一属性的时间区间不能重叠。示例中的文字在第 120ms 开始淡入，整组在第 240ms 完成。

**已有 CSS 变换时分层处理。** Motion 不解析任意已有矩阵。需要同时保留静态居中、镜像和动态旋转时，可以让外层交给 Motion 旋转，内层保留 CSS 变换。避免模板绑定、CSS 过渡和 Motion 同时改写同一属性。

### 多个节点共享一个进度

用同一实例创建运动值和场景。下面的进度从 0 到 1，同时控制面板位移和遮罩透明度。

```ts
const progress = fx.value(0)
const scene = fx.scene(s => {
    s.bind(panel, { y: progress.map([0, 1], [24, 0]) })
    s.bind(mask, { opacity: progress.mul(0.4) })
})

progress.to(1, { duration: 240 })
```

- `s.bind` 绑定表达式。直接传 `progress.value` 只会得到声明时的数字。
- `s.bind(label, { color: s.mixColor('#667085', '#2457db', progress) })` 让文字随进度变色。背景用 `backgroundColor`。两个属性都接受固定的十六进制 RGB 或 RGBA 颜色。混色进度限制在 0 到 1，透明度也参与插值。App 更新原生插件并重编基座后可在原生场景执行，Web 和微信使用通用时钟。
- 滚动容器可用 `s.bind(viewport, { scrollLeft: progress.mul(240) })` 水平移动 240 逻辑 px，垂直方向用 `scrollTop`。每个方向独立写入。需要手动拖动时先停下驱动滚动的运动值，恢复时用实际偏移换算起点。微信从 `@scroll` 取偏移。App 更新原生插件并重编基座后可在原生场景执行，Web 和微信使用通用时钟。
- 中途收起可调用 `progress.to(0)`。需要停止并立即赋值时用 `progress.set(0)`。连续两次改值会同步生效，阈值回调可能观察到中间状态。
- 尽量把共享同一输入的节点放入同一场景。跨场景共享可能使整组切回脚本时钟。只需要响应越界或跨档时，优先使用 `s.on` 或 `s.onStep`，避免逐帧读取快照。
- 单独拆除绑定时调用 `scene.dispose()`。运动值可以继续供其他场景使用，确定不再播放时调用 `progress.stop()`。整个组件卸载时统一调用 `fx.dispose()`。

## 播放控制与清理

| 操作 | 行为 |
| --- | --- |
| `job.pause()` / `job.resume()` | 暂停并保留位置，随后继续 |
| `job.reverse()` | 翻转方向。暂停中调用仍保持暂停 |
| `job.seek(ms)` | 跳到包含重复轮次的绝对时间，保留播放或暂停状态 |
| `job.cancel()` | 保留当前画面，触发 `onCancel`。需要复位时再用 `fx.set()` |
| `job.finish()` | 到达当前方向的终点，触发 `onComplete` |
| `fx.dispose()` | 清理本实例的播放、场景、手势、绘制层和时钟订阅 |

终态句柄不能重播。时间线可再次调用 `play()` 获取新句柄。零时长动作可能同步完成，避免在回调里读取尚未赋值的句柄。快速开关弹层时，只让当前轮次的退场完成回调移除节点，避免旧回调误关刚打开的内容。

## 循环、离屏与功耗

```ts
const spin = fx.fromTo(icon, { rotate: 0 }, {
    rotate: 360, duration: 1000, ease: 'linear', repeat: -1
})
```

`repeat` 表示额外重复次数。无限循环用 `-1`，一次往返用 `repeat: 1, yoyo: true`。匀速整圈直接声明起止角度即可。

1. **由宿主管理可见性。** 页面隐藏或节点离屏时暂停。重新可见时，仅恢复由可见性逻辑暂停、且业务仍需要的任务。保留用户手动暂停和取消的选择。
2. **结束时释放。** 暂停仍保留任务和通道。停止展示后取消循环，移除单独创建的手势或绘制层时调用其 `dispose()`。减少动态效果时可直接呈现静态内容。
3. **优先使用变换和透明度。** 只想移动画面时用 `x`、`y`。需要后续内容随文档流移动时再改变宽高。布局属性、颜色或自定义逐帧绘制可能让整组回退到脚本执行。
4. **保留默认刷新率。** 默认 `system` 跟随系统。确有需要时给单次任务指定 `frameRate: 'maximum'`。实际刷新率由系统决定。全局 `setMotionFrameRate()` 会影响其他调用，临时切换后用返回的旧值恢复。帧间隔统计只在测量时开启。

## 跨端诊断

先看 `job.state`、`job.path` 和 `job.reason`。场景也提供 `scene.active`、`scene.path` 和 `scene.reason`。

| 现象 | 检查与处理 |
| --- | --- |
| 路径为 `script` | 通用时钟仍可正常播放。查看 `reason`，确认整组是否包含布局、绘制或平台不支持的轨迹 |
| 路径为 `instant` | 检查是否为无等待的零时长操作 |
| App 没走原生路径 | 核对插件与基座版本、目标是否挂载、节点是否被扁平化。绘制层未激活时保留可读的原文或目标数字 |
| Web 联动回退 | 核对节点是否在同一文档、是否支持 Web Animations，以及表达式是否包含条件跳变或动态除数 |
| 微信旋转回退或拖动无响应 | 连续纯旋转可分段过渡。往返循环、复杂复合变换或非线性段中途接续可能回退。视图层手势还需在同一组件内接好 WXS 与模板事件 |
| 动画中断 | 检查节点是否卸载、同一通道是否被新任务接管，以及宿主是否重新写入样式 |

自动回退可通过播放选项 `onFallback` 记录原因。使用 `createMotion({ driver: 'script' })` 可以在同一设备上强制走脚本路径做对照。参数错误可能同步抛出，运行中不可恢复的写入失败通过 `onError` 处理。
