export type MioProgressPhase = 'preparing' | 'running' | 'finishing' | 'completed' | 'failed'

/** 横向和环形进度共同使用的任务值、读数与动效配置。 */
export interface MioProgressValueProps {
	/** 实际进度百分比，限制在 0 到 100。 */
	value?: number
	/** 任务阶段。默认按 running 展示，不根据数值推断业务结果。 */
	phase?: MioProgressPhase
	/** 进行中在已填充部分播放脉冲。 */
	pulse?: boolean
	/** 是否显示进度读数。 */
	showValue?: boolean
	/** 根据实际数值和阶段生成短文本，返回空串隐藏读数。 */
	valueFormatter?: (value: number, phase: MioProgressPhase) => string
}
