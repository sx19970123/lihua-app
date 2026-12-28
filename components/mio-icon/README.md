# Icon 图标

`mio-icon` 用字体绘制单个图标。内置图标默认按字形面积重心对齐。

```vue
<mio-icon name="search" :size="20" />
<mio-icon name="heart-filled" :size="24" color="#e34b60" />
```

## 旋转和镜像

`rotate` 接受角度数值，正数顺时针，负数逆时针。`flip` 支持水平、垂直和双向镜像。两者叠加时，先在图标自身坐标中翻转，再旋转。内置图标与自定义图标都能使用。

```vue
<mio-icon name="chevron-right" :size="20" :rotate="90" />
<mio-icon name="search" :size="20" flip="horizontal" />
<mio-icon name="search" :size="24" :rotate="-45" flip="vertical" />
```

## 连续旋转

用 `spin` 开启顺时针匀速旋转，每秒一圈。将它绑定到刷新状态，结束时会回到当前 `rotate` 和 `flip` 指定的姿态。

```vue
<mio-icon name="refresh" :size="20" spin />
<mio-icon name="refresh" :size="24" :spin="refreshing" :rotate="45" flip="horizontal" />
```

开启 `spin` 后，由 [Mio Motion 播放器](./parts/icon-spin.uvue) 驱动外层容器。字形层保留颜色、光学对齐和静态变换。普通静态图标只渲染一个 `text`，不创建播放器或监听视口。

- Motion 根据平台处理匀速整圈的旋转方向，调用方只需开关 `spin`。
- 接近视口时续播，默认预留 64px。Web、微信和支持相交监听的 App 使用[可见性跟踪](../../shared/mio/progress/visibility.ts)。iOS 嵌套滚动区可能等到入屏才恢复。App 缺少接口、监听异常或 500ms 内没有首报时回退到共享位置检查，靠近窗口约每 250ms 一次，持续远离且位置稳定时约每 500ms 一次。无法判断位置时保持播放。
- 页面隐藏时暂停并停止跟踪视口，返回时重新判断。关闭 `spin`、字形消失或卸载时释放播放器。任务结束后建议及时关闭 `spin`。
- 公共或 `icon` 配置设置 `motion: 'essential'`，或环境报告偏好减少动态效果时，保留静态角度和镜像。支持媒体查询变化通知的浏览器会响应播放期间的系统设置变化。

每次新建播放时读取 `frameRate`。连续旋转时建议显式传入 `size` 和 `color`，或通过 `root-class`、`root-style` 装饰字形。

### 为什么旋转后仍能居中

同一节点上的两条 `transform` 声明会互相覆盖。Icon 把调用方变换、静态旋转、镜像和光学平移合并成一条声明。对字形上的点，依次执行光学平移、镜像、静态旋转、调用方变换，最后由外层执行连续旋转。例如同时旋转和放大搜索图标：

```vue
<mio-icon name="search" :size="20" root-style="transform: rotate(90deg) scale(1.2)" />
```

按当前[偏移字典](./optical-offsets.ts)，水平位移为 20 × 0.01552 = 0.3104px，垂直位移为 20 × 0.01592 = 0.3184px。合并后的样式如下。

```css
transform: rotate(90deg) scale(1.2) translate(0.3104px, 0.3184px);
```

对字形上的点，变换从右往左生效。先把重心移到中心，再缩放、旋转，修正方向也跟着图标转。变换不改变布局占位，放大时记得留出空间。

| 需要的效果 | 写法 |
| --- | --- |
| 组合多个变换 | 在同一个字符串里写多个函数。样式数组里重复的 `transform` 只保留最后一项 |
| 清除旋转，保留光学对齐 | 关闭 `spin`，移除 `rotate` 及 `root-style` 里的旋转 |
| 只保留手动变换 | 设置 `:optical-alignment="false"`，继续传入 `root-style` |
| 用 CSS 类、普通 `style` 或动画控制变换 | 把变换放到外层容器。组件只能合并从 `root-style` 读取的变换 |

### 展开箭头

让外层负责旋转，Icon 负责居中。将 `expanded` 绑定到展开状态。如果点击区域需要保持固定，把点击事件放在旋转层之外。

