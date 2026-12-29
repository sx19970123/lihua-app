import type { CaptchaResponseData } from '@/api/system/captcha/type/captcha-type'
import type { CaptchaPreview, TrackItem } from '@/components/captcha/captcha-context'

export type DemoType = NonNullable<CaptchaResponseData['type']>

export const topics : { label: string, value: DemoType, tip: string }[] = [
	{ label: '拼图', value: 'SLIDER', tip: '将拼图移到太阳下方的缺口。' },
	{ label: '拼接', value: 'CONCAT', tip: '拖动上半幅图，接好两侧的山脊。' },
	{ label: '旋转', value: 'ROTATE', tip: '顺时针转动圆盘，让小船回到湖面。' },
	{ label: '点字', value: 'WORD_IMAGE_CLICK', tip: '按提示顺序，依次点选四个字。' },
	{ label: '滑动', value: 'POW', tip: '滑到最右端松手。仅演示 POW 交互。' }
]

export const responses = [
	{ label: '正常', value: 'normal' },
	{ label: '首次失败', value: 'fail' },
	{ label: '慢响应', value: 'slow' },
	{ label: '加载失败', value: 'retry' }
]

const root = '/pages/component/static/captcha/'
const images : Record<DemoType, Partial<CaptchaResponseData>> = {
	SLIDER: {
		backgroundImage: root + 'puzzle.png', templateImage: root + 'piece.png',
		templateImageWidth: 40, templateImageHeight: 180
	},
	CONCAT: { backgroundImage: root + 'concat.png', backgroundImageHeight: 180, data: { randomY: 88 } },
	ROTATE: {
		backgroundImage: root + 'rotate.png', templateImage: root + 'wheel.png',
		templateImageWidth: 180, templateImageHeight: 180
	},
	WORD_IMAGE_CLICK: { backgroundImage: root + 'click.png', templateImage: root + 'order.png' },
	POW: {}
}

// 只匹配随示例打包的插画。坐标与 288 × 180 题面对应，旋转图从逆时针 90° 开始。
const targets = [[214, 101], [57, 116], [108, 53], [169, 140]]
const offsets = { SLIDER: 168, CONCAT: 96, ROTATE: 62 }

function matches(type : DemoType, points : TrackItem[]) : boolean {
	if (type === 'POW') return true // 滑到底松手才会提交
	if (type === 'WORD_IMAGE_CLICK') {
		return points.length === targets.length && targets.every(([x, y], index) => {
			const point = points[index]
			return Math.hypot(point.x - x, point.y - y) <= 22
		})
	}
	const end = points[points.length - 1]
	return end?.type === 'up' && Math.abs(end.x - offsets[type]) <= 8
}

/** 每次打开重置失败次数，弹窗内重试和刷新共用同一轮。 */
export function createPreview(type : DemoType, response : string, passed : () => void) : CaptchaPreview {
	let round = 0
	let failOnce = response === 'fail'
	return {
		load() {
			round++
			if (response === 'retry' && round === 1) return null
			return { id: 'demo-' + round, type, ...images[type] }
		},
		check(points) {
			if (!failOnce) return matches(type, points)
			failOnce = false
			return false
		},
		delay: response === 'slow' ? 1600 : 0,
		passed
	}
}
