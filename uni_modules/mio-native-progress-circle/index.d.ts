// 为独立 TypeScript 检查声明 UTS 桥，运行时实现位于 utssdk/app-android。
export declare function bindProgressCircle(element: UniElement, attached: boolean, onExit: (generation: number) => void): number
export declare function updateProgressCircle(handle: number, center: UniElement | null, generation: number, active: boolean,
	phase: string, value: number, side: number, diameter: number, stroke: number, ring: boolean,
	color: string, track: string, shadow: string, mask: number): void
export declare function clearProgressCircle(handle: number): void
