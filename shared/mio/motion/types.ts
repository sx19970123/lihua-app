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
}

export interface Timing {
	duration?: number
	delay?: number
	ease?: Ease
	/** 多目标开始时间的间隔。 */
	stagger?: number
}
export interface PlaybackOptions {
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
export type PlaybackState = 'running' | 'paused' | 'finished' | 'cancelled' | 'failed'
export type PlatformPath = 'ios' | 'web' | 'weixin'
export type ExecutionPath = PlatformPath | 'script' | 'instant'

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
export type MotionTarget = UniElement | MotionEffect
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
export interface DragOptions {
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

export interface Motion {
	set(target: Targets, props: MotionProps): Playback
	to(target: Targets, props: Tween & PlaybackOptions): Playback
	fromTo(target: Targets, from: MotionProps, to: Tween & PlaybackOptions): Playback
	keyframes(target: Targets, frames: readonly Keyframe[], timing?: Timing & PlaybackOptions): Playback
	timeline(options?: PlaybackOptions): Timeline
	effect(initial: number, render: (value: number) => void): MotionEffect
	bindDrag(area: UniElement, options: DragOptions): DragHandle
	/** 仅回收本实例的手势与在途播放。实例仍可用于下一轮。 */
	dispose(): void
}
