import { shallowRef, watch, onBeforeUnmount } from 'vue'

interface AvatarImageRequest {
	id: number
	src: string
	status: 'pending' | 'loaded' | 'failed'
	onLoad(event: unknown): void
	onError(event: unknown): void
}

/** 只为非空图片分配请求。回调绑定请求对象，同地址重试也能隔离旧事件。 */
export function useAvatarImage(source: () => string, loaded: (event: unknown) => void, failed: (event: unknown) => void) {
	const image = shallowRef<AvatarImageRequest | null>(null)
	let id = 0
	watch(source, src => {
		if (!src) {
			image.value = null
			return
		}
		const request: AvatarImageRequest = {
			id: ++id,
			src,
			status: 'pending',
			onLoad(event) {
				if (image.value !== request) return
				image.value = { ...request, status: 'loaded' }
				loaded(event)
			},
			onError(event) {
				if (image.value !== request) return
				image.value = { ...request, status: 'failed' }
				failed(event)
			}
		}
		image.value = request
	}, { immediate: true, flush: 'sync' })
	onBeforeUnmount(() => { image.value = null })
	return image
}
