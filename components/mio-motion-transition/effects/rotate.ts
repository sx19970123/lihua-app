export const rotate = {
	duration: 300,
	ease(time: number) {
		return (1 - Math.cos(time * Math.PI)) / 2
	}
}
