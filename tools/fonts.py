"""アプリで使う文字だけを抜き出して fonts/*.woff2 を作り直す。
使い方: python3 tools/fonts.py <ZenAntiqueSoft-Regular.ttf> <ZenKakuGothicNew-Medium.ttf> <ZenKakuGothicNew-Bold.ttf>
文章を書き換えて新しい漢字が増えたら実行する（入っていない字は端末の書体で表示される）。"""
import pathlib, sys
from concurrent.futures import ProcessPoolExecutor
from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
def make(job):
    src, name, text = job
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'palt', 'vert', 'tnum']; o.notdef_outline = True
    f = subset.load_font(src, o); s = subset.Subsetter(o); s.populate(text=text); s.subset(f)
    out = root / 'fonts' / name; subset.save_font(f, out, o); return f'{name} {out.stat().st_size // 1024}KB'

if __name__ == '__main__':
    used = ''.join(p.read_text('utf8') for p in [root / 'index.html', *sorted((root / 'js').glob('*.js'))])
    chars = set(used) | {chr(c) for r in [(0x20, 0x7f), (0x3041, 0x3097), (0x30a1, 0x30fd)] for c in range(*r)} | set('年月日曜〇一二三四五六七八九十百千、。「」・ー〜（）…')
    text = ''.join(sorted(c for c in chars if c.isprintable()))
    with ProcessPoolExecutor(3) as ex:
        for line in ex.map(make, [(sys.argv[1], 'antique.woff2', text), (sys.argv[2], 'kaku-500.woff2', text), (sys.argv[3], 'kaku-700.woff2', text)]): print(line)
