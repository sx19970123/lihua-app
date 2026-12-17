export const rotate = {
	parameters: [3],
	duration: 300,
	limit: { speed: 1200, peak: Math.PI / 2 },
	ease(time: number) {
		return (1 - Math.cos(time * Math.PI)) / 2
	}
}
