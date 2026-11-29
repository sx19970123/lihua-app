// 连续曲率配置字典：按场景档给曲率参数，供 app-sheet 等大圆角面板调用 lihua-corner 插件时取用。
// iOS 贴屏档按机型查屏幕圆角（iOS 没有公开接口读屏幕圆角），可经 setCornerDict 运行时更新；安卓贴屏由插件读系统圆角，不进字典。
// 解析优先级：场景档 > default；都取不到时返回 null，插件用内置默认曲率
import { CornerCurve, CornerCurveParams } from '@/uni_modules/lihua-corner'

// 场景档
export type CornerScene = 'default' | 'fit'

// 一个机型的屏幕圆角（pt）。model=uni.getSystemInfoSync().deviceModel 的返回值（市场名，如 iPhone 16 Pro）；identifiers=系统机型标识（如 iPhone17,1），备用
export type ScreenRadius = {
	model : string
	radius : number
	identifiers : string[]
}

// 曲率字典：按场景档给参数。fit 档按机型查屏幕圆角
export type CornerDict = {
	default ?: CornerCurveParams
	fit ?: ScreenRadius[]
}

// iOS 屏幕圆角初值（pt）。来源 bestlatestapps.com Apple Device Screen Specs（CC BY 4.0，Xcode 模拟器实测），
// 数据版本见 https://github.com/aryansbtloe/apple-device-screen-specs ；r=0 的直角机型与未发布的机型不收
const IOS_SCREEN_RADIUS : ScreenRadius[] = [
	{ model: 'iPhone X', radius: 39, identifiers: ['iPhone10,3', 'iPhone10,6'] },
	{ model: 'iPhone XR', radius: 41.5, identifiers: ['iPhone11,8'] },
	{ model: 'iPhone XS', radius: 39, identifiers: ['iPhone11,2'] },
	{ model: 'iPhone XS Max', radius: 39, identifiers: ['iPhone11,4', 'iPhone11,6'] },
	{ model: 'iPhone 11', radius: 41.5, identifiers: ['iPhone12,1'] },
	{ model: 'iPhone 11 Pro', radius: 39, identifiers: ['iPhone12,3'] },
	{ model: 'iPhone 11 Pro Max', radius: 39, identifiers: ['iPhone12,5'] },
	{ model: 'iPhone 12', radius: 47.33, identifiers: ['iPhone13,2'] },
	{ model: 'iPhone 12 Pro', radius: 47.33, identifiers: ['iPhone13,3'] },
	{ model: 'iPhone 12 Pro Max', radius: 53.33, identifiers: ['iPhone13,4'] },
	{ model: 'iPhone 12 mini', radius: 44, identifiers: ['iPhone13,1'] },
	{ model: 'iPhone 13', radius: 47.33, identifiers: ['iPhone14,5'] },
	{ model: 'iPhone 13 Pro', radius: 47.33, identifiers: ['iPhone14,2'] },
	{ model: 'iPhone 13 Pro Max', radius: 53.33, identifiers: ['iPhone14,3'] },
	{ model: 'iPhone 13 mini', radius: 44, identifiers: ['iPhone14,4'] },
	{ model: 'iPhone 14', radius: 47.33, identifiers: ['iPhone14,7'] },
	{ model: 'iPhone 14 Plus', radius: 53.33, identifiers: ['iPhone14,8'] },
	{ model: 'iPhone 14 Pro', radius: 55, identifiers: ['iPhone15,2'] },
	{ model: 'iPhone 14 Pro Max', radius: 55, identifiers: ['iPhone15,3'] },
	{ model: 'iPhone 15', radius: 55, identifiers: ['iPhone15,4'] },
	{ model: 'iPhone 15 Plus', radius: 55, identifiers: ['iPhone15,5'] },
	{ model: 'iPhone 15 Pro', radius: 55, identifiers: ['iPhone16,1'] },
	{ model: 'iPhone 15 Pro Max', radius: 55, identifiers: ['iPhone16,2'] },
	{ model: 'iPhone 16', radius: 55, identifiers: ['iPhone17,3'] },
	{ model: 'iPhone 16 Plus', radius: 55, identifiers: ['iPhone17,4'] },
	{ model: 'iPhone 16 Pro', radius: 62, identifiers: ['iPhone17,1'] },
	{ model: 'iPhone 16 Pro Max', radius: 62, identifiers: ['iPhone17,2'] },
	{ model: 'iPhone 16e', radius: 47.33, identifiers: ['iPhone17,5'] },
	{ model: 'iPhone 17', radius: 62, identifiers: ['iPhone18,3'] },
	{ model: 'iPhone 17 Pro', radius: 62, identifiers: ['iPhone18,1'] },
	{ model: 'iPhone 17 Pro Max', radius: 62, identifiers: ['iPhone18,2'] },
	{ model: 'iPhone Air', radius: 62, identifiers: ['iPhone18,4'] },
	{ model: 'iPhone 17e', radius: 47.33, identifiers: ['iPhone18,5'] },
	{ model: 'iPhone 18 Pro', radius: 62, identifiers: ['iPhone19,2'] },
	{ model: 'iPhone 18 Pro Max', radius: 62, identifiers: ['iPhone19,3', 'iPhone19,7'] },
]

