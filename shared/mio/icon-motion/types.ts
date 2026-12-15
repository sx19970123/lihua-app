/** 单个图标的一次动作。重新触发时由调用方传入新对象，清空时传 null。 */
export interface IconMotion {
	/** 可选动作序号，区分内容相同的连续指令。 */
	id?: number
	/** 按压、评分接力、划过、点赞与收藏共用的动作。 */
	kind: 'press' | 'release' | 'cross' | 'pop' | 'fold' | 'settle' | 'glide' | 'like' | 'favorite' | 'unlike' | 'unfavorite'
	/** 接力开始前的等待时长，单位 ms。 */
	delay?: number
	/** 向外散出的小图标数量，最多六个。 */
	particles?: number
	/** 横滑时带方向的惯性强度，向右为正。 */
	velocity?: number
}
