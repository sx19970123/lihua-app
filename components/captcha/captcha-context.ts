// 每次挂载的题面、手势与业务任务通过同一个上下文协作。
import { computed, ref, shallowRef } from 'vue'
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { Motion, MotionFrameRate } from '@/shared/mio/motion/index'
import type { CaptchaResponseData } from '@/api/system/captcha/type/captcha-type'
import type { CaptchaCard } from './captcha-card'
import type { CaptchaDrag } from './captcha-drag'
import type { CaptchaFlow } from './captcha-flow'
import type { CaptchaMeasure } from './captcha-measure'

export type CaptchaEmit = {
	(e : 'success', id : string) : void
}

export type TrackItem = { x : number, y : number, type : string, t : number }

// 仅演示页按次提供本地题面。演示结果没有业务凭证。
export type CaptchaPreview = {
	load : () => CaptchaResponseData | null
	check : (points : TrackItem[]) => boolean
	delay : number
	passed : () => void
}

export const CAPTCHA_PREVIEW : InjectionKey<() => CaptchaPreview | null> = Symbol('captcha-preview')

// 刷新切换相位
export type SlidePhase = 'idle' | 'out' | 'waiting' | 'in'

export type CaptchaContext = {
	// 当前在后台或已启用减动。
	instant : ComputedRef<boolean>
	// 只锁定本轮换题，恢复前台后不回放已经完成的位移。
	still : Ref<boolean>
	emit : CaptchaEmit
	preview : CaptchaPreview | null
	fx : Motion
	frameRate : () => MotionFrameRate | undefined
	// ---- 常量 ----
	// 布局常量（提交后端的轨迹坐标系同源）：卡片 320、内容 288、图区高 180、轨道/滑块钮 40
	CARD_PADDING : number
	CARD_WIDTH : number
	CONTENT_WIDTH : number
	IMAGE_HEIGHT : number
	THUMB_SIZE : number
	DRAG_END : number
	// ---- 响应式状态 ----
	// 浮层是否显示
	visible : Ref<boolean>
	rendered : Ref<boolean>
	// 换题、关闭和卸载都会作废上一轮的异步结果。
	session : number
	// 题面与卡片分别接管平移和高度，挂载后才绑定手势。
	cardEl : Ref<UniElement | null>
	contentEl : Ref<UniElement | null>
	slidePhase : Ref<SlidePhase>
	// 滑切完成前暂缓刷新、操作和点选量测。
	optsHold : Ref<boolean>
	// 取码中：卡片出全屏加载态
	captchaLoading : Ref<boolean>
	// 错误态文案（取码失败、验证码配置缺失）；undefined=没有错误
	loadingError : Ref<string | undefined>
	// 题型；取码前为 undefined
	type : Ref<CaptchaResponseData['type'] | undefined>
	// 当前验证码 id（换码即重建内容容器）
	captchaId : Ref<string>
	// 背景图地址
	backgroundImage : Ref<string>
	// 图块小图地址（点选题作提示图）
	sliderImage : Ref<string>
	// POW 挖矿参数 [difficulty, saltLen, num]；非 POW 题型为 undefined
	powParam : Ref<number[] | undefined>
	// CONCAT 拼接窗口高（px）
	concatHeight : Ref<number>
	// 图块渲染宽（高恒 180，宽按原图比例计算）
	pieceWidth : Ref<number>
	// 本次交互的起始时刻（Date.now 毫秒）
	startTime : Ref<number>
	// 本次交互的结束时刻（Date.now 毫秒）
	stopTime : Ref<number>
	// 操作轨迹：拖动记 down/move/up，点选记 click
	trackArr : Ref<TrackItem[]>
	// 点选已点次数
	clickCount : Ref<number>
	// 正在拖动
	dragging : Ref<boolean>
	// POW 相位：slide=待滑，mining=挖矿中，success/fail=结果期
	powPhase : Ref<'slide' | 'mining' | 'success' | 'fail'>
	// 挖矿进度（onProgress 百分比）与超时显示标志：>1s 才在「正在验证...」后追加括号进度
	powProgress : Ref<number>
	// 挖矿超时显示标志：挖矿超 1s 才显示进度括号
	powShowProgress : Ref<boolean>
	// 所有题型共用校验结果与停留时间。
	showResult : Ref<boolean>
	// 校验成败
	resultOk : Ref<boolean>
	// 校验结果文案
	resultMsg : Ref<string>
	// 校验中：轨道文案换成「正在验证」、滑块出转圈并挂透明阻断层
	verifying : Ref<boolean>
	// 图形和 POW 共用一条轨道。热区与视觉缩放分层，触摸尺寸固定。
	unitEl : Ref<UniElement | null>
	fillEl : Ref<UniElement | null>
	thumbEl : Ref<UniElement | null>
	powHit : Ref<UniElement | null>
	panCommand : Ref<string>
	dragCommand : Ref<string>
	sliderEl : Ref<UniElement | null>
	cardHeight : Ref<number>
	// 题面就绪或取题失败时可刷新。
	canRefresh : ComputedRef<boolean>
	// 引导随题面显示，验证期间显示当前进度。
	trackText : ComputedRef<string>
	// ---- 跨模块读写的普通状态：只能经 ctx.xxx 读写，不能解构出来 ----
	// 点选蒙层位置（轨迹换算基准），量测时改属性
	maskRect : { left : number, top : number }
	// 校验结果倒计时 / 挖矿进度显示定时器；undefined=没有。stopJobs 统一清理
	verifyTimer : ReturnType<typeof setTimeout> | undefined
	// 挖矿取消句柄；undefined=没有。stopJobs 统一清理
	cancelPowMining : (() => void) | undefined
	// 所属页面实例：挂载期缓存，点选题量测取蒙层元素用
	ownerPage : any
	// 微信端：挂载期缓存的组件实例，量测用
	ownerInstance : any
	// ---- 组装时挂上的模块 ----
	card : CaptchaCard
	measure : CaptchaMeasure
	drag : CaptchaDrag
	flow : CaptchaFlow
}

