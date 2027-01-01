// 自动转色引擎：给一个种子色（antd 预设名 / 语义名 / 任意 hex / 渐变串），算出它在亮暗两套主题下的成套衍生色。
// 算法 = antd 色板阶梯（HSV 三轴步进）+ 暗色与底色按表混合，语义对齐 antdv-next 的暗色重映射。
// 对拍基准：@ant-design/colors v8 实际输出需 100% 平价后方可改动阶梯公式与舍入点位。
//
// 【取色标准】动态色唯一出口 resolveColors()：一次调用返回全量命名槽位对象（ColorSet），
//   名字即角色（淡底/描边/hover/按下/文字…，各字段注释标明档位），上游组件按需取用。
//   不设缓存——计算是十步微秒级纯函数，缓存层（建 key/查 Map/冻对象）反而是多余步骤。
//   渐变输入仅 backgroundImage + text；禁用态不进动态色，走灰阶令牌（--mio-disabled-*）。
//   isDark 参数 = 「要哪套输出」；输入色无亮暗标记，一律按亮色锚点解读。
//   十档原始数组 generate() 是调试/测试出口，业务组件不得消费原始档位。
//   【可自定义色组件标准】只留一个 color prop（语义名/预设名/hex/渐变串）→ 组件内 resolveColors 取槽位；
//   禁止第二套颜色 props（hoverColor/borderColor/textColor 等）——派生是引擎的事，挑选是组件的事；
//   中性灰组件（无主色身份）不设 color prop，一律静态灰阶令牌。
// 纪律：动态色计算只发生在本文件（审计=查 resolveColors 调用点），组件内禁止散落色值计算。
// 组件、CSS 和原生导航共用本文件的种子与派生规则。

export const MIO_PRIMARY = '#3b82f6'
export const MIO_SUCCESS = '#67c23a'
export const MIO_WARNING = '#e6a23c'
export const MIO_DANGER = '#ef4444'

const ink = '#000000'
const paper = '#ffffff'
const divider = '#ecedee'
const darkSurface = mix(ink, divider, 15)

// ===================== 类型 =====================

/**
 * 动态色全量槽位（唯一出口的对象形态）：名字即角色，十档色阶各有其位，上游按需取用。
 * 单色输入：全部色阶有值；渐变输入：仅 text / backgroundImage，其余 undefined。
 * 描边与否、hover 是否消费——都是组件的呈现决策（App 端无 hover，按压走影子层/press）。
 */
export interface ColorSet {
    /** 第 1 档 · 淡底。推荐落位：outlined 标签底、checkbox/radio 选中底、分段器选中滑块底、通知/提示块浅底、选中列表行底 */
    tintBg? : string
    /** 第 2 档 · 淡底悬停色。淡底按钮和标签据此校正按压底色。 */
    tintBgHover? : string
    /** 第 3 档 · 淡描边。推荐落位：outlined 标签描边、选中态描边、输入框聚焦描边、上传/拖放区激活描边 */
    tintBorder? : string
    /** 第 4 档 · 描边 hover。推荐落位：仅 web 端悬停时描边加深；App 端不消费 */
    tintBorderHover? : string
    /** 第 5 档 · 实底 hover。推荐落位：仅 web 端实底按钮/实底标签悬停底；App 端不消费 */
    hover? : string
    /** 第 6 档 · 实底主色。推荐落位：主/语义按钮底、solid 标签底、开关开启色、进度条已过段、选中态图标色 */
    base? : string
    /** 第 7 档 · 实底按下。淡底文字用 tintTextOn 按实际底色校正。 */
    press? : string
    /** 第 8 档 · 彩色文字 hover。推荐落位：仅 web 端彩色链接悬停；App 端不消费 */
    textHover? : string
    /** 第 9 档 · 白底上的彩色文字。推荐落位：链接、表单校验提示（success 绿字/warning 橙字/danger 红字）、列表/卡片上的状态值文字 */
    text : string
    /** 第 10 档 · 彩色文字按下。推荐落位：web 端链接按下态；App 端文字按压一般走影子层，不消费 */
    textPress? : string
    /** 实底上的自动选字（优先白色，特别浅的实底用黑色）。带文字的按钮、标签使用 solidLabelColors 同时确定前景与底色 */
    solidText? : string
    /** 渐变串；存在时除 text 外其余槽位 undefined。推荐落位：渐变标签底、装饰条、特殊按钮底 */
    backgroundImage? : string
}

