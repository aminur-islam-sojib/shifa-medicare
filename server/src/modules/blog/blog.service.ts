import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { isMongoObjectId, isUuid } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { blogs } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";

export interface BlogListItem {
  _id: string;
  title: string;
  description: string;
  slug?: string | null;
  category?: string | null;
  coverImage?: string | null;
}

export interface BlogListResponse {
  data: BlogListItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface BlogDetail {
  _id: string;
  title: string;
  slug?: string | null;
  summary?: string | null;
  tags: string[];
  description: string;
  author?: string | null;
  category?: string | null;
  coverImage?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function getBlogs({
  page = 1,
  limit = 12,
}: {
  page?: number;
  limit?: number;
} = {}): Promise<BlogListResponse> {
  const db = getPg();

  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const safeLimit =
    Number.isFinite(limit) && limit > 0
      ? Math.min(Math.floor(limit), 100)
      : 12;
  const offset = (safePage - 1) * safeLimit;

  const publishedFilter = isNotNull(blogs.publishedAt);

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: blogs.id,
        title: blogs.title,
        slug: blogs.slug,
        summary: blogs.summary,
        content: blogs.content,
        category: blogs.category,
        coverImage: blogs.coverImage,
      })
      .from(blogs)
      .where(publishedFilter)
      .orderBy(desc(blogs.publishedAt), desc(blogs.createdAt))
      .limit(safeLimit)
      .offset(offset),
    db.select({ total: count() }).from(blogs).where(publishedFilter),
  ]);

  const total = Number(totalRows[0]?.total ?? 0);

  const data: BlogListItem[] = rows.map((blog) => ({
    _id: blog.id,
    title: blog.title,
    description: blog.summary ?? blog.content,
    slug: blog.slug,
    category: blog.category,
    coverImage: blog.coverImage,
  }));

  return {
    data,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function getBlogById(blogId: string): Promise<BlogDetail> {
  const normalizedId = blogId?.trim();
  if (!normalizedId || (!isUuid(normalizedId) && !isMongoObjectId(normalizedId))) {
    throw new HttpError(400, "Invalid Blog ID");
  }

  const db = getPg();
  const idFilter = isUuid(normalizedId)
    ? eq(blogs.id, normalizedId)
    : eq(blogs.mongoId, normalizedId);

  const [blog] = await db
    .select({
      id: blogs.id,
      title: blogs.title,
      slug: blogs.slug,
      summary: blogs.summary,
      content: blogs.content,
      author: blogs.author,
      category: blogs.category,
      coverImage: blogs.coverImage,
      tags: blogs.tags,
      publishedAt: blogs.publishedAt,
      createdAt: blogs.createdAt,
      updatedAt: blogs.updatedAt,
    })
    .from(blogs)
    .where(and(idFilter, isNotNull(blogs.publishedAt)))
    .limit(1);

  if (!blog) {
    throw new HttpError(404, "Blog not found");
  }

  return {
    _id: blog.id,
    title: blog.title,
    slug: blog.slug,
    summary: blog.summary,
    tags: blog.tags,
    description: blog.content || blog.summary || "",
    author: blog.author,
    category: blog.category,
    coverImage: blog.coverImage,
    publishedAt: blog.publishedAt ? blog.publishedAt.toISOString() : null,
    createdAt: blog.createdAt.toISOString(),
    updatedAt: blog.updatedAt.toISOString(),
  };
}
