export const mirror = {
	duration: 260,
	ease(time: number) {
		return time * time * time * (10 + time * (-15 + 6 * time))
	}
}
