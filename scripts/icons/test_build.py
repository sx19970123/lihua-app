"""Run against a disposable copy, leaving repository assets untouched."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp:
    def run(*args, ok=True):
        r = subprocess.run([sys.executable, 'scripts/icons/build.py', *args], cwd=tmp,
                           capture_output=True, text=True)
        assert (r.returncode == 0) == ok, r.stderr or r.stdout
        return r.stderr

    for directory in ['scripts/icons', 'docs/icon-design', 'components/mio-icon']:
        shutil.copytree(root / directory, Path(tmp) / directory)
    art = Path(tmp) / 'docs/icon-design'
    icon = Path(tmp) / 'components/mio-icon'
    font = icon / 'assets/lihua-ui-icons.ttf'
    run('--check')
    data = json.loads((art / 'measurements.json').read_text())
    for key in ['grid', 'person', 'circle']:
        assert abs(data[key]['x']) < .001 and abs(data[key]['y']) < .01
    assert data['chevron-left']['x'] == -data['chevron-right']['x']
    before = TTFont(font)
    new = art / 'example-ring.svg'
    new.write_text((art / 'circle.svg').read_text())
    assert 'example-ring' in run('--check', ok=False)
    run()
    run('--check')
    after = TTFont(font)
    assert "[mioGlyphs['example-ring']]" in (icon / 'optical-offsets.ts').read_text()
    assert after.getBestCmap()[max(before.getBestCmap()) + 1] == 'example-ring'
    for n in before.getGlyphOrder():
        assert before['glyf'][n].compile(before['glyf']) == after['glyf'][n].compile(after['glyf'])
    ring = after['glyf']['example-ring']
    assert ring.numberOfContours == 2 and ring.xMin == 150
    new.write_text(new.read_text().replace('r="8"', 'r="7"'))
    run()
    assert TTFont(font)['glyf']['example-ring'].xMin == 200
    saved = font.read_bytes()
    run()
    assert font.read_bytes() == saved
    (icon / 'optical-offsets.ts').write_text('')
    assert 'optical-offsets.ts' in run('--check', ok=False)
    run()
    new.unlink()
    assert '缺失' in run('--check', ok=False)
    print('通过：重心、增量新增、旧字形、镂空、修改、重复生成、过期产物、删除保护')
