# archimaid.org

The Archimaid website, built with [Astro](https://astro.build) as a static site. It uses the package in this repository, not a published release, so the root package must be built first.

## Develop

```sh
npm ci && npm run build        # in the repository root
cd site
npm ci
npm run dev
```

`npm run build` type-checks the site and writes it to `site/dist/`.

## Diagrams

The hero diagram is `src/diagrams/order-fulfilment.mmd`. The page shows that source, highlighted at build time with the package's own catalogue, next to `order-fulfilment.svg`. The SVG is committed so that the build needs no browser. After changing a diagram, render it again with Playwright's Chromium installed:

```sh
npm run render:diagrams
```

## Articles

Articles are Markdown files in `articles/`, validated by the schema in `src/content.config.ts`. Each file starts with its own `# Title` so it reads well on GitHub; the article page prints the title and description from the frontmatter instead and drops that heading (and an italic standfirst right after it). Use `##` for sections: another first-level heading fails the build.

Articles with `draft: true` appear on `npm run dev`, marked as drafts, and are left out of production builds. To publish one, set `draft: false` and add `date: YYYY-MM-DD`; a published article without a date fails the build. `category` is one of `Perspective`, `Guide` or `How-to`.

`cover` lists one to three ArchiMate elements (`type` and a `label` of up to 26 characters) drawn on the article's cover, its cards and its share image. Without it, the article gets one element chosen by category.

Each published article has its own share image in `public/og/articles/`, rendered from the Figma OG / Article template by `npm run render:share` and committed. The script records what each image shows in `src/data/share-image-fingerprints.json`; the build fails while an image is missing or shows an older title, description, category or cover, so rerun the script after changing any of those. An explicit `image` in the frontmatter replaces the rendered one.

Article Markdown supports a few conventions that stay readable on GitHub:

- `` ```archimaid `` fences use the site's highlighting. Diagram (`archimate-beta`) and model (`archimate-model-beta`) blocks must validate on their own, or the build fails; view blocks are only highlighted.
- `title="model/application.mmd"` after any fence's language shows a file name above the block.
- A plain blockquote is a pull quote. A blockquote that opens with a bold line, such as `> **Automation and judgement**`, is a callout.
- A final `## References` section is styled as a reference list and left out of the table of contents.

## Checked examples

The code samples on `/architecture` and `/syntax` are validated with the package at build time (`src/lib/repositorySamples.ts`, `src/lib/syntaxSamples.ts`, `src/lib/connectors.ts`), the CI workflow is read from `docs/repository-workflow.md`, and the CI annotation and assistant answer are produced by the validator and impact analysis. A change to the language that breaks a sample fails the site build.

## Brand images

`scripts/render-brand.mjs` draws the favicon, the app and manifest icons, the social preview image (`public/og.png`) and the GitHub avatar (`brand/github-avatar.png`) from one definition of the mark. The images are committed; render them again after changing the mark, the social preview or the hero diagram:

```sh
npm run render:brand
```

## Deploy to Cloudflare

The site deploys as a Cloudflare Worker that serves static files. `wrangler.jsonc` in the repository root points Wrangler at `site/dist` and serves `404.html` for unknown paths. Connect the repository to a Worker named `archimaid` (the name in `wrangler.jsonc`) with these build settings:

| Setting | Value |
| --- | --- |
| Path (root directory) | empty, the repository root |
| Build command | `npm ci && npm run build && npm ci --prefix site && npm run build --prefix site` |
| Deploy command | `npx wrangler deploy` |
| Environment variable | `NODE_VERSION=24` |

Then add `archimaid.org` as a custom domain.
