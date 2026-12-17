#!/usr/bin/env python3
"""Build tpl/d_icons.html: three app-icon concepts for ImageROAD at several sizes."""

def frame(mode):
    return ('#F7F2EA', '#ECE3D6') if mode == 'light' else ('#34302C', '#262321')

def shadow(fid):
    return (f'<defs><filter id="{fid}" x="-20%" y="-20%" width="140%" height="150%">'
            f'<feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#3C2814" flood-opacity=".28"></feDropShadow>'
            f'</filter><clipPath id="{fid}c"><rect x="100" y="100" width="824" height="824" rx="186"></rect></clipPath></defs>')

def body(fill_a, fill_b, gid):
    return (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{fill_a}"></stop><stop offset="1" stop-color="{fill_b}"></stop></linearGradient></defs>'
            f'<rect x="100" y="100" width="824" height="824" rx="186" fill="url(#{gid})"></rect>')

def print_card(inner, fid, mode, rot=-6):
    border = '#FFFFFF' if mode == 'light' else '#EFE9E1'
    return (f'<g transform="rotate({rot} 512 520)" filter="url(#{fid})">'
            f'<rect x="232" y="292" width="560" height="456" rx="10" fill="{border}"></rect>'
            f'<svg x="264" y="324" width="496" height="344" viewBox="0 0 496 344">{inner}</svg>'
            f'</g>')

HILLS = ('<rect width="496" height="344" fill="#F4CDB0"></rect>'
         '<circle cx="356" cy="118" r="52" fill="#FBEFE4"></circle>'
         '<path d="M0 250 Q120 150 250 232 T496 206 V344 H0Z" fill="#C77BA6"></path>'
         '<path d="M0 300 Q160 220 300 286 T496 270 V344 H0Z" fill="#8E3F6E"></path>')

ROAD = ('<rect width="496" height="344" fill="#F6E3CF"></rect>'
        '<rect y="196" width="496" height="148" fill="#D9B48F"></rect>'
        '<circle cx="248" cy="150" r="40" fill="#FBF3EA"></circle>'
        '<path d="M236 196 H260 L380 344 H116Z" fill="#4A3B36"></path>'
        '<path d="M246 206 H250 L254 230 H242Z M240 246 H256 L262 284 H234Z M231 304 H265 L273 344 H223Z" fill="#F6E3CF"></path>')

def mosaic_inner():
    out = [HILLS]
    # pixelate the lower-right corner of the picture
    cols = ['#B86A97', '#8E3F6E', '#A3548A', '#7A3560', '#C98BAE', '#9A4B7E']
    k = 0
    for gy in range(5):
        for gx in range(5):
            if gx + gy < 3:
                continue
            x, y = 296 + gx * 40, 144 + gy * 40
            out.append(f'<rect x="{x}" y="{y}" width="40" height="40" fill="{cols[k % len(cols)]}"></rect>')
            k += 1
    return ''.join(out)

CONCEPTS = [
    ('print', '인화 한 장', '따뜻한 탁자 위 인화 사진 그대로. 앱 화면과 가장 닮았어요.', HILLS, 'cream'),
    ('road', '사진 속 길', '사진 안에 길(ROAD)이 있어요. 다른 ROAD 앱 가족이라는 표시예요.', ROAD, 'plum'),
    ('mosaic', '모자이크 모서리', '사진 한쪽이 모자이크 칸으로 바뀌어요. 고치는 앱이라는 느낌.', mosaic_inner(), 'cream'),
]

def icon(cid, inner, bg, mode, size, uid):
    if bg == 'plum':
        a, b = ('#9A4A7A', '#7A3560') if mode == 'light' else ('#5A2A47', '#3E1C31')
    else:
        a, b = frame(mode)
    f = f's{uid}'
    return (f'<svg role="img" aria-label="ImageROAD 아이콘" width="{size}" height="{size}" viewBox="0 0 1024 1024">'
            + shadow(f) + body(a, b, f'g{uid}') + f'<g clip-path="url(#{f}c)">' + print_card(inner, f, mode) + '</g></svg>')

rows = []
n = 0
for cid, name, desc, inner, bg in CONCEPTS:
    n += 1
    big = icon(cid, inner, bg, 'light', 184, f'{cid}L')
    dark = icon(cid, inner, bg, 'dark', 120, f'{cid}D')
    small = ''.join(
        f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; color: var(--text2)">'
        f'{icon(cid, inner, bg, "light", s, f"{cid}{s}")}{s}</span>' for s in (64, 32, 16))
    rows.append(f'''
<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 24px 16px; border-radius: 20px; background: var(--surface); box-shadow: 0 1px 2px rgb(60 40 20 / .06)">
<span style="font-size: 12px; color: var(--text2)">{n}</span>
{big}
<h2 style="margin: 0; font-size: 20px; font-weight: 400">{name}</h2>
<p style="margin: 0; font-size: 13px; color: var(--text2); text-align: center; max-width: 260px">{desc}</p>
<div style="display: flex; align-items: flex-end; gap: 20px; margin-top: 8px">{small}</div>
<div style="display: flex; align-items: center; gap: 16px; margin-top: 8px; padding: 12px 20px; border-radius: 16px; background: #1E1C1A">{dark}<span style="font-size: 12px; color: #A89F93">다크 모드</span></div>
</section>''')

tpl = '''<!-- out:DIcons.dc.html -->
<!-- title:B+C · 앱 아이콘 후보 -->
[[inc:d_top]]
<header style="height: 52px; flex-shrink: 0; display: flex; align-items: center; gap: 16px; padding: 0 20px">
<h1 style="margin: 0; font-size: 20px; font-weight: 400">ImageROAD 앱 아이콘 후보</h1>
<span style="font-size: 13px; color: var(--text2)">Dock · Finder · 설정 창에 보이는 그림이에요</span>
</header>
<div style="flex: 1; min-height: 0; display: flex; gap: 20px; padding: 4px 24px 24px">
''' + '\n'.join(rows) + '''
</div>
[[inc:b_tail]]
'''
open('/home/claude/ir/tpl/d_icons.html', 'w').write(tpl)
print('ok', len(tpl))
