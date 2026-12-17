import { MIO_FADE_ENTER_MS, MIO_FADE_LEAVE_MS } from '@/utils/mio/tokens'
import type { TransitionStrategy } from './strategy'

export const fade: TransitionStrategy = {
	duration: { enter: MIO_FADE_ENTER_MS, leave: MIO_FADE_LEAVE_MS },
	shown: { opacity: 1 },
	append({ line, node, show, fresh, duration }) {
		if (fresh) line.set(node, { opacity: 0 }, 0)
		line.to(node, { opacity: show ? 1 : 0, duration, ease: show ? 'ease-out' : 'ease-in' }, 0)
	}
}
