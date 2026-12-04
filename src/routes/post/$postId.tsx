import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getPostById } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { PostCard } from "@/components/hdm/post-card";
import { errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/post/$postId")({
  component: PostPage,
});

function PostPage() {
  const { postId } = Route.useParams();
  const id = Number(postId);
  const query = useQuery({
    queryKey: ["post", id],
    enabled: Number.isInteger(id) && id > 0,
    queryFn: () => getPostById({ data: { id } }),
  });
  return (
    <Shell>
      <Link to="/" search={{ story: "" }} className="mb-3 inline-block text-sm font-semibold text-accent">Back to feed</Link>
      {!Number.isInteger(id) ? <p>That post link is invalid.</p> : null}
      {query.isLoading ? <div className="panel h-48 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data ? <PostCard post={query.data} onChange={() => query.refetch()} /> : null}
    </Shell>
  );
}
