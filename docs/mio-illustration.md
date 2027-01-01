# Illustration 插画播放

将设计好的 SVG 交给 [`mio-illustration`](../components/mio-illustration/mio-illustration.uvue)。路径、颜色、笔顺、缓动和时长都写在 SVG 里。页面只负责选择文件和控制播放。静态 SVG 保留原图，组件不会为它添加动画。

## 直接播放

将[设置完成](../pages/component/static/illustration/done.svg)复制到项目的 `static/done.svg`，或换成自己的文件。下面的用法会在进入可见区域时播放一次。动画在 1.6 秒时完成并保留末帧。

```vue
<mio-illustration src="/static/done.svg" :loop="false" />
```

仓库的[示例页](../pages/component/illustration.uvue)放在「组件目录 → 展示 → 插画播放」，可以在设置完成、[账号安全](../pages/component/static/illustration/security.svg)和[静态对照](../pages/component/static/illustration/done-static.svg)之间切换。勾选「换成路径形变示例」可查看[自动降级的完成图](../pages/component/static/illustration/done-morph.svg)。素材留在示例分包，发布包不包含业务插画。

## 动画不支持时

如果一份插画里有播放器无法处理的动画，例如改变路径形状的 `<animate attributeName="d">`，组件会将整张插画作为静态图显示，不会让部分图层单独播放。

- 对可以直接读取的属性，优先取 `values` 最后一项，其次取 `to`。例如形变示例的横线变成对勾，描边偏移归零，光芒也恢复到完整亮度。
- 无法确定终值的属性保留原始值。例如沿路径移动的 `animateMotion` 保留原位置。静态图不计算 CSS 关键帧、事件时序和重复叠加，建议在图形属性或内联样式中给出可见的底图。
- 降级成功只触发 `load`，结果为 `{ duration: 0, renderer: 'image' }`。页面可用 `duration > 0` 决定是否显示播放控件。更换 `src` 后，支持的动画按当前设置重新播放。

## 尺寸与布局

页面负责插画的位置、对齐和留白。组件只占画框的空间，宽度取容器可用宽度和所选档位上限中的较小值。画框默认按 3∶2 等比缩放，SVG 保持原始比例，在框内居中完整显示。

| `size` | 容器足够宽时 | 在 180px 宽的容器中 |
| --- | --- | --- |
| `small` | 144 × 96px | 144 × 96px |
| `medium`（默认） | 240 × 160px | 180 × 120px |
| `large` | 360 × 240px | 180 × 120px |

```vue
<!-- 页面负责居中，大号画框最宽 360px -->
<view style="align-items: center">
    <mio-illustration src="/static/done.svg" size="large" />
</view>

<!-- 只指定宽度时，高度仍按 3∶2 计算 -->
<mio-illustration src="/static/done.svg" :root-style="{ width: '100%' }" />

<!-- 同时指定宽高可换成方形画框 -->
<mio-illustration src="/static/done.svg" :root-style="{ width: '120px', height: '120px' }" />
```

切换档位或修改画框样式会保留播放进度，暂停时仍停在原来的帧。撤销外部宽高后恢复当前档位。

## 页面控制

下面的例子从暂停开始。绑定的是[组件实例](../components/mio-illustration/types.ts)，定位单位是秒。项目使用独立包时按下面的路径导入类型，在本仓库开发时改用 `@/components/mio-illustration/types`。

```vue
<template>
    <mio-illustration ref="art" src="/static/done.svg" :autoplay="false" :loop="false"
        :root-style="{ width: '216px', height: '144px' }" @load="loaded" @error="failed" />
    <text v-if="error">{{ error }}</text>
    <mio-space v-else wrap>
        <mio-button text="播放" @click="art?.play()" />
        <mio-button text="暂停" @click="art?.pause()" />
        <mio-button text="看中间帧" @click="preview" />
        <mio-button text="重播" @click="art?.replay()" />
    </mio-space>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { MioIllustrationExpose, MioIllustrationInfo, MioIllustrationError } from '@/uni_modules/mio-ui/components/mio-illustration/types'

const art = ref<MioIllustrationExpose | null>(null)
const error = ref('')
const duration = ref(0)

function loaded(info: MioIllustrationInfo) {
    duration.value = info.duration
    error.value = ''
}

function preview() {
    art.value?.pause()
    art.value?.seek(duration.value / 2)
}

function failed(reason: MioIllustrationError) {
    error.value = reason.message
}
</script>
```

