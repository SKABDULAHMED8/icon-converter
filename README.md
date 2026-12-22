<p align="center"><img src="og-image.png" alt="IconConverter: any image to a Windows icon" width="640"></p>

# IconConverter

Free, private, offline image to ICO converter. Turns PNG, JPG, SVG, WEBP, HEIC, GIF, TIFF and BMP images into Windows `.ico` files. Nothing is uploaded: everything runs in your browser.

**Use it online:** https://skabdulahmed8.github.io/icon-converter/

Per-format pages: [PNG to ICO](https://skabdulahmed8.github.io/icon-converter/png-to-ico/) · [JPG to ICO](https://skabdulahmed8.github.io/icon-converter/jpg-to-ico/) · [SVG to ICO](https://skabdulahmed8.github.io/icon-converter/svg-to-ico/) · [WEBP to ICO](https://skabdulahmed8.github.io/icon-converter/webp-to-ico/) · [HEIC to ICO](https://skabdulahmed8.github.io/icon-converter/heic-to-ico/)

## Features
- Crop, rotate and flip
- Edit > Remove background: removes one flat background colour that touches the image edge, with preview, Apply, Cancel and Restore. Local and rule-based, not AI. See [docs/remove-background.md](docs/remove-background.md)
- Sizes 8 to 512 px, rounded corners, background color
- BMP 4/8/24/32-bit or PNG inside the ICO, with dithering
- Works offline after the first visit (installable in Chrome and Edge)
- Phone friendly

## Windows app
Download [IconConverter.zip](IconConverter.zip), unzip it and run `Install.cmd`. Then type `iconconv` in CMD or PowerShell. It adds save-to-folder (paste a path or pick one) and a shortcut maker that uses the icon.

## Development
Tests: `npm test` (unit), `npm run check`, `python3 tests/e2e/run.py` (browser, needs playwright and pillow).

Pages are generated: edit `scripts/build_pages.py`, then run `python3 scripts/build_pages.py`. To verify the site with Google, set `GSC_TOKEN` in that script and rebuild.

## Credits
Developer: SKAA1438_#AMAS Creations. Built with Claude Sonnet 5.5. MIT License.
