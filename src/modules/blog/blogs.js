"use server";

import { serverApiFetch } from "@/infrastructure/lib/server-api";

export async function getBlogs({ page = 1, limit = 12 } = {}) {
  const safePage = page > 0 ? page : 1;
  const safeLimit = limit > 0 ? limit : 6;
  const params = new URLSearchParams({
    page: String(safePage),
    limit: String(safeLimit),
  });

  return serverApiFetch(`/api/blogs?${params.toString()}`, {
    forwardCookies: false,
    next: { revalidate: 10 },
  });
}

export async function getBlogById(blogId) {
  if (!blogId) {
    throw new Error("Invalid Blog ID");
  }

  return serverApiFetch(`/api/blogs/${encodeURIComponent(blogId)}`, {
    forwardCookies: false,
    next: { revalidate: 10 },
  });
}
