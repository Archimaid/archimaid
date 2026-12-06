// Shared by the site build and scripts/render-share-images.mjs, which Node runs directly, so this module imports
// nothing that only Astro or Vite can resolve.
import { createHash } from 'node:crypto';
import { getElementType, type ElementType } from 'archimaid/language';

export const ARTICLE_CATEGORIES = ['Perspective', 'Guide', 'How-to'] as const;
export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[number];

export interface CoverElement {
  readonly type: ElementType;
  readonly label: string;
}

export const COVER_LABEL_MAX = 26;
export const COVER_ELEMENTS_MAX = 3;

export function isElementType(value: unknown): value is ElementType {
  return typeof value === 'string' && getElementType(value) !== undefined;
}

// Without a `cover` in its frontmatter, an article is drawn with one element from a layer that suits its category.
const categoryElement: Record<ArticleCategory, ElementType> = {
  Perspective: 'goal',
  Guide: 'applicationComponent',
  'How-to': 'node',
};

export function articleCover(category: ArticleCategory, cover: readonly CoverElement[] | undefined): CoverElement[] {
  return cover && cover.length > 0 ? [...cover] : [{ type: categoryElement[category], label: category }];
}

export const SHARE_IMAGE_WIDTH = 1200;
export const SHARE_IMAGE_HEIGHT = 630;

export function shareImagePath(slug: string): string {
  return `/og/articles/${slug}.png`;
}

export interface ShareImageInput {
  readonly title: string;
  readonly description: string;
  readonly category: ArticleCategory;
  readonly cover: readonly CoverElement[];
}

// Bump when the image template changes, so every committed image counts as out of date.
const TEMPLATE_VERSION = 1;

// Everything the image shows. The build compares it with the fingerprint recorded when the image was rendered.
export function shareImageFingerprint({ title, description, category, cover }: ShareImageInput): string {
  const shown = { template: TEMPLATE_VERSION, title, description, category, cover };
  return createHash('sha256').update(JSON.stringify(shown)).digest('hex').slice(0, 16);
}
