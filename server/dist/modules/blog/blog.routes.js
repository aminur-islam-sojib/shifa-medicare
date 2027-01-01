import { Router } from "express";
import { getBlogById, getBlogs } from "./blog.service.js";
export function createBlogRouter() {
    const router = Router();
    router.get("/", async (req, res) => {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 12);
        const result = await getBlogs({ page, limit });
        res.status(200).json(result);
    });
    router.get("/:id", async (req, res) => {
        const blog = await getBlogById(String(req.params.id));
        res.status(200).json(blog);
    });
    return router;
}
//# sourceMappingURL=blog.routes.js.map