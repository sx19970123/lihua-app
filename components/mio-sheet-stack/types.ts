export interface MioSheetStackProps {
	/** 相邻两层顶边的间距（px），默认 10，传 0 时顶边可重合。 */
	edgeOffset?: number
}

export type SheetStackConfig = Pick<MioSheetStackProps, 'edgeOffset'>
