import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { friendAction, getProfile, openConversation } from "@/lib/social/api";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Shell } from "@/components/hdm/shell";
import { PostCard } from "@/components/hdm/post-card";
import { StoriesBar } from "@/components/hdm/stories";
import { Avatar, ConnectButton, EmptyState, errorText } from "@/components/hdm/ui";
import { queryClient } from "@/lib/query";

export const Route = createFileRoute("/u/$username")({
  component: ProfilePage,
});

function ProfilePage() {
  const { username } = Route.useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["profile", username],
    queryFn: () => getProfile({ data: { username } }),
  });
  const profile = query.data?.profile;
  return (
    <Shell>
      {query.isLoading ? <div className="panel h-64 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data === null ? <EmptyState title="No such profile" body="That username isn't registered." /> : null}
      {profile && query.data?.hidden ? (
        <EmptyState
          title="Profile unavailable"
          body={profile.relation === "blocked" ? "You blocked this account. Unblock them if you want the profile back." : "This account isn't available."}
          action={
            profile.relation === "blocked" ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void friendAction({ data: { userId: profile.userId, action: "unblock" } })
                    .then(() => queryClient.invalidateQueries())
                    .catch((error: unknown) => toast.error(errorText(error)));
                }}
              >
                Unblock
              </button>
            ) : undefined
          }
        />
      ) : null}
      {profile && !query.data?.hidden ? (
        <div className="space-y-4">
          <section className="panel overflow-hidden">
            {profile.coverUrl ? (
              <img src={profile.coverUrl} alt="" className="h-44 w-full object-cover sm:h-56" />
            ) : (
              <div className="h-44 bg-gradient-to-r from-primary to-accent sm:h-56" />
            )}
            <div className="px-4 pb-5">
              <div className="-mt-10 flex flex-wrap items-end justify-between gap-3">
                <Avatar user={profile} className="h-24 w-24 ring-4 ring-surface" />
                <div className="flex flex-wrap gap-2">
                  {profile.relation === "self" ? (
                    <Link to="/settings" search={{ tab: "profile" }} className="btn btn-primary">Edit profile</Link>
                  ) : (
                    <>
                      <ConnectButton userId={profile.userId} relation={profile.relation} />
                      {profile.relation !== "blocked" ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            void openConversation({ data: { userId: profile.userId } })
                              .then((result) => navigate({ to: "/messages/$conversationId", params: { conversationId: String(result.id) } }))
                              .catch((error: unknown) => toast.error(errorText(error)));
                          }}
                        >
                          Message
                        </button>
                      ) : null}
                      {profile.relation !== "blocked" ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            if (!confirm(`Block ${profile.displayName}?`)) return;
                            void friendAction({ data: { userId: profile.userId, action: "block" } })
                              .then(() => queryClient.invalidateQueries())
                              .catch((error: unknown) => toast.error(errorText(error)));
                          }}
                        >
                          Block
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
              <h1 className="mt-3 font-display text-4xl">{profile.displayName}</h1>
              <p className="text-muted">@{profile.username}</p>
              {profile.bio ? <p className="mt-3 max-w-2xl whitespace-pre-wrap">{profile.bio}</p> : null}
              <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
                {profile.location ? <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{profile.location}</span> : null}
                {profile.website ? <a className="linkish" href={profile.website} target="_blank" rel="noreferrer noopener">{profile.website.replace(/^https?:\/\//, "")}</a> : null}
                <span className="tabular-nums">{profile.friendCount} friends</span>
                <span className="tabular-nums">{profile.postCount} posts</span>
              </div>
            </div>
          </section>
          {profile.restricted ? (
            <EmptyState title="This account is private" body="Posts and stories stay hidden until they accept your friend request." action={<ConnectButton userId={profile.userId} relation={profile.relation} />} />
          ) : (
            <>
              {profile.relation === "self" || profile.storyCount > 0 ? <StoriesBar /> : null}
              {query.data?.posts.length ? query.data.posts.map((post) => <PostCard key={post.id} post={post} />) : (
                <EmptyState title="No posts yet" body={profile.relation === "self" ? "Your first post will live here." : "They haven't posted yet."} />
              )}
            </>
          )}
        </div>
      ) : null}
    </Shell>
  );
}
