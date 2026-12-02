import { attachMask, detachMask } from './mask-manager'
import type { MaskContext } from './mask-context'

export type MaskNative = {
	attachNative : () => void
	detachNative : () => void
}

export const createMaskNative = (ctx : MaskContext) : MaskNative => ({
	attachNative : () => {
		ctx.platform.syncBottom()
		attachMask(ctx)
	},
	detachNative : () => detachMask(ctx)
})
