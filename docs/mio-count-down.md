# CountDown 倒计时

[组件入口](../components/mio-count-down/mio-count-down.uvue) · [公开类型](../components/mio-count-down/types.ts) · [按钮类型](../components/mio-button/types.ts) · [五个场景的示例页](../pages/component/count-down.uvue)

**计一段时长用 `time`，到固定时刻结束用 `deadline`。** 两者都以毫秒为单位。独立展示使用 `mio-count-down`，验证码重发等按钮冷却直接用 `mio-button` 的 `countdown` 属性。

```vue
<mio-count-down :time="60000" />
<mio-count-down :time="60000" format="mm:ss.SS" tabular-digits />
<mio-count-down :deadline="order.expiresAt" format="mm:ss" @finish="refreshOrder" />
<mio-count-down v-if="jumping" :time="5000" format="s 秒后返回首页" @finish="goHome" />
```

订单到期后由页面刷新订单状态。自动跳转期间，点击「取消」或「立即返回」时可将 `jumping` 设为 `false`，卸载本轮计时器。

## 属性

| 属性 | 默认值 | 用途 |
| --- | --- | --- |
| `time` | `0` | 从开始时刻起算的时长 |
| `deadline` | 未传 | Unix 毫秒时间戳。与 `time` 同传时优先使用，即使已过期 |
| `auto-start` | `true` | 挂载或计时目标改变时自动开始。手动控制时设为 `false` |
| `format` | `HH:mm:ss` | 控制时间字段、文字和显示精度 |
| `animated` | `true` | 整数位沿倒计时方向滚动，小数秒直接更新。关闭后整行直接更新 |
| `tabular-digits` | `false` | 默认展示的每位数字等宽，防止百分秒变化时整行左右晃动。关闭滚动后仍可使用。自定义插槽自行排版 |
| `root-class` | 未传 | 外框样式类，可设置背景、内距和圆角 |
| `root-style` | 未传 | 外框内联样式。字号、行高、字重、字体和颜色用于默认数字及分隔符 |

