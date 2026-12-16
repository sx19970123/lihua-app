import { lightPalette } from '@/utils/mio/components/color'
import type { MioProgressCircleVariant, MioProgressPhase } from '../types'

export interface CircleFrame {
	side: number
	diameter: number
	stroke: number
	variant: MioProgressCircleVariant
	color: string
	trackColor: string
	value: number
	appear: number
	exit: number
	angle: number
	length: number
	strength: number
	phase: MioProgressPhase
}

const TOP = -Math.PI / 2
const TURN = Math.PI * 2

function smooth(value: number) {
	const t = Math.max(0, Math.min(1, value))
	return t * t * (3 - 2 * t)
}

/** 零进度跳过描边，整圈闭合，只有开放弧段需要圆头。 */
function strokeArc(ctx: CanvasRenderingContext2D, radius: number, start: number, length: number, width: number, color: string) {
	if (length <= 0 || radius <= 0 || width <= 0) return
	ctx.beginPath()
	ctx.arc(0, 0, radius, start, start + length, false)
	if (length >= TURN) ctx.closePath()
	ctx.strokeStyle = color
	ctx.lineWidth = width
	ctx.stroke()
}

/** 逆向绕出两头为半圆的内轮廓，随外圆一次填充。孔内直接透出宿主，无需切换合成模式。 */
function cutArc(ctx: CanvasRenderingContext2D, radius: number, half: number, start: number, end: number) {
	const x = Math.cos(end)
	const y = Math.sin(end)
	ctx.moveTo((radius + half) * x, (radius + half) * y)
	ctx.arc(0, 0, radius + half, end, start, true)
	ctx.arc(radius * Math.cos(start), radius * Math.sin(start), half, start, start - Math.PI, true)
	ctx.arc(0, 0, radius - half, start, end, false)
	ctx.arc(radius * x, radius * y, half, end + Math.PI, end, true)
	ctx.closePath()
}

/** Canvas 绘制和 Android 退场使用同一组外径、线宽和镂空曲线。 */
export function circleShape({ side, diameter, stroke }: Pick<CircleFrame, 'side' | 'diameter' | 'stroke'>, appear: number, exit: number) {
	// 入场从中心圆点展开。散开只使用画布空余空间，固定尺寸下原地收细淡出。
	const k = diameter / 32
	const grow = 1 - (1 - Math.max(0, (appear - .1) / .9)) ** 3
	const fade = smooth((exit - .13) / .87)
	const rest = (diameter - stroke) / 2
	const expansion = Math.max(0, Math.min(rest * .94, (side - diameter) / 2 - 1))
	const radius = 1.25 * k * (1 - grow) + rest * grow + expansion * smooth((exit - .08) / 1.05)
	const width = (2.65 * k * (1 - grow) + stroke * grow) * (1 - .58 * fade)
	const opacity = smooth(appear / .16) * (1 - fade)
	const gap = Math.min(diameter * .1, Math.max(1.3, 2.05 * k))
	const inner = (diameter / 2 - stroke - gap) * grow
	const hollow = smooth(exit / .49)
	const hole = (inner + .55 * k * grow) * hollow
	return { k, grow, radius, width, opacity, inner, hole, diskOpacity: opacity * (1 - .72 * hollow * hollow) }
}

/** 画布已按设备像素比缩放。每帧从逻辑坐标的左上角开始，退出时保留调用方的变换。 */
export function drawCircle(ctx: CanvasRenderingContext2D, frame: CircleFrame): void {
	const { side, diameter, variant, color, trackColor, appear, exit, phase, strength, length } = frame
	ctx.clearRect(0, 0, side, side)
	if (appear <= 0 || exit >= 1 || diameter <= 0 || side <= 0) return

	const { k, grow, radius, width, opacity, inner, hole, diskOpacity } = circleShape(frame, appear, exit)
	const preparing = phase === 'preparing'
	const finishing = phase === 'finishing' || phase === 'completed'
	const amount = preparing ? 0 : Math.min(1, Math.max(0, frame.value / 100))
	const end = TOP + frame.angle % TURN
	const start = end - length

	ctx.save()
	try {
		ctx.translate(side / 2, side / 2)
		ctx.lineCap = 'round'
		ctx.globalAlpha = opacity
		strokeArc(ctx, radius, TOP, TURN, width, trackColor)
		if (variant === 'ring') {
			if (preparing) strokeArc(ctx, radius, start, length, width, color)
			else strokeArc(ctx, radius, TOP, amount * TURN, width, color)
			if (finishing && strength > 0) {
				ctx.globalAlpha = opacity * .36 * strength
				strokeArc(ctx, radius, start, length, width, lightPalette.emphasisColor)
			}
			return
		}

		// 小尺寸和粗边框下同步收紧内距、旋转半径和端帽，避免旋转弧碰到外框。
		if (inner <= 0) return
		const orbit = Math.min(7.2 * k * grow, inner * .72)
		const band = Math.min(Math.max(1.35, 2.25 * k) * grow, orbit * .75) * strength
		if (preparing) {
			strokeArc(ctx, orbit, start, length, band, color)
			return
		}

		// 退场先从中心向外掏空，再由外圈接续扩散。
		if (amount <= 0 || hole >= inner) return
		ctx.beginPath()
		if (amount < 1 && !hole) ctx.moveTo(0, 0)
		ctx.arc(0, 0, inner, TOP, TOP + amount * TURN, false)
		if (hole > 0) ctx.arc(0, 0, hole, TOP + amount * TURN, TOP, true)
		ctx.closePath()
		if (finishing && amount === 1 && band > 0 && length > 0 && hole < orbit - band / 2) {
			cutArc(ctx, orbit, band / 2, start, end)
		}
		ctx.globalAlpha = diskOpacity
		ctx.fillStyle = color
		ctx.fill()
	} finally {
		ctx.restore()
	}
}
