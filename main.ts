import { createSSRApp } from 'vue'
import * as Pinia from 'pinia'
import App from './App.uvue'
import { createMio } from './pages/laboratory/theme/create-mio'

export function createApp() {
	const app = createSSRApp(App)
	app.use(Pinia.createPinia())
	app.use(createMio())
	return {
		app,
		Pinia
	}
}
