import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { searchAll } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { PostCard } from "@/components/hdm/post-card";
import { Avatar, ConnectButton, PageTitle, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [text, setText] = useState(q);
  const [debounced, setDebounced] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(text.trim());
      void navigate({ search: { q: text.trim() }, replace: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, navigate]);
  const query = useQuery({
    queryKey: ["search", debounced],
    enabled: debounced.length >= 2,
    queryFn: () => searchAll({ data: { q: debounced } }),
  });
  return (
    <Shell>
      <PageTitle title="Search" sub="People, posts, and communities that actually exist." />
      <input className="field mb-4" value={text} placeholder="Search HDM" aria-label="Search" onChange={(event) => setText(event.target.value)} />
      {debounced.length < 2 ? <p className="text-muted">Type at least two characters.</p> : null}
      {query.isLoading ? <div className="panel h-32 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data && query.data.users.length + query.data.posts.length + query.data.communities.length === 0 ? (
        <p className="text-muted">No matches for “{debounced}”.</p>
      ) : null}
      {query.data?.users.length ? (
        <section className="mb-6">
          <h2 className="mb-2 font-semibold">People</h2>
          <ul className="space-y-2">
            {query.data.users.map((person) => (
              <li key={person.userId} className="panel flex items-center gap-3 p-3">
                <Link to="/u/$username" params={{ username: person.username }}><Avatar user={person} /></Link>
                <div className="min-w-0 flex-1">
                  <Link to="/u/$username" params={{ username: person.username }} className="font-semibold">{person.displayName}</Link>
                  <p className="text-sm text-muted">@{person.username}</p>
                </div>
                <ConnectButton userId={person.userId} relation={person.relation} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {query.data?.communities.length ? (
        <section className="mb-6">
          <h2 className="mb-2 font-semibold">Communities</h2>
          <ul className="space-y-2">
            {query.data.communities.map((community) => (
              <li key={community.id}>
                <Link to="/communities/$slug" params={{ slug: community.slug }} className="panel block p-3">
                  <span className="font-semibold">{community.name}</span>
                  <span className="ml-2 text-sm text-muted">{community.memberCount} members</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="space-y-4">
        {query.data?.posts.map((post) => <PostCard key={post.id} post={post} />)}
      </div>
    </Shell>
  );
}
