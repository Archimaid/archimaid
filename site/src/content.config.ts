import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import type { ElementType } from 'archimaid/language';
import { z } from 'astro/zod';
import {
  ARTICLE_CATEGORIES,
  COVER_ELEMENTS_MAX,
  COVER_LABEL_MAX,
  isElementType,
} from './lib/articleCover';

const coverElement = z.object({
  type: z.custom<ElementType>(isElementType, { message: 'Use an ArchiMate element type, such as applicationComponent.' }),
  label: z.string().min(1).max(COVER_LABEL_MAX),
});

const articles = defineCollection({
  loader: glob({ pattern: '*.md', base: './articles' }),
  schema: z
    .object({
      title: z.string().min(1),
      // Also the meta description, so it stays within what search results show.
      description: z.string().min(50).max(160),
      category: z.enum(ARTICLE_CATEGORIES),
      tags: z.array(z.string()).default([]),
      // The elements drawn on the article's cover and share image.
      cover: z.array(coverElement).min(1).max(COVER_ELEMENTS_MAX).optional(),
      draft: z.boolean().default(false),
      date: z.coerce.date().optional(),
      updated: z.coerce.date().optional(),
      image: z
        .object({
          path: z.string().startsWith('/'),
          alt: z.string().min(1),
          width: z.number().int().positive(),
          height: z.number().int().positive(),
        })
        .optional(),
    })
    .refine((article) => article.draft || article.date !== undefined, {
      message: 'A published article needs a date. Add `date: YYYY-MM-DD` or keep `draft: true`.',
      path: ['date'],
    })
    .refine((article) => !article.updated || (article.date !== undefined && article.updated >= article.date), {
      message: '`updated` must be on or after `date`.',
      path: ['updated'],
    }),
});

export const collections = { articles };
