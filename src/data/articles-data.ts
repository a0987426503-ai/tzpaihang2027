import { z } from 'zod';

export const ArticleBatchSchema = z.enum([
  'TASK 02-01',
  'TASK 02-02',
  'TASK 02-03',
  'TASK 02-04',
]);
export type ArticleBatch = z.infer<typeof ArticleBatchSchema>;

export const ArticleFaqSchema = z.object({
  q: z.string().min(4),
  a: z.string().refine(
    (val) => (val.match(/[\u4e00-\u9fff]/g) || []).length >= 50,
    { message: 'FAQ answer must contain at least 50 Chinese characters' }
  ),
});
export type ArticleFaq = z.infer<typeof ArticleFaqSchema>;

export const ArticleSectionSchema = z.object({
  heading: z.string().min(2),
  paragraphs: z.array(z.string().min(10)).min(1),
  bullets: z.array(z.string().min(2)).min(1).optional(),
});
export type ArticleSection = z.infer<typeof ArticleSectionSchema>;

export const ArticleComparisonTableSchema = z
  .object({
    caption: z.string().min(2),
    columns: z.array(z.string().min(1)).min(2),
    rows: z.array(z.array(z.string())).min(1),
  })
  .refine(
    (tbl) => tbl.rows.every((row) => row.length === tbl.columns.length),
    { message: 'Every comparisonTable row must match columns length' }
  );
export type ArticleComparisonTable = z.infer<typeof ArticleComparisonTableSchema>;

export const ArticleInternalLinkSchema = z.object({
  label: z.string().min(2),
  href: z.string().min(1).startsWith('/'),
  note: z.string().min(4),
});
export type ArticleInternalLink = z.infer<typeof ArticleInternalLinkSchema>;

export const ArticleEntrySchema = z.object({
  id: z.string().min(1),
  batch: ArticleBatchSchema,
  shard: z.number().int().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  title: z.string().min(6),
  seoTitle: z.string().min(6),
  metaDescription: z.string().min(20),
  primaryKeyword: z.string().min(2),
  searchIntent: z.string().min(2),
  pillar: z.string().min(2),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  readingMinutes: z.number().int().min(3).max(25),
  keyTakeaways: z.array(z.string().min(6)).min(3),
  aeoDirectAnswer: z.string().min(40),
  comparisonTable: ArticleComparisonTableSchema.optional(),
  sections: z.array(ArticleSectionSchema).min(4),
  relatedBrands: z.array(z.string().min(1)),
  internalLinks: z.array(ArticleInternalLinkSchema).min(2),
  faqs: z.array(ArticleFaqSchema).length(10),
});
export type ArticleEntry = z.infer<typeof ArticleEntrySchema>;

export const ArticleShardSchema = z.object({
  shardLabel: z.string().min(1),
  articles: z.array(ArticleEntrySchema),
});
export type ArticleShard = z.infer<typeof ArticleShardSchema>;

// Load only verified, merged shard files (`task-*-shard-*.json`) so unmerged drafts never publish prematurely.
const rawShardModules = import.meta.glob('./articles/task-*-shard-*.json', { eager: true });

function unwrapModule(mod: unknown): unknown {
  if (mod && typeof mod === 'object' && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}

function loadPublishedArticles(): ArticleEntry[] {
  const entries = Object.entries(rawShardModules).sort(([a], [b]) => a.localeCompare(b));
  const collected: ArticleEntry[] = [];

  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const seenTitles = new Set<string>();
  const seenSeoTitles = new Set<string>();

  for (const [filePath, rawMod] of entries) {
    const parsedShard = ArticleShardSchema.safeParse(unwrapModule(rawMod));
    if (!parsedShard.success) {
      throw new Error(
        `Invalid article shard JSON at ${filePath}: ${parsedShard.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')}`
      );
    }

    for (const article of parsedShard.data.articles) {
      if (seenIds.has(article.id)) {
        throw new Error(`Article invariant violation: Duplicate article id "${article.id}" in ${filePath}.`);
      }
      if (seenSlugs.has(article.slug)) {
        throw new Error(`Article invariant violation: Duplicate article slug "${article.slug}" in ${filePath}.`);
      }
      if (seenTitles.has(article.title)) {
        throw new Error(`Article invariant violation: Duplicate article title "${article.title}" in ${filePath}.`);
      }
      if (seenSeoTitles.has(article.seoTitle)) {
        throw new Error(`Article invariant violation: Duplicate article seoTitle "${article.seoTitle}" in ${filePath}.`);
      }

      seenIds.add(article.id);
      seenSlugs.add(article.slug);
      seenTitles.add(article.title);
      seenSeoTitles.add(article.seoTitle);
      collected.push(article);
    }
  }

  return collected.sort((a, b) => a.id.localeCompare(b.id));
}

export const PUBLISHED_ARTICLES: ArticleEntry[] = loadPublishedArticles();

export function getPublishedArticleBySlug(slug: string): ArticleEntry | undefined {
  return PUBLISHED_ARTICLES.find((article) => article.slug === slug);
}

export function getPublishedArticlesByBatch(batch: ArticleBatch): ArticleEntry[] {
  return PUBLISHED_ARTICLES.filter((article) => article.batch === batch);
}
