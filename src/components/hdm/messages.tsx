import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteMessage, getThread, listConversations, searchMessages, sendMessage } from "@/lib/social/api";
import type { ChatMessage } from "@/lib/social/types";
import { queryClient } from "@/lib/query";
import { Shell } from "@/components/hdm/shell";
import { Avatar, EmptyState, TimeAgo, errorText } from "@/components/hdm/ui";

export function MessagesScreen({ conversationId }: { conversationId?: number }) {
  const [q, setQ] = useState("");
  const list = useQuery({
    queryKey: ["conversations"],
    queryFn: () => listConversations(),
    refetchInterval: 5_000,
  });
  const found = useQuery({
    queryKey: ["message-search", q],
    enabled: q.trim().length >= 2,
    queryFn: () => searchMessages({ data: { q: q.trim() } }),
  });
  const visible = (list.data ?? []).filter((item) => {
    if (q.trim().length < 2) return true;
    return item.other.displayName.toLowerCase().includes(q.trim().toLowerCase()) || item.other.username.toLowerCase().includes(q.trim().toLowerCase());
  });
  return (
    <Shell>
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className={conversationId ? "hidden lg:block" : ""}>
          <h1 className="font-display mb-3 text-4xl">Messages</h1>
          <input className="field mb-3" placeholder="Search conversations" value={q} aria-label="Search conversations" onChange={(event) => setQ(event.target.value)} />
          {list.isLoading ? <div className="panel h-32 animate-pulse" /> : null}
          {list.isError ? <p className="text-bad">{errorText(list.error)}</p> : null}
          {!list.isLoading && visible.length === 0 ? (
            <EmptyState title="No conversations" body="Message someone from their profile. Only real accounts appear here." />
          ) : (
            <ul className="space-y-2">
              {visible.map((item) => (
                <li key={item.id}>
                  <Link to="/messages/$conversationId" params={{ conversationId: String(item.id) }} className="panel flex items-center gap-3 p-3">
                    <Avatar user={item.other} className="h-11 w-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">{item.other.displayName}</span>
                        {item.unread > 0 ? <span className="rounded-full bg-accent px-2 text-xs font-bold text-bg tabular-nums">{item.unread}</span> : null}
                      </span>
                      <span className="block truncate text-sm text-muted">{item.lastMine ? "You: " : ""}{item.lastBody}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {found.data && found.data.length > 0 ? (
            <div className="mt-4">
              <h2 className="mb-2 text-sm font-semibold text-muted">In messages</h2>
              <ul className="space-y-2">
                {found.data.map((hit) => (
                  <li key={hit.id}>
                    <Link to="/messages/$conversationId" params={{ conversationId: String(hit.conversationId) }} className="block rounded-xl px-2 py-1 text-sm hover:bg-surface">
                      {hit.body}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
        <section className={!conversationId ? "hidden lg:block" : ""}>
          {conversationId ? <Thread id={conversationId} /> : (
            <EmptyState title="Pick a conversation" body="Your chats stay on the left. Open one to keep talking." />
          )}
        </section>
      </div>
    </Shell>
  );
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const map = new Map<number, ChatMessage>();
  for (const message of current) map.set(message.id, message);
  for (const message of incoming) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.id - b.id);
}

function Thread({ id }: { id: number }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [olderExhausted, setOlderExhausted] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ["thread", id],
    queryFn: () => getThread({ data: { id, before: null } }),
    refetchInterval: 4_000,
  });

  useEffect(() => {
    setHistory([]);
    setOlderExhausted(false);
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
  }, [id]);

  useEffect(() => {
    if (!query.data) return;
    setHistory((current) => mergeMessages(current, query.data.messages));
  }, [query.data]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [history.at(-1)?.id]);

  const messages = history;

  async function loadEarlier() {
    const oldest = messages[0];
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const page = await getThread({ data: { id, before: oldest.id } });
      setHistory((current) => mergeMessages(page.messages, current));
      if (!page.hasMore || page.messages.length === 0) setOlderExhausted(true);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setLoadingOlder(false);
    }
  }

  return (
    <div className="panel flex h-[70vh] flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link to="/messages" className="text-sm font-semibold text-accent lg:hidden">Back</Link>
        {query.data?.other ? (
          <Link to="/u/$username" params={{ username: query.data.other.username }} className="flex items-center gap-2 font-semibold">
            <Avatar user={query.data.other} className="h-9 w-9" />
            {query.data.other.displayName}
          </Link>
        ) : (
          <span className="text-muted">Conversation</span>
        )}
      </div>
      <div ref={scroller} className="flex-1 space-y-2 overflow-auto px-4 py-3">
        {query.data?.hasMore && !olderExhausted ? (
          <button type="button" className="btn btn-ghost mx-auto mb-2" disabled={loadingOlder} onClick={() => void loadEarlier()}>
            {loadingOlder ? "Loading…" : "Earlier messages"}
          </button>
        ) : null}
        {query.isLoading ? <p className="text-sm text-muted">Loading messages…</p> : null}
        {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
        {messages.map((message) => (
          <div key={message.id} className={`flex ${message.senderId === query.data?.other?.userId ? "justify-start" : "justify-end"}`}>
            <div className="max-w-[80%] rounded-2xl bg-surface-2 px-3 py-2">
              {message.deleted ? <p className="text-sm text-muted">Message deleted</p> : <p className="whitespace-pre-wrap">{message.body}</p>}
              {message.sharedPostId ? (
                <Link to="/post/$postId" params={{ postId: String(message.sharedPostId) }} className="mt-1 block text-sm font-semibold text-accent">
                  View shared post
                </Link>
              ) : null}
              <div className="mt-1 flex items-center gap-2 text-xs text-faint">
                <TimeAgo iso={message.createdAt} />
                {!message.deleted && message.senderId !== query.data?.other?.userId ? (
                  <button
                    type="button"
                    onClick={() => {
                      void deleteMessage({ data: { id: message.id } })
                        .then(() => query.refetch())
                        .catch((error: unknown) => toast.error(errorText(error)));
                    }}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(event) => {
          event.preventDefault();
          const body = text.trim();
          if (!body) return;
          setBusy(true);
          void sendMessage({ data: { conversationId: id, otherId: null, body, sharedPostId: null } })
            .then((result) => {
              setText("");
              setHistory((current) => mergeMessages(current, [result.message]));
              void queryClient.invalidateQueries({ queryKey: ["conversations"] });
            })
            .catch((error: unknown) => toast.error(errorText(error)))
            .finally(() => setBusy(false));
        }}
      >
        <input className="field" placeholder="Write a message" value={text} onChange={(event) => setText(event.target.value)} />
        <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "…" : "Send"}</button>
      </form>
    </div>
  );
}
