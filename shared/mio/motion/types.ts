/** 时间均为毫秒，位置为逻辑 px，角度为度。所有接口都可独立于 Vue 使用。 */
export type Bezier = readonly [number, number, number, number]
export interface Spring {
	stiffness: number
	damping: number
	/** 单位距离的初始速度，单位为每秒。 */
	velocity?: number
}
export type Ease = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'outCubic' | Bezier | Spring

export interface MotionProps {
	x?: number
	y?: number
	scale?: number
	scaleX?: number
	scaleY?: number
	rotate?: number
	opacity?: number
	width?: number
	height?: number
	borderRadius?: number
	backgroundColor?: string
	color?: string
	/** 仅用于数值或绘制效果。 */
	value?: number
	/** 文字绘制层的前景虚化半径，单位为逻辑 px。 */
	blur?: number
}

export interface Timing {
	duration?: number
	delay?: number
	ease?: Ease
	/** 多目标开始时间的间隔。 */
	stagger?: number
}
/** system 沿用系统动态调度，maximum 优先请求当前屏幕上限。 */
export type MotionFrameRate = 'system' | 'maximum'

export interface PlaybackOptions {
	/** 仅作用于本次播放或整条时间线，省略时继承全局配置。 */
	frameRate?: MotionFrameRate
	/** 额外重复次数，-1 表示一直循环。 */
	repeat?: number
	yoyo?: boolean
	onComplete?: () => void
	onCancel?: () => void
	/** 播放改用通用调度器时通知。指定 script 时不触发。 */
	onFallback?: (reason: string) => void
	/** 已进入播放后遇到不可恢复的写入错误。 */
	onError?: (reason: string) => void
}

export type Tween = MotionProps & Timing
export type Keyframe = MotionProps & { offset?: number, ease?: Ease }
export interface KeyframeOptions extends Timing, PlaybackOptions {
	/** 仅在首次播放前等待的毫秒数。负值从已经过的时间开始，不改变单轮时长。 */
	startDelay?: number
	/** 位移单位。Web 和微信的独立装饰层可按自身宽高的百分比平移。 */
	translateUnit?: 'px' | '%'
}
export type PlaybackState = 'running' | 'paused' | 'finished' | 'cancelled' | 'failed'
export type NativePath = 'ios' | 'android' | 'harmony'
export type PlatformPath = NativePath | 'web' | 'weixin'
export type ExecutionPath = PlatformPath | 'script' | 'instant'

export function isNativePath(path?: ExecutionPath): path is NativePath {
	return path === 'ios' || path === 'android' || path === 'harmony'
}

export interface Playback {
	readonly state: PlaybackState
	readonly path: ExecutionPath
	/** 兼容路径的原因，或未能播放的原因。 */
	readonly reason: string | null
	/** 单轮时长，包含延时与交错。 */
	readonly duration: number
	/** 当前单轮位置，已考虑往返方向。 */
	readonly time: number
	pause(): void
	resume(): void
	reverse(): void
	/** 跳到从起点算起的绝对毫秒位置，包含已重复的轮次。 */
	seek(ms: number): void
	cancel(): void
	finish(): void
}

/** 数字、字形与绘制器的扩展点。写入逻辑由效果模块登记，使用者只改目标值。 */
export interface MotionEffect {
	readonly kind: 'motion-effect'
	readonly value: number
	write(value: number): void
}
/** 角度同 CSS，90° 从左向右。宽度与中心点按目标在渐变方向上的投影长度归一化。 */
export interface GradientFrame {
	colors: readonly string[]
	stops?: readonly number[]
	angle?: number
	width?: number
	position?: number
}

/** value 为两份渐变描述之间的进度。结束时保留画面，dispose 恢复宿主。 */
export interface MotionGradient extends MotionEffect {
	readonly active: boolean
	readonly path: ExecutionPath
	readonly reason: string | null
	dispose(): void
}
/** 坐标和半径分别相对于数字排列的宽度和字号，原点在字框左上角。 */
export interface MorphEllipse {
	x: number
	y: number
	radiusX: number
	radiusY: number
}

export type MorphShape = 'liquid' | 'dots' | 'capsule' | {
	ellipses: readonly MorphEllipse[]
	/** 平滑合并的宽度，相对于字号。 */
	smoothness?: number
}

export interface MorphTextOptions {
	/** 首版支持等长的十进制数字串。 */
	from: string
	to: string
	/** 绘制区域和字号均为逻辑 px，字形在区域内居中。 */
	width: number
	height: number
	fontSize: number
	fontWeight?: 400 | 500 | 600 | 700
	pixelRatio?: number
	color?: string
	/** 随融合进度插值的字内渐变，优先于 color。 */
	fill?: GradientFrame & { to?: Partial<GradientFrame> }
	/** crossfade 只混合字形透明度，跳过距离场计算。 */
	effect?: 'liquid' | 'crossfade'
	/** 省略时使用连珠。空数组表示直接在起止轮廓之间插值。 */
	via?: MorphShape | readonly { at: number, shape: MorphShape }[]
	/** Web 和微信传入独占的 2D 上下文，App 原生层直接接管宿主。 */
	context?: CanvasRenderingContext2D
}

