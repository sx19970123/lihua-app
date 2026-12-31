import type { StyleValue } from 'vue'
import type { MioMotion, MioSize } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export interface MioIllustrationProps {
	/** SVG 文件路径、网络地址或 SVG 源码。 */
	src: string
	/** 小、中、大画框宽度上限为 144、240、360px，默认中号，窄容器内按 3∶2 缩小。 */
	size?: MioSize
	/** 加载后在可见时自动开始，默认开启。 */
	autoplay?: boolean
	/** 循环整个时间轴，省略时沿用文件的无限重复声明。 */
	loop?: boolean
	/** 正数播放倍速，默认 1。 */
	speed?: number
	/** essential 直接显示最终画面。 */
	motion?: MioMotion
	/** 根视口的外部类，可调整宽高。 */
	rootClass?: string
	/** 根视口样式，内容按 viewBox 等比居中。 */
	rootStyle?: StyleValue
}

export interface IllustrationConfig extends Pick<MioGlobalConfig, 'size' | 'motion'> {}

export interface MioIllustrationInfo {
	/** 当前素材的一轮时长，单位秒。静态图和不支持的动画降级图均为 0。 */
	duration: number
	/** 实际绘制方式。 */
	renderer: 'image' | 'canvas' | 'native'
}

export interface MioIllustrationError {
	/** 失败阶段，区分读文件、格式不支持和绘制失败。 */
	code: 'load' | 'parse' | 'render'
	message: string
}

export interface MioIllustrationExpose {
	/** 单轮总时长，单位秒。 */
	readonly duration: number
	/** 当前时间，单位秒。 */
	readonly currentTime: number
	/** 从当前位置播放，结束后从头开始。 */
	play(): void
	/** 暂停在当前帧。 */
	pause(): void
	/** 停止并回到第一帧。 */
	stop(): void
	/** 从头重新播放。 */
	replay(): void
	/** 按秒定位，在暂停时只更新画面。 */
	seek(seconds: number): void
}
