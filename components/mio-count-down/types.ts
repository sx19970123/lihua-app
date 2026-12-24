import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

/** 配置只影响默认展示，计时目标、格式和启动方式由实例指定。 */
export type CountDownConfig = Pick<MioGlobalConfig, 'motion'> & Pick<MioCountDownProps, 'tabularDigits'>

export interface MioCountDownProps {
	/** 从开始时刻计算的时长（毫秒）。 */
	time?: number
	/** 固定截止时刻（Unix 毫秒时间戳），优先于 time。 */
	deadline?: number
	/** 挂载或更换计时目标时自动开始。 */
	autoStart?: boolean
	/** 时间字段和分隔文字，如 mm:ss 或 s 秒后返回。 */
	format?: string
	/** 变化的整数位沿倒计时方向滚动。 */
	animated?: boolean
	/** 默认展示的数字等宽，包括直接更新的小数秒。 */
	tabularDigits?: boolean
	/** 外框样式类。 */
	rootClass?: string
	/** 外框内联样式，文字样式同时传给默认数字和分隔符。 */
	rootStyle?: StyleValue
}

/** 默认插槽与 change 共用的时间快照。 */
export interface MioCountDownCurrent {
	/** 采样时实际剩余的毫秒数。 */
	remaining: number
	/** 剩余总秒数，向上取整。 */
	totalSeconds: number
	running: boolean
	text: string
	/** 按显示精度进位后拆分的时间分量。 */
	days: number
	hours: number
	minutes: number
	seconds: number
	milliseconds: number
}

export type MioCountDownEmit = {
	/** 运行中显示时间变化，最后一次为零。 */
	(e: 'change', current: MioCountDownCurrent): void
	/** 本轮自然到期。 */
	(e: 'finish'): void
}

export interface MioCountDownExpose {
	/** 开始或继续，时长模式结束后可以重新开始。 */
	start(): void
	/** 暂停显示。固定截止时间保持不变。 */
	pause(): void
	/** 取消本轮并复位，等待手动开始。 */
	reset(): void
}
