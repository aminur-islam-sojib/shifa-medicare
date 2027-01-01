import { API_SERVER_URL } from "@/lib/urls";

export const dynamic = "force-dynamic";

type BlogPost = {
  _id?: string;
  id?: string;
  title?: string;
  summary?: string;
  category?: string;
  author?: string;
};

async function fetchBlogs(): Promise<BlogPost[]> {
  try {
    const res = await fetch(`${API_SERVER_URL}/api/blogs?limit=12`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.blogs)
      ? data.blogs
      : Array.isArray(data?.data)
        ? data.data
        : [];
  } catch {
    return [];
  }
}

export default async function BlogsPage() {
  const posts = await fetchBlogs();

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
        Health Blog
      </h1>
      <p className="mt-2 text-slate-600">
        Practical guides written by SHIFA clinicians and emergency teams.
      </p>

      {posts.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
          No articles loaded right now. Make sure the API server is running on{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            {API_SERVER_URL}
          </code>
          .
        </div>
      ) : (
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <article
              key={post.id || post._id || post.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
                {post.category || "Health"}
              </span>
              <h2 className="mt-3 text-lg font-bold text-slate-900">
                {post.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {post.summary || "Read practical health guidance from our specialists."}
              </p>
              <p className="mt-4 text-xs font-medium text-slate-400">
                {post.author || "Shifa Care Team"}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
