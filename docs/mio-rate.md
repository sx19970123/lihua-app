# Rate 评分与 Reaction 点赞收藏

Rate 用数字表示分值，Reaction 用布尔值表示激活状态。两者各自处理手势和事件，复用[图标动效](../shared/mio/icon-motion/icon-motion.uvue)。省略 `v-model` 时由组件保存当前值。

同页的评分、点赞和收藏共用一组页面显隐回调。多个图标同时播放时共用 [Motion 帧时钟](../shared/mio/motion/core/clock.ts)，各自按动作开始后的时间采样。中途改分或卸载只停止对应图标，离页时取消在途动画，返回后保留已确认的状态。

| 组件 | 示例 | 公开类型 |
| --- | --- | --- |
| [mio-rate](../components/mio-rate/mio-rate.uvue) | [评分、半星与配色](../pages/component/rate.uvue) | [RateProps、RateEmit、RateIconSlot](../components/mio-rate/types.ts) |
| [mio-reaction](../components/mio-reaction/mio-reaction.uvue) | [点赞、收藏与保存失败回退](../pages/component/reaction.uvue) | [ReactionProps、ReactionEmit](../components/mio-reaction/types.ts) |

## Rate 评分

默认显示五颗浅灰实心星，已选部分为金色。点选或横滑都能评分。星形之间的空隙也能命中，动效期间每格的触区保持固定。

```vue
<mio-rate v-model="score" />
<mio-rate v-model="score" :step="0.5" clearable color="#FF8A34" />
<mio-rate v-model="score" :color="['danger', '#FA3', 'success']" @change="saveScore" />
<mio-rate :model-value="4.7" readonly size="small" />
```

### 颜色

`color` 接受单个颜色或颜色数组。预设色（`gold`、`purple`）、语义色（`primary`、`danger`、`success`）和十六进制色号（`#RGB`、`#RRGGBB`）可以混用。默认值为 `gold`。

| 配置 | 五星评分中的效果 |
| --- | --- |
| `color="gold"` 或 `color="#FF8A34"` | 所有分数使用同一个选中色 |
| `:color="['orange', '#FFD43B']"` | 1 星使用起始色，5 星使用结束色，中间自动混色 |
| `:color="['danger', '#FA3', 'success']"` | 1、3、5 星分别使用三个指定色，2、4 星取相邻两色的中间色 |
| 五种颜色 | 每个整星分数对应一种指定色，半星取相邻两色的中间色 |

- 数组中的颜色在第 1 星到满分之间等距分布。0 分只显示未选色，0 到 1 分之间的填充部分沿用首色。一个颜色的数组等同单色。满分为 1 时，选中取末色。
- 按当前预览分或确认分计算一个颜色，已选部分和散出的小图标统一使用该色。小数分数直接参与计算。例如上面的三色配置中，3.5 分从第二色向第三色混入 25%。
- [Mio 取色工具](../utils/mio/components/color.ts) 用 `resolveColors` 取当前主题的 `base`，再用 `interpolateColors` 在相邻颜色间插值。色号按亮色主题指定，深色模式自动适配。切换主题只重算颜色。空数组、无效的颜色节点和渐变字符串回退为 `gold`。

### 其余接口

| 接口 | 默认值 | 约定 |
| --- | --- | --- |
| `v-model`、`count` | `0`、`5` | 分值限制在 0 到满分之间，0 表示未评分。图标数量应为正整数 |
| `step` | `1` | 可选 `0.5`，每格左半选半星、右半选整星。外部传入 4.7 等小数时按实际比例填充 |
| `clearable`、`swipeable` | `false`、`true` | 开启清空后，重复点选当前分值清零。横滑回原值保留原分 |
| `readonly`、`disabled` | 均为 `false` | 只读保留配色，禁用置灰，两者均不响应操作 |
| `size`、`icon-size`、`gap` | `default`，其余随尺寸档 | 支持 `small`、`default`、`large`，可单独调整图标大小和间距 |
| `icon`、`inactive-icon` | `star-filled`、跟随 `icon` | 可用 `inactive-icon="star"` 显示空心未选星。自定义 `#icon` 插槽提供序号、填充比例、颜色和尺寸 |
| `animated`、`burst`、`haptic` | 均为 `true` | 整体动效、散出小图标和触感反馈。关闭整体动效时同时关闭粒子 |
| `burst-threshold` | `0.6` | 点按加分时按新分值除以满分判断是否触发粒子，达到阈值即可触发 |
| `root-class`、`root-style` | 未传 | 作用于整组外壳 |

