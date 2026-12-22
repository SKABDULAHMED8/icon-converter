"""End-to-end checks for Edit > Remove background. Needs: python3, pillow, playwright (+ pillow-heif for the HEIC case).
Run from the repo root: python3 tests/e2e/run.py   (serves the repo on a free local port)"""
import asyncio, functools, http.server, io, pathlib, socket, sys, tempfile, threading
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
TMP = pathlib.Path(tempfile.mkdtemp(prefix='icbg-'))
RESULTS = []


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail and not ok else ''))


def serve():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def logo(size=200, bg=(255, 255, 255)):
    """Asymmetric: red disc left of centre with a white hole, on a flat background."""
    im = Image.new('RGB', (size, size), bg); d = ImageDraw.Draw(im)
    cx, cy, r = int(size * .35), int(size * .5), int(size * .28)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(220, 40, 40))
    d.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=bg)  # enclosed hole
    return im


def make_samples():
    out = {}
    im = logo()
    for ext, kw in [('png', {}), ('jpg', {'quality': 92}), ('webp', {'lossless': True}), ('gif', {}), ('bmp', {}), ('tiff', {}), ('ico', {'sizes': [(64, 64)]})]:
        p = TMP / f'logo.{ext}'; im.save(p, **kw); out[ext] = p
    svg = TMP / 'logo.svg'
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/><circle cx="70" cy="100" r="56" fill="#dc2828"/></svg>')
    out['svg'] = svg
    try:
        import pillow_heif; pillow_heif.register_heif_opener()
        p = TMP / 'logo.heic'; im.save(p, format='HEIF'); out['heic'] = p
    except Exception as e:
        print('SKIP heic sample:', e)
    big = TMP / 'big.png'; Image.new('RGB', (3000, 3000), (255, 255, 255)).save(big); out['big'] = big
    return out


def ico_info(data):
    im = Image.open(io.BytesIO(data)); sizes = sorted(im.info['sizes'])
    res = {}
    for s in sizes:
        im.size = s; im.load(); c = im.convert('RGBA'); w = s[0]
        res[w] = {'corner': c.getpixel((0, 0))[3], 'disc': c.getpixel((int(w * .35), int(w * .5)))[3]}
    return res


async def dl(pg):
    async with pg.expect_download() as d:
        await pg.click('#download')
    return pathlib.Path(await (await d.value).path()).read_bytes()


async def load(pg, path):
    await pg.set_input_files('#file', str(path)); await pg.wait_for_selector('#ladder .cell', timeout=20000); await pg.wait_for_timeout(300)


async def open_removal(pg):
    await pg.click('#editBtn'); await pg.click('#mRemove')
    await pg.wait_for_function("document.querySelector('#bgMsg').textContent.length>0 && document.querySelector('#bgMsg').textContent!=='Processing…'", timeout=20000)


async def apply_removal(pg):
    await open_removal(pg); await pg.wait_for_selector('#bgApply:not([disabled])', timeout=20000); await pg.click('#bgApply')
    await pg.wait_for_selector('#s-bg', state='hidden'); await pg.wait_for_timeout(300)


