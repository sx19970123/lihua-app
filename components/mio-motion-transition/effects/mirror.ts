export const mirror = {
	parameters: [4],
	duration: 260,
	limit: { speed: 16, peak: 1.875 },
	ease(time: number) {
		return time * time * time * (10 + time * (-15 + 6 * time))
	}
}