// 当前字典：初值只有默认档；贴屏档等外部维护的参数经 setCornerDict 更新
let dict : CornerDict = {
	default: { strength: 1.0 },
	fit: IOS_SCREEN_RADIUS
}

// 更新字典：按档整体替换，没给的档保持不变
export const setCornerDict = (next : CornerDict) : void => {
	const d : CornerDict = {}
	const nd = next.default
	if (nd != null) {
		d.default = nd
	} else {
		d.default = dict.default
	}
	const nf = next.fit
	if (nf != null) {
		d.fit = nf
	} else {
		d.fit = dict.fit
	}
	dict = d
}

// 在表里按机型找屏幕圆角；没登记返回 null
const screenRadiusOf = (model : string) : number | null => {
	const fit = dict.fit
	if (fit == null) {
		return null
	}
	for (let i = 0; i < fit.length; i++) {
		if (fit[i].model == model) {
			return fit[i].radius
		}
	}
	return null
}

// 机器型号缓存（空串=还没取过）。同步系统调用只做一次
let cachedModel = ''

// 取当前机器型号（uni.getSystemInfoSync().deviceModel，市场名）；取不到返回空串
export const getDeviceModel = () : string => {
	if (cachedModel == '') {
		try {
			cachedModel = uni.getSystemInfoSync().deviceModel
		} catch (e) {
			cachedModel = ''
		}
	}
	return cachedModel
}

// 贴屏卡片底角的半径：屏幕圆角 − 卡片离屏幕边缘的边距（同心圆）。iOS 插件画的就是系统连续曲率，与屏幕同一条曲线，
// 所以半径直接相减即可对齐，无需再按曲线类型换算。机型没登记或算出非正数返回 null
export const fitArcRadiusOf = (deviceModel : string = '', edgeGap : number = 0) : number | null => {
	const r = screenRadiusOf(deviceModel)
	if (r == null) {
		return null
	}
	const radius = r - edgeGap
	return radius > 0 ? radius : null
}

// 按场景档与机型取曲率配置；要的档没维护或机型没登记时退回 default，default 也没有返回 null。
// fit 档命中机型时只给底角（顶角在屏幕中间，保持面板圆角）：底角 = 屏幕圆角 − edgeGap，edgeGap 为卡片离屏幕边缘的边距
export const cornerCurveOf = (scene : CornerScene, deviceModel : string = '', edgeGap : number = 0) : CornerCurve | null => {
	if (scene == 'fit') {
		const r = screenRadiusOf(deviceModel)
		if (r != null) {
			const fitRadius = r - edgeGap
			if (fitRadius > 0) {
				const curve : CornerCurve = { curve: { radiusBottom: fitRadius } }
				return curve
			}
		}
	}
	const d = dict.default
	if (d == null) {
		return null
	}
	const curve : CornerCurve = { curve: d }
	return curve
}
