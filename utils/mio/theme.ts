import { reactive } from 'vue'

// 整个应用共享一次监听，组件库在没有 Pinia 的工程里也能独立使用。
const state = reactive({ isDark: false })
let listening = false

function readTheme() {
	// #ifdef APP
	const theme = uni.getAppBaseInfo().appTheme
	state.isDark = (theme == null || theme === 'auto' ? uni.getSystemInfoSync().osTheme : theme) === 'dark'
	// #endif
	// #ifdef WEB
	state.isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
	// #endif
	// #ifdef MP-WEIXIN
	const info = uni.getAppBaseInfo() as { hostTheme?: string }
	state.isDark = info.hostTheme === 'dark'
	// #endif
}

/** 在 setup 内调用。保留对象引用，主题变化时读取 theme.isDark。 */
export function useMioTheme(): Readonly<typeof state> {
	if (!listening) {
		readTheme()
		// #ifdef APP
		uni.onAppThemeChange(readTheme)
		uni.onOsThemeChange(readTheme)
		// #endif
		// #ifdef WEB
		window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme)
		// #endif
		// #ifdef MP-WEIXIN
		uni.onHostThemeChange(readTheme)
		// #endif
		listening = true
	}
	return state
}