// ===================== 常量 =====================

/** antd 彩色预设种子（13 名；pink 官方即用 magenta 色板，同值双名） */
export const PRESET_COLORS: Record<string, string> = {
    pink: '#eb2f96',
    red: '#f5222d',
    volcano: '#fa541c',
    orange: '#fa8c16',
    gold: '#faad14',
    yellow: '#fadb14',
    lime: '#a0d911',
    green: '#52c41a',
    cyan: '#13c2c2',
    blue: '#1677ff',
    geekblue: '#2f54eb',
    purple: '#722ed1',
    magenta: '#eb2f96'
}

/**
 * 暗色混合表：第 i 档暗色 = 底色混入第 index 档亮色阶 amount%。
 * index 是 0 基下标直取（7 即第 8 档），amount 为目标色占比（0-100）。
 * 混合底色用全局令牌暗值而非 antd 的 #141414，让衍生色落在自家暗底上。
 */
const DARK_MIX_TABLE: Array<[number, number]> = [
    [7, 15],
    [6, 25],
    [5, 30],
    [5, 45],
    [5, 65],
    [5, 85],
    [4, 90],
    [3, 95],
    [2, 97],
    [1, 98]
]

/** antdv-next 暗色语义重映射：语义档位 → 暗色输出下标（0 基）。效果=暗色下 hover/active 明暗方向翻转 */
const DARK_REMAP = [0, 1, 2, 3, 6, 5, 4, 6, 5, 4]

/** 渐变端点在暗色下的混底比例（antd darkColorMap 对 base 档的量级，取中值） */
const GRADIENT_DARK_MIX = 30

/** 渐变方向白名单（uni-app x App 端仅保证字符串方向 + 两色，数据模型即约束） */
const GRADIENT_DIRECTIONS = [
    'to right',
    'to left',
    'to bottom',
    'to top',
    'to bottom left',
    'to bottom right',
    'to top left',
    'to top right'
]

/** 语义种子（值/权威在 tokens，此处只做名字→锚点映射） */
const SEMANTIC_SEEDS: Record<string, string> = {
    primary: MIO_PRIMARY,
    processing: MIO_PRIMARY,
    success: MIO_SUCCESS,
    warning: MIO_WARNING,
    danger: MIO_DANGER,
    error: MIO_DANGER
}

// ===================== HSV/RGB 互转（舍入点位对齐 FastColor，改一处即失平价） =====================

/** #rgb / #rrggbb → 0-255 三通道；非法返回 null。手工解析（App 端编译 Kotlin，正则每次实例化是老设备放大器） */
function hexToRgb(hex : string) : [number, number, number] | null {
    let h = hex.trim().toLowerCase()
    if (h.startsWith('#')) {
        h = h.slice(1)
    }
    if (h.length === 3) {
        h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    }
    if (h.length !== 6) {
        return null
    }
    let n = 0
    for (let i = 0; i < 6; i++) {
        const c = h.charCodeAt(i)
        let d : number
        if (c >= 48 && c <= 57) {
            d = c - 48
        } else if (c >= 97 && c <= 102) {
            d = c - 87
        } else {
            return null
        }
        n = n * 16 + d
    }
    return [n >> 16 & 255, n >> 8 & 255, n & 255]
}

/** 0-255 三通道 → 6 位小写 hex（无 alpha，恒补零） */
function rgbToHex(r : number, g : number, b : number) : string {
    const part = (n : number) => {
        const s = Math.round(Math.max(0, Math.min(255, n))).toString(16)
        return s.length === 2 ? s : '0' + s
    }
    return '#' + part(r) + part(g) + part(b)
}

