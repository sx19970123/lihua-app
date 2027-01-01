# Mio Motion API

0.1.0 · Android、鸿蒙、iOS、Web、微信小程序 · [实施与验证](./mio-motion.md) · [类型定义](../shared/mio/motion/types.ts) · [调试页](../pages/component/motion.uvue)

Mio Motion 将一组目标、时间关系和结束条件交给同一个执行器。Android 用 Kotlin 随显示时钟更新 View，鸿蒙用 ArkTS 和 DisplaySync 驱动元素与独立绘制层，iOS 优先提交 Core Animation，Web 使用 Web Animations，微信小程序使用视图层过渡和 WXS 手势。单纯移动[渐变或遮罩](#渐变与遮罩)可走平台动画。[数字融合与前景虚化](#数字融合与前景虚化)在 Android 使用 Canvas，在 iOS 由 Metal 绘制，在 Web 和微信使用 Canvas 2D。真实布局、格式化与自定义回调共用脚本时钟。调用方可以查询实际路径。

首版提供三种联动入口。给一组已知目标编排动作时用 `timeline`，单轴拖动与简单映射用 [`bindDrag`](#拖动联动)。多个节点需要共享进度、手势或条件时，用 [`fx.scene`](#共享运动值与多节点绑定) 声明整组关系。支持[二维手势与松手决策](#二维手势与松手决策)。[平台表](./mio-motion-scene.md#五端执行与回退)列出了哪些计算能交给执行端。

## 安装与入口

首次接入可先阅读 [Motion 快速上手与使用注意事项](../shared/mio/motion/README.md)，了解节点挂载、动画接管、离屏暂停和释放方式。

本仓库直接使用源码，不需要构建或安装生成包。

```ts
import { createMotion, motion } from '@/shared/mio/motion/index'
import type { Playback, MotionProps } from '@/shared/mio/motion/index'
```

使用 [Mio UI 发布包](./mio-ui.md#在新项目里使用)时，`npm run mio:build` 已包含 Motion 和所需插件，直接使用 `dist/mio/uni_modules/` 中的模块。

单独使用 Motion 时执行 `npm run motion:build`，将 `dist/motion/uni_modules/` 中的 `mio-motion` 与 `mio-native-motion` 一起复制到目标工程的 `uni_modules/`。Android、鸿蒙和 iOS 均需让插件源码参与编译，使用自定义基座时同步更新基座。

外部工程改从 `@/uni_modules/mio-motion/index` 导入。同一个应用只使用一个入口，确保节点写入权由同一份模块管理。Motion 不依赖 Vue、业务代码或 Mio UI。运行基座缺少插件时，普通轨道自动改用通用实现，无法绘制的渐变和文字遮罩保留原样。数字融合返回未激活的句柄，由调用方显示完整目标数字。

### 刷新率策略

Motion 提供全局和单次调用两种配置。**默认 `system`，交给系统动态调度**，不指定最低档，也不把帧率限制在 60 Hz。需要优先申请屏幕支持的最高刷新率时选 `maximum`。实际频率由系统决定。

```ts
import { motion, setMotionFrameRate } from '@/uni_modules/mio-motion/index'

// 可选。应用需要全局优先高刷时，在启动时设置一次。
setMotionFrameRate('maximum')

// 继承全局配置。
motion.to(panel, { x: 100, duration: 240 })

// 仅这次淡入沿用系统调度。
motion.to(title, { opacity: 1, duration: 160, frameRate: 'system' })
```

| 作用范围 | 用法 |
| --- | --- |
| 全局 | `setMotionFrameRate('maximum')` 或 `setMotionFrameRate('system')` 返回前一次策略。已提交的动画不会重启。Slider、Switch 等内部未指定偏好的调用自动继承 |
| 单次播放 | 在 `to`、`fromTo` 目标参数或 `keyframes` 的时间参数中传 `frameRate` |
| 整条时间线 | `motion.timeline({ frameRate: 'maximum' })`，同一时间线的各段共享调度 |
| 手势与联动 | `bindDrag` 的选项和 `scene` 的第二个参数支持 `frameRate`，包括场景内的二维手势与松手动画 |

单次选项只影响本次请求，省略即继承全局值。同一屏幕由所有窗口和动画共享，单次 `system` 只表示本次不单独申请高刷。其他任务和全局窗口偏好仍可能让屏幕以高刷新率运行。示例见[管道回放](../laboratory/motion/pipe-motion.uvue)。

Android 和鸿蒙在整组时间线等待时释放本次连续帧和高刷请求。普通跟手直接随输入事件更新。显式申请高刷或开启帧间隔统计会带来额外显示回调，性能对照时应保持配置一致。详见[性能与功耗专项](./mio-motion.md#性能与功耗专项)。

**Android**在播放、跟手或收尾期间才请求高刷。按当前分辨率下的最高显示模式选取目标值。Android 15 起使用 [View.setRequestedFrameRate](https://developer.android.com/reference/android/view/View#setRequestedFrameRate(float))，更早版本在能定位所属窗口时使用 [preferredRefreshRate](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#preferredRefreshRate)。失焦或同一目标的最后一个请求结束时归还偏好，避免覆盖宿主随后设定的新值。系统决定实际刷新率。当前只在 [60 Hz 手机](./mio-motion.md#android-真机验证)验证了默认路径和开关切换。

**iOS**从 iOS 18 起，全局 `maximum` 为每个前台窗口场景登记一个被动的 [UIUpdateLink](https://developer.apple.com/documentation/uikit/uiupdatelink/preferredframeraterange)，窗口失活时解除。切换全局 `system` 会撤销窗口偏好。静止时没有常驻的连续帧请求。

选用 `maximum` 时，iOS 15 起原生动画组和显示时钟按屏幕上限设置首选刷新率。手势接管后使用 [UIUpdateLink 连续更新](https://developer.apple.com/documentation/uikit/uiupdatelink/requirescontinuousupdates)，iOS 15–17 使用 [CADisplayLink](https://developer.apple.com/documentation/quartzcore/cadisplaylink/preferredframeraterange)。松手、取消或停止移动约 160ms 后解除，下一次移动重新请求。手势按坐标直接提交。

在 iPhone 上，将 `CADisableMinimumFrameDurationOnPhone` 以布尔值 `true` 合并到项目根目录的 [Info.plist](../Info.plist)，重新打包含插件的基座。参见 [uni-app x 的 iOS 打包配置](https://doc.dcloud.net.cn/uni-app-x/collocation/app-nativeresource-ios.html)。选择 `maximum` 时，120 Hz 屏幕的请求范围是 80–120 Hz，首选 120 Hz。60 Hz 屏幕沿用默认范围。实际帧率受负载、低电量模式和温度等条件影响，详见 [Apple ProMotion 指南](https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays)。

**鸿蒙**使用共享的 [DisplaySync](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionClock.ets)。选择 `maximum` 时向系统申请 60 至 120 Hz 的期望范围。实际频率由系统决定。最后一项任务停止或窗口隐藏后解除帧订阅。回调频率只反映调度，不能推算已经上屏的帧数。

Web 和微信小程序保留现有调度。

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

Mio UI 的[公开动效预设](./mio-motion.md#动效组件的公开范围)只保留 `mio-motion-transition`。滑块联动、开关形变、树节点收展等由各组件内部编排。使用这些组件的页面无需额外包裹动效标签。

[`mio-motion-transition`](../components/mio-motion-transition/mio-motion-transition.uvue) 已加入 Mio UI 发布清单，供 [Modal](../components/mio-modal/mio-modal.uvue)、`Modal.show()`、[Calendar](../components/mio-calendar/mio-calendar.uvue)、[ImageCropper](../components/mio-image-cropper/mio-image-cropper.uvue) 和应用侧的[验证码](../components/captcha/index.uvue)共用。可在「组件 → 基础 → 显隐过渡」与原版对照。单独构建的 Motion 包只提供引擎及对应平台实现。

```vue
<mio-motion-transition :show="visible" name="modal"
    @enter="onEnter" @after-enter="measure" @after-leave="finishClose">
    <view><text>已保存</text></view>
</mio-motion-transition>
```

- `show` 默认为 `false`，由外层控制。退场中重开保留同一份插槽和输入，从当前画面折返。完整退场后，即使在 `after-leave` 内立即重开，也会挂载新内容。
- `name` 在本次挂载时确定。默认 `modal` 入场 320ms、退场 280ms，退场缩放在前 120ms 完成。`fade` 为 200ms / 180ms，`slide-bottom` 为 360ms / 300ms，滑动距离取容器实际高度。需要切换预设时先结束这一轮或切换组件的 `key`。
- `enter` 和 `leave` 默认均为 `true`，可分别设为 `false` 跳过动画。`fullscreen` 默认关闭，开启后容器固定铺满页面。定位、触摸拦截和业务关闭逻辑由外层处理。
- `motion` 和 `frameRate` 支持[应用与局部配置](./mio-ui.md#应用与局部配置)，配置键为 `motionTransition`。默认完整播放。`motion="essential"`、检测到系统减少动态效果或页面隐藏时，直接到达本轮目标。恢复后从下次显隐生效。`frame-rate="system"` 或 `"maximum"` 在每次起播时传给 Motion，实际刷新率由平台决定。
- `slide-bottom` 首次滑入和退场均等布局更新后读取高度。滑入中途关闭会先停在当前画面。高度无效或量测超过 160ms 时只跳过本次动画，下一次退场仍会重新量测。

| 事件 | 触发时机与用途 |
| --- | --- |
| `enter` | 入场起播时通知一次，可以开放交互、同步遮罩。跳过动画时立即通知 |
| `after-enter` | 本次入场落位后通知一次，可以校准插槽尺寸与触点坐标。跳过时也会等插槽挂载。中途改为退场时不补发 |
| `after-leave` | 本次退场完成或直接移除时通知一次。微信小程序等当前实例提交移除后通知。退场中折返不触发 |

卸载组件时取消播放和量测等待，旧的布局、完成和失败回调均失效。

实际播放路径和遮罩同播开关仅供[对照页](../pages/component/motion-transition.uvue)使用。普通用法无需单独创建 Motion 实例。详见[弹窗验证记录](./mio-motion.md#弹窗与显隐过渡)。

同一张[内部策略表](../components/mio-motion-transition/presets.ts)还提供 `rotate`、`mirror`、`move` 和 `reset`。单次播放用 `playMotion(fx, name, render)` 取得缓动进度和取消函数。裁剪器在旋转、翻转和移动时将这些预设交给[内部连续轨道](./mio-motion.md#连续动画接管)，复原仍单次播放。组件的 `name` 属性仍只接受 `modal`、`fade` 和 `slide-bottom`。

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
| [`fx.gradient(node, from, to?)`](#渐变与遮罩) | `MotionGradient` | 在节点上挂载线性渐变，支持背景与整段文字 |
| [`fx.mask(node, from, to?)`](#渐变与遮罩) | `MotionGradient` | 在节点上挂载透明度渐变遮罩 |
| [`fx.morphText(host, options)`](#数字融合与前景虚化) | `MotionMorph` | 挂载等长数字绘制层，返回可独立控制 `value` 和 `blur` 的目标 |
| `fx.value(initial)`（试用） | `MotionValue` | 在多次播放间保留数值，支持[派生计算和轨迹快照](./mio-motion-scene.md#通用执行层用法) |
| `fx.scene(declare, options?)`（试用） | `MotionScene` | 同步声明[多节点绑定和阈值事件](./mio-motion-scene.md#第一组用例)。可查 `path` 和 `reason`，按需读取 `snapshot()` 与 `presentation()` |
| `fx.dispose()` | `void` | 取消本实例的在途播放，解除场景、手势、绘制层和时钟订阅。清理期间取消回调不能重启本实例，返回后可复用 |

`target` 支持单节点、数值效果、渐变、数字绘制层或非空目标数组。时间用毫秒，位置与尺寸用逻辑 px，角度用度。所有时长和位置参数要求有限数字，时长不能为负。

| 属性 | 取值与初始值 |
| --- | --- |
| `x`、`y`、`rotate` | 默认 0，按平移、旋转、缩放的顺序合成变换。位移默认使用逻辑 px |
| `scale`、`scaleX`、`scaleY` | 默认 1。`scale` 同时设置两个轴，显式轴值优先 |
| `opacity` | 限制在 0 到 1，先读已知值，再读样式，缺省为 1 |
| `width`、`height`、`borderRadius` | 非负像素。首次写入时可用 `set` 或 `fromTo` 指定起点 |
| `color`、`backgroundColor` | 十六进制 RGB / RGBA，支持 3、4、6、8 位。按通道插值 |
| `value` | 数值效果使用原始数值。渐变和数字绘制层将进度限制在 0 到 1 |
| `blur` | 仅数字绘制层支持，限制在 0 到 32 逻辑 px，默认 0。宿主背景保持清晰 |

Motion 不解析已有的任意变换矩阵，不自动量测 `auto`、百分比或整页布局。首次调用时已有变换需要显式告知 Motion。布局变化可在外部异步量测后传入数值。收展样例把内容裁切在外层，过渡外层的真实 `height`，下方节点按文档流移动。布局成本需要单独核对。

### 时间与曲线

- `duration` 默认 300，`delay` 和 `stagger` 默认 0。`stagger` 为数组中相邻目标起跳的间隔，单轮时长包含最后一个目标的延时。
- `fx.keyframes` 的 `startDelay` 只影响首次起播，单位 ms。正值在第一帧等待，负值从已过去的时间接入。暂停会保留剩余等待，跳转后直接使用指定位置。它不计入单轮时长。例如 `{ duration: 2400, repeat: -1, startDelay: -1200 }` 从半程开始，每 2400ms 循环。
- Web 和微信的独立运动层可给 `fx.keyframes` 传 `translateUnit: '%'`，让 `x`、`y` 分别相对于节点自身的宽、高。节点换宽时无需重建播放。保持该层的位移单位一致。App 使用默认像素单位提交原生轨道，见 [Progress 云雾](../components/mio-progress/parts/progress-plane.uvue)。
- `ease` 默认为 `'ease-out'`。可选 `'linear'`、`'ease'`、`'ease-in'`、`'ease-in-out'`、`'outCubic'`，或四个控制点数值组成的贝塞尔数组，两个横坐标均须落在 0 到 1。
- 弹簧用 `ease: { stiffness: 260, damping: 18, velocity: 0 }`。单位质量，刚度为正，阻尼非负，速度是每秒运动的归一化距离。按显式时长结束，最后 20% 平滑消除弹簧尚未衰减的位移，避免末帧跳变。强阻尼、低刚度时需要给足时间。
- `repeat` 表示额外重复几轮，默认 0，-1 为无限循环。`yoyo: true` 让奇数次重复反向。一次往返写成 `repeat: 1, yoyo: true`。零时长不允许无限重复。

### 串行、并行和交错

延迟和停留计入时间线。等待中的任务仍为 `running`，保留通道并接受暂停、跳转和反向。脚本执行层在下一次变化或到站时按经过时间推进，也在采样节点时检查挂载状态。页面隐藏时由宿主暂停持续动效，卸载时取消任务或释放实例。恒定的无限播放即使没有帧回调也需要释放。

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
- `state` 为 `running`、`paused`、`finished`、`cancelled` 或 `failed`。`duration` 是单轮时长，`time` 是考虑往返方向的当前轮时间。延时与缓动会影响实际位移，不能用 `time / duration` 直接推断屏幕上的位置。零时长可能同步完成，回调中避免读取尚未完成赋值的句柄变量。
- `path` 为 `android`、`harmony`、`ios`、`web`、`weixin`、`script` 或 `instant`。`reason` 提供选择通用路径或失败的原因。自动选择通用路径会通知 `onFallback`。写入不可恢复地失败会通知 `onError`。指定 `createMotion({ driver: 'script' })` 可做对照，主动选择通用实现不报回退。

鸿蒙和 Android 将整组[原始轨道](../shared/mio/motion/platform/native/native-tracks.ts)分别交给 [ArkTS 播放器](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionPlayback.ets)和 [Kotlin](../uni_modules/mio-native-motion/utssdk/app-android/MotionPlayback.kt)。变换、透明度、渐变、数字融合和前景虚化可混合编排。按原始角度和两轴缩放独立求值，支持多圈旋转、负缩放、镜像过零、循环和反向。用独立的 `<view :flatten="false">` 包含运动内容，挂载后再提交。任一目标不可写，或组内包含普通颜色、布局、圆角或自定义 `effect`，整组使用通用时钟。

普通补间和时间线在 iOS 和 Web 可以整组执行已知的变换、透明度和渐变位移，普通补间提交端点和曲线。匀速整圈直接写 `fx.fromTo(node, { rotate: 0 }, { rotate: 360, duration: 5000, ease: 'linear', repeat: -1 })`。Motion 将这一圈拆成四段以保留转向，时长增加不会增加关键点。弹簧、多轴异步和非线性大角度旋转按需要预采样。

单通道超过 600 个关键点、存在中段离散跳变、负缩放或相邻采样角度相差至少 180°，都会整组使用通用时钟。需要数值绘制、颜色、圆角、布局或插件不可用时也走通用时钟。原生执行过程中丢失图层时按经过时间接续。已回退的任务不会因暂停、反向或跳转再次试探同一个插件。启动新任务时会重新选择。`fx.scene` 在 Android、鸿蒙和 iOS 由原生显示时钟采样，允许负缩放和多圈旋转。

Web 为透明度、变换和渐变位移分别保留缓动曲线，组内共用文档时间起点。无限循环中，透明度和变换的时间点及各段缓动完全一致时，共用一个浏览器动画。全部完成后写入最终样式并释放动画。缺少可用的 `Element.animate()`、部分节点提交失败或播放中被浏览器撤销时，整组切到通用时钟。

微信对每个节点的 `transform`、`opacity`、背景位置和遮罩位置各支持一段实际变化的 CSS 过渡，首尾可以停留。仅有透明度、平移与透明度联动、纯旋转这三种轨道也可提交连续多段，每个独立变化段至少 34ms。平移和透明度联动从曲线中途接入时，按当前时间切分剩余曲线，下一轮使用完整曲线。单段匀速旋转最多一圈，等速相邻段可合成一段。不同速度、换向或中间停留会保留分段。给 Motion 使用独立的包裹节点，避免同时从外部写 `transition`。

```ts
// 微信按 0 → 180 → 0 执行两段过渡，保留原来的转向和速度。
const turn = fx.keyframes(node, [0, 90, 180, 0].map(rotate => ({ rotate })), {
    duration: 3600, ease: 'linear', repeat: -1
})
// 停止展示时调用 turn.cancel() 或释放所属实例。
```

多段旋转要求起止角度连续，每段变化不超过 360°，合并后的每段至少 34ms，曲线可用 CSS 表达。微信用一个定时器为整组切段和换轮。跨过完整段时直接校准到当前段。遇到跳变、负缩放、弹簧、同一节点的多段复合变换、往返循环或无法拆分的非线性曲线接续等情况，整组按原轨迹使用通用时钟。可通过 `turn.path` 和 `turn.reason` 核对实际路径，见[负载与复测记录](./mio-motion.md#第二轮联动与旋转优化)。

首版保留整组回退，范围限定在一次播放任务。例如一次 `timeline.play()` 同时改变遮罩透明度和内容高度，两者都会由 Motion 内部的脚本时钟推进。其他独立任务仍可由平台接管。播放调用无需判断平台或另写一套逐帧逻辑。

## 渐变与遮罩

在节点完成首次排版后挂载。下面的 `label` 是一个背景透明、带 `:flatten="false"` 的普通 `<text>`。整段文字仍在同一节点中。示例以亮色页面为例，正式使用时由调用方提供对应主题的颜色。

Android 和 iOS 的文字渐变与透明度遮罩按宿主的物理像素检查尺寸，单边上限为 8192px，总像素上限为 4096 × 4096。超限时保留宿主内容，已挂载的原生绘制层会释放。长列表建议把遮罩挂在可见窗口上。

```ts
const fx = createMotion()
const light = fx.gradient(label, {
    clip: 'text',
    colors: ['#505457', '#b5b9bd', '#505457'],
    stops: [0, .5, 1],
    width: .5, position: -.25
}, { position: 1.25 })

if (light.active) {
    const job = fx.to(light, { value: 1, duration: 1800, ease: 'linear', repeat: -1 })
    console.log(job.path, job.reason)
} else {
    console.log(light.reason)
}
// 组件卸载时调用 fx.dispose()。只移除这条光带时调用 light.dispose()。
```

`fx.gradient(node, from, to?)` 默认绘制背景。`from.clip` 也可选 `'text'`，亮带只覆盖字形。`fx.mask(node, from, to?)` 按渐变颜色的透明度显示整个节点及其子内容，`#0000` 完全透明，`#000f` 完全可见。颜色的 RGB 分量不影响遮罩。每个节点可同时挂一个填色层和一个透明度遮罩，再叠加位移、缩放等普通轨道。重复挂载同类图层会替换旧层，并取消写入旧层的整组任务。

| `GradientFrame` 字段 | 取值与默认值 |
| --- | --- |
| `colors` | 起点至少两个十六进制 RGB 或 RGBA 颜色，支持 3、4、6、8 位。终点如指定，数量须与起点相同 |
| `stops` | 与颜色等长的 0 到 1 非递减数组，允许重合。省略时等距分布 |
| `angle` | CSS 角度，0° 向上，90° 向右，默认 90°。插值按给定角度变化 |
| `width` | 在渐变方向上的相对宽度，大于 0 且不超过 1，默认 1 |
| `position` | 相对中心位置，范围为 -0.5 到 1.5，默认 0.5。0 和 1 是节点在渐变方向的两端 |

`to` 只需提供发生变化的字段，省略时直接显示起始渐变。`value` 是两份描述之间的进度，绘制时限制在 0 至 1。上例亮带半宽为 0.25，起点和终点都刚好在文字外，两端使用同一底色来消除循环接缝。`fx.set`、`fromTo`、`keyframes` 和时间线可直接使用绘制层。下面用同一份运动值来移动遮罩和指示点。

```ts
const fade = fx.mask(strip, { colors: ['#0000', '#000f', '#0000'], width: .5, position: 0 }, { position: 1 })
if (fade.active) {
    const progress = fx.value(0)
    const group = fx.scene(s => {
        s.bind(fade, { value: progress })
        s.bind(dot, { x: progress.mul(120) })
    })
    progress.to(1, { duration: 600, ease: 'linear' })
    // group.dispose() 解除绑定。fade.dispose() 还原宿主并解除仍在写入它的绑定。
}
```

- 挂载失败时 `active` 为 `false`，`reason` 说明原因，保留原文或原样式。先判断 `active` 再编排。无效参数同步抛错。用 `light.path` 看绘制端，用 `job.path` 或 `group.path` 看本次播放实际走的路径。平台接管期间，`light.value` 是上一次脚本写入的进度，暂停、跳转、取消和完成时同步，不逐帧回传。
- 鸿蒙的单行文字在 `from.surface` 传入与原文字重叠的空 `<native-view>`。遮罩、斜向渐变和角度动画直接把空 `<native-view>` 用作目标。普通背景支持固定的横向或纵向渐变，需独占 `background-image`。详见[鸿蒙绘制示例](#鸿蒙绘制宿主)。
- Android 用 `LinearGradient` 绘制。只平移时复用着色器，也可在原生时间线上改变色标、方向和宽度。文字使用已排版、背景透明的独立叶节点。Vapor 自绘文字由父视图覆盖层合成，建议独立包一层，避免和其他前景重叠。无法隔离时保留原文。释放会移除自己的绘制层。
- 只移动中心点时，iOS 使用 Core Animation，Web 使用 Web Animations，微信小程序 WebView 使用 CSS 过渡。这三端的颜色、停靠点、方向或宽度变化由通用时钟采样。各端在 `scene` 中绑定渐变进度时也使用通用时钟。播放限制见[播放控制和诊断](#播放控制和诊断)。
- Android、鸿蒙和 iOS 需要包含新版插件的基座、独立视图和已排版的文字图层。旧基座、强制兼容模式和无法取字形时保留静态内容。已有 iOS 遮罩不会被覆盖。Web 和微信都提供绘制层，强制兼容时由脚本更新样式。使用支持文字裁切与 CSS 遮罩的渲染器，并为渐变预留独立的背景属性。
- `pause()`、`cancel()`、`finish()` 都保留当前绘制层。`dispose()` 可重复调用，恢复挂载前的样式。换目标、卸载或长期停用时由调用方释放。更换颜色方案时重新挂载。参见[调试页的扫光示例](../pages/component/motion/recipes.ts)和[平台记录](./mio-motion.md#渐变遮罩与文字拆分)。

### 鸿蒙绘制宿主

在 `APP-HARMONY` 分支准备空绘制层，等文字完成布局后再挂载。原文字保持排版位置和语义。其他端的调用方式不变。参见[示例模板](../pages/component/motion/stage.uvue)与[挂载代码](../pages/component/motion/recipes.ts)。

```html
<view style="align-self: center">
    <text ref="label" style="font-size: 17px">正在思考下一步</text>
    <native-view ref="surface" style="position: absolute; left: 0; top: 0; width: 100%; height: 100%" />
</view>
<native-view ref="bar" style="height: 3px" />
```

```ts
const travel = { position: -.25, width: .5 }
const end = { position: 1.25 }
const ink = fx.gradient(label.value!, {
    ...travel, clip: 'text', surface: surface.value!, colors: ['#345', '#9ab', '#345']
}, end)
const fill = fx.gradient(bar.value!, { colors: ['#369', '#69f'] })
const mask = fx.mask(bar.value!, { ...travel, colors: ['#0000', '#000f', '#0000'] }, end)
if (ink.active && fill.active && mask.active) {
    fx.to([ink, mask], { value: 1, duration: 1800, ease: 'linear', repeat: -1 })
}
```

文字层适合单行、居中的系统字体。播放或调用 `write` 时检查文字变化。字号、字重、布局变化后重新挂载。遮罩仅作用于同一绘制层内的内容，不能裁切任意子树。宿主已被其他原生内容占用时会拒绝挂载。无法使用时根据 `active` 和 `reason` 保留原文。退出页面时释放绘制句柄或该页独占的 Motion 实例。

## 数字融合与前景虚化

`fx.morphText` 挂载文字层并画出起点，返回的 `MotionMorph` 可以交给 `set`、`to`、`fromTo`、`keyframes`、`timeline` 和 `s.bind`。先用 `value` 决定轮廓或交叉淡化的进度，填色后再按 `blur` 虚化前景。两个属性可以分开编排，同一时间线同一帧只合成一次。背景保持清晰，无需额外遮罩。

| 要得到的效果 | 挂载选项 | 时间线 |
| --- | --- | --- |
| 旧数字收成横条再变为新数字 | `via: 'capsule'` | `value` 从 0 到 1，在 0.5 处形成胶囊 |
| 先虚化，再换字，最后清晰 | `effect: 'crossfade'`，省略 `via` | 先增大 `blur`，保持虚化时推进 `value`，最后把 `blur` 降至 0 |
| 融合时逐渐虚化 | 选用预设或自定义 `via` | `value` 从 0 到 1，同时让 `blur` 先增后减 |
| 只虚化原有数字 | `from` 和 `to` 相同，省略 `via` | 只改变 `blur` |

### 准备宿主

使用固定尺寸的独立 `<view :flatten="false">`，保留一份用于朗读和回退的普通文本。Android 和 iOS 把空宿主交给原生层。鸿蒙用同尺寸的空 `<native-view>` 代替 `<view>`。各端均在布局完成后挂载。Web 和微信在宿主内放一张等大的 `<canvas type="2d">`，用 `uni.createCanvasContextAsync` 按组件和唯一 id 取得 `handle.getContext('2d')`。画布由文字层独占，调用方只设置显示尺寸，Motion 管理位图尺寸。取得画布前若已切换场景，忽略旧回调。详见[调试页实现](../laboratory/motion/morph-stage.uvue)。

```ts
// host 为 128 × 64 的已布局视图。Android、鸿蒙和 iOS 可省略 context 字段。
// showText 控制普通文本的可见性，文本内容始终保留最新的目标值。
const digits = fx.morphText(host, {
    from: '123', to: '456', width: 128, height: 64,
    fontSize: 34, fontWeight: 700, color: '#2353ab',
    pixelRatio: uni.getWindowInfo().pixelRatio, via: 'liquid', context
})

if (digits.active) {
    showText.value = false
    fx.timeline({
        onError() {
            digits.dispose()
            showText.value = true
        }
    })
        .to(digits, { value: 1, duration: 600, ease: 'ease-in-out' }, 0)
        .to(digits, { blur: 3, duration: 300 }, 0)
        .to(digits, { blur: 0, duration: 300 }, 300)
        .play()
} else {
    showText.value = true
    console.log(digits.reason)
}
```

| 选项 | 取值 |
| --- | --- |
| `from`、`to` | 1 至 12 位等长的 ASCII 数字串，保留前导零。首版用系统字体、固定字位、整段居中 |
| `width`、`height`、`fontSize` | 必填，单位为逻辑 px。宽度至少为 `0.7 × fontSize × 位数`，高度至少为字号。留出空白容纳虚化边缘和中间形态 |
| `fontWeight`、`pixelRatio` | 字重支持 400、500、600、700，默认 700。像素比默认 2、最高 4。位图最长 1024 px、最高 512 px、总计最多 160,000 像素，超过时按比例降低采样 |
| `color`、`fill` | 默认 `#000`。可改用 `fill: { colors: ['#36e', '#f36'], angle: 90, to: { angle: 135 } }`。按 `value` 插值，沿用渐变参数，最多 16 个色标。另可对宿主使用 `fx.mask` |
| `effect` | 默认 `'liquid'`。用 `'crossfade'` 直接混合字形覆盖率，跳过轮廓计算，此时不传 `via`。只想虚化同一串数字时可令 `from === to` 并只改 `blur` |
| `via` | 默认连珠 `'liquid'`，还可选 `'dots'`、`'capsule'`、自定义椭圆组或有序的形态数组。`[]` 在两端字形间直接插值。单个形态位于 0.5 |
| `context` | Web、微信的独占 2D 上下文。Android、鸿蒙和 iOS 不传位图和上下文 |

### 编排中间形态与虚化

`at` 使用融合进度，须在 0 和 1 之间严格递增，最多 6 个中间形态。每组最多 16 个椭圆。中心 `x`、`y` 在 0 到 1 之间，半径大于 0 且不超过 1。横向以数字串占用的字位总宽为单位，纵向以字号为单位。椭圆直径至少一个实际像素。`smoothness` 以字号为单位，范围 0 到 1，默认 0.12，填 0 可关闭平滑合并。

```ts
// 用这个数组替换上例的 via: 'liquid'。先变成圆点，再经过两个相连的椭圆。
const via = [
    { at: 0.3, shape: 'dots' },
    { at: 0.65, shape: {
        smoothness: 0.14,
        ellipses: [
            { x: 0.31, y: 0.45, radiusX: 0.23, radiusY: 0.26 },
            { x: 0.69, y: 0.55, radiusX: 0.23, radiusY: 0.26 }
        ]
    } }
] as const
```

若要先虚化再换字，将挂载选项改为 `effect: 'crossfade'`，移除 `via`。在 `digits.active` 为真时，用下面的时间线替换上例的播放部分。

```ts
fx.timeline()
    .to(digits, { blur: 4, duration: 180 }, 0)
    .to(digits, { value: 1, duration: 240 }, 180)
    .to(digits, { blur: 0, duration: 180 }, 420)
    .play()
```

### 控制与释放

- 播放句柄保留暂停、继续、跳转、反向、取消和立即结束。也能用 `s.bind(digits, { value: t, blur: t.map([0, .5, 1], [0, 3, 0]) })` 绑定共享进度或手势。见[十种编排](../laboratory/motion/morph.ts)。
- 中途换目标先更新调用方保留的文本。若 `digits.retarget('789')` 返回 `true`，旧任务停止，当前轮廓和填色成为新起点，`value` 归零，`blur` 保留。再调用 `fx.to(digits, { value: 1, blur: 0, duration: 600 })` 即可接续。位数不同、宿主失效或绘制失败时返回 `false`，调用方显示完整目标文字。
- `digits.path` 是绘制端。Android 为 `android`，鸿蒙为 `harmony`，iOS 为 `ios`，都可用原生显示时钟。强制兼容时保留原生绘制，时钟改用脚本。Web 和微信分别为 `web`、`weixin`，播放句柄的 `path` 为 `script`。原生播放中 `digits.value` 和 `digits.blur` 只反映脚本最近一次同步的值，可在暂停或跳转后读取。
- 文案或尺寸超出支持范围、画布不可用、App 基座缺少插件时，挂载会返回 `active === false` 和 `reason`。宿主未挂载或形态参数非法会抛出异常。更新原生代码后重编包含 `mio-native-motion` 的基座。各端的预期路径见[调试页排查](./mio-motion.md#调试页排查)。
- 每个宿主同时只保留一个文字层。普通播放取消或结束保留画面，重新挂载会撤销旧层的进度与虚化任务。卸载时调用 `digits.dispose()` 或 `fx.dispose()`。

## 共享运动值与多节点绑定

`fx.value` 创建可反复改变目标的数值。`fx.scene` 同步执行一次声明，随后由引擎推进所有输入。下面的进度同时驱动面板和遮罩，在越过一半时通知一次。

```ts
const progress = fx.value(0)
const group = fx.scene(s => {
    s.bind(panel, { y: progress.map([0, 1], [24, 0]), scale: progress.map([0, 1], [.9, 1]) })
    s.bind(mask, { opacity: progress.mul(.5) })
    s.on(progress.gte(.5), 'enter', onHalfway)
}, { onError: reportError })
const job = progress.to(1, { duration: 400, ease: 'linear' })
job.pause()
job.seek(200)
const half = (await group.snapshot()).get(progress) // value 为 0.5
job.resume()
```

| 接口 | 行为 |
| --- | --- |
| `set(n)`、`stop()` | 立即赋值或停在当前值，保留绑定。旧任务收到取消 |
| `to(n, options?)`、`spring(n, options)` | 返回控制本轮任务的 `Playback`。弹簧接受 `stiffness`、`damping` 和可选归一化初速 `velocity`。改目标从当前值起步，续速见[交接示例](./mio-motion-scene.md#通用执行层用法) |
| `value`、`velocity`、`target` | 同步读取轨迹估算值、每秒速度和目标。空闲时目标为 `null` |
| `await progress.snapshot()` | 同一时刻的值、速度、目标、`phase`、剩余毫秒数 `remaining`、`timestamp`、`source`。`trajectory` 为轨迹估算，`native-frame` 为 Android、鸿蒙或 iOS 最近提交的轨道时间，`web-animation` 依据浏览器动画时间 |
| `await group.snapshot()`、`await group.presentation()` | 前者以显式创建的 `MotionValue` 为键，统一时间戳。后者返回原生数值联动的仿射矩阵与透明度。Android 读取 View 当前属性，鸿蒙读取最近提交的元素样式，iOS 读取呈现层。无法读取时返回空 Map。快照不触发动画或通知 |
| `s.bind(target, props)` | 可绑定平移、旋转、缩放、透明度、文字色、背景色、宽高和圆角。`scale` 占两轴，同一属性不可重复绑定。布局与圆角使整组使用通用时钟 |
| `s.mixColor(from, to, progress)` | 用运动值、表达式或常量混合两个十六进制 RGB 或 RGBA 颜色，进度限制在 0 到 1。结果可用于 `color` 和 `backgroundColor`，这两个属性也可直接传十六进制颜色。App 支持原生执行，Web 和微信用通用时钟。见[文字色与背景色](./mio-motion-scene.md#文字色与背景色) |
| `s.bind(viewport, { scrollLeft, scrollTop })` | 两个方向均可选，接受逻辑 px 数值或表达式。负值归零，容器决定最大偏移。App 支持原生执行，Web 和微信用通用时钟。见[滚动位置与手动接管](./mio-motion-scene.md#滚动位置与手动接管) |
| `s.onStep(expression, listener)` | 执行端按 `Math.round` 对表达式取整。挂载时记录初值，之后只在整数变化时通知。同一帧跨越多档只传最终整数。连续绑定仍使用原始值 |
| `s.bind(paint, { value })` | 绑定[渐变或遮罩](#渐变与遮罩)进度，接收数字、运动值或派生表达式。同组用通用时钟更新 |
| `group.path`、`group.reason`、`group.active` | 查看当前执行路径、原因和场景是否仍有效。启动被拒绝时整组交回脚本。运行中遇到无效运算或节点卸载会停止该组，并通过 `onError` 通知 |
| `group.frameStats` | 开启统计后，Android、鸿蒙和 iOS 原生数值联动整组自然结束时提供回调间隔数 `intervals`、累计时长 `elapsedMs` 和最大间隔 `longestMs`。新命令、释放或回退清空结果。其他路径、未开启或采样不足时为 `null` |
| `group.dispose()`、`fx.dispose()` | 前者释放该组的绑定、手势和条件动作，显式运动值的独立播放可继续。后者清理整个实例。组件卸载时调用 |

数值和手势均可派生只读表达式。`add/sub/mul/div`、`abs`、`hypot`、`clamp` 和分段线性 `map` 支持共享中间结果。`map` 输入严格递增，越界取对应端点。比较用 `lt/lte/gt/gte/eq`，组合用 `and/or`。`s.when(condition, yes, no)` 只计算命中的一边。`s.on(condition, 'enter' | 'leave', callback)` 挂载时只记录初值，之后只在条件翻转时通知。

例如，把手连续移动，页面只在百分比变化时换字，可以在同一组内声明 `s.bind(thumb, { x: progress.mul(length) })` 和 `s.onStep(progress.mul(100), updatePercent)`。按每 5 个单位分档时，用 `s.onStep(value.div(5), i => updateValue(i * 5))`。回调适合离散读数，需要逐帧移动的节点应直接绑定表达式。

`fx.scene` 的第二个参数可配置刷新率与显示统计。

- `frameRate` 省略时继承[全局策略](#刷新率策略)。兼容原有的 `preferHighFrameRate` 布尔选项，同时指定时以 `frameRate` 为准。
- `measureFrameIntervals` 默认关闭。开启后在 Android、鸿蒙和 iOS 数值联动中复用现有的显示时钟，随最后一帧的完成消息返回统计。可在 `onComplete` 中读取 `group.frameStats`。用 `1000 * intervals / elapsedMs` 计算平均回调频率。该指标不能衡量最终上屏帧率。

## 二维手势与松手决策

每组可创建一个单指 `s.pan`。位移 `x/y` 和距离 `distance` 用逻辑 px，`velocityX/velocityY` 用 px/s。`dragging` 是可组合条件。手势输入只在当前场景有效，不进入 `group.snapshot()`。下面以右划为例，完整三向规则见[划卡示例](../laboratory/motion/swipe-deck.ts)。

```ts
const deck = fx.scene(s => {
    const pan = s.pan(area)
    const ready = pan.x.gte(52)
    s.bind(card, { x: pan.x, y: pan.y, rotate: pan.x.mul(.12).clamp(-16, 16) })
    s.bind(hint, { opacity: s.when(pan.dragging, pan.x.map([0, 52], [0, 1]), 0) })
    s.onEnter(pan.dragging.and(ready), {
        target: icon, duration: 180,
        keyframes: [{ scale: 1 }, { scale: 1.12 }, { scale: 1 }]
    })
    pan.release({
        cases: [{ when: ready, key: 'right', to: { x: 420 }, lock: true }],
        fallback: { key: 'restore', to: { x: 0, y: 0 }, spring: { stiffness: 260, damping: 22 } }
    })
    pan.on('release', event => { if (event.key === 'right') chooseRight() })
    pan.on('settled', onSettled)
})
```

- `s.onEnter` 在条件由假转真时启动一次关键帧，离开后可再次触发。独立动作沿用时间线的选路，目标通道不能与同组连续绑定冲突。条件回调留在调用方。
- `pan.release` 按数组顺序取第一个命中分支，否则选 `fallback`。每项需给出 `key` 和至少一个目标轴，省略的轴停在释放位置。可指定 `duration` 和 `ease` 或 `spring`。默认补间 260ms，弹簧 420ms。未声明规则时回到原点。
- `release` 和 `settled` 事件都提供 `key, x, y, velocityX, velocityY`。前者是松手时的采样，后者是正常落位时的采样。系统取消回原点且不发两项事件。回弹中重抓会接续当前位置，上一轮不会再报告落位。命中 `lock: true` 后不再接收触摸，换卡时销毁并重建该组。
- 微信直接使用 `s.pan` 时，按[模板示例](../laboratory/motion/swipe-deck.uvue)在同一组件内用 `motion-pan.wxs` 绑定 `sync/start/move/end/cancel`，从 Motion 入口导入并暴露 `onMotionPan`。将上例改为 `s.pan(area, { onView: data => { command.value = data } })`，由 `:motion="command"` 和 `:change:motion="motionPan.sync"` 发送计划。独立包中的脚本位于 `uni_modules/mio-motion/motion-pan.wxs`，按组件位置使用相对路径。强制兼容也需要模板转发输入。

## 拖动联动

Web 使用主指针捕获，支持鼠标、触摸和笔。沿主轴拖动时联动目标，垂直于主轴的滚动留给页面。微信需要先接上[模板事件](#微信拖动接入)，其余参数与回调共用下面的写法。

```ts
const drag = fx.bindDrag(hitArea, {
    // #ifdef MP-WEIXIN
    onView: command => { dragCommand.value = command },
    // #endif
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

`travel` 是正的实际行程。把色条放在等宽的裁切容器里，使用同一个连续位置驱动把手与色条。拖动按手指位移相对抓取点计算。首版只将单轴位置线性映射到各个输出区间。同一触摸区再次绑定会解除上一次绑定，不能叠加两次 `bindDrag` 获得二维手势。点轨跳转和多指缩放由调用方另行处理。

| 参数或回调 | 语义 |
| --- | --- |
| `axis`、`range` | 横向 `x` 或纵向 `y`。输入范围为递增的逻辑像素区间，反向输出可以交换 `output` 两端 |
| `bindings` | 指定节点、属性和输出区间。支持 `x`、`y`、`scale`、`rotate`、`opacity`，同节点的变换会合成 |
| `initial`、`step` | 默认从范围起点开始。步长默认为 0，按连续位置通知。指定步长后，画面依旧连续，值按档位通知 |
| `inertia`、`overshoot` | 默认不滑行、不越界。前者按 px/s 速度推算落点，后者为允许拉伸的最大像素数。越界拖动有阻尼，松手弹回 |
| `onStart`、`onChange` | 开始拖动、档位变化。没有实时读数需求时可不传 `onChange`，避免在手指移动时跨层传值 |
| `onRelease(value, velocity)` | 抬手时的位置对应值和速度，速度为 px/s。后续仍可能滑行 |
| `onComplete`、`onCancel` | 最终落位或系统取消。重新抓住滑行中的把手会中断旧提交，系统取消时复原抓取时的档位 |

`drag.active` 表示绑定仍有效，`drag.value` 是最近一次通知或外部设置的值。用 `drag.set(px)` 同步受控值，回写相同档位不会中断拖动。宽度变化时先用 `drag.dispose()` 解除绑定，再从 `drag.value` 取最后的档位并按新行程折算位置。

脚本跟手或松手收尾时，如果写入目标抛错，Motion 会释放当前绑定并上报异常。此时 `drag.active` 为 `false`，可从 `drag.reason` 查看原因。失败的收尾不会触发 `onComplete`。

Android 在专用触摸区域安装 `OnTouchListener`，首个触点决定本轮动作。请给热区和联动目标显式设置 `:flatten="false"`，避免和其他原生触摸监听器共用同一个热区。沿主轴开始拖动后才阻止父级拦截，跨轴滑动交给外层滚动。鸿蒙使用 ArkTS 监听 UniElement 的主触点，iOS 使用 UIKit 手势。三端都在触摸回调中直接写入位置，松手后按需推进收尾。新的补间接管时可以取回未按步长取整的连续位置。微信中途解绑只能使用最近回传的位置，详见[微信拖动接入](#微信拖动接入)。

### 微信拖动接入

**只在微信小程序直接使用独立引擎的 `bindDrag` 时需要以下接线。** 使用 Mio UI 组件的页面无需声明 WXS 事件。Slider 单把手与普通 Switch 已在内部复用[微信私有组件](./mio-motion.md#微信拖动接入安排)。以下示例位于 `pages/home.uvue`，按页面实际层级调整 WXS 相对路径。模板接线见[私有拖动容器](../shared/mio/weixin-drag-view.uvue)，调用见[调试页](../pages/component/motion/stage.uvue)。

```vue
<template>
    <!-- #ifdef MP-WEIXIN -->
    <view ref="hit" :motion="dragCommand" :change:motion="motionDrag.sync"
        @touchstart="motionDrag.start" @touchmove="motionDrag.move"
        @touchend="motionDrag.end" @touchcancel="motionDrag.cancel">
    <!-- #endif -->
    <!-- #ifndef MP-WEIXIN -->
    <view ref="hit">
    <!-- #endif -->
        <view ref="fill" />
        <view ref="thumb" />
    </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
// #ifdef MP-WEIXIN
import { onMotionDrag } from '@/uni_modules/mio-motion/index'
const dragCommand = ref('')
defineExpose({ onMotionDrag })
// #endif
// 挂载后按上例调用 bindDrag，将 hit、fill、thumb 对应的元素传入。
</script>

<!-- #ifdef MP-WEIXIN -->
<script src="../uni_modules/mio-motion/motion-drag.wxs" module="motionDrag" lang="wxs"></script>
<!-- #endif -->
```

- 每个触摸区各有一个 `dragCommand`，同一组件共用 `onMotionDrag`。已有 `defineExpose` 时将方法合并进去。组件库组件在内部接线，业务页不需要传 WXS 配置。
- 将触摸区和联动节点放在同一个组件模板里，给目标设置 `ref`。首次触下会按节点 ID 找到全部目标。找不到时，WXS 转发触点给 Motion 的通用手势，`drag.path` 和 `drag.reason` 会更新。强制兼容仍用同一套模板接收事件。
- 自动路径在 WXS 中处理方向判定、跟手、惯性、吸附与回弹。未登记 `onChange` 时，移动中不逐帧通知逻辑层。微信中途解绑时只能同步最近一次回传的连续位置。`onChange` 的业务值按档位通知，若要获得每次移动的更新，可登记 `onChange` 并将 `step` 设为 0。
- 组件卸载时调用 `drag.dispose()` 或 `fx.dispose()`。外部改值、重新绑定和销毁会让旧消息失效。

## 数字、文字和自绘

```ts
// 在可复用的效果适配器里保存输出端，页面只需要更改目标。
const amount = fx.effect(25, value => painter.draw(value))
fx.to(amount, { value: 90, duration: 380, ease: 'outCubic' })
```

`effect` 保留当前数值，通过 `amount.value` 可读。初始值只做登记，首次显示由适配器或 `set` 完成。改目标时复用同一个效果对象。异步画布就绪后补画最新值。通用路径会在脚本中执行适配器，避免在里面量测布局、发起请求或派发重复的文案。参见[滚字和圆环适配器](../pages/component/motion/outputs.ts)及[评分接力](../pages/component/motion/recipes.ts)。

## 验证

- `npm run mio:test` 验证共享逻辑、[数字融合与虚化](../scripts/mio-tests/motion-morph.mjs)、[渐变与遮罩](../scripts/mio-tests/motion-gradient.mjs)、[运动值与联动](../scripts/mio-tests/motion-scene.mjs)、[Web 与微信执行层](../scripts/mio-tests/motion-platform.mjs)和页面生命周期，`npm run mio:check` 检查 Motion 独立包和 UI 完整包的依赖与入口。
- 本机装有 Chrome 或 Edge 时运行 `npm run motion:test:web`，可用 `MIO_BROWSER` 指定可执行文件路径。脚本使用临时配置和空白页，直接验证浏览器动画与触摸取消，不需要启动开发服务器。
- `npm run motion:test:harmony` 直接运行 ArkTS 轨道、场景、触摸交接、字形和渐变计算。系统时钟与窗口由测试替身提供，绘制和实际调度另见[鸿蒙真机验证](./mio-motion.md#鸿蒙真机验证)。
- Android 设备解锁并授权 ADB 后，运行 `npm run motion:test:android -- <设备序列号>`。需要 Android SDK（API 35+、Build Tools、platform-tools）、JDK、Kotlin 编译器和 zip。可设 `ANDROID_HOME`、`JAVA_HOME`、`KOTLIN_HOME`，macOS 也会查找本机 HBuilderV 的 JDK 与 Kotlin。脚本临时签名、安装独立随机包，检查轨道位置、表达式、触摸和绘制，结束后卸载。完整 UTS 链路另见 [Android 真机验证](./mio-motion.md#android-真机验证)。
- 有 Swift 工具链时运行 `npm run motion:test:plan`，对照 TypeScript 生成的轨道位置、速度、节点结果和条件，无需模拟器。
- Mac 上安装 Xcode 并启动一个 iOS 模拟器后，运行 `npm run motion:test:ios -- booted`。也可以将 `booted` 换成目标模拟器 UDID。命令通过真实 API 生成参数，用 UIKit 宿主检查图层和手势逻辑，结束后卸载临时测试应用。该命令不覆盖 DCloud 桥接，完整链路另见[iOS 原生联动验证](./mio-motion.md#ios-原生联动验证)。
- 从「我的 → 实验室 → 动效调试」进入，在同一组场景中分别勾选参数、重复触发、切换路径和复位。脚本调用次数与真机触摸延迟分开记录。

## 首版接口边界

1. 场景统一用 `s.bind`。保留单轴 `bindDrag` 和自绘 `effect`。Slider 和 Switch 共用的受控跟手、数值轨道与裁剪器的连续轨道属于组件内部实现。
2. 同一节点的变换由一个任务独占，冲突取消旧任务整组。终态重播再次调用 `play()`。单位为毫秒、逻辑 px 和度。
3. 显隐组件默认让面板和遮罩分别播放。把遮罩数值轨道加入同一时间线时整组走通用时钟。需要共享进度的独立节点可以用 `fx.scene`。
4. 正式调用方已迁完。旧版 `mio-transition` 仍随包提供，供历史应用兼容和原版对照使用。多指缩放、滚动源和鸿蒙不同系统版本的表现留待后续验证。
