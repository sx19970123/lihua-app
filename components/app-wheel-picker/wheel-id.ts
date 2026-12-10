let seed = 0

/** 生成全页唯一的元素 id，系统滚轮按它找到宿主元素。 */
export function nextWheelId() : string {
	return 'app-wheel-native-' + (++seed)
}