/** RGB → HSV。h 四舍五入为整数度（灰与黑恒 0），s/v 保持原始浮点（舍入发生在阶梯内） */
function rgbToHsv(r : number, g : number, b : number) : { h : number, s : number, v : number } {
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const delta = max - min
    let h = 0
    if (delta !== 0) {
        let hue : number
        if (max === r) {
            hue = 60 * ((g - b) / delta + (g < b ? 6 : 0))
        } else if (max === g) {
            hue = 60 * ((b - r) / delta + 2)
        } else {
            hue = 60 * ((r - g) / delta + 4)
        }
        h = Math.round(hue)
    }
    const s = max === 0 ? 0 : delta / max
    const v = max / 255
    return { h, s, v }
}

/** HSV → RGB。p/q/t 三级 round 与扇区布局是平价关键 */
function hsvToRgb(h : number, s : number, v : number) : [number, number, number] {
    h = ((h % 360) + 360) % 360
    const vv = Math.round(v * 255)
    if (s <= 0) {
        return [vv, vv, vv]
    }
    const hh = h / 60
    const i = Math.floor(hh)
    const ff = hh - i
    const p = Math.round(v * (1.0 - s) * 255)
    const q = Math.round(v * (1.0 - s * ff) * 255)
    const t = Math.round(v * (1.0 - s * (1.0 - ff)) * 255)
    switch (i) {
        case 0:
            return [vv, t, p]
        case 1:
            return [q, vv, p]
        case 2:
            return [p, vv, t]
        case 3:
            return [p, q, vv]
        case 4:
            return [t, p, vv]
        default:
            return [vv, p, q]
    }
}

// ===================== 阶梯公式 =====================

/** 色相阶梯：60°-240° 区间内外转向相反，每档 ±2°，出界回绕 */
function ladderHue(h : number, i : number, light : boolean) : number {
    let hue : number
    if (h >= 60 && h <= 240) {
        hue = light ? h - 2 * i : h + 2 * i
    } else {
        hue = light ? h + 2 * i : h - 2 * i
    }
    if (hue < 0) {
        hue += 360
    } else if (hue >= 360) {
        hue -= 360
    }
    return hue
}

/** 饱和度阶梯：浅色每档 -0.16，深色末档 +0.16 其余 +0.05i；上限 1、浅末档钳 0.1、全段下限 0.06；两位小数舍入 */
function ladderSat(s : number, i : number, light : boolean) : number {
    if (s === 0) {
        return s
    }
    let saturation : number
    if (light) {
        saturation = s - 0.16 * i
    } else if (i === 4) {
        saturation = s + 0.16
    } else {
        saturation = s + 0.05 * i
    }
    if (saturation > 1) {
        saturation = 1
    }
    if (light && i === 5 && saturation > 0.1) {
        saturation = 0.1
    }
    if (saturation < 0.06) {
        saturation = 0.06
    }
    return Math.round(saturation * 100) / 100
}

/** 明度阶梯：浅色 +0.05i，深色 -0.15i；钳 [0,1]；两位小数舍入 */
function ladderVal(v : number, i : number, light : boolean) : number {
    const value = light ? v + 0.05 * i : v - 0.15 * i
    return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100
}

// ===================== 公开算法 =====================

/**
 * 线性混色：base 中混入 target 的 amount%（0-100）。暗色混合表与渐变暗色适配共用。
 */
export function mix(base : string, target : string, amount : number) : string {
    const from = hexToRgb(base)
    const into = hexToRgb(target)
    if (from === null || into === null) {
        return base
    }
    const f = Math.max(0, Math.min(100, amount)) / 100
    return rgbToHex(
        from[0] + (into[0] - from[0]) * f,
        from[1] + (into[1] - from[1]) * f,
        from[2] + (into[2] - from[2]) * f
    )
}

/**
 * 十档色阶生成：[1..5] 浅档、第 6 档=种子原色、[7..10] 深档。
 * 暗色主题：同阶梯生成后按 DARK_MIX_TABLE 与底色混合，输出语义需再过暗色重映射（标准出口内部做）。
 * darkBg 仅暗色生效；非法种子返回 null。
 */
