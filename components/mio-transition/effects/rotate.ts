export const duration = 300

export function ease(time: number): number {
	return (1 - Math.cos(time * Math.PI)) / 2
}
