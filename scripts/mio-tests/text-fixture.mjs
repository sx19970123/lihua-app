export const file = part => 'components/mio-text/parts/' + part + '.uvue'
export const common = { text: '甲乙丙丁', active: true, fontClass: 'mio-t-sm', decorationClass: 'mio-text-underline',
    alignClass: 'mio-text-center', windowStyle: {} }

export function element(width, height = 17) {
    const values = {}
    return {
        offsetWidth: width, offsetHeight: height, isConnected: true, values,
        style: {
            setProperty(k, v) { values[k] = v },
            getPropertyValue(k) { return values[k] ?? '' },
            removeProperty(k) { delete values[k] }
        },
        async getBoundingClientRectAsync() { return { left: 0, top: 0, width: this.offsetWidth, height: this.offsetHeight } }
    }
}
