/** T 为当前层可配置的字段，不含组件索引或平台覆盖。 */
export interface MioPlatform<T> {
	app?: T
	'app-ios'?: T
	'app-android'?: T
	'app-harmony'?: T
	web?: T
	mp?: T
	'mp-weixin'?: T
}

export type WithPlatform<T> = T & { platform?: MioPlatform<T> }
