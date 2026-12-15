"""用 python3 + fonttools 生成 Tooltip 私有箭头。只在修改轮廓时运行。"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen


def arrow(turns, curved):
    # 16px 行盒的中心对准气泡边缘。底边埋入 3px，圆尖外露 6px。
    def point(x, y):
        for _ in range(turns):
            x, y = -y, x
        return round(600 + x * 75), round(300 - y * 75)

    # 圆弧从壳内沿半径约 15px 的切线接出，直边从水平方向接出。
    # 每段依次给出控制点和终点，直线只给终点。两种肩线共用斜边和圆尖。
    if curved:
        start = (7.25, -3)
        segments = [
            ((6.92, -1.85), (6.1, -1.4)),
            ((4.06, -0.27), (2.85, 2)),
        ]
    else:
        start = (6, -3)
        segments = [
            (None, (6, 0)),
            ((3.94, 0), (2.85, 2)),
        ]
    segments.extend([(None, (1.05, 5.3)), ((0.67, 6), (0, 6))])

    pen = TTGlyphPen(None)
    pen.moveTo(point(*start))
    # 只维护半边轮廓，回程镜像每段的起点和控制点。
    mirror = []
    for control, end in segments:
        mirror.append((control, start))
        start = end
    for sign, path in [(1, segments), (-1, reversed(mirror))]:
        for control, (x, y) in path:
            end = point(sign * x, y)
            if control is None:
                pen.lineTo(end)
            else:
                pen.qCurveTo(point(sign * control[0], control[1]), end)
    pen.closePath()
    return pen.glyph()


# 字形按箭头指向命名，与气泡所在方位相反。
directions = ['down', 'left', 'up', 'right']
glyphs = {'.notdef': TTGlyphPen(None).glyph()}
for suffix in ['', '.curved']:
    for i, name in enumerate(directions):
        glyphs[name + suffix] = arrow(i, bool(suffix))
names = list(glyphs)[1:]
font = FontBuilder(1200, isTTF=True)
font.font['head'].created = font.font['head'].modified = 3859142400
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap({0xe900 + i: name for i, name in enumerate(names)})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics({name: (1200, getattr(glyph, 'xMin', 0)) for name, glyph in glyphs.items()})
font.setupHorizontalHeader(ascent=900, descent=-300)
font.setupNameTable(dict(familyName='MioTooltipArrow', styleName='Regular',
                         fullName='MioTooltipArrow', psName='MioTooltipArrow'))
font.setupOS2(sTypoAscender=900, sTypoDescender=-300, usWinAscent=900, usWinDescent=300)
font.setupPost()
font.save(Path(__file__).resolve().parents[1] / 'components/mio-tooltip/assets/arrow.ttf')
