#!/usr/bin/env python3
"""Expand ImageROAD mockup templates into project/*.dc.html files."""
import re, sys, pathlib

ICONS = pathlib.Path('/home/claude/npmtmp/node_modules/lucide-static/icons')
SRC = pathlib.Path('/home/claude/ir/tpl')
OUT = pathlib.Path('/home/claude/ir/root/project')
OUT.mkdir(parents=True, exist_ok=True)

U = {
 'plex400': 'bf747c0fab19e6cc28ed6e99f796e8e0', 'plex500': 'd293ede2b760900809b37dea6db541b2',
 'plex600': 'de425de32412ad73eeb526140a651266', 'archivo': 'b5ada39355f3d77fe3770b5e8120457e',
 'gowunko': '4dcade9aee89b111b149057eafb621fa', 'gowunla': '09ab765c1a017ad578a9bdf50b92f909',
 'hahmko5': '3c964109ae76a9a0ca85b857b0ec10cb', 'hahmko7': 'fa6a5b028aad904b3548a044f90edb23',
 'hahmla5': '6388034938d18303543a1de6423b3186', 'hahmla7': '38c49c628920902968417dbd6c784713',
 'coffee': 'c67e97e7e91271d6d4fd882ef64bf2a5', 'coffeeadj': 'd85098fa2c6b7b02eb30e19e908b2be9',
 'cat': 'f3d1e74da415feff02302ceab5b4e28e', 'catfilm': 'ffa4aa4e0ac627e0afbddc21640eb7bb',
 'th_none': 'c63e55f558c40fd9058ef11cf2360393', 'th_warm': 'fb5be53157e66d7ac472b367051bd47e',
 'th_cool': '6c4557348db9e3a5ea53d311687167e7', 'th_mono': '87202088267e8df8ed36bf60fc907924',
 'th_film': 'd807fea46d6e0bd75977a4d4f61a10c3', 'th_vivid': '30f926e96424a7969c3361e150ba7f29',
 'building': '37e425f58489fc3e6fc70f0c73060ae2', 'mosaic': '7ef48850fa96a6237117c23200c5427d',
 'fruits': 'b2fb681df701bfbf568eaa8b0b5f865e', 'home': 'bc870166becf7a5b12f5238d0574e061',
 'rocket': '3d4dab20c0b4d3180587794cbf671344',
 'mosaic2': 'b9d986dbcc9384f277e97fac2d14f197', 'coffeeauto': '9f6cd99843ab412a785a1e00b642fef7',
}

def ff(name, key, w):
    return f"@font-face{{font-family:'{name}';src:url(/_blob/{U[key]}) format('woff2');font-weight:{w};font-display:block}}"

PLEX = [ff('Plex KR', 'plex400', 400), ff('Plex KR', 'plex500', 500), ff('Plex KR', 'plex600', 600)]
FONTS = {
 'A': PLEX + [ff('Archivo', 'archivo', 700)],
 'B': PLEX + [ff('Gowun Dodum', 'gowunla', 400), ff('Gowun Dodum', 'gowunko', 400)],
 'D': [ff('Gowun Dodum', 'gowunla', 400), ff('Gowun Dodum', 'gowunko', 400)],
 'C': PLEX + [ff('Hahmlet', 'hahmla5', 500), ff('Hahmlet', 'hahmla7', 700),
              ff('Hahmlet', 'hahmko5', 500), ff('Hahmlet', 'hahmko7', 700)],
}

def icon(m):
    name, size = m.group(1), m.group(2) or '18'
    svg = (ICONS / f'{name}.svg').read_text()
    body = re.search(r'<svg[^>]*>\s*(.*)</svg>', svg, re.S).group(1)
    body = re.sub(r'\s*/>', '></X>', body)
    body = re.sub(r'<(\w+)([^>]*)></X>', r'<\1\2></\1>', body)
    body = re.sub(r'\s+', ' ', body).strip()
    return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">{body}</svg>')

