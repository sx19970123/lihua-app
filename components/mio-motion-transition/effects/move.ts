export const move = {
	parameters: [5],
	duration: 380,
	ease(time: number) {
		// 临界阻尼弹簧在终点归一化，保留较长的减速段。
		const response = 8
		const elapsed = response * time
		return (1 - (1 + elapsed) * Math.exp(-elapsed)) /
			(1 - (1 + response) * Math.exp(-response))
	}
}
