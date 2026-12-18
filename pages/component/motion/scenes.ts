import type { MorphMode } from '@/laboratory/motion/morph'

// 示例页的对照条件。每组只改变一个选项，便于原版和插件重放同一组操作。
export type SceneId = 'transition' | 'sequence' | 'loop' | 'drag' | 'pipe' | 'elastic' | 'value' | 'layout' | 'draw' | 'deck' | 'gradient' | 'morph'

export const dragCases = [
	{ value: 'A', label: 'A 无回调', hint: '只移动把手和色条。跨档时不通知页面，保留起拖、松手与落位事件。' },
	{ value: 'B', label: 'B 空回调', hint: '每次跨档都调用空函数。与 A 对比，观察回调本身的影响。' },
	{ value: 'C', label: 'C 普通变量', hint: '把位置换算成 0 至 100 的整数，写入普通变量，不更新界面。' },
	{ value: 'D', label: 'D 响应式', hint: '同样的整数写入 ref，界面不订阅读数。与 C 对比响应式写入。' },
	{ value: 'E', label: 'E 显示读数', hint: '把 D 的读数显示在把手内。与 D 对比数字更新时的手感。' },
	{ value: 'F', label: 'F 父级联动', hint: '通过 v-model 把读数交给父页面，再在把手内显示父页面传回的数值。' },
	{ value: 'G', label: 'G 正式滑块', hint: '正式 Slider 已关闭振动。关掉轨内数值后，上方音量仍会更新。切到强制兼容可对比两种手势。' }
] as const

export type DragCase = typeof dragCases[number]['value']

interface Scene {
	id: SceneId
	label: string
	title: string
	source: string
	option: string
	motionOnly?: boolean
	hint: string
	actions?: [string, string]
}

export const scenes: Scene[] = [
	{
		id: 'transition', label: '过渡', title: '淡入淡出', source: 'Transition', option: '叠加缩放',
		actions: ['退场', '入场'], hint: '退场还没结束就点入场，观察画面能否从中途接上。'
	},
	{
		id: 'sequence', label: '编排', title: '星标接力', source: 'Rate · Reaction', option: '末尾散出粒子',
		actions: ['播放接力', '播放接力'], hint: '每颗星相隔 70 ms 起跳。连续触发，检查上一轮的动作是否还在播放。'
	},
	{
		id: 'loop', label: '循环', title: '跑马灯', source: 'Text', option: '两倍速度',
		actions: ['停止', '开始'], hint: '跟着开头的编号看一整圈。留意接缝处的速度，停止后文字应回到开头。'
	},
	{
		id: 'drag', motionOnly: true, label: '跟手', title: '滑块与色条', source: 'Slider', option: '轨内数值',
		hint: '从 60 开始慢拖，再快速折返。'
	},
	{
		id: 'pipe', motionOnly: true, label: '管道', title: '管道动画', source: 'Slider', option: '固定显示 60%',
		hint: '三组走同一条轨迹。先对比 Motion 联动和连续位置，再看仅跨档更新时数字是否跳步。固定文字可排除换字的影响。'
	},
	{
		id: 'elastic', motionOnly: true, label: '弹性', title: '越界与回弹', source: 'Switch', option: '允许越界拉伸',
		hint: '把开关拖过端点再松手。回弹途中反向拖动，观察把手能否从当前位置接续。'
	},
	{
		id: 'value', label: '追值', title: '数字与进度', source: 'CountTo · Progress', option: '逐位滚动',
		actions: ['升至 100', '降至 8'], hint: '数字到达目标之前再次改值，观察进位和退位。只有最后一次计数应通知完成。'
	},
	{
		id: 'layout', label: '收展', title: '自然高度', source: 'ResizeTransition', option: '展开更多行',
		actions: ['展开', '收起'], hint: '交替展开和收起，留意下方的横线能否紧跟内容底边。'
	},
	{
		id: 'draw', label: '绘制', title: '进度绘制', source: 'ProgressCircle', option: '切换为扇形',
		actions: ['升至 90%', '降至 25%'], hint: '快速改变进度，观察弧线端点和扇形边缘。复位时检查有没有残留画面。'
	},
	{
		id: 'deck', motionOnly: true, label: '划卡', title: '复杂联动 · 划卡', source: '狸花番研部', option: '提高阈值至 76 px',
		hint: '试试先往右再转向下。飞出后点复位。'
	},
	{
		id: 'gradient', label: '扫光', title: '整段文字扫光', source: 'Motion', option: '同步显示遮罩光条',
		motionOnly: true, actions: ['重播', '重播'], hint: '亮带只经过笔画。勾选光条后暂停、反向再继续，观察光条与文字是否同步。'
	},
	{
		id: 'morph', motionOnly: true, label: '融合', title: '液态文字融合', source: 'Motion', option: '叠加缩放', hint: ''
	}
]

// 参考实现与 Motion 试件共用这些输入。一次触发只提交一次目标，不采样帧。
export function sampleFor(id: SceneId, option: boolean, step: number, mode: MorphMode = 'liquid', experiment: DragCase = 'A') {
	const alternate = step % 2 === 1
	switch (id) {
		case 'transition': return { id, show: !alternate, preset: option ? 'modal' : 'fade' } as const
		case 'sequence': return { id, trigger: step, count: 4, stagger: 70, particles: option ? 6 : 0 } as const
		case 'loop': return { id, active: !alternate, speed: option ? 120 : 60,
			text: '01  清晨出发　　02  穿过林间小路　　03  沿着河岸回到起点' } as const
		case 'drag': return { id, initial: 60, experiment, showValue: experiment === 'G' ? option : experiment === 'E' || experiment === 'F' } as const
		case 'pipe': return { id, fixed: option, trigger: step } as const
		case 'elastic': return { id, stretch: option } as const
		case 'value': return { id, target: alternate ? 100 : 8, mode: option ? 'roll' : 'count', duration: 800 } as const
		case 'layout': return { id, rows: alternate ? (option ? 4 : 2) : 1, expandedRows: option ? 4 : 2 } as const
		case 'gradient': return { id, mask: option, trigger: step } as const
		case 'morph': return { id, mode, scale: option, trigger: step } as const
		case 'deck': return { id, threshold: option ? 76 : 52 } as const
		case 'draw': return { id, target: alternate ? 90 : 25, variant: option ? 'sector' : 'ring', size: 88 } as const
	}
}

export type MotionSample = ReturnType<typeof sampleFor>
export type Command = 'toggle' | 'reverse' | 'cancel' | 'finish' | 'middle'
export type LabStatus = { path: string, reason?: string | null, state?: string, rewound?: boolean }
