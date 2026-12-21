import { createSSRApp } from 'vue'
import * as Pinia from 'pinia'
import App from './App.uvue'
import { createMio as createLabTheme } from './pages/laboratory/theme/create-mio'

export function createApp() {
	const app = createSSRApp(App)
	app.use(Pinia.createPinia())
	app.use(createLabTheme())
	return {
		app,
		Pinia
	}
}
