# Mio Motion 共享运动值与声明式联动

2026-12-21 · 首版联动 API · [实施顺序](./mio-motion.md#先做什么) · [当前 API](./mio-motion-api.md) · [性能与功耗专项](./mio-motion.md#性能与功耗专项) · [划卡验证](./mio-motion-swipe-deck.md) · [待办](./todo.md#当前专项-mio-motion)

**组件声明哪些输入驱动哪些属性，执行端在同一时刻算出整组结果。** 例如一个进度同时驱动面板位移、缩放和遮罩透明度。组件只在需要时读取状态或接收越过阈值的通知。

本仓库的 [Motion 共享层](../shared/mio/motion/)提供 [`MotionValue`](../shared/mio/motion/scene/value.ts)、[派生计算](../shared/mio/motion/scene/expression.ts)、[多节点场景](../shared/mio/motion/scene/scene.ts)及[二维手势](../shared/mio/motion/gesture/pan.ts)。Android 可交给 Kotlin，鸿蒙可交给 ArkTS，iOS 可交给 Swift，Web 用浏览器动画和主指针，微信用 WXS 跑手势联动。其余情况见[五端执行与回退](#五端执行与回退)。

## 现有接口能读到什么

| 入口 | 可以依赖的结果 | 使用边界 |
| --- | --- | --- |
| [`MotionValue`](../shared/mio/motion/scene/value.ts) | 同一时刻的值、速度、目标、阶段与剩余时间 | 用 `source` 区分脚本轨迹、浏览器时间与原生最近提交帧。实际可见图层另查 `presentation()` |
| [`Playback`](../shared/mio/motion/core/playback.ts) | 状态、时长、当前轮时间、路径和原因 | 时间包含等待，进度比例不一定等于位移比例。要读位置与速度时保留输入的运动值 |
| [`bindDrag`](../shared/mio/motion/gesture/drag.ts) | 一根轴上的连续位置映射到多个属性，`drag.value` 是最近通知或设置的值 | 同一触摸区后绑定的任务会取消前一个。需要双轴、条件或非线性映射时改用 `s.pan` |
| [`s.pan`](../shared/mio/motion/gesture/pan.ts) | 两轴位移、速度、距离与拖动条件可直接参与绑定。松手、落位事件携带当前采样 | 输入只在本组可用，由手势或收尾轨迹持有。不会逐帧写回页面 |
| [`effect`](../shared/mio/motion/core/properties.ts) | `effect.value` 能读到最后写入的数值 | 任意绘制回调让同一次播放走通用时钟，适用于画布和格式化输出 |

[微信回归](../scripts/mio-tests/motion-platform.mjs)里，把手已移动到 42px，10px 步长的业务通知为 40px。接续动画要从 42px 开始。内部 `currentValues` 记住引擎上次写入的属性，原生播放或视图层跟手时可能滞后，不能直接公开成屏幕实时值。

## 第一组用例

**一个数值、两个节点、一条可改目标的轨迹。** [自动化用例](../scripts/mio-tests/motion-scene.mjs)通过[可控时钟](../scripts/mio-tests/motion-view.mjs)精确推进时间。下面用播放句柄暂停并跳到 200ms，便于在页面上检查半程样式。

```ts
import { createMotion } from '@/shared/mio/motion/index'

// panel 和 mask 是已挂载、可写的节点。
const fx = createMotion() // 对照时改为 createMotion({ driver: 'script' })
const progress = fx.value(0)
const scene = fx.scene(s => {
    s.bind(panel, {
        y: progress.map([0, 1], [24, 0]),
        scale: progress.map([0, 1], [0.9, 1])
    })
    s.bind(mask, { opacity: progress.mul(0.5) })
})

const job = progress.to(1, { duration: 400, ease: 'linear' })
job.pause()
job.seek(200)
const frame = await progress.snapshot() // value = 0.5，暂停时速度为 0
// 系统提交本帧后再查呈现层。没有可用呈现层时返回空 Map。
const shown = await scene.presentation()
job.resume()
// 组件卸载时调用 scene.dispose()，实例不再使用时调用 fx.dispose()。
```

| 输入 | 通用时钟与 iOS 原生联动的验证结果 |
| --- | --- |
| 初始、200ms、400ms | `progress` 分别为 0、0.5、1。面板 y 为 24、12、0px，缩放为 0.9、0.95、1，遮罩透明度为 0、0.25、0.5。同一节点每次采样最多写一次合成变换 |
| 另起一轮，200ms 时改目标 | 运行中快照值 0.5、速度 +2.5 单位/秒、目标 1、剩余 200ms。用 400ms 线性轨迹分别改到 0.9 和 0，起点都是 0.5，速度分别为 +1 和 −1.25 单位/秒。旧任务已取消，不再写入或触发完成 |
| 取消、立即结束、复位及卸载 | 取消保留当前值且无完成通知，立即结束精确落到终点且只完成一次。清除场景后不再写入，销毁实例后无订阅、计时器或迟到通知 |
| 加入条件、重复绑定、无效输入 | 首次越过阈值只通知一次。表达式只引用已经创建的输入，从构造上避免循环依赖。非法区间、同属性多写入、伪造表达式和缺失目标在接管前被拒绝，旧场景继续运行 |

运行 `node --test scripts/mio-tests/motion-scene.mjs scripts/mio-tests/motion-scene-bridge.mjs` 单测联动及交接，`npm run mio:test` 同时覆盖已有时间线、手势与组件。独立安装和编译范围见[验证记录](./mio-motion.md#共享运动值验证)。

## 通用执行层用法

`fx.scene` 同步执行一次声明函数。下例用两个可独立更新的输入计算距离，面板和提示共用一次采样。移动过程无需调用方逐帧计算。两个输入的轨迹同时运行时，每帧只合成一次面板变换。分别调用两次 `set` 改变值会立即采样两次。

静止输入重复设置当前值会跳过整组读回和提交，其他输入的动画继续运行。正在播放或已暂停的输入仍由 `set` 取消原任务，即使数值相同。临时投影和原生跟手输入也会先按原有规则交接。

**连续调用与组件内合并。** 对外的 `set` 仍同步生效，先改 x 再改 y 时，阈值回调可以看到中间状态。Slider 吸附和 AvatarGroup 焦点移动在组件内部明确哪些变化属于同一次操作，使用同一时间读数，每个受影响的场景只提交一次。嵌套更新随外层提交，回调里新发起的命令独立执行。公开入口和调用方式保持不变。

```ts
const x = fx.value(0)
const y = fx.value(0)
const distance = x.hypot(y)
const armed = distance.gte(80).and(x.gt(0))
const group = fx.scene(s => {
    s.bind(panel, { x, y, rotate: x.mul(0.16).clamp(-16, 16) })
    s.bind(hint, {
        opacity: distance.map([0, 40, 80], [0, 0.2, 1]),
        scale: s.when(armed, 1.12, 1)
    })
    s.on(armed, 'enter', notifyThreshold)
}, { onError: reason => console.error(reason) })

x.to(90, { duration: 400 })
y.to(30, { duration: 400 })
const inputs = await group.snapshot()
const horizontal = inputs.get(x)
```

| 入口 | 约定 |
| --- | --- |
| `fx.value(initial)` | 输入为有限数。只读的 `value`、`velocity`、`target` 各自按读取时刻求值。共用输入须由同一实例创建，可被多个场景引用。句柄放进 Vue 响应式容器后，内部帧状态仍由引擎维护 |
| `set(n)`、`stop()` | 前者中断当前任务并立即赋值，后者停在调用时刻。两者都保留绑定，取消不会补发完成 |
| `to(n, options?)`、`spring(n, options)` | 返回本轮 [`Playback`](./mio-motion-api.md#播放控制和诊断)。支持延时、时长、暂停、跳转、反播、取消、立即结束及播放回调。单次补间接受 `ease`，弹簧直接传 `stiffness`、`damping` 和可选 `velocity`。重复、往返编排仍用原时间线 |
| `await value.snapshot()` | 返回 `value`、`velocity`、`target`、`phase`、`remaining`、`timestamp`、`source`。阶段为 `idle`、`delayed`、`running` 或 `paused`，空闲目标为 `null`。剩余时间含等待，单位 ms。时间戳为本次读取的脚本时钟。来源 `trajectory` 表示轨迹估算，`native-frame` 表示按 Android、鸿蒙或 iOS 最近提交的轨道时间计算，`web-animation` 表示按浏览器动画时间计算 |
| `await scene.snapshot()` | 以运动值句柄为键，返回本场景引用的 `fx.value` 输入在同一时间戳的快照。`s.pan` 的只读输入不在其中。两种快照都不触发写入或事件 |
| `await scene.presentation()` | 以目标节点为键，读取 Android View 当前属性、鸿蒙最近提交的元素样式或 iOS 呈现层的仿射矩阵 `transform: [a, b, c, d, tx, ty]` 和 `opacity`。只返回读到的节点，其他平台和已销毁的场景返回空 Map |
| `add`、`sub`、`mul`、`div`、`hypot`、`abs`、`clamp`、`map` | 返回只读表达式。二元运算支持常量或数值表达式。`clamp(min, max)` 使用有限常量。`map` 至少两点，两侧等长且输入严格递增。区间内线性插值，越界取端点，输出可反向 |
| `lt`、`lte`、`gt`、`gte`、`eq`、`and`、`or` | 生成条件。`s.when(condition, yes, no)` 只求值选中的一侧，可用来避开除零。`s.on(condition, event, callback)` 首次只记录基线。条件变为真时触发 `enter`，变为假时触发 `leave`，均在整组写入后通知 |
| `s.onStep(expression, callback)` | 运动值或手势表达式都可按整数变化通知。首次挂载不触发，跨多档只回调一次。与条件共用一次消息，事件中保留整数或布尔类型 |
| `s.bind(node, props)` | 数值属性支持 `x`、`y`、`rotate`、`scale`、`scaleX`、`scaleY`、`opacity`、`width`、`height` 和 `borderRadius`。同节点可分次声明，禁止重复写同一属性。`scale` 同时占用两轴。跨任务争用任一变换会撤销旧组，单独的透明度可共存 |
| `s.mixColor(from, to, progress)` | 返回只读的 `MotionColor`，可绑定到 `color` 或 `backgroundColor`。这两个属性也接受固定的十六进制颜色。见[文字色与背景色](#文字色与背景色) |
| `s.bind(viewport, { scrollLeft, scrollTop })` | 按逻辑 px 写入[滚动位置](#滚动位置与手动接管)。两轴可独立绑定，也能和变换、透明度共用一个场景 |
| `s.bind(paint, { value })` | 用共享运动值或派生结果控制[渐变与遮罩](./mio-motion-api.md#渐变与遮罩)。整组使用通用时钟，图层释放时解除该组绑定 |
| `s.bind(digits, { value, blur })` | 控制[数字融合与前景虚化](./mio-motion-api.md#数字融合与前景虚化)。可只绑定其中一个属性。Android、鸿蒙、iOS 可与同宿主的变换、透明度合并到一份原生计划，Web 和微信用通用时钟绘制 |
| `scene.dispose()`、`fx.dispose()` | 场景只解除自己的绑定和监听，独立启动的运动值可继续供其他场景使用。实例销毁会同时取消所有在途任务，之后可复用 |

**交接速度。** `to` 从调用时刻的值开始，新速度由新曲线和时长决定。快照用运动值单位/秒，线性段和弹簧初速直接计算，其他曲线在采样点附近估算。弹簧参数沿用[归一化初速](./mio-motion-api.md#时间与曲线)。要显式接续时，目标与起点不同才可传入 `velocity: 当前速度 / (目标 - 当前值)`。已验证同向及反向弹簧都能从 +2.5 单位/秒起步。[裁剪器接管](./mio-motion.md#连续动画接管)已在内部连续轨道验证自动续速、制动和限速。它与运动值共用轨迹采样，按最近显示帧交接，普通 `to` 仍沿用指定曲线。

## 文字色与背景色

同一进度可以控制文字色、指示条和滚动容器。下面的 `label` 是已挂载的 `text` 节点，`marker` 是独立的 `view`。在 App 上给这两个节点设置 `:flatten="false"`，确保能单独操作。颜色与距离由调用方提供。

```ts
const progress = fx.value(0)
const scene = fx.scene(s => {
    const ink = s.mixColor(inactiveColor, activeColor, progress)
    s.bind(label, { color: ink })
    s.bind(marker, { backgroundColor: ink, x: progress.mul(distance) })
    s.bind(viewport, { scrollLeft: progress.mul(maxLeft) })
})
progress.to(1, { duration: 240 })
```

端点接受 `#RGB`、`#RGBA`、`#RRGGBB` 和 `#RRGGBBAA`，最后一位或两位表示透明度。声明时解析一次，主题变化时用新色值重新声明。运动值、派生表达式和常量都能作为进度。混色将进度限制在 0 到 1，分别对红、绿、蓝、透明度做线性插值并四舍五入。例如从 `#f00` 到 `#00f` 的中点是 `#800080`。同一进度驱动的位移仍可越过端点。

两个颜色属性各自占用一个通道。场景运行中，相邻帧的颜色相同就跳过该属性的样式写入。用 `fx.to(label, { color: nextColor })` 接管时，原场景整组退出，新动画从交接帧的颜色开始。不要同时让模板更新同一属性。

Android、iOS 和鸿蒙更新 `mio-native-motion` 并重编基座后可用原生颜色绑定。普通运动值遇到旧插件拒绝时整组使用通用时钟。Web 和微信含颜色绑定的场景也使用通用时钟。

## 滚动位置与手动接管

在滚动容器及内容完成布局后创建场景。下面让外部指示条跟随水平滚动。调用方提供起始位置 `initialLeft` 和可滚动距离 `maxLeft`，滚动范围变化时按新尺寸重新声明。

```ts
const left = fx.value(initialLeft)
const scene = fx.scene(s => {
    const offset = left.clamp(0, maxLeft)
    s.bind(viewport, { scrollLeft: offset })
    s.bind(marker, { x: offset.mul(0.5) })
})

// 用户开始拖动滚动容器时调用，留给系统处理随后的拖动和惯性。
function onTouchStart() {
    left.stop()
}

// 下次自动定位时从容器的实际位置接续。
function moveTo(actualLeft: number, target: number) {
    left.set(actualLeft)
    left.to(target, { duration: 240 })
}
```

滚动绑定是单向的。手动滚动不会反向改写运动值，绑定本身也不拦截容器的触摸。App 和 Web 可在接管时读取 `viewport.scrollLeft`。微信用 `@scroll` 记录手动滚动的 `event.detail.scrollLeft`，需要精确落点时再查询视图层的 `scrollOffset()`。避免同时绑定模板的 `scroll-left` 或开启容器自己的滚动动画。

首次挂载会写入起点。之后每个轴仅在对应指令变化时写入，其他轨道刷新或释放场景都不会把滚动位置拉回去。负值按 0 处理，上限由滚动容器决定。要让外部指示条也停在边界，像示例一样在共享表达式上限幅。滚动只用于场景绑定，普通时间线和 `fx.set()` 沿用原有属性集。

App 在更新 `mio-native-motion` 并重编基座后可用原生场景。普通运动值遇到旧插件时整组用通用时钟。Web 和微信的滚动场景也用通用时钟，微信通过带 id 的 `scroll-view` 调用 [`scrollTo`](../skills/cross-platform-pitfalls/references/weixin.md#滚动属性变了内容仍在起点)。

## 原生联动如何执行

所有输入都在延迟或停留时，三端原生联动等到最近一次变化或到站再唤醒。期间读取快照仍按经过时间计算进度。显式开启帧间隔统计时保留连续采样。Web 在预采样时跳过无变化的间隔，脚本阈值监听也会在等待期间休眠。

整组普通输入静止、全部暂停或都已到站时，无需为下一条命令额外读回位置。原生跟手坐标可独立变化，仍需读回。主动调用 `snapshot()` 或 `presentation()` 时继续查询平台。单独读 `target` 或 `velocity` 时只计算所需字段。

Web 会检查整条轨迹。全程不变的层直接同步样式，首尾相同但中途折返的层仍会播放。全部层静止且有待完成的任务时，保留一条浏览器时间线计时。

Web 按表达式依赖决定何时监听阈值。例如 `s.onStep(x.div(10), notify)` 只在 x 变化时逐帧检查，y 单独运动不会唤醒这条监听。事件依赖 `x.add(y)` 时会覆盖两者变化的时间段。中间到站的任务仍按时完成。未越界时复用上次结果，跨档后再生成新的事件数组。详见[第二轮联动与旋转优化](./mio-motion.md#第二轮联动与旋转优化)。

Android、鸿蒙和 iOS 使用含新插件的基座，目标节点挂载后再声明，建议显式设置 `:flatten="false"`。检查 `scene.path` 和 `job.path`，原生联动分别为 `android`、`harmony` 和 `ios`。自动选择脚本路径时查看 `reason`。指定 `driver: 'script'` 可在同一设备对照。

1. [编译器](../shared/mio/motion/scene/expression.ts)把输入、派生表达式、条件和绑定编成编号。[桥接层](../shared/mio/motion/platform/native/bridge.ts)先取得全部宿主，声明只提交一次。修改目标、暂停、反向和跳转时只更新轨道，旧批次的迟到通知会被忽略。
2. [Kotlin](../uni_modules/mio-native-motion/utssdk/app-android/MotionScene.kt)、[ArkTS](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionScene.ets) 和 [Swift](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionScene.swift) 分别在本端的显示时钟上采样全部输入，按需计算表达式，计算成功后在同一帧内更新变换、透明度、文字色、背景色和滚动位置。暂停或全部到站时关闭显示时钟。常规帧不回传，越界、跨档、到站和错误才通知脚本。回调中可以重新定向或销毁场景。
3. 支持平移、旋转、两轴缩放、透明度、文字色、背景色和滚动位置，允许负缩放与镜像过零。遇到宽高、圆角、同一输入供多个场景共享、宿主不可用或插件拒绝时，受影响的整组使用通用时钟。纯二维手势另由 [Android 手势层](../uni_modules/mio-native-motion/utssdk/app-android/MotionPan.kt)、[鸿蒙手势层](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionPan.ets) 和 [Swift 手势层](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionPan.swift)复用同一套表达式计算与图层写入。

用[管道回放](./mio-motion.md#跟手与管道对照)对比整数通知和连续绑定。旧版插件遇到无法解码的 `step` 指令时会拒绝这组计划，保留脚本路径。Android、鸿蒙和 iOS 默认跟随系统，可用[全局或单次配置](./mio-motion-api.md#刷新率策略)请求高刷。显示时钟统计按场景启用。

**单轴跟手输入。** 普通场景沿用版本 1。正式 Slider 通过[内部绑定](../shared/mio/motion/scene/scene-plan.ts)生成版本 2 的计划，`follow` 指向已挂载的手势和一个只读输入。挂载时核对当前触点，随后 [Android](../uni_modules/mio-native-motion/utssdk/app-android/MotionFollow.kt)、[鸿蒙](../uni_modules/mio-native-motion/utssdk/app-harmony/MotionFollow.ets) 与 [iOS](../uni_modules/mio-native-motion/utssdk/app-ios/MioMotionFollow.swift) 的跟手层每次移动把手时直接更新场景。吸附只为其余输入启动显示时钟，轨道命令不能覆盖触点。跨越阈值和主动读取时才需要把对应坐标同步给脚本。卸载读数会解除绑定，原手势仍可继续。基座拒绝这份计划或运行时失去来源时，组件恢复原有的读数布局，调试页不再显示「+ 管道」。

**读取状态。** 同步属性 `value.value`、`velocity` 和 `target` 供脚本按轨迹查询。调用快照时若读不到原生进度，来源退回 `trajectory`。呈现层可能比最近一次提交晚一帧，也可能还不存在。仿射矩阵无法唯一反推多圈角度、镜像方向或单个输入的瞬时速度，因此 `presentation()` 只返回实际读到的层属性。连续操作用上一次提交的轨道时间接续。

**错误与结束。**零时长且无等待的单次任务为 `instant`。无效声明同步抛错。运行时先完成整组计算，除零或非有限结果会在写入前停掉该场景。节点失效或实际写入失败也会解除该组，`active` 变为 `false`，错误写入 `reason` 并通知场景的 `onError`。宿主已经成功写入的样式不回滚。其他场景仍可继续使用同一输入。

## 调用方怎样声明联动

下面只演示向右拖动的分支，`threshold` 是示例阈值，`exitX` 是移出屏幕的目标位置。实际的[划卡声明](../laboratory/motion/swipe-deck.ts)还包含左、下两个方向。图标弹跳用于展示条件动作，划卡验证页没有额外装饰。微信使用 [WXS 模板接线](./mio-motion-api.md#二维手势与松手决策)。

```ts
const deck = fx.scene(s => {
    const pan = s.pan(hitArea)
    const right = pan.x.gte(threshold)
    const armed = pan.dragging.and(right)

    s.bind(card, {
        x: pan.x,
        y: pan.y,
        rotate: pan.x.map([-120, 0, 120], [-16, 0, 16])
    })
    s.bind(nextCard, {
        scale: pan.distance.map([0, 120], [0.955, 1]),
        y: pan.distance.map([0, 120], [11, 0])
    })
    s.bind(hint, {
        opacity: s.when(pan.dragging, pan.x.map([0, threshold], [0, 1]), 0),
        scale: s.when(armed, 1.18, 1)
    })

    // 内层图标单独做弹跳，外层 hint 仍由连续绑定控制。
    s.onEnter(armed, {
        target: icon,
        keyframes: [{ scale: 1 }, { scale: 1.12 }, { scale: 1 }],
        duration: 180
    })
    pan.release({
        cases: [{ when: right, key: 'right', to: { x: exitX }, duration: 400 }],
        fallback: { key: 'restore', to: { x: 0, y: 0 },
                    spring: { stiffness: 260, damping: 22 } }
    })

    // 以下函数只在相应事件发生时回到调用方。
    s.on(armed, 'enter', notifyThreshold)
    pan.on('release', onDecision)
    pan.on('settled', onSettled)
})
```

| 声明 | 执行约定 |
| --- | --- |
| `fx.value(initial)` | 创建可复用的运动值。`set` 立即设置，`to` 改绝对目标，`spring` 按弹簧参数运动，`stop` 停在当前值。相对追加由调用方明确给出增量。运动值跨多次播放保留，`to` 返回的播放句柄只控制本轮任务 |
| `s.pan(area)` | 同一手势提供 `x`、`y`、`velocityX`、`velocityY`、`distance` 和拖动阶段。位置相对静止原点，距离为两轴位移的模。重抓保留抓取偏移。位移用逻辑 px，时间用 ms，角度用度，速度用对应单位/秒 |
| `map`、`clamp`、`abs`、四则运算、距离 | 产生只读派生值。`map` 两侧等长，输入至少两点且严格递增，分段线性插值，默认夹在端点，可反向输出。构建时拒绝非有限常量，执行时除零或非有限结果停止该组并报错，不写入异常值 |
| 比较、`and`、`or`、`s.when` | 条件也是可共享的派生结果。`when` 按当前条件选择一个值。`onEnter` 只在假变真时触发，首次挂载只建立基线，离开后重新进入可再触发 |
| `s.bind`、`s.onEnter` | 执行端持续更新绑定。条件由假转真时，脚本收到一次通知并启动独立时间线，后续播放按时间线能力选路。每个属性同时只有一个写入者，同节点的变换统一合成。需要叠加时显式组合成一个表达式或分内外层，禁止用两个动画争用同一缩放 |
| `pan.release` | 松手时固定一次位置、速度与判定结果，按声明顺序选择首个命中分支，否则走 `fallback`。多个区域竞争时先求最大有效进度和同分顺序，再生成互斥条件。未指定的轴保持松手值。收尾继续驱动手势输入。`lock: true` 阻止再次触摸，换卡时须重建该组 |
| `s.on`、`pan.on` | 只注册事件标识，回调留在调用方。`release` 报告本次决策，`settled` 报告正常落位。收尾不等待业务返回。系统取消、重抓、换节点、卸载分别处理，不允许旧任务重复提交或清理新节点 |

同一时刻一个运动值只有一个驱动来源。手势期间由触摸推进，松手后由选中的轨迹推进，回弹中重抓时先中断旧轨迹。点击、取消和提交的业务含义由组件决定，Motion 不保存选择历史或调用业务接口。

## 状态与执行

例如 `pan.x.mul(0.16).clamp(-16, 16)` 表达「横向每移动 1px 转 0.16°，最多转 16°」。执行端可将它解析成下面的计算顺序。内部的[场景计划](../shared/mio/motion/scene/scene-plan.ts)与[手势规则](../shared/mio/motion/gesture/pan.ts)由引擎维护，业务只依赖公开声明。

| 编号 | 运算 | 输入 | 当 x 为 120px |
| --- | --- | --- | --- |
| 1 | 读取 | 手势 x | 120 |
| 2 | 乘法 | 结果 1、常量 0.16 | 19.2 |
| 3 | 限幅 | 结果 2、下限 −16、上限 16 | 16 |
| 4 | 绑定 | 卡片旋转角、结果 3 | 本帧合成变换包含 16° |

1. **声明和挂载。** 先解析真实节点与手势入口，再检查表达式类型、依赖和属性冲突。可序列化的计划只含版本、编号、常量、运算、目标属性、分支和事件标识。节点引用与回调在本地登记。声明函数和任意 JS 闭包都不交给 Swift、Kotlin 或 WXS 执行。
2. **每次采样。** 执行端按依赖顺序计算，共用的派生值只算一次。先算完所有节点，再合成样式、写入并派发事件。触摸移动不重复创建补间。静止时停止帧调度。值变化无需重新解析整份计划，尺寸变化由组件重新量测并更新范围。
3. **读取状态。** `await value.snapshot()` 或 `await scene.snapshot()` 按需返回运动值快照，手势在 `release` 和 `settled` 事件里给出两轴采样。呈现层、轨迹估算和最近通知各有不同用途。后续动效直接引用表达式，避免业务层轮询。
4. **中断和释放。** 每次交接先停旧写入，保留当前值和可用速度，再启用新驱动。用场景和轮次标识过滤迟到事件。`scene.dispose()` 只移除自己的绑定、监听和任务，`fx.dispose()` 清理实例。相同模板换卡后仍须区分前后两次操作。

## 五端执行与回退

2026-12-28 用 HBuilderV 5.41 编译独立 Motion 包测试页。Android 15 和 iOS 模拟器使用原生场景，H5 与微信开发者工具使用通用时钟。四端均验证了半透明中点、位移和滚动同步，以及[普通时间线接管](../skills/cross-platform-pitfalls/references/shared.md#原生场景交给时间线时颜色起点解析失败)。鸿蒙通过应用转译与 ArkTS 逻辑回归。新增颜色绑定仍需真机复测。

| 平台 | 数值联动 | 二维手势及收尾 | 仍需验证 |
| --- | --- | --- | --- |
| iOS | Swift 按显示时钟采样，整组写入变换、透明度、文字色、背景色和滚动位置 | UIKit 主触点与 Swift 规则共用一个计划，松手后按需启动显示时钟 | 新基座下的滚动竞争、低电量与高刷真机 |
| Web | [Web Animations](../shared/mio/motion/platform/web/web-scene.ts) 预采样已知轨迹，所有节点共享起点 | 主指针捕获，事件中计算并写入，松手使用帧时钟 | 移动 Safari 与真实滚动竞争 |
| 微信 | 显式 `fx.value` 轨迹使用通用时钟 | [WXS](../shared/mio/motion/platform/weixin/motion-pan.wxs) 本地计算触摸、条件、松手分支与回位。触摸区和目标在同一组件作用域 | 真机后台恢复、滚动让位和低端设备 |
| Android | Kotlin 通过 Choreographer 采样，更新 View 变换与透明度，通过 UniElement 写颜色和滚动位置 | MotionEvent 主触点、表达式和松手决策共用同一计划 | [60 Hz 真机已验证](./mio-motion.md#android-真机验证)，高刷和旧系统待测 |
| 鸿蒙 | ArkTS 在 DisplaySync 采样，向 UniElement 写入变换、透明度、文字色、背景色和滚动位置 | 首个触点、表达式、松手条件与收尾共用计划 | [真机验证](./mio-motion.md#鸿蒙真机验证)，样式读取不代表已经上屏 |

- **整组退回。** 同一个输入跨场景共享、宽高或圆角、外部运动值和手势混合时，整组走通用路径。Web 和微信绑定颜色或滚动位置时，同组变换也由通用时钟更新。其他独立场景继续按自己的能力选路。微信强制兼容仍需模板转发触摸。App 三端使用通用路径时对照原生执行结果。
- **数字融合。** [手势融合示例](../laboratory/motion/morph.ts)把横向位移映射到 `value`，还可以把派生值绑定到 `blur`。Android、鸿蒙、iOS 可在原生端同步驱动文字和宿主变换。Web、微信含数字绘制层的场景用通用时钟，微信的 WXS 转交触点，像素始终留在本地画布。绑定前检查 `digits.active`，未挂载时直接显示目标文字。
- **浏览器轨迹。** 仅提交同一文档内可动画的节点。静态时间段、拐点和端点共用一份时间表。按依赖顺序补齐分段映射、限幅和绝对值的拐点，非线性轨迹按误差细分。仅为样式计算关键帧，事件里的条件保持短路求值。超过 512 个关键点、时间过长或振荡过快、`when` 跳变、动态除数等情况转回通用时钟。需要阈值通知或分时到站时才订阅浏览器帧时钟检查时间，不逐帧重写样式。
- **中断。** 只要目标可用，部分提交失败就撤销已启动的整组动画。浏览器中断后从剩余动画、文档时间线或最后有效读数接回。节点卸载或表达式错误会停组并报告。控制器只接收当前轮次的消息，销毁后不补报完成。
- **手势。** 首次移动到 4px 后确认单指二维拖动。重抓保留抓取偏移。停留超过 80ms 再释放按零速度判断。未声明松手规则时，默认用 220ms 回原点。系统取消同样归零并抑制选择，收尾过程中可再次抓取。平台上只把条件翻转、松手决策、落位或错误送回脚本。真实执行路径及回退原因见 `scene.path`、`scene.reason`。

## 首版联动接口取舍

- 按场景声明，保留 `fx.scene` 内的 `s.bind`，不另设 `fx.bind`。跨场景共用一个运动值时仍能清晰界定写入权、回退和销毁范围。
- 采用有限数值、派生表达式和可组合条件。连续绑定、一次性动作、离散通知、松手规则分开声明。各端接收可序列化的指令，任意闭包留在调用方。
- `bindDrag` 继续负责单轴场景。多指缩放、滚动源、任意布局及跨平台自绘需要独立用例。组件私有的受控跟手与连续轨道不加入公开 API。
- [首版回归](./mio-motion.md#首版联动回归)记录编译、模拟输入、浏览器开销和未测项。真机输入到上屏的延迟按[同机对照](./mio-motion.md#真机如何比较)单独验收。
