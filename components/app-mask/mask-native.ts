// 遮罩·原生层：挂与摘都登记到 mask-manager，由它合成全窗口共用的那一套条带
import { attachMask, detachMask } from './mask-manager'
import type { MaskContext } from './mask-context'

export type MaskNative = {
	// 挂原生层：登记本实例，按全部可见实例重算条带
	attachNative : () => void
	// 摘原生层：注销本实例并重算
	detachNative : () => void
}

export const createMaskNative = (ctx : MaskContext) : MaskNative => ({
	attachNative : () => {
		// 先同步页面内层底边再登记：页面内层底边与 tabBar 条带顶取同一时刻的避让距离
		ctx.platform.syncBottom()
		attachMask(ctx)
	},
	detachNative : () => detachMask(ctx)
})
