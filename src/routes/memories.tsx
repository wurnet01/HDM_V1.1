import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listMemories } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { PostCard } from "@/components/hdm/post-card";
import { EmptyState, PageTitle, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/memories")({ component: MemoriesPage });

function MemoriesPage() {
  const query = useQuery({ queryKey: ["memories"], queryFn: () => listMemories() });
  return (
    <Shell>
      <PageTitle title="Memories" sub="Your posts from this day in earlier years. Nothing is filled in for you." />
      {query.isLoading ? <div className="panel h-40 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data && query.data.length === 0 ? (
        <EmptyState title="No memories for today" body="When a post of yours is at least a year old and matches today's date, it will appear here." />
      ) : null}
      <div className="space-y-4">{query.data?.map((post) => <PostCard key={post.id} post={post} />)}</div>
    </Shell>
  );
}
