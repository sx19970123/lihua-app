export interface TreeItem {
	// key 必须全树唯一（显隐集合/v-for 复用以其为身份）
	key: string
	title: string
	children?: TreeItem[]
	// 业务负载字段随行携带（如部门 code），select 事件原样回传
	[prop: string]: unknown
}
