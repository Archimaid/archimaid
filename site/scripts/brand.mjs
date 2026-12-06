// Pieces shared by the scripts that render brand and share images with Playwright.
import { readFileSync } from 'node:fs';

export const siteRoot = new URL('../', import.meta.url);

// The site's colour tokens, read from the stylesheet so rendered images never drift from the pages.
export const tokens = Object.fromEntries(
  [...readFileSync(new URL('src/styles/global.css', siteRoot), 'utf8').matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(
    ([, name, value]) => [name, value],
  ),
);

export function token(name) {
  const value = tokens[name];
  if (!value) throw new Error(`global.css defines no colour --${name}.`);
  return value;
}

export function mark(strokeWidth, colours = { business: token('business'), application: token('application'), technology: token('technology'), ink: token('ink') }) {
  const bars = [
    [34, 14, colours.business],
    [23, 47, colours.application],
    [12, 80, colours.technology],
  ];
  const rects = bars
    .map(
      ([x, y, fill]) =>
        `<rect x="${x}" y="${y}" width="74" height="26" rx="9" fill="${fill}" stroke="${colours.ink}" stroke-width="${strokeWidth}"/>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${rects}</svg>`;
}

function fontFace(family, file, weight) {
  const data = readFileSync(new URL(`node_modules/${file}`, siteRoot)).toString('base64');
  return `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${data}) format('woff2');font-weight:${weight};}`;
}

export const fonts = [
  fontFace('Space Grotesk', '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2', '300 700'),
  fontFace('JetBrains Mono', '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', 400),
  fontFace('JetBrains Mono', '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff2', 600),
].join('');

export async function screenshot(page, html, width, height, { transparent = false } = {}) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return page.screenshot({ type: 'png', omitBackground: transparent });
}
