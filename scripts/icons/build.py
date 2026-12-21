"""Incrementally export Mio SVGs and measure every shipped glyph."""
import argparse
import hashlib
import io
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import pathops
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.momentsPen import MomentsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib import SVGPath
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ART = ROOT / 'docs/icon-design'
ICON = ROOT / 'components/mio-icon'
TTF = ICON / 'assets/lihua-ui-icons.ttf'
MAP = TTF.with_suffix('.unicode.json')
SCAN = ART / 'measurements.json'


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def render(svg):
    root = ET.parse(svg).getroot()
    expected = {'viewBox': '0 0 24 24', 'stroke': 'currentColor',
                'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                'stroke-width': '1.7' if svg.stem == 'refresh' else '2',
                'fill': 'currentColor' if svg.stem.endswith('-filled') else 'none'}
    require(root.attrib == expected, f'{svg}: 请核对画布、描边、填充和圆角')
    allowed = {'path': {'d'}, 'circle': {'cx', 'cy', 'r'},
               'rect': {'x', 'y', 'width', 'height', 'rx'}}
    combined = pathops.Path()
    for el in root:
        shape = el.tag.split('}')[-1]
        rotate = el.attrib.pop('transform', None)
        require(shape in allowed and not len(el) and set(el.attrib) <= allowed[shape]
                and rotate in (None, 'rotate(180 12 12)'), f'{svg}: 不支持的元素或属性 {el.attrib}')
        path = pathops.Path()
        src = SVGPath()
        src.root = el
        pen = path.getPen()
        src.draw(TransformPen(pen, (-1, 0, 0, -1, 24, 24)) if rotate else pen)
        if expected['fill'] != 'none':
            path.simplify()
            combined.addPath(path)
        path.stroke(float(expected['stroke-width']), pathops.LineCap.ROUND_CAP,
                    pathops.LineJoin.ROUND_JOIN, 4)
        path.convertConicsToQuads(0.005)
        path.simplify()
        combined.addPath(path)
    combined.simplify()
    out = TTGlyphPen(None)
    combined.draw(TransformPen(Cu2QuPen(out, 0.5), (50, 0, 0, -50, 0, 960)))
    return out.glyph()


def verify(font, codes):
    h = font['hhea']
    require((font['head'].unitsPerEm, h.ascent, h.descent, h.lineGap) == (1200, 960, -240, 0),
            '字体行盒度量发生变化')
    expected = {int(code[2:], 16): name for name, code in codes.items()}
    require(len(expected) == len(codes) and all(0xE900 <= cp <= 0xF8FF for cp in expected)
            and all(t.cmap == expected for t in font['cmap'].tables if t.isUnicode()),
            '字体 cmap 与 Unicode 映射不一致')


def measure(font, codes, sources):
    glyphs = font.getGlyphSet()
    report = {}
    for name, code in codes.items():
        g = font['glyf'][name]
        p = MomentsPen(glyphs)
        # Disconnected contours may have opposite winding (grid, person).
        ink = pathops.Path()
        glyphs[name].draw(ink.getPen())
        ink.simplify()
        ink.draw(p)
        require(p.area and glyphs[name].width == 1200 and 0 <= g.xMin < g.xMax <= 1200
                and -240 <= g.yMin < g.yMax <= 960, f'{name}: 空轮廓、越界或字宽异常')
        # Font y points up. CSS y points down. Row center = 960 - 1200/2.
        x = (600 - p.momentX / p.area) / 1200
        y = (p.momentY / p.area - 360) / 1200
        report[name] = dict(code=code, svg=sources[name], left=g.xMin,
                            x=round(x, 5), y=round(y, 5))
    return report


def generate(report):
    offsets = ['// npm run icons 按全部内置字形的面积重心生成，单位为 em，向右、向下为正。',
               "import { mioGlyphs } from './glyphs'", '',
               'export const mioOpticalOffsets: Record<string, { x: number, y: number }> = {']
    for name, item in report.items():
        offsets.append(f"\t[mioGlyphs['{name}']]: {{ x: {item['x'] or 0}, y: {item['y'] or 0} }},")
    glyphs = ['// 编码来自 assets/lihua-ui-icons.unicode.json，与内置 TTF 配套。',
              'export const mioGlyphs = {']
    glyphs.append(',\n'.join(f"\t'{n}': '\\u{v['code'][2:].lower()}'" for n, v in report.items()))
    glyphs += ['}', '', '// 内置 TTF 的字形左侧留白，单位为字体设计单位（每 em 1200）。',
               'export const mioLeftBearings: Record<string, number> = {']
    glyphs.extend(f"\t[mioGlyphs['{n}']]: {v['left']}," for n, v in report.items())
    rows = [[n, v['code'][2:], v['x'], v['y']]
            for n, v in report.items()]
    rows.sort(key=lambda r: max(abs(r[2]), abs(r[3])), reverse=True)
    table = '[\n' + ',\n'.join(json.dumps(r) for r in rows) + '\n]'
    preview = (HERE / 'preview.html').read_text().replace('__ROWS__', table)
    return {ART / 'optical-preview.html': preview,
            ICON / 'glyphs.ts': '\n'.join(glyphs + ['}', '']),
            ICON / 'optical-offsets.ts': '\n'.join(offsets + ['}', '']),
            SCAN: json.dumps(report, indent=2) + '\n'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    codes = json.loads(MAP.read_text())
    old = json.loads(SCAN.read_text())
    sources = {s.stem: hashlib.sha256(s.read_bytes()).hexdigest() for s in ART.glob('*.svg')}
    require(all(re.fullmatch('[a-z][a-z0-9]*(-[a-z0-9]+)*', n) for n in sources), '非法图标名')
    require(codes.keys() <= sources.keys() and all(codes.get(n) == v['code'] for n, v in old.items()),
            '已有母稿缺失或已发布码位被改动')
    font = TTFont(TTF, recalcTimestamp=False)
    verify(font, codes)
    changed = sorted(n for n in sources if sources[n] != old.get(n, {}).get('svg'))
    require(not args.check or not changed, f'请运行 npm run icons 更新 {changed}')
    outputs = {}
    for name in changed:
        glyph = render(ART / (name + '.svg'))
        if name not in codes:
            cp = max(font.getBestCmap()) + 1
            require(cp <= 0xF8FF, '私用区已满')
            codes[name] = f'U+{cp:04X}'
            for table in font['cmap'].tables:
                if table.isUnicode():
                    table.cmap[cp] = name
        font['glyf'][name] = glyph
        glyph.recalcBounds(font['glyf'])
        font['hmtx'][name] = (1200, glyph.xMin)
    if changed:
        data = io.BytesIO()
        font.save(data)
        outputs[TTF] = data.getvalue()
        font = TTFont(data)
        verify(font, codes)
    report = measure(font, codes, sources)
    outputs.update({p: s.encode() for p, s in generate(report).items()})
    outputs[MAP] = (json.dumps(codes, indent=2) + '\n').encode()
    for path, data in outputs.items():
        if not path.exists() or path.read_bytes() != data:
            require(not args.check, f'{path.name} 过期，请运行 npm run icons')
            path.write_bytes(data)
    print(f'扫描 {len(report)} 个字形，更新 {changed}。自动修正（X、Y）')
    for n, v in report.items():
        if v['x'] or v['y']:
            print(f"{n:20} {v['x']:+.2%} {v['y']:+.2%}")


if __name__ == '__main__':
    main()
