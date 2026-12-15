import type { IconMotion } from './types'

/** 平移（px）、旋转（度）和两轴缩放。 */
export type IconPose = [number, number, number, number, number]

export const restingPose: IconPose = [0, 0, 0, 1, 1]

/** 动作内部用归一化时间描述关键姿态，省略参数表示回正。 */
function point(time = 1, x = 0, y = 0, angle = 0, scaleX = 1, scaleY = scaleX) {
	const pose: IconPose = [x, y, angle, scaleX, scaleY]
	return { time, pose }
}

/** 接力经过时向前轻倾，落点向上弹得更高。 */
function scoreJump(last: boolean) {
	const h = last ? 7.4 : 5.6
	if (last) return { duration: 518, points: [
		point(.105, 0, .85, -1.6, .985, .905),
		point(.205, 0, -h * .5, -.2, 1.045, 1.13),
		point(.315, 0, -h * .9, 2.8, 1.155, 1.17),
		point(.402, 0, -h, 4, 1.17, 1.15),
		point(.505, 0, -h * .88, 4.4, 1.145, 1.115),
		point(.64, 0, -h * .27, 1.4, 1.02, 1.05),
		point(.716, 0, .75, -.6, 1.045, .93),
		point(.852, 0, -.55, -.35, .994, 1.018),
		point()
	] }
	return { duration: 426, points: [
		point(.1, -.2, .65, -1.8, 1.02, .935),
		point(.21, .2, -h * .55, .4, 1.02, 1.09),
		point(.305, .65, -h * .89, 2.8, 1.085, 1.115),
		point(.4, .95, -h, 4.5, 1.11, 1.09),
		point(.51, 1.05, -h * .86, 4.8, 1.085, 1.06),
		point(.64, .55, -h * .24, 1.9, 1, 1.035),
		point(.72, .15, .58, -.2, 1.032, .945),
		point(.856, -.08, -.37, -.55, .997, 1.012),
		point()
	] }
}

/** 仅水平惯性和旋转跟随划动方向，停指后自行回正。 */
function glide(velocity: number) {
	const v = Number.isFinite(velocity) ? Math.min(1, Math.max(-1, velocity)) : 0
	const h = 3.45
	return { duration: 296, points: [
		point(.135, v * 1.8, -h * .57, v * 4.2, 1.045, 1.065),
		point(.3, v * 3.25, -h, v * 8.5, 1.1, 1.08),
		point(.45, v * 2.6, -h * .82, v * 7, 1.075, 1.05),
		point(.65, 0, .32, 0, 1.018, .975),
		point(.805, -v * .42, -.12, -v * 1.4, .996, 1.008),
		point()
	] }
}

/** 松手后从按压姿态直接起跳。取消时先内收，再以较小的幅度回弹。 */
function reactionJump(like: boolean, active: boolean) {
	if (!active) return { duration: like ? 220 : 250, points: [
		point(.28, 0, 1.5, -9, .73, .71),
		point(.46, 0, .38, -4, .91, .94),
		point(.66, 0, -.65, 2, 1.055, 1.065),
		point(.87, 0, .12, -.4, .992, .985), point()
	] }
	const h = 3.2
	return { duration: like ? 350 : 375, points: [
		point(.14, 0, -1.15, 1.5, 1.075, 1.13),
		point(like ? .4 : .44, 0, -h, 8, 1.29, 1.31),
		point(like ? .56 : .59, 0, -h * .55, 3, 1.12),
		point(like ? .72 : .74, 0, .55, -2, .96, .94),
		point(.87, 0, -.3, 1, 1.025), point()
	] }
}

/** 选取单次动作的姿态序列。只有按压会保持在非静止姿态。 */
function sequence(motion: IconMotion, reaction: boolean) {
	switch (motion.kind) {
		case 'press': return reaction
			? { duration: 56, points: [point(1, 0, 1, -3, .88, .84)] }
			: { duration: 87, points: [point(1, 0, .85, 0, .947, .91)] }
		case 'cross': return scoreJump(false)
		case 'pop': return scoreJump(true)
		case 'fold': return { duration: 300, points: [point(.27, 0, 1.2, -5, .83, .79), point(.63, 0, -.45, .85, 1.035), point()] }
		case 'settle': return { duration: 245, points: [point(.38, 0, -1.3, 0, 1.065), point()] }
		case 'glide': return glide(motion.velocity ?? 0)
		case 'like': return reactionJump(true, true)
		case 'favorite': return reactionJump(false, true)
		case 'unlike': return reactionJump(true, false)
		case 'unfavorite': return reactionJump(false, false)
		default: return { duration: 145, points: [point()] }
	}
}

/** 从当前画面接续，用单调三次插值连接关键姿态。在峰值和反向处把对应轴的速度降到零。 */
export function iconTrajectory(motion: IconMotion, initial: IconPose, reaction: boolean) {
	const { points, duration } = sequence(motion, reaction)
	const delay = Number.isFinite(motion.delay) ? Math.max(0, motion.delay!) : 0
	const end = delay + duration
	for (const frame of points) frame.time = delay + frame.time * duration
	// 评分在各自接力开始时点亮，取消点赞或收藏在内收最深处切换为空心。
	const launchAt = motion.kind === 'unlike' || motion.kind === 'unfavorite' ? points[0].time
		: delay > 0 && (motion.kind === 'cross' || motion.kind === 'pop') ? delay : null
	if (delay > 0) points.unshift({ time: delay, pose: restingPose })
	if (delay > 140) points.unshift({ time: 140, pose: restingPose })
	points.unshift({ time: 0, pose: initial })
	const slopes = points.map(({ time, pose }, index) => pose.map((value, axis) => {
		if (index === 0 || index === points.length - 1) return 0
		const before = points[index - 1]
		const after = points[index + 1]
		const a = (value - before.pose[axis]) / (time - before.time)
		const b = (after.pose[axis] - value) / (after.time - time)
		return a * b <= 0 ? 0 : 2 * a * b / (a + b)
	}))

	/** 按已经过的毫秒数采样，精确落在末帧。 */
	function sample(elapsed: number): IconPose {
		if (elapsed >= end) return motion.kind === 'press' ? points[points.length - 1].pose : restingPose
		if (elapsed <= 0) return initial
		if (elapsed <= delay && (initial === restingPose || elapsed >= 140)) return restingPose
		let i = 0
		while (elapsed > points[i + 1].time) i++
		const start = points[i]
		const next = points[i + 1]
		const dt = next.time - start.time
		const t = (elapsed - start.time) / dt
		const u = 1 - t
		const eased = t * t * (3 - 2 * t)
		const pose: IconPose = [0, 0, 0, 1, 1]
		for (let k = 0; k < pose.length; k++) {
			const speed = u * slopes[i][k] - t * slopes[i + 1][k]
			pose[k] = start.pose[k] + eased * (next.pose[k] - start.pose[k]) + dt * t * u * speed
		}
		return pose
	}
	return { delay, end, launchAt, sample }
}
