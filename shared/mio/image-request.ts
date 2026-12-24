import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

interface ImageRequest {
	id: number
	src: string
	status: 'pending' | 'loaded' | 'failed'
	onLoad(event: unknown): void
	onError(event: unknown): void
}

/** 只为非空图片分配请求。回调绑定请求对象，同地址重试也能隔离旧事件。 */
export function useImageRequest(source: () => string, loaded?: (event: unknown) => void, failed?: (event: unknown) => void) {
	const image = shallowRef<ImageRequest | null>(null)
	let id = 0
	watch(source, src => {
		if (!src) {
			image.value = null
			return
		}
		const request: ImageRequest = {
			id: ++id,
			src,
			status: 'pending',
			onLoad(event) {
				if (image.value !== request) return
				image.value = { ...request, status: 'loaded' }
				loaded?.(event)
			},
			onError(event) {
				if (image.value !== request) return
				image.value = { ...request, status: 'failed' }
				failed?.(event)
			}
		}
		image.value = request
	}, { immediate: true, flush: 'sync' })
	onBeforeUnmount(() => { image.value = null })

	// 单项列表让微信按请求 id 绑定节点与事件，避免旧图片的事件读到新回调。
	const imageNodes = computed(() => {
		const request = image.value
		return request && request.status !== 'failed' ? [request] : []
	})
	return { image, imageNodes }
}