async def main():
    port = serve(); base = f'http://127.0.0.1:{port}/'; S = make_samples()
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(viewport={'width': 1280, 'height': 1000}, accept_downloads=True)
        pg = await ctx.new_page(); errs = []; hosts = set()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: hosts.add(r.url.split('/')[2]) if r.url.startswith('http') else None)
        await pg.goto(base); await load(pg, S['png'])

        # --- menu
        check('menu closed at start', await pg.get_attribute('#editBtn', 'aria-expanded') == 'false' and await pg.is_hidden('#editMenu'))
        await pg.click('#editBtn')
        check('click opens menu', await pg.get_attribute('#editBtn', 'aria-expanded') == 'true' and await pg.is_visible('#editMenu'))
        check('restore hidden before any removal', await pg.is_hidden('#mRestore'))
        await pg.keyboard.press('Escape')
        check('Escape closes and returns focus to Edit', await pg.is_hidden('#editMenu') and await pg.evaluate("document.activeElement.id") == 'editBtn')
        await pg.click('#editBtn'); await pg.mouse.click(5, 5)
        check('click outside closes', await pg.is_hidden('#editMenu'))
        await pg.focus('#editBtn'); await pg.keyboard.press('ArrowDown')
        check('ArrowDown opens and focuses first item', await pg.is_visible('#editMenu') and await pg.evaluate("document.activeElement.id") == 'mRemove')
        await pg.keyboard.press('Escape')
        await pg.focus('#editBtn'); await pg.keyboard.press('Enter')
        check('Enter on button opens and focuses first item', await pg.evaluate("document.activeElement.id") == 'mRemove')
        await pg.keyboard.press('Escape')
        check('menu has accessible names', await pg.get_attribute('#editMenu', 'role') == 'menu' and await pg.get_attribute('#mRemove', 'role') == 'menuitem'
              and 'Remove background' in await pg.inner_text('#mRemove'))
        check('menu icons are inline SVG', await pg.evaluate("[...document.querySelectorAll('#editBtn svg, #editMenu svg')].length") >= 3)

        # --- baseline, cancel
        A = await dl(pg)
        ia = ico_info(A); check('baseline corner opaque (white background)', ia[256]['corner'] == 255)
        await open_removal(pg)
        check('panel shows removal result message', 'Removed' in await pg.inner_text('#bgMsg'), await pg.inner_text('#bgMsg'))
        check('apply enabled after preview', await pg.is_enabled('#bgApply'))
        check('exported icon unchanged while previewing', await dl(pg) == A)
        await pg.screenshot(path=str(TMP / 'panel-desktop.png'), full_page=True)
        await pg.click('#bgCancel'); await pg.wait_for_selector('#s-bg', state='hidden')
        check('cancel leaves the image unchanged', await dl(pg) == A)

        # --- apply
        await apply_removal(pg)
        B = await dl(pg); ib = ico_info(B)
        check('apply: corner transparent, disc opaque in every size', all(v['corner'] == 0 and v['disc'] == 255 for v in ib.values()), str(ib))
        check('apply: all selected sizes updated', sorted(ib) == sorted(ia))
        check('crop box preserved', await pg.input_value('#cw') == '200' and await pg.input_value('#ch') == '200')
        check('restore item now visible', (await pg.click('#editBtn'), await pg.is_visible('#mRestore'))[1])
        await pg.keyboard.press('Escape')

        # --- restore
        await pg.click('#editBtn'); await pg.click('#mRestore'); await pg.wait_for_timeout(300)
        check('restore returns byte-identical original icon', await dl(pg) == A)
        await pg.click('#editBtn'); check('restore hidden again after restore', await pg.is_hidden('#mRestore')); await pg.keyboard.press('Escape')

        # --- rotate after removal, then restore
        await apply_removal(pg); await pg.click('#rotR'); await pg.wait_for_timeout(300)
        D = await dl(pg)
        check('rotate after removal keeps transparency', all(v['corner'] == 0 for v in ico_info(D).values()))
        await pg.click('#editBtn'); await pg.click('#mRestore'); await pg.wait_for_timeout(300)
        E = await dl(pg)
        pg2 = await ctx.new_page(); await pg2.goto(base); await load(pg2, S['png']); await pg2.click('#rotR'); await pg2.wait_for_timeout(300)
        F = await dl(pg2); await pg2.close()
        check('restore after rotate returns the rotated original', E == F)
        await pg.click('#flipH'); await pg.wait_for_timeout(200)

        # --- output formats
        await load(pg, S['png'])
        check('new image resets removal state', await pg.is_hidden('#s-bg'))
        await pg.click('#editBtn'); check('restore hidden for new image', await pg.is_hidden('#mRestore')); await pg.keyboard.press('Escape')
        await apply_removal(pg)
        for fmt in ['bmp4', 'bmp8', 'bmp24', 'bmp32', 'png']:
            await pg.select_option('#format', fmt); await pg.wait_for_timeout(300)
            info = ico_info(await dl(pg))
            check(f'{fmt}: corner transparent, disc opaque', all(v['corner'] == 0 and v['disc'] == 255 for v in info.values()), str(info))
            note = await pg.is_visible('#alphaNote')
            check(f'{fmt}: alpha notice {"shown" if fmt in ("bmp4","bmp8","bmp24") else "hidden"}', note == (fmt in ('bmp4', 'bmp8', 'bmp24')))
        await pg.select_option('#format', 'bmp32')

        # --- every input format
        for ext in ['png', 'jpg', 'webp', 'gif', 'bmp', 'tiff', 'svg', 'ico', 'heic']:
            if ext not in S: continue
            await load(pg, S[ext]); await open_removal(pg)
            msg = await pg.inner_text('#bgMsg'); ok = await pg.is_enabled('#bgApply')
            check(f'input {ext}: removal preview works', ok and 'Removed' in msg, msg)
            await pg.click('#bgApply'); await pg.wait_for_timeout(300)
            info = ico_info(await dl(pg))
            check(f'input {ext}: exported corner transparent', all(v['corner'] == 0 for v in info.values()), str(info))

        # --- limits
        await load(pg, S['big']); await open_removal(pg)
        check('over 8 MP: readable error, apply disabled', 'megapixels' in (await pg.inner_text('#bgMsg')).lower() and not await pg.is_enabled('#bgApply'), await pg.inner_text('#bgMsg'))
        await pg.click('#bgCancel')

        # --- sliders re-run from the source, labels update
        await load(pg, S['png']); await open_removal(pg)
        await pg.evaluate("()=>{const r=document.querySelector('#bgTol');r.value=0;r.dispatchEvent(new Event('input'))}")
        await pg.wait_for_function("document.querySelector('#bgTolV').textContent==='0'")
        await pg.wait_for_function("document.querySelector('#bgMsg').textContent!=='Processing…' && !document.querySelector('#bgApply').disabled", timeout=10000)
        check('tolerance slider updates the preview', True)
        await pg.click('#bgCancel')

        check('no page errors', not errs, str(errs))
        check('no external network hosts', hosts <= {f'127.0.0.1:{port}'}, str(hosts))

        # --- mobile
        m = await ctx.new_page(); await m.set_viewport_size({'width': 390, 'height': 844}); await m.goto(base); await load(m, S['png'])
        await m.click('#editBtn')
        r = await m.evaluate("(()=>{const r=document.querySelector('#editMenu').getBoundingClientRect();return [r.left,r.right,innerWidth,r.height]})()")
        check('mobile: menu inside viewport', r[0] >= 0 and r[1] <= r[2], str(r))
        check('mobile: menu items >= 44px tall', await m.evaluate("document.querySelector('#mRemove').getBoundingClientRect().height") >= 44)
        await m.click('#mRemove'); await m.wait_for_selector('#bgApply:not([disabled])', timeout=20000)
        check('mobile: no horizontal overflow with panel open', not await m.evaluate("document.documentElement.scrollWidth>innerWidth"))
        await m.screenshot(path=str(TMP / 'panel-mobile.png'), full_page=True); await m.close()

        # --- offline
        o = await ctx.new_page(); await o.goto(base); await o.wait_for_function("navigator.serviceWorker.getRegistration().then(r=>!!r&&!!r.active)")
        await o.reload(); await o.wait_for_timeout(800); await ctx.set_offline(True)
        await o.goto(base); await load(o, S['png']); await apply_removal(o)
        check('offline: remove background and export', all(v['corner'] == 0 for v in ico_info(await dl(o)).values()))
        await ctx.set_offline(False)
        await b.close()

    bad = [n for n, ok in RESULTS if not ok]
    print(f'\n{len(RESULTS) - len(bad)}/{len(RESULTS)} passed; screenshots in {TMP}')
    sys.exit(1 if bad else 0)


asyncio.run(main())