export function generate(seed : string, theme : 'light' | 'dark' = 'light', darkBg : string = darkSurface) : string[] | null {
    const rgb = hexToRgb(seed)
    if (rgb === null) {
        return null
    }
    const { h, s, v } = rgbToHsv(rgb[0], rgb[1], rgb[2])
    const patterns : string[] = []
    for (let i = 5; i >= 1; i -= 1) {
        patterns.push(rgbToHex(...hsvToRgb(ladderHue(h, i, true), ladderSat(s, i, true), ladderVal(v, i, true))))
    }
    patterns.push(rgbToHex(rgb[0], rgb[1], rgb[2]))
    for (let i = 1; i <= 4; i += 1) {
        patterns.push(rgbToHex(...hsvToRgb(ladderHue(h, i, false), ladderSat(s, i, false), ladderVal(v, i, false))))
    }
    if (theme === 'dark') {
        return DARK_MIX_TABLE.map(([index, amount]) => mix(darkBg, patterns[index], amount))
    }
    return patterns
}

// ===================== 选字 =====================

/** WCAG 相对亮度（sRGB 线性化） */
function luminance(rgb : [number, number, number]) : number {
    const gamma = (raw : number) => {
        const c = raw / 255
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * gamma(rgb[0]) + 0.7152 * gamma(rgb[1]) + 0.0722 * gamma(rgb[2])
}

/** 两色 WCAG 对比度（1-21） */
function contrast(a : number, b : number) : number {
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** 默认取对比度更高的黑白色；指定亮度阈值时，仅达到阈值才用黑色。 */
export function pickTextOn(bg : string, blackMinLuminance ?: number) : '#ffffff' | '#000000' | null {
    const rgb = hexToRgb(bg)
    if (rgb === null) return null
    const background = luminance(rgb)
    if (blackMinLuminance != null) return background >= blackMinLuminance ? '#000000' : '#ffffff'
    return contrast(0, background) >= contrast(1, background) ? '#000000' : '#ffffff'
}

/** 同色文字在指定底色上过淡时，沿黑白方向找到足够清晰的最小混合比例。 */
export function readableColorOn(foreground : string, background : string, minimum = 4.5) : string {
    const fg = hexToRgb(foreground)
    const bg = hexToRgb(background)
    if (fg === null || bg === null) return foreground
    const surface = luminance(bg)
    if (contrast(luminance(fg), surface) >= minimum) return foreground
    const target = pickTextOn(background)!
    let low = 0
    let high = 100
    while (high - low > 1) {
        const step = Math.floor((low + high) / 2)
        const candidate = hexToRgb(mix(foreground, target, step))!
        if (contrast(luminance(candidate), surface) >= minimum) high = step
        else low = step
    }
    return mix(foreground, target, high)
}

/** 拆开色值和透明度，供需要分层合成的背景使用。 */
export function parseTint(tint : string) : { color : string, alpha : number } | null {
    const value = tint.trim().toLowerCase()
    if (hexToRgb(value) !== null) return { color: value, alpha: 1 }
    if (/^#(?:[a-f0-9]{4}|[a-f0-9]{8})$/.test(value)) {
        const split = value.length === 5 ? 4 : 7
        const alpha = value.slice(split)
        return { color: value.slice(0, split), alpha: parseInt(alpha.length === 1 ? alpha + alpha : alpha, 16) / 255 }
    }
    const channels = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*\.?\d+))?\s*\)$/.exec(value)
    if (channels === null) return null
    const r = Number(channels[1]), g = Number(channels[2]), b = Number(channels[3])
    const alpha = Number(channels[4] ?? '1')
    return r > 255 || g > 255 || b > 255 || alpha > 1 ? null : { color: rgbToHex(r, g, b), alpha }
}

/** 判断玻璃染色是否完全透明。 */
export function isTransparentTint(tint : string) : boolean {
    return tint.trim().toLowerCase() === 'transparent' || parseTint(tint)?.alpha === 0
}

/** 取着色的实底按压色阶，保留原透明度。 */
export function resolvePressedTint(tint : string) : string | null {
    const parsed = parseTint(tint)
    if (parsed === null || parsed.alpha === 0) return null
    const pressed = resolveColors(parsed.color)?.press
    if (pressed == null) return null
    if (parsed.alpha === 1) return pressed
    const rgb = hexToRgb(pressed)
    if (rgb === null) return null
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + parsed.alpha + ')'
}