export const GRAPHIC_HEIGHT = 298
export const POW_HEIGHT = 136

/** 每个弹窗独立持有题目、异步轮次和视图引用。 */
export const createCaptchaContext = (instant : ComputedRef<boolean>, emit : CaptchaEmit,
	fx : Motion, frameRate : () => MotionFrameRate | undefined) : CaptchaContext => {
	// 布局常量（提交后端的轨迹坐标系同源）：卡片 320、内容 288、图区高 180、轨道/滑块钮 40
	const CARD_PADDING = 16
	const CARD_WIDTH = 320
	const CONTENT_WIDTH = CARD_WIDTH - CARD_PADDING * 2
	const IMAGE_HEIGHT = 180
	const THUMB_SIZE = 40
	const DRAG_END = CONTENT_WIDTH - THUMB_SIZE
	const visible = ref<boolean>(false)
	const rendered = ref<boolean>(false)
	const slidePhase = ref<SlidePhase>('idle')
	// 滑切完成前暂缓刷新、操作和点选量测。
	const optsHold = ref<boolean>(false)
	const captchaLoading = ref<boolean>(false)
	const loadingError = ref<string>()
	const type = ref<CaptchaResponseData['type']>()
	const captchaId = ref<string>('')
	const backgroundImage = ref<string>('')
	const sliderImage = ref<string>('')
	const powParam = ref<number[]>()
	const concatHeight = ref<number>(0)
	// 图块渲染宽（高恒 180，宽按原图比例计算）
	const pieceWidth = ref<number>(0)

	const startTime = ref<number>(0)
	const stopTime = ref<number>(0)
	const trackArr = ref<TrackItem[]>([])
	const clickCount = ref<number>(0)

	const dragging = ref<boolean>(false)
	const powPhase = ref<'slide' | 'mining' | 'success' | 'fail'>('slide')
	// 挖矿进度（onProgress 百分比）与超时显示标志：>1s 才在「正在验证...」后追加括号进度
	const powProgress = ref<number>(0)
	const powShowProgress = ref<boolean>(false)

	const showResult = ref<boolean>(false)
	const resultOk = ref<boolean>(false)
	const resultMsg = ref<string>('')
	const verifying = ref<boolean>(false)

	// 动画期间保留上一轮高度，落位后再交回模板。
	const cardHeight = ref(GRAPHIC_HEIGHT)

	// 切换和加载期间只保留关闭入口。
	const canRefresh = computed(() : boolean => !!loadingError.value || (!captchaLoading.value && slidePhase.value === 'idle' && !optsHold.value))

	// 拖动时保留原文和位置。
	const trackText = computed(() : string => {
		if (powPhase.value === 'mining' && powShowProgress.value) return `正在验证…（${powProgress.value}%）`
		if (verifying.value || powPhase.value === 'mining') return '正在验证…'
		return '向右拖动完成验证'
	})

	return {
		instant,
		still: ref(false),
		emit,
		preview: null,
		fx,
		frameRate,
		CARD_PADDING,
		CARD_WIDTH,
		CONTENT_WIDTH,
		IMAGE_HEIGHT,
		THUMB_SIZE,
		DRAG_END,
		visible,
		rendered,
		session: 0,
		cardEl: shallowRef<UniElement | null>(null),
		contentEl: shallowRef<UniElement | null>(null),
		slidePhase,
		optsHold,
		captchaLoading,
		loadingError,
		type,
		captchaId,
		backgroundImage,
		sliderImage,
		powParam,
		concatHeight,
		pieceWidth,
		startTime,
		stopTime,
		trackArr,
		clickCount,
		dragging,
		powPhase,
		powProgress,
		powShowProgress,
		showResult,
		resultOk,
		resultMsg,
		verifying,
		unitEl: shallowRef<UniElement | null>(null),
		fillEl: shallowRef<UniElement | null>(null),
		thumbEl: shallowRef<UniElement | null>(null),
		powHit: shallowRef<UniElement | null>(null),
		panCommand: ref(''),
		dragCommand: ref(''),
		sliderEl: shallowRef<UniElement | null>(null),
		cardHeight,
		canRefresh,
		trackText,
		maskRect : { left : 0, top : 0 },
		verifyTimer : undefined,
		cancelPowMining : undefined,
		// 所属页面实例：挂载期缓存，点选题量测取蒙层元素用
		ownerPage : null,
		// 微信端：挂载期缓存的组件实例，量测用
		ownerInstance : undefined as any,
		card : null as any as CaptchaCard,
		measure : null as any as CaptchaMeasure,
		drag : null as any as CaptchaDrag,
		flow : null as any as CaptchaFlow
	}
}
