import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteCommunity, getCommunity, joinCommunity } from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import { Composer } from "@/components/hdm/composer";
import { PostCard } from "@/components/hdm/post-card";
import { Shell } from "@/components/hdm/shell";
import { Avatar, EmptyState, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/communities/$slug")({ component: CommunityPage });

function CommunityPage() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["community", slug], queryFn: () => getCommunity({ data: { slug } }) });
  const community = query.data;
  return (
    <Shell>
      <Link to="/communities" className="mb-3 inline-block text-sm font-semibold text-accent">All communities</Link>
      {query.isLoading ? <div className="panel h-40 animate-pulse" /> : null}
      {query.data === null ? <EmptyState title="Community not found" body="That circle doesn't exist." /> : null}
      {community ? (
        <div className="space-y-4">
          <section className="panel p-5">
            <h1 className="font-display text-4xl">{community.name}</h1>
            <p className="mt-2 max-w-2xl text-muted">{community.description || "No description yet."}</p>
            <p className="mt-2 text-sm text-faint tabular-nums">{community.memberCount} members</p>
            <div className="mt-4 flex gap-2">
              {community.owner ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    if (!confirm("Delete this community and its posts?")) return;
                    void deleteCommunity({ data: { id: community.id } })
                      .then(() => navigate({ to: "/communities" }))
                      .catch((error: unknown) => toast.error(errorText(error)));
                  }}
                >
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    void joinCommunity({ data: { id: community.id, leave: community.joined } })
                      .then(() => queryClient.invalidateQueries())
                      .catch((error: unknown) => toast.error(errorText(error)));
                  }}
                >
                  {community.joined ? "Leave" : "Join"}
                </button>
              )}
            </div>
            <ul className="mt-4 flex flex-wrap gap-2">
              {community.members.map((member) => (
                <li key={member.userId}>
                  <Link to="/u/$username" params={{ username: member.username }} aria-label={member.displayName}>
                    <Avatar user={member} className="h-9 w-9" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {community.joined ? (
            <>
              <Composer communityId={community.id} />
              {community.posts.length === 0 ? <EmptyState title="No posts in this circle" body="Be the first to share something here." /> : community.posts.map((post) => <PostCard key={post.id} post={post} />)}
            </>
          ) : (
            <EmptyState title="Join to see posts" body="Posts in a community stay with its members." />
          )}
        </div>
      ) : null}
    </Shell>
  );
}
