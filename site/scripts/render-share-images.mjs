// Renders a share image for every published article into public/og/articles/, following the OG / Article template in
// the Figma design file, and records what each image shows in src/data/share-image-fingerprints.json. The images are
// committed; the site build fails while one is missing or out of date, so run this after changing an article's title,
// description, category or cover.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parse } from 'yaml';
import {
  articleCover,
  SHARE_IMAGE_HEIGHT,
  SHARE_IMAGE_WIDTH,
  shareImageFingerprint,
  shareImagePath,
} from '../src/lib/articleCover.ts';
import { elementNotation } from '../src/lib/notation.ts';
import { fonts, mark, screenshot, siteRoot, token } from './brand.mjs';

const articlesDirectory = new URL('articles/', siteRoot);
const outputDirectory = new URL('public/og/articles/', siteRoot);
const fingerprintsFile = new URL('src/data/share-image-fingerprints.json', siteRoot);

function readArticle(file) {
  const source = readFileSync(new URL(file, articlesDirectory), 'utf8');
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(source)?.[1];
  if (frontmatter === undefined) throw new Error(`${file} has no frontmatter.`);
  const data = parse(frontmatter);
  return { slug: file.replace(/\.md$/, ''), ...data };
}

const escapeHtml = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// Tilted element cards on the right, placed as in the template. Fewer elements use the first positions.
const placements = [
  { left: 845, top: 132, rotate: 3 },
  { left: 902, top: 226, rotate: -3 },
  { left: 858, top: 352, rotate: 2 },
];

function elementCard({ type, label }, index) {
  const placement = placements[index];
  if (!placement) throw new Error(`A share image shows at most ${placements.length} elements.`);
  const { layer } = elementNotation(type);
  return `<div class="element" style="left:${placement.left}px;top:${placement.top}px;rotate:${placement.rotate}deg;background:${token(layer)};border-color:${token(`${layer}-stroke`)};color:${token(`${layer}-ink`)}">${escapeHtml(label)}</div>`;
}

function sharePage({ title, description, category, cover }) {
  const stripe = ['strategy', 'business', 'application', 'technology', 'implementation', 'motivation']
    .map((layer) => `<span style="background:${token(layer)}"></span>`)
    .join('');
  return `<!doctype html><html><head><style>
    ${fonts}
    *{box-sizing:border-box}
    html,body{margin:0;width:${SHARE_IMAGE_WIDTH}px;height:${SHARE_IMAGE_HEIGHT}px;background:${token('paper')};color:${token('ink')};font-family:'Space Grotesk',sans-serif;overflow:hidden}
    .stripe{display:grid;grid-template-columns:repeat(6,1fr);height:12px}
    .copy{position:absolute;left:72px;top:96px;width:680px;max-height:420px}
    .eyebrow{margin:0;font-family:'JetBrains Mono',monospace;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${token('ink-muted')}}
    h1{margin:26px 0 0;font-size:64px;line-height:1.04;letter-spacing:-0.035em;font-weight:700;text-wrap:balance}
    p.lede{margin:22px 0 0;font-size:26px;line-height:1.38;color:${token('ink-muted')};text-wrap:pretty}
    .element{position:absolute;display:flex;align-items:center;justify-content:center;width:228px;height:86px;padding:0 14px;border:2px solid;border-radius:6px;font-size:21px;font-weight:500;line-height:1.15;text-align:center}
    .brand{position:absolute;left:72px;bottom:44px;display:flex;align-items:center;gap:10px;font-size:22px;font-weight:700;letter-spacing:-0.02em}
    .brand svg{width:32px;height:32px}
    .url{position:absolute;right:72px;bottom:50px;font-family:'JetBrains Mono',monospace;font-size:16px;color:${token('ink-muted')}}
  </style></head><body>
    <div class="stripe">${stripe}</div>
    <div class="copy">
      <p class="eyebrow">Archimaid &nbsp;·&nbsp; ${escapeHtml(category)}</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="lede">${escapeHtml(description)}</p>
    </div>
    ${cover.map(elementCard).join('')}
    <div class="brand">${mark(6)}Archimaid</div>
    <div class="url">archimaid.org/articles</div>
  </body></html>`;
}

const published = readdirSync(articlesDirectory)
  .filter((file) => file.endsWith('.md'))
  .map(readArticle)
  .filter((article) => article.draft !== true);

mkdirSync(outputDirectory, { recursive: true });
const fingerprints = {};
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const article of published) {
    const input = {
      title: article.title,
      description: article.description,
      category: article.category,
      cover: articleCover(article.category, article.cover),
    };
    const image = await screenshot(page, sharePage(input), SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT);
    // Text that runs into the footer would be cut off in the preview; shorten the title or description instead.
    const overflow = await page.evaluate(() => {
      const copy = document.querySelector('.copy');
      return copy.scrollHeight > copy.clientHeight;
    });
    if (overflow) throw new Error(`The title and description of ${article.slug} do not fit its share image.`);
    writeFileSync(new URL(`.${shareImagePath(article.slug)}`, new URL('public/', siteRoot)), image);
    fingerprints[article.slug] = shareImageFingerprint(input);
  }
} finally {
  await browser.close();
}

// Images of articles that were unpublished or renamed would otherwise linger in public/.
for (const file of readdirSync(outputDirectory)) {
  if (!(file.replace(/\.png$/, '') in fingerprints)) rmSync(new URL(file, outputDirectory));
}
writeFileSync(fingerprintsFile, `${JSON.stringify(fingerprints, null, 2)}\n`);
console.log(`Rendered ${published.length} share images into public/og/articles/.`);
