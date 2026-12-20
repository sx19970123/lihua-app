import { ref, type App, type Ref } from 'vue'

// 仅用于跨页实验，与单页 --lab-accent、正式 Mio 色板互不影响。
export const SYNC_KEY = 'lab-theme-sync'
export const SYNC_VAR = '--lab-sync-accent'
export interface LabTheme {
	color: Ref<string>
	status: Ref<string>
	change: (color: string) => void
}

export function createMio() {
	return {
		install(app: App) {
			const color = ref('')
			const status = ref('尚未切换')
			// #ifdef WEB
			function sync() {
				document.documentElement.style.setProperty(SYNC_VAR, color.value)
				status.value = '已写入文档根节点'
			}
			// #endif
			// #ifdef APP || MP-WEIXIN
			// 不要求页面提供 id、ref、page-meta 或指定的根节点类名。
			function sync() {
				const pages = getCurrentPages()
				let written = 0
				let current = '未取得页面'
				for (const page of pages) {
					try {
						const root = page.vm?.$el as UniElement | null | undefined
						if (!root?.style || typeof root.style.setProperty !== 'function') {
							current = '无可写根节点'
							continue
						}
						root.style.setProperty(SYNC_VAR, color.value)
						written++
						current = '已调用根节点写入'
					} catch (e) {
						current = '写入失败 · ' + String(e)
					}
				}
				const route = pages[pages.length - 1]?.route ?? ''
				const name = route.split('/').pop() ?? ''
				status.value = name + ' · ' + current + '，栈内 ' + written + '/' + pages.length
			}

			// 路由回调可能先于页面挂载。只在实验激活后监听，延后复查一次。
			let timer: ReturnType<typeof setTimeout> | undefined
			function onRoute() {
				sync()
				clearTimeout(timer)
				timer = setTimeout(sync, 300)
			}
			let listening = false
			function stop() {
				clearTimeout(timer)
				if (listening && typeof uni.offAppRoute === 'function') {
					uni.offAppRoute(onRoute)
					listening = false
				}
			}
			// #ifdef APP
			app.onUnmount(stop)
			// #endif
			// #endif

			function change(next: string) {
				color.value = next
				// #ifdef APP || MP-WEIXIN
				if (!next) stop()
				else if (!listening && typeof uni.onAppRoute === 'function') {
					uni.onAppRoute(onRoute)
					listening = true
				}
				// #endif
				sync()
				// #ifdef APP || MP-WEIXIN
				if (next && !listening) status.value += ' · 无路由监听'
				// #endif
			}
			app.provide<LabTheme>(SYNC_KEY, { color, status, change })
		}
	}
}
