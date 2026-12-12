// 返回从胶囊外沿到内容盒的距离，包含描边。
export function pillIconInset(height: number, iconWidth: number): number {
	return Math.max(0, (height - iconWidth) / 2)
}

function textEdgeBlank(text: string, fontSize: number, trailing: boolean): number {
	const label = text.trim()
	if (label.length === 0) return 0

	// 估算字形在行内占位中自带的留白。
	const code = label.charCodeAt(trailing ? label.length - 1 : 0)
	const advance = code < 128 ? 0.55 : 1
	const visible = code < 128 ? 0.48 : 0.88
	return fontSize * (advance - visible) / 2
}

export function pillTextInset(height: number, text: string, fontSize: number, trailing: boolean): number {
	const label = text.trim()
	if (label.length === 0) return height / 2

	const code = label.charCodeAt(trailing ? label.length - 1 : 0)
	return pillIconInset(height, fontSize * (code < 128 ? 0.48 : 0.88))
}

export function pillBalancedTextInset(iconInset: number, iconBlank: number, text: string, fontSize: number): number {
	return Math.max(1, iconInset + iconBlank - textEdgeBlank(text, fontSize, true))
}