整数段复用 [CountTo](./mio-ui.md#数字动效)，固定向下滚动且不分组，保留格式指定的补零。关闭 `animated`、仅保留必要动效或系统减少动态效果时直接更新数字，不影响计时。

首次显示、重置和回到前台时，数字直接落到当前值。运行中改变格式、动效或样式保留进度。重复传入相同的时长或截止时间不会重启。按钮和独立组件共用库内的 [useCountDown](../shared/mio/count-down/use-count-down.ts)，业务页面无需导入它。

## 格式

按天、时、分、秒的顺序选取**连续的一段**。可以省去开头或末尾的单位。单写用自然位数，双写至少两位。最高显示单位累加更大的单位。

| `format` | 剩余时间 | 显示 |
| --- | --- | --- |
| `DD 天 HH:mm:ss` | 2 天 12 小时 30 分 59 秒 | `02 天 12:30:59` |
| `mm:ss` | 90 分钟 | `90:00` |
| `s 秒后重发` | 1 分钟 | `60 秒后重发` |
| `mm:ss.SS` | 59,991 毫秒 | `01:00.00` |
| `[Time left] m:ss` | 1 毫秒 | `Time left 0:01` |

- 整数单位为 `D/DD`、`H/HH`、`m/mm`、`s/ss`。秒后可接 `S`、`SS` 或 `SSS`，分别显示十分秒、百分秒或毫秒。小数秒按帧采样，可能跳过中间值。
- 中文、空格和分隔符可直接写。英文字母和需要原样显示的字段放在方括号内，例如 `s[ s]`。跳过中间单位的 `HH:ss`、倒序、重复字段或没有时间字段的格式都回退到 `HH:mm:ss`。
- 先按最小显示单位向上取整，再拆分时间。精确到秒时，剩下 1 毫秒仍显示 1 秒。

## 事件和默认插槽

`@change` 在运行中的显示时间变化时传出 `MioCountDownCurrent`。默认插槽可以直接解构同名字段，自行绘制活动时间块或结束文案。

```vue
<mio-count-down :deadline="sale.endsAt" format="DD 天 HH:mm:ss">
  <template #default="{ remaining, totalSeconds, text }">
    <text v-if="remaining === 0" class="mio-t-base mio-c-secondary">活动已结束</text>
    <text v-else class="mio-t-base" :class="totalSeconds <= 60 ? 'mio-c-danger' : 'mio-c-emphasis'">{{ text }}</text>
  </template>
</mio-count-down>
```

- `remaining` 是本次采样时实际剩余的毫秒数，`totalSeconds` 是向上取整的剩余总秒数。
- `running` 表示是否在计时，`text` 是格式化后的完整文案。
- `days`、`hours`、`minutes`、`seconds`、`milliseconds` 按显示精度进位，再按自然进制拆分。90 分钟用 `mm:ss` 显示为 `90:00`，此时 `hours` 为 1，`minutes` 为 30。

自然到期时先发出剩余时间为零的 `change`，再发出一次无参数的 `finish`。初始为零、无效时长、首次传入已过期的截止时间、重置、替换计时目标和卸载均不触发完成事件。页面隐藏期间停止刷新，返回时只更新到当前时间，跨过截止时刻则结算一次。手动暂停的实例保持暂停。

## 通过 ref 控制录音时长

```vue
<template>
  <mio-count-down ref="recording" :time="60000" :auto-start="false" format="mm:ss" />
  <mio-button text="开始或继续" @click="recording?.start()" />
  <mio-button text="暂停" @click="recording?.pause()" />
  <mio-button text="重置" @click="recording?.reset()" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { MioCountDownExpose } from '@/components/mio-count-down/types'

const recording = ref<MioCountDownExpose | null>(null)
</script>
```

| 方法 | 相对时长 `time` | 固定截止时间 `deadline` |
| --- | --- | --- |
| `start()` | 开始、从暂停处继续或在结束后重开一轮 | 按原截止时间重算。暂停期间到期时，继续后结算一次 |
| `pause()` | 冻结精确剩余时长 | 暂停显示，截止时间保持不变 |
| `reset()` | 停止并恢复完整时长 | 停止并按原截止时间重新计算余量 |

重复调用 `start()` 或 `pause()` 不改变当前进度。`reset()` 后等待手动开始。实际录音时由录音器控制时限，页面在录音器确认状态变化后调用对应方法。

## 验证码按钮冷却

```vue
<mio-button text="获取验证码" :loading="sending"
  :countdown="{ deadline: resendAt, format: 's 秒后重发' }"
  @click="sendCode" @countdown-finish="onResendReady" />
```

`countdown` 接收 `{ deadline: number, format?: string, tabularDigits?: boolean }`，格式默认是 `s 秒`。显示小数秒时，可设置 `tabularDigits: true` 让数字等宽。将 `resendAt` 初始值设为 0。点击后由 `sendCode` 发起请求，发送成功后赋值为服务端返回的下次可发送时间，或用 `resendAt.value = Date.now() + 60_000` 开始 60 秒冷却。请求失败时保留原值，解除加载后即可重试。跨页恢复时传回同一个截止时间。

冷却期间按钮禁止点击并显示倒计时。`loading` 优先显示，冷却照常计时。自然到期时恢复原文案并触发一次无参数的 `@countdown-finish`，外部设置的 `disabled` 和 `loading` 仍有效。清除配置或卸载按钮会取消本轮冷却。

## 示例页验收

| 场景 | 操作和预期 |
| --- | --- |
| 模拟录音 | 点击「开始录音」，核对 `01:00 → 00:59` 同向滚动。开启「百分秒」和「等宽数字」后，冒号和小数点保持原位，关闭滚动后也一样。暂停 10 秒再继续，余量保持。切换底色、大字或显示格式时进度连续。重置后停在初值 |
| 验证码重发 | 勾选「模拟失败」后发送，确认能立即重试。取消勾选后发送，冷却 5 秒内连点无效，到期显示「可重新发送」 |
| 订单支付 | 点「剩余 5 秒」再「暂停显示」，等 5 秒后继续显示，应提示「已超时」。重建订单后重新计时 |
| 限时活动 | 核对超过 24 小时的时间按天、时、分、秒拆分，四组数字补齐两位 |
| 自动跳转 | 点「模拟提交」，分别测试等待 5 秒、立即返回和取消。取消后不再触发返回 |

在 320px、375px 宽度及明暗主题下检查按钮文案、分隔符对齐、插槽布局和关闭样式后的默认外观。运行 `npm run mio:test` 核对[时间格式](../scripts/mio-tests/count-down-format.mjs)、[计时与事件顺序](../scripts/mio-tests/count-down.mjs)和[按钮冷却](../scripts/mio-tests/button-countdown.mjs)。