export interface MotionMorph {
	readonly kind: 'motion-morph'
	readonly active: boolean
	readonly path: ExecutionPath
	readonly reason: string | null
	readonly value: number
	readonly blur: number
	/** 更新同一帧，省略的通道保留当前位置。 */
	write(value?: number, blur?: number): void
	/** 以当前轮廓为起点改到新数字，进度归零，保留虚化。 */
	retarget(to: string): boolean
	dispose(): void
}

export type MotionTarget = UniElement | MotionEffect | MotionMorph
export type Targets = MotionTarget | readonly MotionTarget[]

export interface Timeline {
	readonly duration: number
	set(target: Targets, props: MotionProps, at?: number): Timeline
	to(target: Targets, to: Tween, at?: number): Timeline
	fromTo(target: Targets, from: MotionProps, to: Tween, at?: number): Timeline
	keyframes(target: Targets, frames: readonly Keyframe[], timing?: Timing, at?: number): Timeline
	play(): Playback
}

export interface MotionOptions {
	/** 调试时可以强制使用通用调度器，保留各端必要的输入事件绑定。 */
	driver?: 'auto' | 'script'
}

export interface DragBinding {
	target: UniElement
	property: 'x' | 'y' | 'opacity' | 'scale' | 'rotate'
	output: readonly [number, number]
}
export interface DragOptions extends Pick<PlaybackOptions, 'frameRate'> {
	/** 微信小程序中把手势配置送给模板的 WXS 接收节点。 */
	onView?: (command: string) => void
	axis: 'x' | 'y'
	range: readonly [number, number]
	bindings: readonly DragBinding[]
	initial?: number
	/** 档位按范围起点计算，拖动过程的画面始终连续。 */
	step?: number
	/** 松手后用当前速度推算落点。 */
	inertia?: boolean
	/** 拖动越界时允许的最大延伸距离，松手回到范围内，默认 0。 */
	overshoot?: number
	onStart?: (value: number) => void
	onChange?: (value: number) => void
	onRelease?: (value: number, velocity: number) => void
	onComplete?: (value: number) => void
	onCancel?: (value: number) => void
}

export interface DragHandle {
	readonly active: boolean
	readonly path: ExecutionPath
	readonly reason: string | null
	/** 最近一次已通知的位置。 */
	readonly value: number
	set(value: number): void
	dispose(): void
}

/** 运动值和场景。派生表达式只描述计算，不能反写输入。 */
export type MotionOperand = number | MotionExpression
export interface MotionExpression {
	add(other: MotionOperand): MotionExpression
	sub(other: MotionOperand): MotionExpression
	mul(other: MotionOperand): MotionExpression
	div(other: MotionOperand): MotionExpression
	hypot(other: MotionOperand): MotionExpression
	abs(): MotionExpression
	clamp(min: number, max: number): MotionExpression
	map(input: readonly number[], output: readonly number[]): MotionExpression
	lt(other: MotionOperand): MotionCondition
	lte(other: MotionOperand): MotionCondition
	gt(other: MotionOperand): MotionCondition
	gte(other: MotionOperand): MotionCondition
	eq(other: MotionOperand): MotionCondition
}
export interface MotionCondition {
	and(other: MotionCondition): MotionCondition
	or(other: MotionCondition): MotionCondition
}

/** 颜色表达式只能用于场景的文字色和背景色。 */
export interface MotionColor {
	readonly kind: 'motion-color'
}

export interface MotionValueSnapshot {
	readonly value: number
	/** 运动值单位/秒。 */
	readonly velocity: number
	readonly target: number | null
	readonly phase: 'idle' | 'delayed' | 'running' | 'paused'
	/** 当前方向到终点的剩余毫秒数，含等待。 */
	readonly remaining: number
	readonly timestamp: number
	/** 同时钟轨迹估算，或平台上一次实际提交的轨道时间。 */
	readonly source: 'trajectory' | 'native-frame' | 'web-animation'
}

export type MotionValueOptions = Pick<Timing, 'duration' | 'delay' | 'ease'> &
	Pick<PlaybackOptions, 'onComplete' | 'onCancel' | 'onFallback' | 'onError'>
export interface MotionValue extends MotionExpression {
	readonly value: number
	readonly velocity: number
	readonly target: number | null
	set(value: number): void
	to(target: number, options?: MotionValueOptions): Playback
	spring(target: number, options: Spring & Omit<MotionValueOptions, 'ease'>): Playback
	stop(): void
	snapshot(): Promise<MotionValueSnapshot>
}