/** 按实际底色或着色估算结果，在黑白中选对比度较高者。 */
export function pickTextOnTint(tint : string, backdrop : string, renderedBackground ?: string,
    tintedBlackMinLuminance ?: number) : '#ffffff' | '#000000' | null {
    const parsed = parseTint(tint)
    const blackMinLuminance = parsed !== null && parsed.alpha > 0 ? tintedBlackMinLuminance : undefined
    const observed = pickTextOn(renderedBackground ?? '', blackMinLuminance)
    if (observed !== null) return observed
    if (parsed === null || parsed.alpha === 0) return pickTextOn(backdrop)
    if (parsed.alpha === 1) return pickTextOn(parsed.color, blackMinLuminance)
    return pickTextOn(mix(backdrop, parsed.color, parsed.alpha * 100), blackMinLuminance)
}

// 彩色实底上偏好的黑白色至少保留 2.1∶1 的对比度，白色对应相对亮度 0.45。
const SURFACE_MIN_CONTRAST = 2.1

/** 单色和渐变共用分界。若跨明暗的渐变两种字都不达标，取最低对比度更高的一种。 */
export function pickSolidText(from : string, to ?: string) : '#ffffff' | '#000000' | null {
    const first = hexToRgb(from)
    if (first === null) return null
    const start = luminance(first)
    let end = start
    if (to != null && to !== from) {
        const last = hexToRgb(to)
        if (last === null) return null
        end = luminance(last)
    }
    const white = contrast(1, Math.max(start, end))
    if (white >= SURFACE_MIN_CONTRAST) return paper
    const black = contrast(0, Math.min(start, end))
    return black > white ? ink : paper
}

// ===================== 渐变 =====================

/**
 * 渐变串解析："linear-gradient(to bottom right,#625be5,#eb2f96)"。
 * 方向限八向字符串（App 端语法即约束），端点接受 antd 预设名或 hex。非渐变串返回 null。
 * 手工切分（同 hexToRgb：避免正则，App 端 Kotlin 每次实例化 Regex 是老设备放大器）。
 */
export function parseGradient(input : string) : { direction : string, from : string, to : string } | null {
    const s = input.trim()
    const prefix = 'linear-gradient('
    if (!s.toLowerCase().startsWith(prefix) || !s.endsWith(')')) {
        return null
    }
    const inner = s.slice(prefix.length, s.length - 1)
    const headEnd = inner.indexOf(',')
    if (headEnd === -1) {
        return null
    }
    const tail = inner.slice(headEnd + 1)
    const sep = tail.indexOf(',')
    if (sep === -1) {
        return null
    }
    // 方向：小写 + 多空白折叠为单空格（手工做，不用 replace 正则）
    const dirParts = inner.slice(0, headEnd).trim().toLowerCase().split(' ').filter((p) : boolean => p !== '')
    const direction = dirParts.join(' ')
    if (GRADIENT_DIRECTIONS.indexOf(direction) === -1) {
        return null
    }
    const from = resolveSeedHex(tail.slice(0, sep))
    const to = resolveSeedHex(tail.slice(sep + 1))
    if (from === null || to === null) {
        return null
    }
    return { direction, from, to }
}

// ===================== 种子解析 =====================

/**
 * 名字/色值 → 种子 hex：语义名→ antd 预设名 → hex 原文。未知返回 null。
 * 公开给需要"原始种子"的场景（色阶展示、调试），渲染请走 tintColors / solidColors。
 */
export function resolveSeed(input : string, _isDark : boolean = false) : string | null {
    return resolveSeedHex(input)
}