| 属性 | 行为 |
| --- | --- |
| `src` | 必填。接受包内绝对路径、HTTP(S) 地址、完整的 SVG 字符串或 `data:image/svg+xml` 地址，包括 UTF-8 百分号编码和 Base64。空字符串清空内容。远程文件要满足 Web 跨域和小程序请求域名等平台要求。 |
| `size` | [画框尺寸](#尺寸与布局)，可选 `small`、`medium`、`large`。省略时继承 `illustration.size` 或公共 `size`，默认 `medium`。 |
| `autoplay` | 默认 `true`。加载时决定是否自动开始，运行期间改为 `false` 暂停，改回 `true` 播放。关闭自动播放后仍可用实例方法控制。 |
| `loop` | 省略时按文件里的 `repeatCount="indefinite"` 决定是否循环。显式 `true` 循环整轮，`false` 播放一轮。动画内部的有限重复仍属于这一轮。 |
| `speed` | 正数倍速，默认 `1`，例如 `0.5`、`1.5` 或 `2`。改变倍速或循环策略保留当前位置。 |
| `motion` | 沿用[应用和局部配置](./mio-ui.md#应用与局部配置)中的 `motion` 和 `illustration.motion`。默认 `full`。设为 `essential` 或系统要求减少动态效果时，直接显示末帧并停用播放控制。恢复完整动效后可以重播。 |
| `root-class`、`root-style` | 给画框添加外部类或样式。通过 `root-style` 可覆盖预设宽高，默认最大宽度为父容器的 100%。 |

- **实例方法**　`play()` 从当前位置播放，已到终点时从头开始。`pause()` 留在当前帧。`stop()` 停在首帧。`replay()` 立即从头播放。`seek(seconds)` 把时间限制到本轮范围，暂停中定位保持暂停，定位到末尾直接停下。
- **指定初始画面**　在 `load` 回调里同步调用 `seek(info.duration / 2)` 和 `pause()`，可以直接显示中间帧。播放器会等回调结束再执行最终指令，期间不会短暂起播。暂停时调整倍速和循环，续播时生效。
- **时间读数**　`duration` 和 `currentTime` 是只读的秒数。它们按访问时刻返回数值，不会逐帧触发页面更新。进度条可在播放时定期读取，暂停、播完和卸载时结束读取。
- **事件**　`load` 携带 `{ duration, renderer }`，其中 `renderer` 为 `image`、`canvas` 或 `native`。静态图时长为 0，仅报告加载结果。`play`、`pause` 对应实际运行状态变化，包括暂时离屏和恢复。`ended` 仅在非循环播放自然到达终点时触发。暂停、停止、手动定位和换源不会触发 `ended`。
- **换源和离屏**　切换 `src` 会释放旧画面，取消未完成的下载，按新文件和当前 `autoplay` 重新开始。原先正在播放的内容在重新入屏或页面恢复时续播，主动暂停的内容保持暂停。在下载期间可以提前暂停或定位。
- **失败处理**　`error` 携带 `{ code, message }`。`load` 表示读取失败，`parse` 表示文件损坏、图形无法解析、时间轴无效或超出复杂度限制，`render` 表示绘制或图片解码失败。页面可以在收到事件后改用另一份素材。

## 给设计师的导出建议

优先交付一份自包含的 UTF-8 SVG，保留 `viewBox`，将文字转成轮廓，把样式放在元素属性里。逐笔出现的效果用 `stroke-dasharray` 和 `stroke-dashoffset` 表示。可以将单条路径的 `pathLength` 设为 1，这样不需要手算曲线长度。

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60">
  <path d="M20 30 L42 49 L80 11" fill="none" stroke="#06AB91"
        stroke-width="6" stroke-linecap="round" stroke-linejoin="round"
        pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1">
    <animate attributeName="stroke-dashoffset" values="1;0"
             begin="0s" dur="800ms" fill="freeze"/>
  </path>
</svg>
```

延迟起笔时要设置路径本身的初始偏移。希望最后停在完整图形时，给动画写上 `fill="freeze"`。省略时，有限动画结束会撤销自己的效果，恢复底图或仍在生效的动画。这也会影响减少动态效果时看到的末帧。

| 动态文件 | 支持范围 |
| --- | --- |
| 坐标与图形 | `viewBox` 或明确宽高，等比居中。支持 `g`、`path`、`line`、`polyline`、`polygon`、`circle`、`ellipse`、`rect`，包括圆角、相对坐标、弧线、二次和三次贝塞尔曲线。几何长度使用用户单位或 px。 |
| 画笔 | 单色填充和描边，建议使用十六进制颜色、逗号分隔的 `rgb()`、`rgba()` 或 `none`。支持线帽、连接处、线宽、虚线、透明度与 `fill-rule="evenodd"`。可直接写展示属性或使用行内样式。 |
| `animate` | `stroke-dashoffset`、`stroke-width`、`fill`、`stroke`、`opacity`、`fill-opacity`、`stroke-opacity`，用 `values`、`from` 和 `to` 或单独的 `to` 给出。 |
| `animateTransform` | `translate`、`scale`、`rotate`、`skewX`、`skewY`。指定 `attributeName="transform"` 和 `type`，使用 `values` 或成对的 `from` 与 `to`。支持 `additive="sum"` 叠加已有变换。 |
| 节奏 | `begin` 为非负时间，`dur` 为正时长，接受秒和毫秒。支持 `keyTimes`、`keySplines` 以及 `linear`、`discrete`、`spline`。重复次数支持正整数或 `indefinite`。 |

整轮时长取所有动画结束时间的最大值。无限重复的动画按第一次结束时间参与计算，较短的轨道会在本轮内继续重复。整轮循环后，所有轨道回到时间 0。

**交付边界**　播放器支持上表中的 SVG 声明式动画。路径形变等无法播放的动画按[静态规则](#动画不支持时)处理。动态文件和降级图共用基础图形与画笔范围，请避免脚本、外部资源、文字、渐变、蒙版、滤镜和裁剪路径。表外的样式可能被忽略。组透明度逐个图形相乘，交叠时可能与整组离屏合成不同。描边动画宜使用等比缩放。静态文件通过结构检查后由平台图片控件显示，兼容性取决于该端的 SVG 解码器。

每个文件最多 1,048,576 个 UTF-16 代码单元和 4,096 个元素。动态文件最多 1,024 个图形，一轮最长一小时。动态文件和降级图按路径长度估算整幅图的虚线段数，实线段和间隔都计入 32,768 段上限。超限触发 `parse` 错误，可增大虚线间距或合并不需要描边的路径。嵌套、路径、重复次数和采样工作量也有上限。

## 平台与验证

Web 和微信小程序使用 Canvas 2D。App 优先使用 [mio-native-illustration](../uni_modules/mio-native-illustration/)，Android 使用系统 Canvas，iOS 使用 Core Graphics，鸿蒙使用 ArkGraphics2D。组件加载时解析一次 SVG，向原生视图提交路径和时间数据，播放时由平台负责刷新。原生视图不可用时尝试 Canvas 2D，实际后端以 `load` 的 `renderer` 为准。

Android、iOS 的 Canvas 回退和 iOS 原生插画将绘制位图的长边限制在 4096 像素以内，保持画框尺寸与比例。iOS 在短时间内反复销毁大量 Canvas 后，新画布会先以一倍屏密度播放，停留 750 毫秒后按画框恢复清晰度。恢复时保留进度和暂停状态，不重复触发 `load`。

使用完整包时请一起安装原生模块。首次接入或更新后要重新构建 App 或自定义基座，标准基座可能记录缺少原生插件的日志。无需额外安装 Lottie 或第三方 SVG 引擎。单独安装 Mio Motion 不会带入插画模块。

[五端验证记录](./mio-component-polish.md#illustration-插画播放)区分了示例页实测、原生绘制测试和仍待验收的设备。运行 `npm run mio:test` 可检查 SVG 编译、播放控制和跨端回退。使用已启动的模拟器还可运行 `npm run illustration:test:ios -- <UDID>` 或 `npm run illustration:test:android -- <设备序列号>`，直接测试原生绘制层。
