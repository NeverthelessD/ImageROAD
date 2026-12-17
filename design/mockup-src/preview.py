#!/usr/bin/env python3
"""Render .dc.html artboards locally (approximation) to PNG for visual review."""
import re, sys, pathlib, asyncio
from playwright.async_api import async_playwright
sys.path.insert(0, '/home/claude/ir')
ROOT = pathlib.Path('/home/claude/ir')
LOCAL = {
 'bf747c0fab19e6cc28ed6e99f796e8e0': 'fonts/IBMPlexSansKR-Regular.woff2', 'd293ede2b760900809b37dea6db541b2': 'fonts/IBMPlexSansKR-Medium.woff2',
 'de425de32412ad73eeb526140a651266': 'fonts/IBMPlexSansKR-SemiBold.woff2', 'b5ada39355f3d77fe3770b5e8120457e': 'fonts/archivo-latin-700-normal.woff2',
 '4dcade9aee89b111b149057eafb621fa': 'fonts/gowun-dodum-korean-400-normal.woff2', '09ab765c1a017ad578a9bdf50b92f909': 'fonts/gowun-dodum-latin-400-normal.woff2',
 '3c964109ae76a9a0ca85b857b0ec10cb': 'fonts/hahmlet-korean-500-normal.woff2', 'fa6a5b028aad904b3548a044f90edb23': 'fonts/hahmlet-korean-700-normal.woff2',
 '6388034938d18303543a1de6423b3186': 'fonts/hahmlet-latin-500-normal.woff2', '38c49c628920902968417dbd6c784713': 'fonts/hahmlet-latin-700-normal.woff2',
 'c67e97e7e91271d6d4fd882ef64bf2a5': 'assets/coffee.jpg', 'd85098fa2c6b7b02eb30e19e908b2be9': 'assets/a_coffee_adj.jpg',
 'f3d1e74da415feff02302ceab5b4e28e': 'assets/b_cat_none.jpg', 'ffa4aa4e0ac627e0afbddc21640eb7bb': 'assets/b_cat_film.jpg',
 'c63e55f558c40fd9058ef11cf2360393': 'assets/b_th_none.jpg', 'fb5be53157e66d7ac472b367051bd47e': 'assets/b_th_warm.jpg',
 '6c4557348db9e3a5ea53d311687167e7': 'assets/b_th_cool.jpg', '87202088267e8df8ed36bf60fc907924': 'assets/b_th_mono.jpg',
 'd807fea46d6e0bd75977a4d4f61a10c3': 'assets/b_th_film.jpg', '30f926e96424a7969c3361e150ba7f29': 'assets/b_th_vivid.jpg',
 '37e425f58489fc3e6fc70f0c73060ae2': 'assets/cv_building.jpg', '7ef48850fa96a6237117c23200c5427d': 'assets/c_building_mosaic.jpg',
 'b2fb681df701bfbf568eaa8b0b5f865e': 'assets/cv_fruits.jpg', 'bc870166becf7a5b12f5238d0574e061': 'assets/cv_home.jpg',
 '3d4dab20c0b4d3180587794cbf671344': 'assets/rocket.jpg',
 'b9d986dbcc9384f277e97fac2d14f197': 'assets/d_building_mosaic2.jpg', '9f6cd99843ab412a785a1e00b642fef7': 'assets/d_coffee_auto.jpg',
}

def convert(src):
    t = src
    for k, v in LOCAL.items():
        t = t.replace(f'/_blob/{k}', f'file://{ROOT/v}')
    dark = re.search(r'"dark":\{[^}]*"default":(true|false)', t)
    mode = 'dark' if dark and dark.group(1) == 'true' else 'light'
    t = t.replace('{{mode}}', mode)
    t = re.sub(r'<script src="./support.js"></script>', '', t)
    t = re.sub(r'<script type="text/x-dc".*?</script>', '', t, flags=re.S)
    t = t.replace('<helmet>', '').replace('</helmet>', '').replace('<x-dc>', '').replace('</x-dc>', '')
    t = re.sub(r'<sc-if[^>]*>|</sc-if>', '', t)
    left = re.findall(r'\{\{[^}]*\}\}', t)
    if left: print('holes left:', set(left))
    return t

async def main(names, width):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': width, 'height': 800}, device_scale_factor=1)
        for n in names:
            f = ROOT / 'root/project' / n
            out = ROOT / 'shots' / (n.replace('.dc.html', '') + f'_{width}.png')
            out.parent.mkdir(exist_ok=True)
            tmp = ROOT / 'shots' / ('_' + n.replace('.dc.html', '.html'))
            tmp.write_text(convert(f.read_text()))
            await pg.goto(f'file://{tmp}')
            await pg.wait_for_timeout(500)
            await pg.screenshot(path=str(out), full_page=True)
            print(out)
        await b.close()

w = int(sys.argv[1]); asyncio.run(main(sys.argv[2:], w))