export type MotionBindings = Partial<Record<Exclude<keyof MotionProps, 'color' | 'backgroundColor' | 'value' | 'blur'>, MotionOperand>> & {
	color?: string | MotionColor
	backgroundColor?: string | MotionColor
	/** 滚动容器的水平偏移，单位为逻辑 px。未绑定的轴保留当前位置。 */
	scrollLeft?: MotionOperand
	/** 滚动容器的垂直偏移，单位为逻辑 px。 */
	scrollTop?: MotionOperand
}
export interface MotionPanTarget {
	key: string
	/** 每个未指定的方向停在松手位置。 */
	to: { x?: number, y?: number }
	duration?: number
	ease?: Ease
	spring?: Spring
	/** 选中后停止接受新手势，适合移出当前节点的动作。 */
	lock?: boolean
}

export interface MotionPanEvent {
	readonly key: string
	readonly x: number
	readonly y: number
	readonly velocityX: number
	readonly velocityY: number
}

export interface MotionPan {
	readonly x: MotionExpression
	readonly y: MotionExpression
	readonly velocityX: MotionExpression
	readonly velocityY: MotionExpression
	readonly distance: MotionExpression
	readonly dragging: MotionCondition
	release(rules: {
		cases: readonly (MotionPanTarget & { when: MotionCondition })[]
		fallback: MotionPanTarget
	}): void
	on(event: 'release' | 'settled', listener: (event: MotionPanEvent) => void): void
}

export interface MotionSceneBuilder {
	/** 单指二维位移，速度单位为逻辑 px/s。微信小程序用 onView 给 WXS 发送配置。 */
	pan(area: UniElement, options?: { onView?: (command: string) => void }): MotionPan
	onEnter(condition: MotionCondition, action: {
		target: UniElement
		keyframes: readonly Keyframe[]
		duration?: number
		ease?: Ease
	}): void
	bind(target: UniElement, bindings: MotionBindings): void
	bind(target: MotionGradient, bindings: { value: MotionOperand }): void
	bind(target: MotionMorph, bindings: { value?: MotionOperand, blur?: MotionOperand }): void
	/** 逐通道混合十六进制 RGB 或 RGBA，进度限制在 0 到 1。 */
	mixColor(from: string, to: string, progress: MotionOperand): MotionColor
	when(condition: MotionCondition, yes: MotionOperand, no: MotionOperand): MotionExpression
	on(condition: MotionCondition, event: 'enter' | 'leave', listener: () => void): void
	/** 按 Math.round 取整。挂载时不通知，同帧跨过多档只回传最终一档。 */
	onStep(value: MotionExpression, listener: (step: number) => void): void
}
/** 鸿蒙读取最近提交的元素样式，Android 读取 View 当前属性，iOS 读取 Core Animation 呈现层。保留矩阵以支持镜像和零缩放。 */
export interface MotionPresentation {
	readonly transform: readonly number[]
	readonly opacity: number
}

/** 显示时钟连续两次回调之间的实测间隔。不能据此判断画面是否成功上屏。 */
export interface MotionFrameStats {
	readonly intervals: number
	readonly elapsedMs: number
	readonly longestMs: number
}

export interface MotionScene {
	readonly active: boolean
	readonly path: ExecutionPath
	readonly reason: string | null
	/** 开启统计后，原生数值场景整组自然到站时提供。新命令清空上一轮统计。 */
	readonly frameStats: MotionFrameStats | null
	/** 同一次读取中所有输入使用同一时间戳。 */
	snapshot(): Promise<ReadonlyMap<MotionValue, MotionValueSnapshot>>
	/** 仅包含原生端成功读取的节点。不可用时返回空集合。 */
	presentation(): Promise<ReadonlyMap<UniElement, MotionPresentation>>
	dispose(): void
}

export interface Motion {
	set(target: Targets, props: MotionProps): Playback
	to(target: Targets, props: Tween & PlaybackOptions): Playback
	fromTo(target: Targets, from: MotionProps, to: Tween & PlaybackOptions): Playback
	keyframes(target: Targets, frames: readonly Keyframe[], timing?: KeyframeOptions): Playback
	timeline(options?: PlaybackOptions): Timeline
	effect(initial: number, render: (value: number) => void): MotionEffect
	morphText(target: UniElement, options: MorphTextOptions): MotionMorph
	/** 鸿蒙文字渐变需用 surface 指定与文字重叠的空 native-view。斜向或角度动画直接使用 native-view 作为目标。 */
	gradient(target: UniElement, from: GradientFrame & { clip?: 'background' | 'text', surface?: UniElement }, to?: Partial<GradientFrame>): MotionGradient
	mask(target: UniElement, from: GradientFrame, to?: Partial<GradientFrame>): MotionGradient
	bindDrag(area: UniElement, options: DragOptions): DragHandle
	value(initial: number): MotionValue
	scene(declare: (scene: MotionSceneBuilder) => void, options?: Pick<PlaybackOptions, 'onError' | 'frameRate'> & {
		/** 兼容原有场景参数。同时指定时以 frameRate 为准。 */
		preferHighFrameRate?: boolean
		/** 复用原生数值联动的显示时钟统计回调间隔，默认关闭。 */
		measureFrameIntervals?: boolean
	}): MotionScene
	/** 仅回收本实例的场景、手势与在途播放。实例仍可用于下一轮。 */
	dispose(): void
}
