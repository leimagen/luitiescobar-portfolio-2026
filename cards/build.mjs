// Business cards (85 x 55 mm, 2 mm bleed) for 360imprimir.es, in the site's visual language.
//   node cards/build.mjs   → cards/out/ (git-ignored: it carries the phone number)
//     LuitiEscobar_card_front.pdf / _back.pdf   print files, 89 x 59 mm (trim 85 x 55 + 2 mm bleed per side)
//     *_bleed.png / *_trim.png                   previews, with bleed and as the card looks after the cut
// Spanish copy. Front: name, role, disciplines and a QR code to the site on a frosted tile over the gradient blobs.
// Back: contact details on the warm white with a dot-grid accent.
// No monogram and no photo on the cards (owner's choice).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { contact, cv } from '../cv/content.mjs';

const es = cv.es; // role, disciplines and location in Spanish, shared with the CV

// the phone lives in the git-ignored cv/private.mjs
try { contact.phone = (await import('../cv/private.mjs')).phone ?? ''; } catch { /* no private file */ }
if (!contact.phone) console.warn('cv/private.mjs has no phone: the back is built without it');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'cards', 'out');
mkdirSync(out, { recursive: true });

// card geometry in mm
const TRIM = { w: 85, h: 55 };
const BLEED = 2;
const PAGE = { w: TRIM.w + BLEED * 2, h: TRIM.h + BLEED * 2 };
const SAFE = BLEED + 5; // text and QR stay 5 mm inside the cut

// the QR points to the Spanish home page; utm_source lets Analytics tell card visits apart
const QR_URL = 'https://luitiescobar.com/es/?utm_source=card';

const INK = '#141414';
const INK_2 = '#4a4a47';
const MUTED = '#8a8a84';
const BG = '#fafaf7';
const DOT_COLORS = ['#ff8a3c', '#3a6bff', '#ff2e7a', '#3ed23e'];
const DISCIPLINES = es.disciplines.map((d, i) => [d, DOT_COLORS[i]]);

// frosted tile that holds the QR on the front (mm on the 89 x 59 page)
const QR_SIZE = 19;
const TILE = { x: 55, w: 25, pad: 3, r: 2.6 };
TILE.h = TILE.pad + QR_SIZE + 6.2; // room for the caption under the QR
TILE.y = (PAGE.h - TILE.h) / 2;