function resolveSeedHex(input : string) : string | null {
    const key = input.trim().toLowerCase()
    if (key === '') {
        return null
    }
    // 外部颜色名只匹配表中声明的色值，原型上的同名字段按未知颜色处理。
    if (Object.prototype.hasOwnProperty.call(SEMANTIC_SEEDS, key) && typeof SEMANTIC_SEEDS[key] === 'string') {
        return SEMANTIC_SEEDS[key]
    }
    if (Object.prototype.hasOwnProperty.call(PRESET_COLORS, key) && typeof PRESET_COLORS[key] === 'string') {
        return PRESET_COLORS[key]
    }
    const rgb = hexToRgb(key)
    return rgb === null ? null : rgbToHex(rgb[0], rgb[1], rgb[2])
}

// ===================== 唯一出口 =====================

/**
 * 动态色唯一出口：预设名 / 语义名 / hex / 渐变串 → 全量命名槽位对象（ColorSet）。
 * isDark 指「要哪套输出」而非「输入的标记」——输入色一律按亮色设计锚点解读：
 * - false：对白底派生整套亮色槽位；语义名取亮锚点（MIO_PRIMARY 等）
 * - true：整套对暗底混底派生；所有输入共用亮色种子
 * 返回 null = 未识别（灰档 'default' 亦然），消费方回落静态灰类，不抛错。
 * 纯函数无缓存：十步微秒级计算，调用方（computed）随输入/主题自动重算即可。
 */
export function resolveColors(input : string, isDark : boolean = false) : ColorSet | null {
    const trimmed = input.trim()
    if (trimmed === '') {
        return null
    }
    // 渐变路径：端点暗色各自混底，文字按「两端都可读」选；槽位只有 backgroundImage + text
    const grad = parseGradient(trimmed)
    if (grad !== null) {
        let from = grad.from
        let to = grad.to
        if (isDark) {
            from = mix(darkSurface, from, GRADIENT_DARK_MIX)
            to = mix(darkSurface, to, GRADIENT_DARK_MIX)
        }
        const text = pickSolidText(from, to) ?? paper
        return {
            backgroundImage: 'linear-gradient(' + grad.direction + ',' + from + ',' + to + ')',
            text: text
        }
    }
    // 单色路径：十档各归其位 + 实底自动选字
    const seed = resolveSeedHex(trimmed)
    if (seed === null) {
        return null
    }
    const raw = generate(seed, isDark ? 'dark' : 'light')
    if (raw === null) {
        return null
    }
    const steps = isDark ? DARK_REMAP.map((i) => raw[i]) : raw
    return {
        tintBg: steps[0],
        tintBgHover: steps[1],
        tintBorder: steps[2],
        tintBorderHover: steps[3],
        hover: steps[4],
        base: steps[5],
        press: steps[6],
        textHover: steps[7],
        text: steps[8],
        textPress: steps[9],
        solidText: pickSolidText(steps[5]) ?? undefined
    }
}

/** 在等距的主题色节点间取色。节点由调用方按当前主题解析，位置范围为 0 到 1。 */
export function interpolateColors(stops : string[], position : number, fallback : string) : string {
    if (stops.length === 0) return fallback
    if (stops.length === 1 || !Number.isFinite(position)) return stops[0]
    const offset = Math.max(0, Math.min(1, position)) * (stops.length - 1)
    const index = Math.floor(offset)
    if (index === offset) return stops[index]
    return mix(stops[index], stops[index + 1], (offset - index) * 100)
}

/** 为主题或组件的十六进制颜色设置透明度。 */
export function alpha(color : string, opacity : number) : string {
    const rgb = hexToRgb(color)
    return rgb ? 'rgba(' + rgb.join(', ') + ', ' + Math.min(1, Math.max(0, opacity)) + ')' : color
}

