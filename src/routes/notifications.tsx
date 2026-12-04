import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listNotifications, markNotifications } from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import { Shell } from "@/components/hdm/shell";
import { Avatar, EmptyState, PageTitle, TimeAgo, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
});

function NotificationsPage() {
  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listNotifications(),
    refetchInterval: 8_000,
  });
  return (
    <Shell>
      <div className="mb-4 flex items-end justify-between gap-3">
        <PageTitle title="Notifications" sub="Friend requests, reactions, comments, replies, and messages." />
        <button
          type="button"
          className="btn btn-ghost mb-4"
          onClick={() => {
            void markNotifications({ data: { id: null } }).then(() => queryClient.invalidateQueries());
          }}
        >
          Mark all read
        </button>
      </div>
      {query.isLoading ? <div className="panel h-40 animate-pulse" /> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      {query.data && query.data.length === 0 ? (
        <EmptyState title="You're all caught up" body="When someone reacts, replies, or writes to you, it will land here." />
      ) : null}
      <ul className="space-y-2">
        {query.data?.map((item) => (
          <li key={item.id}>
            <a
              href={item.link}
              className={`panel flex items-center gap-3 p-3 ${item.read ? "opacity-70" : ""}`}
              onClick={() => {
                if (!item.read) void markNotifications({ data: { id: item.id } }).then(() => queryClient.invalidateQueries());
              }}
            >
              <Avatar user={item.actor} className="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p>{item.body}</p>
                <p className="text-xs text-muted"><TimeAgo iso={item.createdAt} /></p>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
