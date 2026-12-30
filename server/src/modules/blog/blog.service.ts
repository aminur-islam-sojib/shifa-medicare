import { ObjectId } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";

export interface BlogListItem {
  _id: string;
  title: string;
  description: string;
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
  tags?: string[];
  description: string;
  views?: number;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export async function getBlogs({
  page = 1,
  limit = 12,
}: {
  page?: number;
  limit?: number;
} = {}): Promise<BlogListResponse> {
  const blogsCollection = await dbConnect(collections.BLOGS);

  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 6;
  const skip = (safePage - 1) * safeLimit;

  const [blogs, total] = await Promise.all([
    blogsCollection
      .find(
        { status: "published" },
        {
          projection: {
            title: 1,
            description: 1,
          },
        },
      )
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .toArray(),
    blogsCollection.countDocuments({ status: "published" }),
  ]);

  const serializedBlogs: BlogListItem[] = blogs.map((blog) => ({
    _id: blog._id.toString(),
    title: blog.title,
    description: blog.description,
  }));

  return {
    data: serializedBlogs,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function getBlogById(blogId: string): Promise<BlogDetail> {
  if (!blogId || !ObjectId.isValid(blogId)) {
    throw new HttpError(400, "Invalid Blog ID");
  }

  const blogsCollection = await dbConnect(collections.BLOGS);

  const blog = await blogsCollection.findOne(
    { _id: new ObjectId(blogId), status: "published" },
    {
      projection: {
        title: 1,
        tags: 1,
        description: 1,
        views: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    },
  );

  if (!blog) {
    throw new HttpError(404, "Blog not found");
  }

  return {
    _id: blog._id.toString(),
    title: blog.title,
    tags: blog.tags,
    description: blog.description,
    views: blog.views,
    createdAt:
      blog.createdAt instanceof Date
        ? blog.createdAt.toISOString()
        : blog.createdAt,
    updatedAt:
      blog.updatedAt instanceof Date
        ? blog.updatedAt.toISOString()
        : blog.updatedAt,
  };
}