横滑期间用 `preview` 报告临时分值。松手且分值发生变化时依次触发 `update:modelValue` 和一次 `change`，预览结束发出 `preview(null)`。起手纵向滚动、触摸取消或中途禁用时恢复已确认的分值。预览时从外部改分会立即结束预览并显示新值。评价文案和校验由页面处理。

插槽 `#icon="{ index, fill, color, inactiveColor, size }"` 替换每格的图标内容。`index` 从 0 开始，`fill` 介于 0 和 1 之间。插槽自行绘制小数填充。散出的粒子仍使用 `icon` 指定的字形。

### 动效

- 点按加分时，新增的星在各自弹跳开始的那一帧点亮。比如从 2 分点到 5 分，前两颗保持点亮，第 3、4、5 颗依次上色并弹起。末颗是半星时只填充一半。分值与事件在松手时立即生效，关闭动效时所有星同步更新。
- 接力中途按住另一颗星，原接力继续点亮。松手确认新分值或开始横滑时，新操作接管，旧动画不会再改变填色。
- 每颗先轻压、起跳、在顶点减速，再落地回弹。每隔 70ms 启动一颗，途经的星用 426ms，最后一颗用 518ms。从 0 到 5 星，主星接力共 798ms。
- 只有点按加分的最后一颗散出小图标。默认五星下，1、2 星无粒子，3、4、5 星分别散出 2、4、6 颗。降分和清空时依次倒序收回。
- 横滑每进入一格触发一次顺着滑动方向的惯性，约 296ms 自动回正。手指停留时不保持倾斜，同格微动不反复触发，折返跨格可再次触发。松手不重播接力或粒子。

## Reaction 点赞与收藏

```vue
<mio-reaction v-model="liked" type="like" color="#FF476F" @change="saveLike" />
<mio-reaction v-model="favorited" type="favorite" @change="saveBookmark">
  <template #default="{ active }">
    <text class="mio-t-base" style="min-width: 48px">{{ active ? '已收藏' : '收藏' }}</text>
  </template>
</mio-reaction>
```

- `v-model` 默认值为 `false`。默认 `type="like"` 用爱心和 `danger`，`type="favorite"` 用星星和 `gold`。`color` 接受单个预设色、语义色或 HEX 色号。默认插槽可按 `active` 展示文案，图标和文字共用点击区。
- 纯图标默认占用 44px × 44px，带文字时按内容扩展，长文案可换行。居中或靠右排列时，按最长文案预留宽度。上例给“已收藏”留出 48px，切换时星星保持原位。
- 触摸时每个方向允许偏移 8px，鼠标允许偏移 5px。超过容差后即使移回也不会切换。放进可点击卡片时，按钮独立响应，卡片其余区域仍可点击。
- `size`、`icon-size`、`readonly`、`disabled`、`animated`、`burst`、`haptic` 的用法与 Rate 一致。`root-class` 和 `root-style` 作用于包住图标和文字的外壳。
- 点按立即切换，依次触发 `update:modelValue`、`change`。请求、权限、连续点击的响应顺序与失败回退由页面处理。外部赋值只同步状态，不再次发事件或播放庆祝动画。
- 按下时图标轻微压缩。激活时松手直接起跳，向外散出 6 颗同形小图标。带文字时，右侧粒子会避开文字区域。点赞在 140ms 达到峰值，350ms 落稳。收藏在 165ms 达到峰值，375ms 落稳。
- 取消时实心图标先缩小，在最小处切换为空心，随后轻轻回弹。点赞约 220ms 回正，收藏约 250ms 回正。模型、事件和插槽文案仍在松手时更新。关闭动效时字形也立即切换。

## 验证

- [评分](../scripts/mio-tests/rate.mjs)、[点赞与收藏](../scripts/mio-tests/reaction.mjs)和[图标动效](../scripts/mio-tests/icon-motion.mjs)的专项用例覆盖事件顺序、接力点亮时机、中途按住、半星延迟量测、滑动回正、轻移容差、粒子避让、松手起跳、取消回弹、连点打断、明暗配色、请求回退、同页重挂和共享帧请求。
- 主项目、Lite 和标准版独立工程均通过 Web、微信小程序、iOS、Android 编译。Web 已检查 320px 和 375px 下的明暗主题、尺寸和样式开关，另测触摸、鼠标、滚动取消、快速折返和连续切换。
- 真机还需检查按压和滑动触感、微信页面滚动、半星命中，以及接力和粒子的流畅度。字库新增 `star-filled`、`heart`、`heart-filled`，保留原编码。若热更新后缺少新图标，先完整重编译并重启应用加载新字库。