const pt = (mm) => +((mm / 25.4) * 72).toFixed(3);
const font = (pkg, file) => pathToFileURL(join(root, 'node_modules', '@fontsource', pkg, 'files', file)).href;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** QR as vector paths (no quiet zone: the tile's padding, 3 mm, is wider than the 4 modules the spec asks for) */
const qrSvg = await QRCode.toString(QR_URL, {
  type: 'svg',
  errorCorrectionLevel: 'M',
  margin: 0,
  color: { dark: INK, light: '#0000' },
});

/**
 * Front artwork: the site's blurred gradient blobs and the frosted tile behind the QR, rendered to a 600 dpi PNG.
 * Baking it into one image keeps blur and transparency out of the PDF, so the print shop's RIP has nothing to flatten.
 */
const BLOB_PATH = 'M312 68c48 38 70 110 56 172-14 63-64 118-128 132-65 14-142-14-176-72C30 242 40 160 82 104 124 48 200 20 252 30c22 4 42 18 60 38Z';
const blobs = [
  // [from, to, x, y, w, h] in mm on the 89 x 59 page
  ['#00d4ff', '#3a6bff', 47, -14, 50, 50],
  ['#ff5a3c', '#ff2e7a', 63, 27, 38, 40],
  ['#ffb23c', '#ff8a3c', 41, 35, 22, 22],
  ['#b6f23a', '#3ed23e', 74, -9, 18, 18],
];
function frontArt() {
  const { x, y, w, h, r } = TILE;
  const grads = blobs.map(([a, b], i) => `<radialGradient id="g${i}" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join('');
  const shapes = blobs.map(([, , x, y, w, h], i) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="44 28 329 348" preserveAspectRatio="none" overflow="visible"><path d="${BLOB_PATH}" fill="url(#g${i})"/></svg>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.w}mm" height="${PAGE.h}mm" viewBox="0 0 ${PAGE.w} ${PAGE.h}">
  <defs>
    ${grads}
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2"/></filter>
    <filter id="frost" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/><feColorMatrix type="saturate" values="1.25"/></filter>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
    <clipPath id="tile"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>
  </defs>
  <rect width="100%" height="100%" fill="${BG}"/>
  <g filter="url(#soft)" opacity=".92">${shapes}</g>
  <rect x="${x + 1}" y="${y + 2.2}" width="${w - 2}" height="${h - 1.4}" rx="${r}" fill="${INK}" opacity=".12" filter="url(#shadow)"/>
  <g clip-path="url(#tile)">
    <rect width="100%" height="100%" fill="${BG}"/>
    <g filter="url(#frost)" opacity=".92">${shapes}</g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" opacity=".8"/>
  </g>
  <rect x="${x + 0.12}" y="${y + 0.12}" width="${w - 0.24}" height="${h - 0.24}" rx="${r - 0.12}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".25"/>
</svg>`;
}
const DPI = 600;
const px = (mm) => Math.round((mm / 25.4) * DPI);
const frontPng = await sharp(Buffer.from(frontArt()), { density: DPI })
  .resize(px(PAGE.w), px(PAGE.h))
  .flatten({ background: BG })
  .png()
  .toBuffer();
const frontImg = `data:image/png;base64,${frontPng.toString('base64')}`;

/** Dot grid (the site's geometric accent) as vector circles */
function dotGrid(cols, rows, pitch, r, color) {
  const w = (cols - 1) * pitch + r * 2;
  const h = (rows - 1) * pitch + r * 2;
  const dots = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) dots.push(`<circle cx="${r + i * pitch}" cy="${r + j * pitch}" r="${r}"/>`);
  return `<svg class="dots" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="${color}" aria-hidden="true">${dots.join('')}</svg>`;
}

function page(side) {
  const head = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${esc(contact.name)} · tarjeta · ${side === 'front' ? 'anverso' : 'reverso'}</title>
<style>
  @font-face { font-family: Outfit; font-weight: 200; src: url(${font('outfit', 'outfit-latin-200-normal.woff2')}); }
  @font-face { font-family: Outfit; font-weight: 300; src: url(${font('outfit', 'outfit-latin-300-normal.woff2')}); }
  @font-face { font-family: Outfit; font-weight: 400; src: url(${font('outfit', 'outfit-latin-400-normal.woff2')}); }
  @font-face { font-family: Mono; font-weight: 400; src: url(${font('jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff2')}); }

  @page { size: ${pt(PAGE.w)}pt ${pt(PAGE.h)}pt; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { width: ${PAGE.w}mm; height: ${PAGE.h}mm; overflow: hidden; background: ${BG}; }
  body { position: relative; font: 300 8pt/1.3 Outfit, system-ui, sans-serif; color: ${INK}; }
  .mono { font-family: Mono, ui-monospace, monospace; font-size: 5.6pt; letter-spacing: .08em; text-transform: uppercase; color: ${MUTED}; }
  .safe { position: absolute; inset: ${SAFE}mm; }
</style>
</head>
<body>`;

  if (side === 'front') {
    return `${head}
<style>
  h1 { font-size: 17pt; font-weight: 200; line-height: 1; letter-spacing: -.02em; }
  h1 b { font-weight: 400; }
  .role { margin-top: 2mm; font-size: 8.2pt; color: ${INK_2}; }
  .disciplines { position: absolute; left: 0; bottom: 0; display: grid; gap: 1.5mm; }
  .disciplines span { display: flex; align-items: center; gap: 1.3mm; color: ${INK_2}; }
  .disciplines i { width: 1.5mm; height: 1.5mm; border-radius: 50%; background: var(--dot); flex: none; }
  .art { position: absolute; inset: 0; width: 100%; height: 100%; }
  .qr { position: absolute; left: ${TILE.x}mm; top: ${TILE.y + TILE.pad}mm; width: ${TILE.w}mm; display: flex; flex-direction: column; align-items: center; }
  .qr svg { display: block; width: ${QR_SIZE}mm; height: ${QR_SIZE}mm; }
  .qr p { margin-top: 1.9mm; white-space: nowrap; letter-spacing: .04em; color: ${INK_2}; }
</style>
<img class="art" src="${frontImg}" alt="">
<div class="safe">
  <h1>Luiti <b>Escobar</b></h1>
  <p class="role">${esc(es.title)}</p>
  <p class="disciplines mono">${DISCIPLINES.map(([d, c]) => `<span><i style="--dot:${c}"></i>${esc(d)}</span>`).join('')}</p>
</div>
<div class="qr">${qrSvg}<p class="mono">Ver portafolio</p></div>
</body></html>`;
  }

  return `${head}
<style>
  .contact { position: absolute; left: 0; bottom: 0; display: grid; gap: 1.2mm; font-size: 7.6pt; }
  .contact .mono { margin-bottom: 1.2mm; }
  .contact b { font-weight: 400; }
  .web { position: absolute; left: 0; top: 0; font-size: 8.4pt; font-weight: 400; letter-spacing: -.005em; }
  .dots { position: absolute; right: 0; bottom: .6mm; }
</style>
<div class="safe">
  <p class="web">luitiescobar.com</p>
  <div class="contact">
    <p class="mono">Contacto</p>
    ${contact.phone ? `<p><b>${esc(contact.phone)}</b></p>` : ''}
    <p>${esc(contact.email)}</p>
    <p>${esc(es.location)}</p>
  </div>
  ${dotGrid(9, 6, 2.2, 0.3, '#cfcec7')}
</div>
</body></html>`;
}

const browser = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => existsSync(p));
if (!browser) throw new Error('Edge or Chrome is needed to print the cards');

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Edge on Windows may hand the job to a background process and return early: wait for a finished file */
function waitForFile(file, timeout = 60_000) {
  let last = -1;
  for (const until = Date.now() + timeout; Date.now() < until; sleep(400)) {
    const size = existsSync(file) ? statSync(file).size : -1;
    if (size > 0 && size === last) return;
    last = size;
  }
  throw new Error(`Timed out waiting for ${file}`);
}

const SCALE = 6; // preview pixels per CSS px (≈ 576 dpi)
const cssPx = (mm) => (mm / 25.4) * 96;
/**
 * Edge rounds the PDF page to whole CSS pixels (88.9 x 58.9 mm here). Redraw the page, still vector, at exactly
 * 89 x 59 mm and add TrimBox/BleedBox so the print shop's software knows where the cut is.
 */
async function toPrintSize(file) {
  const src = await PDFDocument.load(readFileSync(file));
  if (src.getPageCount() !== 1) throw new Error(`${file} has ${src.getPageCount()} pages, expected 1`);
  const doc = await PDFDocument.create();
  const [card] = await doc.embedPdf(src, [0]);
  const W = pt(PAGE.w);
  const H = pt(PAGE.h);
  const b = pt(BLEED);
  const p = doc.addPage([W, H]);
  p.drawPage(card, { x: 0, y: 0, width: W, height: H });
  p.setBleedBox(0, 0, W, H);
  p.setTrimBox(b, b, W - b * 2, H - b * 2);
  doc.setTitle(`${contact.name} · business card`);
  doc.setAuthor(contact.name);
  doc.setProducer('cards/build.mjs');
  writeFileSync(file, await doc.save());
}

const profile = mkdtempSync(join(tmpdir(), 'cards-print-'));
const run = (args) => execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, '--allow-file-access-from-files', '--hide-scrollbars', ...args], { stdio: 'ignore' });

for (const side of ['front', 'back']) {
  const base = join(out, `LuitiEscobar_card_${side}`);
  writeFileSync(`${base}.html`, page(side));
  const url = pathToFileURL(`${base}.html`).href;

  rmSync(`${base}.pdf`, { force: true });
  run(['--no-pdf-header-footer', `--print-to-pdf=${base}.pdf`, url]);
  waitForFile(`${base}.pdf`);
  await toPrintSize(`${base}.pdf`);

  const shot = `${base}_shot.png`;
  rmSync(shot, { force: true });
  run([`--window-size=${Math.ceil(cssPx(PAGE.w))},${Math.ceil(cssPx(PAGE.h))}`, `--force-device-scale-factor=${SCALE}`, `--screenshot=${shot}`, url]);
  waitForFile(shot);
  const w = Math.round(cssPx(PAGE.w) * SCALE);
  const h = Math.round(cssPx(PAGE.h) * SCALE);
  const bleedPx = Math.round(cssPx(BLEED) * SCALE);
  const full = await sharp(shot).extract({ left: 0, top: 0, width: w, height: h }).png().toBuffer();
  rmSync(shot, { force: true });
  await sharp(full).toFile(`${base}_bleed.png`);
  await sharp(full).extract({ left: bleedPx, top: bleedPx, width: w - bleedPx * 2, height: h - bleedPx * 2 }).toFile(`${base}_trim.png`);
  console.log(`${side}: ${base}.pdf + previews`);
}
rmSync(profile, { recursive: true, force: true });
