"""Builds index.html and the per-format landing pages. Run: python3 scripts/build_pages.py"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = 'https://skabdulahmed8.github.io/icon-converter/'
BRAND = 'IconConverter'
DEV = 'SKAA1438_#AMAS Creations'
REPO = 'https://github.com/SKABDULAHMED8/icon-converter'
DATE = '2026-12-23'
GSC_TOKEN = ''  # paste the Google Search Console "HTML tag" content value here, then rebuild

COMMON_FAQ = [
    ('What is IconConverter?',
     'IconConverter is a free tool that turns PNG, JPG, SVG, WEBP, HEIC, GIF, TIFF and BMP images into Windows ICO icon files. You can crop, rotate, round the corners, set a background and pick every icon size.'),
    ('Is IconConverter free, and does it upload my images?',
     'It is free and open source under the MIT license. Your image never leaves your device: the conversion runs inside your browser, so nothing is uploaded to a server.'),
    ('Does IconConverter work offline?',
     'Yes. After your first visit the page is saved by your browser, so it opens and converts with no internet connection. Chrome and Edge can also install it as an app.'),
    ('Can IconConverter remove an image background?',
     'Yes, for flat backgrounds. Open Edit, choose Remove background, check the preview and apply it. It removes one solid colour that touches the image edge and runs on your device. It is not AI, so photos with busy or gradient backgrounds will not work well. You can restore the original background at any time.'),
    ('Which icon sizes should an ICO file contain?',
     'For Windows, include 16, 24, 32, 48, 64, 128 and 256 pixels. Small sizes are used in title bars and lists, large sizes in File Explorer and the taskbar. IconConverter selects these by default.'),
    ('What is the difference between BMP and PNG inside an ICO file?',
     'BMP 32-bit has the widest compatibility with older programs. PNG gives the smallest file. Entries larger than 255 pixels are always stored as PNG, which is how the ICO format works.'),
    ('Can I make a favicon.ico for my website?',
     'Yes. Convert your logo, keep the 16, 32 and 48 pixel sizes, and save the file as favicon.ico. Most browsers also accept PNG or SVG favicons.'),
    ('Does it work on a phone?',
     'Yes, in Chrome or Safari on Android and iOS. The finished .ico is saved to your downloads. ICO files are mainly used on Windows, so move the file to a PC to use it.'),
    ('Who made IconConverter?',
     f'IconConverter was made by {DEV} and built with Claude Sonnet 5.5. The source code is on GitHub.'),
]

PAGES = [
    dict(slug='', fmt='Image', h1='IconConverter: free image to ICO converter',
         title='IconConverter: Free Image to ICO Converter, Works Offline',
         desc='IconConverter turns PNG, JPG, SVG, WEBP, HEIC and GIF images into Windows ICO files. Free, private and offline. Crop, round corners, pick sizes.',
         intro='Convert any image to a Windows icon in your browser. Crop it, round the corners, choose every icon size and download a ready .ico file. Nothing is uploaded.',
         extra=[]),
    dict(slug='png-to-ico', fmt='PNG', h1='PNG to ICO converter',
         title='PNG to ICO Converter: Free and Offline | IconConverter',
         desc='Convert a PNG to a Windows ICO file for free. Keeps transparency, lets you pick sizes from 16 to 512 px and works offline. Nothing is uploaded.',
         intro='Turn a PNG into a multi-size Windows .ico file. PNG transparency is kept, so your icon has clean edges.',
         extra=[('Does a PNG keep its transparency when converted to ICO?',
                 'Yes. PNG has an alpha channel and IconConverter writes it into the ICO when you choose BMP 32-bit or PNG. Pick a background color only if you want the transparent areas filled.'),
                ('What size should my PNG be?',
                 'Start with a square image of at least 256 by 256 pixels. A larger square, such as 512 by 512, gives sharper small sizes.')]),
    dict(slug='jpg-to-ico', fmt='JPG', h1='JPG to ICO converter',
         title='JPG to ICO Converter: Free and Offline | IconConverter',
         desc='Convert a JPG or JPEG photo to a Windows ICO file for free. Crop to a square, round the corners and pick sizes. Works offline, no upload.',
         intro='Turn a JPG or JPEG photo into a Windows .ico file. Crop it to a square first so the subject stays centered.',
         extra=[('Can a JPG icon have a transparent background?',
                 'No. JPG has no transparency, so its icon starts fully filled. Use the rounded corners slider to make the corners transparent, or start from a PNG or SVG if you need a cut-out shape.'),
                ('Why does my JPG icon look soft at small sizes?',
                 'Photos lose detail when shrunk to 16 or 32 pixels. Crop closely on the subject before converting.')]),
    dict(slug='svg-to-ico', fmt='SVG', h1='SVG to ICO converter',
         title='SVG to ICO Converter: Free and Offline | IconConverter',
         desc='Convert an SVG vector image to a Windows ICO file for free. Sharp at every size, transparent background kept. Works offline, no upload.',
         intro='Turn an SVG logo into a sharp multi-size Windows .ico file. The vector is drawn at 512 pixels first, so large sizes stay crisp.',
         extra=[('How does IconConverter convert an SVG to ICO?',
                 'The SVG is drawn on a canvas at up to 512 pixels on its longest side, then scaled down to each icon size you choose. Transparent areas of the SVG stay transparent.'),
                ('Why is my SVG blank?',
                 'The SVG needs a width and height or a viewBox. Files that load external fonts or images may also draw without them, so convert text to outlines first.')]),
    dict(slug='webp-to-ico', fmt='WEBP', h1='WEBP to ICO converter',
         title='WEBP to ICO Converter: Free and Offline | IconConverter',
         desc='Convert a WEBP image to a Windows ICO file for free. Transparency kept, any icon size, works offline. Your image never leaves your device.',
         intro='Turn a WEBP image into a Windows .ico file. WEBP is not accepted by many Windows icon tools, so convert it here.',
         extra=[('Does WEBP transparency carry over to ICO?',
                 'Yes. WEBP can store an alpha channel and IconConverter keeps it when you choose BMP 32-bit or PNG.'),
                ('Why convert WEBP to ICO?',
                 'Windows shortcuts, installers and many apps need an .ico file. A WEBP cannot be used for those directly.')]),
    dict(slug='heic-to-ico', fmt='HEIC', h1='HEIC to ICO converter',
         title='HEIC to ICO Converter: Free and Offline | IconConverter',
         desc='Convert an iPhone HEIC photo to a Windows ICO file for free. Decoded in your browser, so nothing is uploaded. Works offline.',
         intro='Turn an iPhone HEIC photo into a Windows .ico file. The HEIC is decoded inside your browser, so the photo stays private.',
         extra=[('How are HEIC photos opened without uploading them?',
                 'IconConverter bundles a HEIC decoder that runs in your browser. It loads only when you pick a HEIC file, so other conversions stay fast.'),
                ('Why does a HEIC file take longer to open?',
                 'HEIC decoding is heavier than PNG or JPG, and large photos can take a few seconds on a phone.')]),
]

STEPS = ['Select an image: browse, drag it onto the page, or paste it with Ctrl+V.',
         'Crop to a square, and rotate or flip if needed.',
         'Choose icon sizes, rounded corners, background color and image format.',
         'Check the preview, then press Download to get your .ico file.']
FEATURES = ['Reads PNG, JPG, WEBP, HEIC, GIF, TIFF, BMP, SVG and ICO',
            'Crop, rotate and flip',
            'Remove a flat background locally, with preview and restore',
            'Sizes from 8 to 512 pixels, with custom sizes',
            'Rounded corners from square to circle',
            'Background color or transparent',
            'BMP 4, 8, 24, 32-bit or PNG, with dithering',
            'Zoomable viewer for each icon size',
            'Private: runs in your browser, no upload']

esc = lambda t: t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')
tool = (ROOT / 'scripts' / 'tool.html').read_text(encoding='utf-8')


def page(p):
    depth = '../' if p['slug'] else ''
    url = BASE + (p['slug'] + '/' if p['slug'] else '')
    faq = p['extra'] + COMMON_FAQ
    org = {'@type': 'Organization', '@id': BASE + '#developer', 'name': DEV, 'url': 'https://github.com/SKABDULAHMED8', 'sameAs': ['https://github.com/SKABDULAHMED8']}
    app = {'@type': 'WebApplication', '@id': url + '#app', 'name': BRAND if not p['slug'] else f"{BRAND}: {p['fmt']} to ICO", 'url': url,
           'description': p['desc'], 'applicationCategory': 'MultimediaApplication', 'operatingSystem': 'Any', 'browserRequirements': 'Requires JavaScript',
           'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
           'image': BASE + 'og-image.png', 'inLanguage': 'en', 'license': 'https://opensource.org/license/mit',
           'creator': {'@id': BASE + '#developer'}, 'featureList': FEATURES, 'codeRepository': REPO}
    graph = [org, app]
    if not p['slug']:
        graph.append({'@type': 'WebSite', '@id': BASE + '#site', 'name': BRAND, 'url': BASE, 'publisher': {'@id': BASE + '#developer'}, 'inLanguage': 'en'})
    else:
        graph.append({'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': BRAND, 'item': BASE},
            {'@type': 'ListItem', 'position': 2, 'name': f"{p['fmt']} to ICO", 'item': url}]})
    graph.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]})
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, indent=1).replace('</', '<\\/')

    nav = ''.join(f'<li><a href="{depth}{q["slug"]}/">{q["fmt"]} to ICO</a></li>' for q in PAGES if q['slug'] and q['slug'] != p['slug'])
    if p['slug']: nav = f'<li><a href="{depth or "./"}">All formats</a></li>' + nav
    faq_html = ''.join(f'<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>' for q, a in faq)
    gsc = f'<meta name="google-site-verification" content="{GSC_TOKEN}">\n' if GSC_TOKEN else ''
    head = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(p['title'])}</title>
<meta name="description" content="{esc(p['desc'])}">
<link rel="canonical" href="{url}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="author" content="{esc(DEV)}">
<meta name="application-name" content="{BRAND}">
<meta name="theme-color" content="#2D5BFF">
{gsc}<meta name="ic-token" content="__IC_TOKEN__">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{BRAND}">
<meta property="og:title" content="{esc(p['title'])}">
<meta property="og:description" content="{esc(p['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="IconConverter logo and the text: any image to a Windows icon">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(p['title'])}">
<meta name="twitter:description" content="{esc(p['desc'])}">
<meta name="twitter:image" content="{BASE}og-image.png">
<link rel="icon" href="{depth}favicon.ico" sizes="48x48 32x32 16x16">
<link rel="icon" href="{depth}favicon.svg" type="image/svg+xml">
<link rel="icon" href="{depth}icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="{depth}apple-touch-icon.png">
<link rel="manifest" href="{depth}manifest.webmanifest">
<link rel="stylesheet" href="{depth}style.css">
<script type="application/ld+json">
{ld}
</script>
</head>
<body>
<div class="overlay-drop"></div>
<header class="top">
  <img src="{depth}favicon.svg" width="44" height="44" alt="IconConverter logo">
  <div><a class="brand" href="{depth or './'}">{BRAND}</a><p>Image to Windows .ico. Everything stays on this device.</p></div>
  <span class="badge" id="mode">Private · works offline</span>
</header>
<section class="intro"><h1>{esc(p['h1'])}</h1><p>{esc(p['intro'])}</p></section>
<noscript><section class="intro"><p>IconConverter needs JavaScript to convert images in your browser.</p></section></noscript>
'''
    info = f'''
<section class="info">
  <div class="card"><h2>How to convert an image to ICO</h2><ol>{''.join(f'<li>{esc(s)}</li>' for s in STEPS)}</ol></div>
  <div class="card"><h2>Features</h2><ul>{''.join(f'<li>{esc(s)}</li>' for s in FEATURES)}</ul></div>
  <div class="card wide faq"><h2>Frequently asked questions</h2>{faq_html}</div>
  <div class="card wide"><h2>More from IconConverter</h2><ul class="links">{nav}<li><a href="{depth}IconConverter.zip">Windows app (.zip)</a></li><li><a href="{REPO}">Source on GitHub</a></li></ul>
  <p class="hint">The Windows app adds a save-to-folder path, a shortcut maker and the <code>iconconv</code> command for CMD and PowerShell.</p></div>
</section>
<footer class="foot">
  <p><strong>{BRAND}</strong> by {esc(DEV)}</p>
  <p>Built with Claude Sonnet 5.5 · MIT License · Updated {DATE}</p>
</footer>
<script src="{depth}ico.js"></script>
<script src="{depth}bg-remove.js"></script>
<script src="{depth}app.js"></script>
</body>
</html>
'''
    # tool markup sits between header/intro and info
    return head + tool + info


for p in PAGES:
    out = ROOT / p['slug'] / 'index.html' if p['slug'] else ROOT / 'index.html'
    out.parent.mkdir(exist_ok=True)
    out.write_text(page(p), encoding='utf-8')

urls = [BASE + (p['slug'] + '/' if p['slug'] else '') for p in PAGES]
(ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    ''.join(f'  <url><loc>{u}</loc><lastmod>{DATE}</lastmod><priority>{"1.0" if u == BASE else "0.8"}</priority></url>\n' for u in urls) + '</urlset>\n', encoding='utf-8')
(ROOT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {BASE}sitemap.xml\n', encoding='utf-8')
(ROOT / 'manifest.webmanifest').write_text(json.dumps({
    'id': './', 'name': BRAND, 'short_name': BRAND, 'description': PAGES[0]['desc'], 'start_url': './', 'scope': './', 'display': 'standalone',
    'background_color': '#EDF0F6', 'theme_color': '#2D5BFF', 'categories': ['utilities', 'graphics'],
    'icons': [{'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png'}, {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
              {'src': 'maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]}, indent=2) + '\n', encoding='utf-8')
(ROOT / 'llms.txt').write_text(f'''# {BRAND}

> Free, private, offline image to ICO converter. Converts PNG, JPG, SVG, WEBP, HEIC, GIF, TIFF and BMP to Windows .ico files in the browser. Nothing is uploaded. Made by {DEV}, built with Claude Sonnet 5.5. MIT license.

## Pages
''' + ''.join(f'- [{p["h1"]}]({BASE + (p["slug"] + "/" if p["slug"] else "")}): {p["desc"]}\n' for p in PAGES) + f'''
## Facts
- Icon sizes: 8 to 512 px. Defaults 16, 24, 32, 48, 64, 96, 128, 256.
- Formats inside ICO: BMP 4/8/24/32-bit or PNG. Entries over 255 px are always PNG.
- Edit > Remove background: local flat-colour removal for backgrounds touching the image edge. Not AI.
- Runs fully in the browser. Works offline after the first visit.
- Windows app with the iconconv command: {BASE}IconConverter.zip
- Source: {REPO}
''', encoding='utf-8')
print('built', len(PAGES), 'pages')
