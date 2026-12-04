import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listFriendBoard } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { Avatar, ConnectButton, EmptyState, PageTitle, errorText } from "@/components/hdm/ui";

const tabs = ["people", "requests", "friends", "sent"] as const;

export const Route = createFileRoute("/friends")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: tabs.includes(search.tab as (typeof tabs)[number]) ? (search.tab as (typeof tabs)[number]) : "people",
  }),
  component: FriendsPage,
});

function FriendsPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const query = useQuery({
    queryKey: ["friends", tab],
    queryFn: () => listFriendBoard({ data: { tab } }),
  });
  const people = query.data && "people" in query.data ? query.data.people : [];
  return (
    <Shell>
      <PageTitle title="Friends" sub="Requests, people you may know, and the people already connected to you." />
      <div className="panel mb-4 flex flex-wrap gap-2 p-2">
        {tabs.map((item) => (
          <button
            key={item}
            type="button"
            className={`btn min-h-10 capitalize ${tab === item ? "btn-primary" : "btn-ghost"}`}
            onClick={() => void navigate({ search: { tab: item } })}
          >
            {item === "people" ? "Discover" : item}
          </button>
        ))}
      </div>
      {query.isLoading ? <div className="panel h-40 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {!query.isLoading && people.length === 0 ? (
        <EmptyState
          title={tab === "requests" ? "No requests waiting" : "No one here yet"}
          body="HDM only lists registered accounts. Invite someone to join, then they'll be discoverable."
        />
      ) : (
        <ul className="space-y-3">
          {people.map((person) => (
            <li key={person.userId} className="panel flex flex-wrap items-center gap-3 p-4">
              <Link to="/u/$username" params={{ username: person.username }}>
                <Avatar user={person} />
              </Link>
              <div className="min-w-0 flex-1">
                <Link to="/u/$username" params={{ username: person.username }} className="font-semibold">
                  {person.displayName}
                </Link>
                <p className="text-sm text-muted">
                  @{person.username}
                  {person.mutuals > 0 ? ` · ${person.mutuals} mutual` : ""}
                </p>
              </div>
              <ConnectButton userId={person.userId} relation={person.relation} />
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
