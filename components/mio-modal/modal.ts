import type { ModalResult, ModalShowOptions } from './types'

export type ModalRequest = {
	options: ModalShowOptions
	resolve: (result: ModalResult) => void
}

type ModalHost = {
	enqueue: (request: ModalRequest) => void
	cancel: () => void
}

const hosts = new Map<UniPage, ModalHost>()

export function registerModalHost(page: UniPage, host: ModalHost): () => void {
	if (hosts.has(page)) throw new Error('每个页面只能挂载一个 ModalHost')
	hosts.set(page, host)
	return () => {
		if (hosts.get(page) === host) hosts.delete(page)
	}
}

/** 与宿主登记时的 $page 保持一致，兼容直接返回页面实例的平台。 */
function activeHost(): ModalHost | undefined {
	const pages = getCurrentPages()
	const top = pages[pages.length - 1] as (UniPage & { $page?: UniPage }) | undefined
	const page = top?.$page ?? top
	return page == null ? undefined : hosts.get(page)
}

export const Modal = {
	show(options: ModalShowOptions = {}): Promise<ModalResult> {
		const host = activeHost()
		if (host == null) return Promise.reject(new Error('当前页面尚未挂载 ModalHost'))
		return new Promise<ModalResult>(resolve => host.enqueue({ options: { ...options }, resolve }))
	},
	hide(): void {
		activeHost()?.cancel()
	}
}
