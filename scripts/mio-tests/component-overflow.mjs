import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { attr, layout, needsOverflow } from './overflow-rules.mjs'

const root = new URL('../../', import.meta.url)
const files = ['components', 'shared/mio'].flatMap(dir =>
    readdirSync(new URL(dir, root), { recursive: true })
        .filter(path => path.endsWith('.uvue') && (dir !== 'components' || path.startsWith('mio-')))
        .map(path => dir + '/' + path))

// 检查插槽到最近绘制边界之间的每层布局。未列出的插槽有各自的裁剪契约，例如轮播页和日期格。
const slots = {
    'avatar-group': 'default item overflow', badge: 'default badge', button: 'icon default', calendar: 'action panel-actions footer',
    card: 'title extra action default footer', checkbox: 'icon default', 'checkbox-group': 'custom default',
    'count-down': 'default', 'count-to': 'prefix suffix', 'datetime-picker': 'action',
    divider: 'default', empty: 'image text description default', 'floating-panel': 'left title right',
    input: 'prepend append', list: 'item empty', 'list-item': 'icon title description value extra action arrow',
    'load-more': 'idle loading complete error', modal: 'title default footer', radio: 'icon default',
    'radio-group': 'custom default', reaction: 'default', 'refresh-scroll': 'default load-more',
    segmented: 'icon', sheet: 'left title right', 'sheet-stack': 'default', slider: 'mark thumb',
    space: 'default', steps: 'icon title extra description content', 'swiper-layer': 'default', tabs: 'left item indicator right', tag: 'icon default'
}
// 整屏、滚动视口和按配置裁剪的外壳。TagGroup 只在交互玻璃开启时给根节点增加溢出类。
const boundaries = new Set(['mio-button', 'mio-modal-layer', 'mio-sheet-header', 'mio-list-content', 'mio-tag-group', 'mio-cropper'])
const clips = new Set(['mio-button', 'mio-segmented-label', 'mio-segmented-ripple', 'mio-count-to-window',
    'mio-avatar-group-clip', 'mio-tabs-window', 'mio-calendar-body', 'mio-sheet-main', 'mio-cropper-window'])

for (const target of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'WEB', 'MP-WEIXIN']) {
    test(target + ' 嵌套控件可借用插槽周围留白，保留窗口、反馈和文字裁剪', () => {
        const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
        const failures = new Set()
        const missing = new Set(Object.keys(slots))
        for (const path of files) {
            const { template, overflow } = layout(path, targets)
            const name = path.match(/^components\/mio-([\w-]+)\/mio-\1\.uvue$/)?.[1]
            const selected = slots[name]?.split(' ') ?? []
            const seen = new Set()
            function visit(node, parents) {
                if (!node.tag && !node.children) return
                const classes = attr(node, 'class').split(/\s+/)
                if (classes.some(c => clips.has(c))) assert.equal(overflow(node), 'hidden', classes.join(' '))
                if (classes.includes('mio-cropper-tool-icon')) assert.equal(overflow(node), 'visible')
                const slot = node.tag === 'slot' ? attr(node, 'name') || 'default' : null
                if (selected.includes(slot) || needsOverflow(node)) {
                    if (slot) seen.add(slot)
                    for (const view of parents) {
                        if (overflow(view) !== 'visible') {
                            const child = slot ? '#' + slot : node.tag
                            failures.add(path + ':' + view.loc.start.line + ' ' + child + ' ← ' + (attr(view, 'class') || view.tag))
                        }
                    }
                }
                if (classes.some(c => boundaries.has(c)) || node.tag === 'scroll-view' || node.tag === 'list-view') parents = []
                else if (node.tag === 'view' || node.tag === 'list-item') parents = [...parents, node]
                for (const child of node.children ?? []) visit(child, parents)
            }
            visit(template, [])
            assert.deepEqual(seen, new Set(selected), name)
            missing.delete(name)
        }
        assert.equal(missing.size, 0, [...missing].join(', '))
        assert.deepEqual([...failures], [])
    })
}
