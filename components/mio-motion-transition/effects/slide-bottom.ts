import type { TransitionStrategy } from './strategy'

export const slideBottom: TransitionStrategy = {
	duration: { enter: 360, leave: 300 },
	shown: { opacity: 1, scale: 1, y: 0 },
	measureHeight: true,
	append({ line, node, show, fresh, height, duration }) {
		if (fresh) line.set(node, { opacity: 1, y: height }, 0)
		line.to(node, { y: show ? 0 : height, duration, ease: [.19, 1, .22, 1] }, 0)
	}
}
