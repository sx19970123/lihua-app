import type { TransitionStrategy } from './strategy'

export const modal: TransitionStrategy = {
	duration: { enter: 320, leave: 280 },
	shown: { opacity: 1, scale: 1, y: 0 },
	append({ line, node, show, fresh, duration, speed }) {
		if (fresh) line.set(node, { opacity: 0, scale: 1.18 }, 0)
		line.to(node, { opacity: show ? 1 : 0, duration, ease: show ? [.33, 1, .67, 1] : [.33, .67, .67, 1] }, 0)
			.to(node, { scale: show ? 1 : 1.01, duration: show ? duration : 120 / speed,
				ease: show ? [.33, .9, .6, 1] : 'ease-out' }, 0)
	}
}