// 中性色按用途派生。暗底、边框和文字以不同混合比例保持层次。
function themePalette(dark : boolean) {
    const surface = dark ? darkSurface : paper
    const foreground = dark ? paper : ink
    // 先反转亮色的明度，保留冷暖倾向，再按用途调整层次。
    const neutral = (light : string, adjustment : number) => {
        if (!dark) return light
        const rgb = hexToRgb(light)!
        const offset = 255 - Math.max(...rgb) - Math.min(...rgb)
        const inverse = rgbToHex(rgb[0] + offset, rgb[1] + offset, rgb[2] + offset)
        return mix(inverse, adjustment < 0 ? ink : paper, Math.abs(adjustment))
    }
    const pageBg = neutral('#f7f7f8', -95)
    const semantic = (seed : string) => dark ? resolveColors(seed, true)!.base! : seed
    const primary = semantic(MIO_PRIMARY)
    const success = semantic(MIO_SUCCESS)
    const warning = semantic(MIO_WARNING)
    const danger = semantic(MIO_DANGER)
    // 同时用于页面与卡片的文字，以两者中对比度较低的底色为准。
    const textSurface = dark ? surface : pageBg
    const border = neutral('#e2e3e4', 22)
    const rowRipple = neutral(divider, 16)
    const dividerOpacity = dark ? 0.09 : 0.07
    const secondaryActiveBg = neutral('#d8dadd', 29)
    // 阴影档位只描述扩散范围、方向和浓度。两套主题共用几何尺寸。
    const shadow = (geometry : string, lightAlpha : number, darkAlpha : number) =>
        geometry + ' ' + alpha(ink, dark ? darkAlpha : lightAlpha)
    return {
        primary, success, warning, danger,
        primarySolid: readableColorOn(primary, paper), dangerSolid: readableColorOn(danger, paper),
        primaryText: readableColorOn(primary, textSurface), successText: readableColorOn(success, textSurface),
        warningText: readableColorOn(warning, textSurface), dangerText: readableColorOn(danger, textSurface),
        secondaryColor: neutral('#505457', 64), secondaryBg: neutral(divider, 26),
        secondaryActiveBg, inactiveBg: dark ? secondaryActiveBg : '#c5c5c5',
        tertiaryColor: readableColorOn(neutral('#74787c', 39), textSurface),
        placeholderColor: readableColorOn(neutral('#b5b9bd', 26), surface),
        fourthColor: neutral('#b5b9bd', 26), emphasisColor: foreground, emphasisBg: surface,
        floatingBg: dark ? mix(surface, paper, 4) : surface,
        shadowSm: shadow('0 0 8px', 0.14, 0.4),
        shadowMd: shadow('0 0 12px', 0.15, 0.45),
        shadowLg: shadow('0 0 16px', 0.16, 0.5),
        shadowUpSm: shadow('0 -4px 16px', 0.12, 0.36),
        borderColor: border, rowDividerColor: alpha(foreground, dividerOpacity),
        // 默认行底色上预合成一次，分隔线与按压底色重叠时保持同色。
        dividerPress: mix(surface, foreground, dividerOpacity * 100),
        // 荧光标记和行内代码都透出页面、卡片或玻璃的底色。
        markBg: alpha(warning, dark ? 0.24 : 0.22), codeBg: alpha(foreground, dark ? 0.12 : 0.06),
        // 选中底色透出下方材质，按下时只加深底色。
        selectionBg: alpha(foreground, dark ? 0.14 : 0.08),
        selectionActiveBg: alpha(foreground, dark ? 0.20 : 0.14),
        rowRippleColor: foreground, activeBg: neutral(divider, 26),
        disabledColor: neutral('#b5b9bd', 26), disabledBorderColor: neutral('#d1d4d6', 38),
        disabledShallowBg: neutral(divider, 26),
        rowPress: alpha(rowRipple, 0.5), blockPress: alpha(foreground, dark ? 0.10 : 0.06),
        gradientPress: alpha(ink, 0.10),
        insetPress: alpha(dark ? rowRipple : border, 0.5),
        glassPress: alpha(foreground, dark ? 0.10 : 0.06),
        subtleBg: neutral('#f8f8f8', -95), pageBg
    }
}

export const lightPalette = themePalette(false)
export const darkPalette = themePalette(true)

// 外壳可能直接使用 CSS 的黑、白或透明色。组件色板传入的是已经渲染的色值。
function feedbackTint(input : string) {
    const value = input.trim().toLowerCase()
    if (value === 'transparent') return { color: ink, alpha: 0 }
    if (value === 'black' || value === 'white') return { color: value === 'black' ? ink : paper, alpha: 1 }
    return parseTint(value)
}