RAIL_A = [('crop','자르기·회전'),('scaling','크기'),('sun-medium','밝기·색'),('aperture','필터'),('grid-3x3','모자이크')]
def rail_a(m):
    sel = m.group(1)
    btn = 'width: 64px; padding: 8px 0; border-radius: 10px; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11px;'
    out = ['<nav aria-label="도구" style="width: 76px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 12px 0; border-right: 1px solid var(--line)">']
    for item in RAIL_A + [None, ('images','여러 장')]:
        if item is None:
            out.append('<div style="flex: 1"></div>'); continue
        ic, label = item
        if ic == sel:
            out.append(f'<button aria-pressed="true" style="{btn} background: var(--accent-soft); color: var(--accent-ink); font-weight: 600">[[i:{ic}:20]]{label}</button>')
        else:
            out.append(f'<button style="{btn} color: var(--text2)">[[i:{ic}:20]]{label}</button>')
    out.append('</nav>')
    return '\n'.join(out)

TOOLS_D = [('crop','자르기·돌리기'),('scaling','크기'),('sun-medium','밝기·색'),('aperture','필터'),('grid-3x3','모자이크')]
def tool_d(m):
    sel = m.group(1)
    b = 'height: 40px; padding: 0 16px; border-radius: 999px; display: flex; align-items: center; gap: 8px;'
    out = ['<nav class="glass" aria-label="도구" style="position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); height: 56px; padding: 0 8px; border-radius: 999px; display: flex; align-items: center; gap: 2px; white-space: nowrap">']
    for ic, label in TOOLS_D:
        if ic == sel:
            out.append(f'<button aria-pressed="true" style="{b} background: var(--accent); color: var(--on-accent); font-weight: 600">[[i:{ic}:18]]{label}</button>')
        else:
            out.append(f'<button style="{b}">[[i:{ic}:18]]{label}</button>')
    out.append('</nav>')
    return '\n'.join(out)

def expand(text):
    text = re.sub(r'\[\[inc:(\w+)\]\]', lambda m: (SRC / f'_{m.group(1)}.html').read_text(), text)
    text = re.sub(r'\[\[toolD:([a-z0-9-]+)\]\]', tool_d, text)
    text = re.sub(r'\[\[railA:([a-z0-9-]+)\]\]', rail_a, text)
    text = re.sub(r'\[\[i:([a-z0-9-]+)(?::(\d+))?\]\]', icon, text)
    text = re.sub(r'\[\[u:(\w+)\]\]', lambda m: f'/_blob/{U[m.group(1)]}', text)
    text = re.sub(r'\[\[fonts:(\w)\]\]', lambda m: '\n'.join(FONTS[m.group(1)]), text)
    left = re.findall(r'\[\[[^\]]*\]\]', text)
    if left:
        sys.exit(f'unexpanded: {left}')
    return text

# each template -> (output name, dark default)
for tpl in sys.argv[1:]:
    src = (SRC / tpl).read_text()
    m = re.match(r'<!--\s*out:(.*?)\s*-->\n', src)
    outs = [o.strip() for o in m.group(1).split(',')]
    src = src[m.end():]
    tm = re.match(r'<!--\s*title:(.*?)\s*-->\n', src)
    if tm:
        src = src[tm.end():]
        src = src.replace('[[inc:', '[[inc:', 1)
    for o in outs:
        name, _, mode = o.partition(':')
        dark = mode == 'dark'
        t = expand(src) if False else src
        t = re.sub(r'\[\[inc:(\w+)\]\]', lambda mm: (SRC / f'_{mm.group(1)}.html').read_text(), t)
        if tm: t = t.replace('@@TITLE@@', tm.group(1))
        for k, v in re.findall(r'<!--\s*set:(\w+)=(.*?)\s*-->\n', t):
            t = t.replace(f'@@{k}@@', v)
        t = re.sub(r'<!--\s*set:\w+=.*?-->\n', '', t)
        t = t.replace('@@DARK@@', 'true' if dark else 'false')
        t = t.replace('@@TITLESFX@@', ' (다크)' if dark else '')
        (OUT / name).write_text(expand(t))
        print('wrote', name, len(t))
