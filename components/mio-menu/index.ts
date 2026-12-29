import type { MioMenuOptions } from './types'

/** 触发器和分支忽略空组，加载行和禁用项仍然需要展示。 */
export function hasMenuEntries(options?: MioMenuOptions) {
	return options?.some(item => !('options' in item) || item.options.length > 0) === true
}