/** 波纹和普通按压层共用同一选色方向。只在主题前景和当前可见底色对比不足时反转。 */
export function prefersLightFeedback(dark : boolean, background ?: string) : boolean {
    if (!background) return dark
    const gradient = parseGradient(background)
    const surface = feedbackTint(gradient ? mix(gradient.from, gradient.to, 50) : background)
    if (surface == null || surface.alpha === 0) return dark
    const palette = dark ? darkPalette : lightPalette
    const visible = surface.alpha === 1 ? surface.color : mix(palette.emphasisBg, surface.color, surface.alpha * 100)
    const rgb = hexToRgb(visible)
    return rgb && contrast(luminance(rgb), dark ? 1 : 0) < SURFACE_MIN_CONTRAST ? !dark : dark
}

/** 近黑色板的下一档有时仍是黑色。普通按压态先与底色拉开差异，再保证文字可读。 */
export function solidPressColor(background : string, pressed : string, foreground ?: string) : string {
    const shade = readableColorOn(pressed, background, 1.1)
    return foreground ? readableColorOn(shade, foreground) : shade
}

/** 普通渐变按压沿用暗色叠层，接近黑色的渐变改用等强度的亮色。 */
export function gradientPressColor(image : string) : string {
    return prefersLightFeedback(false, image) ? darkPalette.blockPress : lightPalette.gradientPress
}

/** 按钮传入当前前景色，实底另传实际底色。渐变只返回叠层颜色。 */
export function buttonPressColor(colors : ColorSet, foreground : string, solidBackground ?: string) {
    if (colors.backgroundImage) return gradientPressColor(colors.backgroundImage)
    const pressed = solidBackground == null ? colors.tintBgHover : colors.press
    if (!pressed) return undefined
    return solidBackground == null ? readableColorOn(pressed, foreground)
        : solidPressColor(solidBackground, pressed, foreground)
}

/** Android 15 Material Button 的 colorControlHighlight 为 0x33000000 / 0x33ffffff。 */
export function resolveRippleColor(dark : boolean, background ?: string, color ?: string, opacity ?: number) {
    const custom = color ? feedbackTint(color) : null
    const tint = custom != null ? resolveSeedHex(custom.color)! :
        (prefersLightFeedback(dark, background) ? darkPalette : lightPalette).rowRippleColor
    const strength = opacity != null && Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 0.20
    return { color: tint, opacity: strength * (custom?.alpha ?? 1) }
}

/** 保留颜色原有的透明度，再乘以当前帧的透明度。 */
export function withOpacity(color : string, opacity : number) : string {
    const tint = feedbackTint(color)
    return tint ? alpha(tint.color, tint.alpha * opacity) : color
}

export { withOpacity as rippleFill }

/** Android Color.parseColor 的透明度位在 RGB 之前。 */
export function rippleArgb(tint : ReturnType<typeof resolveRippleColor>) : string {
    const channel = Math.round(tint.opacity * 255).toString(16).padStart(2, '0')
    return '#' + channel + tint.color.slice(1)
}

/** 保留原始色阶和按压色，只对淡底上的前景做对比度校正。 */
export function tintTextOn(colors : ColorSet) : string {
    return colors.tintBg && colors.press ? readableColorOn(colors.press, colors.tintBg) : colors.text
}

/** 透明底的按钮文字与步骤标题共用主色文字和页面、卡片的对比度规则。 */
export function textLabelColor(input : string, seed : string, dark : boolean) : string {
    const theme = dark ? darkPalette : lightPalette
    if (input.trim().toLowerCase() === 'primary') return theme.primaryText
    return readableColorOn(seed, dark ? theme.emphasisBg : theme.pageBg)
}

/** 主操作和危险操作沿用校正后的实底，其余颜色保留色板的底色和配套字色。 */
export function solidLabelColors(input : string, colors : ColorSet, dark : boolean) {
    const palette = dark ? darkPalette : lightPalette
    const key = input.trim().toLowerCase()
    if (key === 'primary' || key === 'processing') return { background: palette.primarySolid, text: paper }
    if (key === 'danger' || key === 'error') return { background: palette.dangerSolid, text: paper }
    return { background: colors.base ?? 'transparent', text: colors.solidText ?? colors.text }
}
