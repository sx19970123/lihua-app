// 屏幕圆角字典：贴屏面板的底角 = 屏幕圆角 − 面板离屏幕边缘的边距（与屏幕角同心）。
// iOS 没有公开接口读屏幕圆角，按机型查表（可经 setCornerDict 运行时更新）；安卓由插件读系统圆角。
// 读不到屏幕圆角时取兜底半径：调用方传的兜底值优先，其次字典里的全局兜底
import { STD_RADIUS } from '@/utils/tokens-std'
// #ifdef APP-ANDROID
import { readScreenRadius } from '@/uni_modules/lihua-corner'
// #endif

// 一个机型的屏幕圆角（pt）。model=uni.getSystemInfoSync().deviceModel 的返回值（市场名，如 iPhone 16 Pro）；identifiers=系统机型标识（如 iPhone17,1），备用
export type ScreenRadius = {
	model : string
	radius : number
	identifiers : string[]
}

// 屏幕圆角字典：fit=iOS 机型表；fitFallback=读不到屏幕圆角时贴屏底角的全局兜底半径
export type CornerDict = {
	fit ?: ScreenRadius[]
	fitFallback ?: number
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

// 当前字典：iOS 机型表，全局兜底半径取全局主圆角；外部维护的参数经 setCornerDict 更新
let dict : CornerDict = {
	fit: IOS_SCREEN_RADIUS,
	fitFallback: STD_RADIUS
}

// 更新字典：按项整体替换，没给的项保持不变
export const setCornerDict = (next : CornerDict) : void => {
	const d : CornerDict = {}
	const nf = next.fit
	d.fit = nf != null ? nf : dict.fit
	const nr = next.fitFallback
	d.fitFallback = nr != null ? nr : dict.fitFallback
	dict = d
}

// 在 iOS 机型表里按机型找屏幕圆角；没登记返回 null
const tableRadiusOf = (model : string) : number | null => {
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

// 安卓读到的系统屏幕圆角（逻辑 px）：同步系统调用只做一次；-1=还没读
let cachedScreenRadius = -1

// 屏幕圆角（px）：iOS 查机型表，安卓读系统圆角（插件调不通按读不到算）；读不到返回 null
const screenRadiusOf = (model : string) : number | null => {
	// #ifdef APP-ANDROID
	if (cachedScreenRadius < 0) {
		try {
			cachedScreenRadius = readScreenRadius()
		} catch (e) {
			cachedScreenRadius = 0
		}
	}
	return cachedScreenRadius > 0 ? cachedScreenRadius : null
	// #endif
	// #ifndef APP-ANDROID
	return tableRadiusOf(model)
	// #endif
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

// 贴屏面板底角的半径（px）：屏幕圆角 − 面板离屏幕边缘的边距（同心），保留两位小数。
// 读不到屏幕圆角（安卓 12 以下、系统没给、iOS 机型没登记）或算出非正数时取兜底：fallback=调用方传的兜底值（>0 才用），
// 没传取字典里的全局兜底；都没有返回 null
export const fitRadiusOf = (deviceModel : string = '', edgeGap : number = 0, fallback : number = 0) : number | null => {
	const screen = screenRadiusOf(deviceModel)
	const radius = (screen == null ? 0 : screen) - edgeGap
	if (radius > 0) {
		return Math.round(radius * 100) / 100
	}
	const plan = fallback > 0 ? fallback : (dict.fitFallback ?? 0)
	return plan > 0 ? plan : null
}
