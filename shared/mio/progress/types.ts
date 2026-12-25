export type MioProgressPhase = 'preparing' | 'running' | 'paused' | 'finishing' | 'completed' | 'failed'

/** 统一使用校正后的范围和阶段对应的读数。 */
export interface MioProgressContext {
	value: number
	min: number
	max: number
	percent: number
	phase: MioProgressPhase
}

export interface MioProgressValueProps {
	/** 当前值，省略时使用范围下限。 */
	value?: number
	/** 进度下限，默认 0。 */
	min?: number
	/** 进度上限，默认 100。 */
	max?: number
	/** 任务阶段。默认按 running 展示，不根据数值推断业务结果。 */
	phase?: MioProgressPhase
	/** 进行中在填充区域播放脉冲，完整动效下延续至收尾。 */
	pulse?: boolean
	/** 是否显示内置文字或自定义读数插槽。 */
	showValue?: boolean
	/** 根据实际数值、范围、百分比和阶段生成短文本，返回空串隐藏内置读数。 */
	valueFormatter?: (context: MioProgressContext) => string
}
