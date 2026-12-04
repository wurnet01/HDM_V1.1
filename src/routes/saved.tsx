import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listSaved } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { PostCard } from "@/components/hdm/post-card";
import { EmptyState, PageTitle, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/saved")({ component: SavedPage });

function SavedPage() {
  const query = useQuery({ queryKey: ["saved"], queryFn: () => listSaved() });
  return (
    <Shell>
      <PageTitle title="Saved" sub="Posts you chose to keep." />
      {query.isLoading ? <div className="panel h-40 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data && query.data.length === 0 ? (
        <EmptyState title="Nothing saved" body="Open the menu on a post and choose Save. It will stay here." />
      ) : null}
      <div className="space-y-4">{query.data?.map((post) => <PostCard key={post.id} post={post} />)}</div>
    </Shell>
  );
}
