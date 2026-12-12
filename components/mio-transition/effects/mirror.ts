export const duration = 260

export function ease(time: number): number {
	return time * time * time * (10 + time * (-15 + 6 * time))
}
