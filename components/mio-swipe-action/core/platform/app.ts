// 侧滑平台适配器·app/鸿蒙/H5：元素 setProperty 直驱 + 同步真量测；契约见 ../swipe-platform.ts
import { SIDE_L, SIDE_R, estimateWidth } from '../swipe-platform'
import type { SwipeHandles, SwipePlatform } from '../swipe-platform'

// 只在挂载和动作更新时整理元素，逐帧写入不再访问原生节点 ID。
export const createPlatform = (h : SwipeHandles) : SwipePlatform => {
	const buttons: (UniElement | undefined)[][] = [[], []]
	const texts: (UniElement | undefined)[][] = [[], []]

	// v-for 的模板引用顺序可能与当前列表不同，按操作的稳定 ID 对齐。
	function ordered(side: number, kind: string, elements: UniElement[]) {
		const byId = new Map<string, UniElement>()
		for (const element of elements) {
			const id = element.getAttribute('id')
			if (id) byId.set(id, element)
		}
		const actions = side === SIDE_L ? h.leftList.value : h.rightList.value
		return actions.map(action => byId.get(h.elementId(side, action.event, kind)))
	}
	return {
		bindElements: () => {
			buttons[SIDE_L] = ordered(SIDE_L, 'btn', h.btnElsL.value)
			buttons[SIDE_R] = ordered(SIDE_R, 'btn', h.btnElsR.value)
			texts[SIDE_L] = ordered(SIDE_L, 'text', h.textElsL.value)
			texts[SIDE_R] = ordered(SIDE_R, 'text', h.textElsR.value)
		},
		content : (prop, val) => {
			h.contentEl.value?.style.setProperty(prop, val)
		},
		btn : (side, index, prop, val) => {
			buttons[side][index]?.style.setProperty(prop, val)
		},
		text : (side, index, prop, val) => {
			texts[side][index]?.style.setProperty(prop, val)
		},
		// 真量测，取不到（零宽/异常）回退字符估算
		textWidth : (side : number, index : number, label : string) : number => {
			try {
				const b = texts[side][index]?.getBoundingClientRect()
				if (b != null && Number.isFinite(b.width) && b.width > 0) {
					return b.width
				}
			} catch (e) {
			}
			return estimateWidth(label)
		},
		// 触摸兜底空实现
		markConfirmBarHit : () => {},
		takeConfirmBarHit : () : boolean => {
			return false
		},
		clearConfirmBarHit : () => {},
		// 首帧藏外位移在样式表，运行期几何走 setProperty。
		initBtnStyle : (_sign : number) => ({}),
		initTextStyle : () => {
			return {}
		},
		initContentStyle : () => {
			return {}
		}
	}
}
