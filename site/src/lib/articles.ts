import { getCollection, type CollectionEntry } from 'astro:content';
import {
  articleCover,
  SHARE_IMAGE_HEIGHT,
  SHARE_IMAGE_WIDTH,
  shareImageFingerprint,
  shareImagePath,
  type CoverElement,
} from './articleCover';
import { elementNotation, type Layer } from './notation';

export type Article = CollectionEntry<'articles'>;

// Drafts are visible on the dev server so they can be reviewed in place, and never reach a production build.
export async function listArticles(): Promise<Article[]> {
  const entries = await getCollection('articles', (entry) => import.meta.env.DEV || !entry.data.draft);
  return entries.sort((left, right) => {
    const leftTime = left.data.date?.getTime() ?? Number.POSITIVE_INFINITY;
    const rightTime = right.data.date?.getTime() ?? Number.POSITIVE_INFINITY;
    return rightTime - leftTime || left.data.title.localeCompare(right.data.title);
  });
}

export const AGENT_WALKTHROUGH_ID = 'give-your-coding-agent-architecture-context';

// Pages link to an article only when it is listed, so a production build never links to an unpublished draft.
export async function findArticle(id: string): Promise<Article | undefined> {
  return (await listArticles()).find((article) => article.id === id);
}

// Article files open with their own `# Title`, sometimes followed by an italic standfirst, so they read well on
// GitHub. The article page prints both from the frontmatter, so they are dropped from the rendered body here. Any
// other first-level heading would give the page a second <h1>, so it fails the build instead.
const openingTitle = /^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*(?:<p><em>[\s\S]*?<\/em><\/p>\s*)?/;

export function articleBodyHtml(article: Article): string {
  const html = article.rendered?.html;
  if (html === undefined) throw new Error(`Article ${article.id} has no rendered Markdown.`);
  const body = html.replace(openingTitle, '');
  if (/<h1\b/.test(body)) {
    throw new Error(`Article ${article.id} has a first-level heading after its title; use ## for sections.`);
  }
  return body;
}

// An article that cites sources ends with a `## References` list, which the page styles and leaves out of the contents.
export const REFERENCES_SLUG = 'references';

export type CoverShape = CoverElement & { readonly layer: Layer };

export function coverShapes(article: Article): CoverShape[] {
  return articleCover(article.data.category, article.data.cover).map((element) => ({
    ...element,
    layer: elementNotation(element.type).layer,
  }));
}

// The first element sets the colour of the article's cards and cover.
export function coverLead(article: Article): CoverShape {
  const [lead] = coverShapes(article);
  if (!lead) throw new Error(`Article ${article.id} has no cover element.`);
  return lead;
}

const renderedFingerprints = Object.values(
  import.meta.glob<Record<string, string>>('/src/data/share-image-fingerprints.json', { eager: true, import: 'default' }),
)[0];

export interface ShareImage {
  readonly path: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

// Published articles share their own image, rendered by `npm run render:share` and committed. The build fails when it
// is missing or shows an older title, description or cover. Drafts use the site's default image.
export function articleShareImage(article: Article): ShareImage | undefined {
  if (article.data.draft) return undefined;
  const { title, description, category } = article.data;
  const expected = shareImageFingerprint({ title, description, category, cover: articleCover(category, article.data.cover) });
  if (renderedFingerprints?.[article.id] !== expected) {
    throw new Error(`The share image for ${article.id} is missing or out of date. Run \`npm run render:share\` in site/.`);
  }
  return {
    path: shareImagePath(article.id),
    alt: `${title}. ${description}`,
    width: SHARE_IMAGE_WIDTH,
    height: SHARE_IMAGE_HEIGHT,
  };
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export function articleMeta(article: Article): string {
  const minutes = readingMinutes(article.body ?? '');
  const reading = `${minutes} min read`;
  return article.data.date ? `${dateFormat.format(article.data.date)}, ${reading}` : reading;
}

function readingMinutes(markdown: string): number {
  const words = markdown.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}
