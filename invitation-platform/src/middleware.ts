import { defineMiddleware } from "astro:middleware";
import { authMiddlewareHandler } from "@/services/auth/middleware";

export const onRequest = defineMiddleware(authMiddlewareHandler);
