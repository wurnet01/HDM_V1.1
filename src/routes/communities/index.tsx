import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { createCommunity, joinCommunity, listCommunities } from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import { Shell } from "@/components/hdm/shell";
import { EmptyState, PageTitle, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/communities/")({ component: CommunitiesPage });

function CommunitiesPage() {
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["communities"], queryFn: () => listCommunities() });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Shell>
      <div className="mb-4 flex items-end justify-between gap-3">
        <PageTitle title="Communities" sub="Small circles you can actually join." />
        <button type="button" className="btn btn-primary mb-4" onClick={() => setOpen((value) => !value)}>New</button>
      </div>
      {open ? (
        <form
          className="panel mb-4 space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            void createCommunity({ data: { name, description } })
              .then((result) => {
                toast.success("Community created");
                void queryClient.invalidateQueries({ queryKey: ["communities"] });
                void navigate({ to: "/communities/$slug", params: { slug: result.slug } });
              })
              .catch((error: unknown) => toast.error(errorText(error)))
              .finally(() => setBusy(false));
          }}
        >
          <input className="field" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
          <textarea className="field" placeholder="What is this community about?" value={description} onChange={(event) => setDescription(event.target.value)} />
          <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "Creating…" : "Create"}</button>
        </form>
      ) : null}
      {query.isLoading ? <div className="panel h-32 animate-pulse" /> : null}
      {query.data && query.data.length === 0 ? <EmptyState title="No communities yet" body="Create the first one. Membership is stored, not simulated." /> : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {query.data?.map((community) => (
          <li key={community.id} className="panel p-4">
            <Link to="/communities/$slug" params={{ slug: community.slug }} className="font-display text-2xl">{community.name}</Link>
            <p className="mt-1 line-clamp-3 text-sm text-muted">{community.description || "No description yet."}</p>
            <p className="mt-2 text-xs text-faint tabular-nums">{community.memberCount} members</p>
            <div className="mt-3">
              {community.joined ? (
                <Link to="/communities/$slug" params={{ slug: community.slug }} className="btn btn-ghost">Open</Link>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void joinCommunity({ data: { id: community.id, leave: false } })
                      .then(() => queryClient.invalidateQueries())
                      .catch((error: unknown) => toast.error(errorText(error)));
                  }}
                >
                  Join
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