```vue
<view class="arrow-motion" :class="expanded ? 'arrow-open' : ''">
  <mio-icon name="chevron-right" :size="16" />
</view>
```

```css
.arrow-motion {
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  overflow: visible;
  transition-property: transform;
  transition-duration: 0.2s;
}
.arrow-open {
  transform: rotate(90deg);
}
```

## 字号与配置继承

优先传数值 `size`。可读到像素字号时，偏移量等于字号乘以字典比例。`root-style="font-size: 20px"` 和 `:root-style="{ fontSize: 20 }"` 都会覆盖 `size`。样式数组混用 `fontSize` 和 `font-size` 时以最后一项为准。

仅靠样式类或 CSS 变量设置字号时，百分比平移根据节点宽高计算，可能受行高和容器拉伸影响。图标保留字体默认行高，需要固定图标列高度时可使用外层容器。

在应用入口设置默认值。本文导入路径适用于已安装到 `uni_modules` 的 Mio UI。

```ts
import { createMio } from '@/uni_modules/mio-ui'

app.use(createMio({ icon: { opticalAlignment: false } }))
```

局部配置可以重新开启对齐，单个实例仍可关闭。

```vue
<mio-config-provider :config="{ icon: { opticalAlignment: true } }">
  <mio-icon name="search" :size="20" />
  <mio-icon name="search" :size="20" :optical-alignment="false" />
</mio-config-provider>
```

省略或传入 `undefined` 时，从最近的 Provider 逐层向上查找，再读取应用配置，最终默认开启。Button 和 Tag 显式传给 Icon 的选项优先于继承值。

## 自定义字库

先由应用加载字体并通过 `@font-face` 声明字体名。假设字体名为 `ProjectIcons`，搜索图标位于 U+E001，可按以下方式注册。

```ts
import { registerIconFamily } from '@/uni_modules/mio-ui/components/mio-icon/index'

registerIconFamily('project', {
  fontFamily: 'ProjectIcons',
  glyphs: { lookup: '\ue001' }
})
```

```vue
<mio-icon name="project:lookup" :size="20" />
<mio-icon family="project" name="lookup" :size="20" />
```

- 显式 `family` 优先于名称前缀。两者都省略时使用默认库。同一模块的 `setDefaultIconFamily('project')` 可切换默认库，传入 `'mio'` 恢复内置库。
- 默认库缺字时会查找内置图标。显式选库后缺字则不渲染。实际命中自定义库时，即使复用内置字体名，也不会应用内置偏移。
- 重新注册同名库会更新已渲染的图标。库名不能为空或包含冒号，`mio` 和兼容名称 `lihua` 保留给内置库。
- iOS 原生控件使用的 PostScript 名与页面字体名不同时，可在注册对象中补充 `iosFontName`。注册映射不会安装字体。

## 属性

| 属性 | 类型 | 默认行为 |
| --- | --- | --- |
| `name` | `string` | 省略时不显示。支持内置名称、动态字符串和 `family:name` |
| `family` | `string` | 使用名称前缀或当前默认库 |
| `size` | `number` | 单位 px。省略、非正数或非有限值均不指定内联字号 |
| `color` | `string` | 不指定内联颜色 |
| `rotate` | `number` | 默认 0°，忽略非有限值 |
| `flip` | `'horizontal' \| 'vertical' \| 'both'` | 默认不翻转 |
| `spin` | `boolean` | 默认关闭，开启后每秒顺时针一圈 |
| `optical-alignment` | `boolean` | 继承配置，默认开启 |
| `root-class` | `string` | 添加到绘制字形的 `text` 节点 |
| `root-style` | `StyleValue` | 接受字符串、对象或数组，作用于同一节点 |

## 排查图标不显示

非空名称查找失败时，开发环境按字库和图标名警告一次，生产环境保持静默。先检查拼写、字库前缀和注册顺序。如果映射存在却显示方框，检查字体资源、字体名和 Unicode 码位是否匹配。

[内置名称](./glyphs.ts)由生成器维护。[IconsType](./types.ts) 从映射键自动推导，适合限制只允许内置名称的业务字段。
