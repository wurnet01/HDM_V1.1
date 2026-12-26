import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/media/$kind/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { serveMedia } = await import("@/lib/social/media.server");
        try {
          return await serveMedia(request, params.kind, params.id);
        } catch (error) {
          console.error("[media]", error);
          return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});
