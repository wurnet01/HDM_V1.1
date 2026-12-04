import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bookmark, MessageCircle, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  addComment,
  deleteComment,
  deletePost,
  listComments,
  listConversations,
  listFriendBoard,
  listReactors,
  openConversation,
  sendMessage,
  setReaction,
  setSaved,
  updateComment,
  updatePost,
  createPost,
  reportContent,
} from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import { FEELINGS, REACTIONS, type Comment, type Post, type ReactionKind, type Visibility } from "@/lib/social/types";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Avatar, BodyText, Modal, ReactionGlyph, TimeAgo, copyText, errorText, reactionLabel } from "@/components/hdm/ui";
import { useUI } from "@/lib/ui-store";

export function PostCard({ post: incoming, onChange }: { post: Post; onChange?: () => void }) {
  const { user } = useCurrentUserState();
  const [post, setPost] = useState(incoming);
  const [gone, setGone] = useState(false);
  useEffect(() => setPost(incoming), [incoming]);
  const mine = user?.id === post.author.userId;
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(post.body);
  const [feeling, setFeeling] = useState(post.feeling ?? "");
  const [location, setLocation] = useState(post.location ?? "");
  const [visibility, setVisibility] = useState<Visibility>(post.visibility);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reaction, setReactionState] = useState<ReactionKind | null>(post.myReaction);
  const [counts, setCounts] = useState(post.reactions);
  const [saved, setSavedState] = useState(post.saved);
  const [picker, setPicker] = useState(false);
  const [commentExtra, setCommentExtra] = useState(0);
  const pressTimer = useRef<number | null>(null);
  const held = useRef(false);

  useEffect(() => setCommentExtra(0), [post.id, post.commentCount]);

  useEffect(() => {
    setReactionState(post.myReaction);
    setCounts(post.reactions);
    setSavedState(post.saved);
  }, [post]);

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  async function react(kind: ReactionKind | null) {
    const previous = reaction;
    const next = previous === kind ? null : kind;
    setReactionState(next);
    setCounts((current) => {
      const copy = { ...current };
      if (previous) copy[previous] = Math.max(0, copy[previous] - 1);
      if (next) copy[next] += 1;
      return copy;
    });
    setPicker(false);
    try {
      const result = await setReaction({ data: { targetType: "post", targetId: post.id, kind } });
      setReactionState(result.kind);
    } catch (error) {
      setReactionState(previous);
      setCounts(post.reactions);
      toast.error(errorText(error));
    }
  }

  async function saveToggle() {
    const next = !saved;
    setSavedState(next);
    try {
      await setSaved({ data: { id: post.id, saved: next } });
      toast.success(next ? "Saved" : "Removed from saved");
      await queryClient.invalidateQueries({ queryKey: ["saved"] });
    } catch (error) {
      setSavedState(!next);
      toast.error(errorText(error));
    }
  }

  async function saveEdit() {
    try {
      const updated = await updatePost({
        data: { id: post.id, body, feeling: feeling || null, location: location || null, visibility },
      });
      setPost(updated);
      setEditing(false);
      toast.success("Post updated");
      useUI.getState().bumpFeed();
      onChange?.();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function remove() {
    try {
      await deletePost({ data: { id: post.id } });
      toast.success("Post deleted");
      setConfirmDelete(false);
      setGone(true);
      useUI.getState().bumpFeed();
      onChange?.();
      await queryClient.invalidateQueries();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "HDM", text: post.body.slice(0, 140), url });
        return;
      }
    } catch {
      /* user cancelled or share unavailable — fall through to copy */
    }
    try {
      await copyText(url);
      toast.success("Link copied");
    } catch (error) {
      toast.error(errorText(error));
    }
    setMenu(false);
  }

  if (gone) return null;

  const shownComments = post.commentCount + commentExtra;

  return (
    <article className="panel p-4">
      <header className="flex items-start gap-3">
        <Link to="/u/$username" params={{ username: post.author.username }}>
          <Avatar user={post.author} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to="/u/$username" params={{ username: post.author.username }} className="font-semibold">
            {post.author.displayName}
          </Link>
          <p className="text-sm text-muted">
            <Link to="/post/$postId" params={{ postId: String(post.id) }}>
              <TimeAgo iso={post.createdAt} />
            </Link>
            {post.edited ? " · Edited" : ""}
            {" · "}
            {post.visibility === "public" ? "Public" : post.visibility === "friends" ? "Friends" : "Only me"}
            {post.feeling ? ` · Feeling ${post.feeling}` : ""}
            {post.location ? ` · ${post.location}` : ""}
          </p>
        </div>
        <div className="relative">
          <button type="button" className="icon-btn" aria-label="Post actions" aria-expanded={menu} onClick={() => setMenu((value) => !value)}>
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {menu ? (
            <div className="menu-card absolute right-0 z-menu w-52 p-1">
              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-surface" onClick={() => void saveToggle()}>
                <Bookmark className="h-4 w-4" /> {saved ? "Unsave" : "Save"}
              </button>
              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-surface" onClick={() => void copyLink()}>
                <Share2 className="h-4 w-4" /> Copy link
              </button>
              {mine ? (
                <>
                  <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-surface" onClick={() => { setEditing(true); setMenu(false); }}>
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-bad hover:bg-surface" onClick={() => { setConfirmDelete(true); setMenu(false); }}>
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                </>
              ) : (
                <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-surface" onClick={() => { setReportOpen(true); setMenu(false); }}>
                  Report
                </button>
              )}
            </div>
          ) : null}
        </div>
      </header>

      {editing ? (
        <div className="mt-3 space-y-2">
          <textarea className="field min-h-24" value={body} onChange={(event) => setBody(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <select className="field w-auto" value={feeling} onChange={(event) => setFeeling(event.target.value)}>
              <option value="">No feeling</option>
              {FEELINGS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <input className="field w-auto" value={location} placeholder="Location" onChange={(event) => setLocation(event.target.value)} />
            <select className="field w-auto" value={visibility} onChange={(event) => setVisibility(event.target.value as Visibility)}>
              <option value="public">Public</option>
              <option value="friends">Friends</option>
              <option value="only_me">Only me</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void saveEdit()}>Save</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : post.body ? (
        <div className="mt-3">
          <BodyText text={post.body} />
        </div>
      ) : null}

      {post.media.length > 0 ? <MediaGrid media={post.media} /> : null}
      {post.shared ? <SharedEmbed shared={post.shared} /> : null}

      <div className="mt-3 flex items-center justify-between text-sm text-muted">
        <button type="button" className="flex items-center gap-1" onClick={() => setReactorsOpen(true)} disabled={total === 0}>
          {REACTIONS.filter((kind) => counts[kind] > 0).slice(0, 3).map((kind) => (
            <ReactionGlyph key={kind} kind={kind} className="h-5 w-5" />
          ))}
          <span className="tabular-nums">{total > 0 ? total : ""}</span>
        </button>
        <button type="button" onClick={() => setCommentsOpen(true)}>
          {shownComments > 0 ? `${shownComments} comments` : ""}
        </button>
        <span className="tabular-nums">{post.shareCount > 0 ? `${post.shareCount} shares` : ""}</span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1 border-t border-line pt-2">
        <div
          className="relative"
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setPicker(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setPicker(false);
          }}
        >
          {picker ? (
            <div className="reaction-pop absolute bottom-full left-0 mb-2">
              {REACTIONS.map((kind) => (
                <button key={kind} type="button" className="rounded-full p-1 hover:scale-110" aria-label={reactionLabel(kind)} onClick={() => void react(kind)}>
                  <ReactionGlyph kind={kind} />
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost w-full"
            onPointerDown={(event) => {
              if (event.pointerType === "mouse") return;
              held.current = false;
              if (pressTimer.current) window.clearTimeout(pressTimer.current);
              pressTimer.current = window.setTimeout(() => {
                held.current = true;
                setPicker(true);
              }, 380);
            }}
            onPointerUp={() => {
              if (pressTimer.current) window.clearTimeout(pressTimer.current);
            }}
            onPointerCancel={() => {
              if (pressTimer.current) window.clearTimeout(pressTimer.current);
            }}
            onClick={() => {
              if (held.current) {
                held.current = false;
                return;
              }
              setPicker(false);
              void react(reaction === "like" ? null : "like");
            }}
          >
            {reaction ? <ReactionGlyph kind={reaction} className="h-5 w-5" /> : null}
            {reaction ? reactionLabel(reaction) : "Like"}
          </button>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setCommentsOpen(true)}>
          <MessageCircle className="h-4 w-4" /> Comment
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setShareOpen(true)}>
          <Share2 className="h-4 w-4" /> Share
        </button>
      </div>

      {commentsOpen ? <Comments postId={post.id} onDelta={(delta) => setCommentExtra((count) => count + delta)} /> : null}
      {shareOpen ? <ShareDialog post={post} onClose={() => setShareOpen(false)} /> : null}
      {reportOpen ? (
        <ReportDialog
          title="Report post"
          targetType="post"
          targetKey={String(post.id)}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
      {reactorsOpen ? <Reactors targetType="post" targetId={post.id} onClose={() => setReactorsOpen(false)} /> : null}
      {confirmDelete ? (
        <Modal title="Delete post?" onClose={() => setConfirmDelete(false)}>
          <p className="text-muted">This permanently removes the post, its comments, and its reactions.</p>
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn btn-danger" onClick={() => void remove()}>Delete</button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </Modal>
      ) : null}
    </article>
  );
}

function MediaGrid({ media }: { media: Post["media"] }) {
  if (media.length === 1) {
    const item = media[0];
    return item.kind === "image" ? (
      <img src={item.url} alt="" className="mt-3 max-h-[36rem] w-full rounded-2xl object-contain bg-bg" />
    ) : (
      <video src={item.url} controls className="mt-3 max-h-[36rem] w-full rounded-2xl bg-bg" />
    );
  }
  return (
    <div className="mt-3 grid grid-cols-2 gap-1 overflow-hidden rounded-2xl">
      {media.map((item) =>
        item.kind === "image" ? (
          <img key={item.id} src={item.url} alt="" className="aspect-square w-full object-cover" />
        ) : (
          <video key={item.id} src={item.url} controls className="aspect-square w-full object-cover" />
        ),
      )}
    </div>
  );
}

function SharedEmbed({ shared }: { shared: NonNullable<Post["shared"]> }) {
  if (shared.unavailable) {
    return <div className="mt-3 rounded-2xl border border-line px-4 py-3 text-sm text-muted">Original post is unavailable.</div>;
  }
  return (
    <Link to="/post/$postId" params={{ postId: String(shared.id) }} className="mt-3 block rounded-2xl border border-line p-3">
      <div className="flex items-center gap-2">
        <Avatar user={shared.author} className="h-8 w-8" />
        <div>
          <p className="font-semibold">{shared.author.displayName}</p>
          <p className="text-xs text-muted"><TimeAgo iso={shared.createdAt} /></p>
        </div>
      </div>
      {shared.body ? <p className="mt-2 line-clamp-4 whitespace-pre-wrap">{shared.body}</p> : null}
      {shared.media[0]?.kind === "image" ? <img src={shared.media[0].url} alt="" className="mt-2 max-h-64 w-full rounded-xl object-cover" /> : null}
    </Link>
  );
}

function Comments({ postId, onDelta }: { postId: number; onDelta?: (delta: number) => void }) {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Comment[]>([]);
  const [more, setMore] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const seenOffsets = useRef(new Set<number>());
  const query = useQuery({
    queryKey: ["comments", postId, offset],
    queryFn: () => listComments({ data: { postId, offset } }),
  });

  useEffect(() => {
    if (!query.data) return;
    if (offset === 0) {
      seenOffsets.current = new Set([0]);
      setItems(query.data.comments);
    } else if (!seenOffsets.current.has(offset)) {
      seenOffsets.current.add(offset);
      setItems((current) => [...current, ...query.data.comments]);
    }
    setMore(query.data.nextOffset);
  }, [query.data, offset]);

  async function submit(parentId: number | null, body: string, clear: () => void) {
    const trimmed = body.trim();
    if (!trimmed) {
      toast.error("Write a comment first");
      return;
    }
    setBusy(true);
    try {
      const comment = await addComment({ data: { postId, parentId, body: trimmed } });
      setItems((current) => {
        if (!parentId) return [comment, ...current];
        return current.map((item) => (item.id === parentId ? { ...item, replies: [...item.replies, comment] } : item));
      });
      clear();
      onDelta?.(1);
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(null, text, () => setText(""));
        }}
      >
        <input className="field" placeholder="Write a comment" value={text} onChange={(event) => setText(event.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "…" : "Send"}
        </button>
      </form>
      {query.isLoading && items.length === 0 ? <p className="text-sm text-muted">Loading comments…</p> : null}
      {query.isError ? <p className="text-sm text-bad">{errorText(query.error)}</p> : null}
      {items.map((comment) => (
        <CommentRow key={comment.id} comment={comment} busy={busy} onReply={(body, clear) => submit(comment.id, body, clear)} onRemove={(id) => {
          const parent = items.find((item) => item.id === id);
          const removed = parent ? 1 + parent.replies.length : 1;
          setItems((current) => current.flatMap((item) => {
            if (item.id === id) return [];
            return [{ ...item, replies: item.replies.filter((reply) => reply.id !== id) }];
          }));
          onDelta?.(-removed);
        }} onLocal={(next) => {
          setItems((current) => current.map((item) => (item.id === next.id ? next : { ...item, replies: item.replies.map((reply) => (reply.id === next.id ? next : reply)) })));
        }} />
      ))}
      {more !== null ? (
        <button type="button" className="text-sm font-semibold text-accent" onClick={() => setOffset(more)}>
          Load more comments
        </button>
      ) : null}
    </div>
  );
}

function CommentRow({
  comment,
  busy,
  onReply,
  onLocal,
  onRemove,
}: {
  comment: Comment;
  busy: boolean;
  onReply: (body: string, clear: () => void) => Promise<void>;
  onLocal: (comment: Comment) => void;
  onRemove: (id: number) => void;
}) {
  const { user } = useCurrentUserState();
  const mine = user?.id === comment.author.userId;
  const [reply, setReply] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [showReplies, setShowReplies] = useState(true);
  const [reaction, setLocal] = useState(comment.myReaction);

  async function react(kind: ReactionKind) {
    const previous = reaction;
    setLocal(previous === kind ? null : kind);
    try {
      const result = await setReaction({ data: { targetType: "comment", targetId: comment.id, kind } });
      setLocal(result.kind);
    } catch (error) {
      setLocal(previous);
      toast.error(errorText(error));
    }
  }

  return (
    <div className="flex gap-2">
      <Link to="/u/$username" params={{ username: comment.author.username }}>
        <Avatar user={comment.author} className="h-8 w-8" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl bg-surface-2 px-3 py-2">
          <Link to="/u/$username" params={{ username: comment.author.username }} className="text-sm font-semibold">
            {comment.author.displayName}
          </Link>
          {editing ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void updateComment({ data: { id: comment.id, body: draft } })
                  .then(() => {
                    onLocal({ ...comment, body: draft, edited: true });
                    setEditing(false);
                  })
                  .catch((error: unknown) => toast.error(errorText(error)));
              }}
            >
              <input className="field mt-1" value={draft} onChange={(event) => setDraft(event.target.value)} />
            </form>
          ) : (
            <p className="whitespace-pre-wrap text-sm">{comment.body}</p>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-3 px-2 text-xs text-muted">
          <TimeAgo iso={comment.createdAt} />
          {comment.edited ? <span>Edited</span> : null}
          <button type="button" onClick={() => void react("like")}>{reaction === "like" ? "Liked" : "Like"}</button>
          <button type="button" onClick={() => void react("love")}>{reaction === "love" ? "Loved" : "Love"}</button>
          {!comment.parentId ? (
            <button type="button" onClick={() => setOpen((value) => !value)}>Reply</button>
          ) : null}
          {mine ? (
            <>
              <button type="button" onClick={() => setEditing((value) => !value)}>Edit</button>
              <button
                type="button"
                onClick={() => {
                  void deleteComment({ data: { id: comment.id } })
                    .then(() => onRemove(comment.id))
                    .catch((error: unknown) => toast.error(errorText(error)));
                }}
              >
                Delete
              </button>
            </>
          ) : null}
        </div>
        {open ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void onReply(reply, () => {
                setReply("");
                setOpen(false);
              });
            }}
          >
            <input className="field" placeholder="Write a reply" value={reply} onChange={(event) => setReply(event.target.value)} />
            <button className="btn btn-primary" disabled={busy} type="submit">Reply</button>
          </form>
        ) : null}
        {comment.replies.length > 0 ? (
          <div className="mt-2">
            <button type="button" className="text-xs font-semibold text-accent" onClick={() => setShowReplies((value) => !value)}>
              {showReplies ? "Hide" : "Show"} {comment.replies.length} {comment.replies.length === 1 ? "reply" : "replies"}
            </button>
            {showReplies ? (
              <div className="mt-2 space-y-2">
                {comment.replies.map((replyItem) => (
                  <CommentRow key={replyItem.id} comment={replyItem} busy={busy} onReply={onReply} onLocal={onLocal} onRemove={onRemove} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ShareDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const convos = useQuery({ queryKey: ["conversations"], queryFn: () => listConversations() });
  const friends = useQuery({ queryKey: ["friends", "friends"], queryFn: () => listFriendBoard({ data: { tab: "friends" } }) });

  async function copy() {
    try {
      await copyText(`${window.location.origin}/post/${post.id}`);
      toast.success("Link copied");
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function nativeShare() {
    const url = `${window.location.origin}/post/${post.id}`;
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({ title: "HDM", url, text: post.body.slice(0, 140) });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      await copy();
    }
  }

  async function reshare() {
    setBusy(true);
    try {
      await createPost({
        data: {
          body: note,
          feeling: null,
          location: null,
          visibility: "public",
          communityId: null,
          sharedPostId: post.id,
          media: [],
        },
      });
      toast.success("Shared to your feed");
      useUI.getState().bumpFeed();
      await queryClient.invalidateQueries();
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function toConversation(conversationId: number) {
    try {
      await sendMessage({ data: { conversationId, otherId: null, body: note, sharedPostId: post.id } });
      toast.success("Sent in chat");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function toFriend(userId: string) {
    try {
      const opened = await openConversation({ data: { userId } });
      await sendMessage({ data: { conversationId: opened.id, otherId: null, body: note, sharedPostId: post.id } });
      toast.success("Sent");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <Modal title="Share" onClose={onClose} wide>
      <textarea className="field min-h-20" placeholder="Say something about this" value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void reshare()}>Share on HDM</button>
        <button type="button" className="btn btn-ghost" onClick={() => void copy()}>Copy link</button>
        <button type="button" className="btn btn-ghost" onClick={() => void nativeShare()}>Share sheet</button>
      </div>
      <h3 className="mt-4 font-semibold">Send in a conversation</h3>
      <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
        {convos.data?.map((conversation) => (
          <li key={conversation.id}>
            <button type="button" className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-surface" onClick={() => void toConversation(conversation.id)}>
              <Avatar user={conversation.other} className="h-8 w-8" />
              {conversation.other.displayName}
            </button>
          </li>
        ))}
        {friends.data && "people" in friends.data
          ? friends.data.people.map((person) => (
              <li key={person.userId}>
                <button type="button" className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-surface" onClick={() => void toFriend(person.userId)}>
                  <Avatar user={person} className="h-8 w-8" />
                  {person.displayName}
                </button>
              </li>
            ))
          : null}
        {!convos.data?.length && !friends.data ? <li className="text-sm text-muted">No conversations yet.</li> : null}
      </ul>
    </Modal>
  );
}

export function ReportDialog({
  title,
  targetType,
  targetKey,
  onClose,
}: {
  title: string;
  targetType: string;
  targetKey: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("spam");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          void reportContent({ data: { targetType, targetKey, reason, note } })
            .then(() => {
              toast.success("Report sent");
              onClose();
            })
            .catch((error: unknown) => toast.error(errorText(error)))
            .finally(() => setBusy(false));
        }}
      >
        {["spam", "harassment", "hate", "nudity", "violence", "other"].map((item) => (
          <label key={item} className="flex items-center gap-2 capitalize">
            <input type="radio" name="reason" checked={reason === item} onChange={() => setReason(item)} />
            {item}
          </label>
        ))}
        <textarea className="field" placeholder="Add context (optional)" value={note} onChange={(event) => setNote(event.target.value)} />
        <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "Sending…" : "Submit report"}</button>
      </form>
    </Modal>
  );
}

function Reactors({ targetType, targetId, onClose }: { targetType: "post" | "comment" | "story"; targetId: number; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["reactors", targetType, targetId],
    queryFn: () => listReactors({ data: { targetType, targetId } }),
  });
  return (
    <Modal title="Reactions" onClose={onClose}>
      {query.isLoading ? <p className="text-muted">Loading…</p> : null}
      {query.isError ? <p className="text-bad">{errorText(query.error)}</p> : null}
      <ul className="space-y-2">
        {query.data?.map((row) => (
          <li key={row.user.userId} className="flex items-center gap-2">
            <ReactionGlyph kind={row.kind} className="h-6 w-6" />
            <Link to="/u/$username" params={{ username: row.user.username }} className="font-semibold" onClick={onClose}>
              {row.user.displayName}
            </Link>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export function Feed({
  filter,
  communityId,
}: {
  filter?: "foryou" | "friends" | "recent";
  communityId?: number;
}) {
  const feedTick = useUI((state) => state.feedTick);
  const [mode, setMode] = useState<"foryou" | "friends" | "recent">(filter ?? "recent");
  const [pages, setPages] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestId = useRef(0);

  async function load(reset: boolean, start: string | null, which: typeof mode) {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const { getFeed } = await import("@/lib/social/api");
      const page = await getFeed({ data: { filter: which, cursor: start } });
      if (request !== requestId.current) return;
      const filtered = communityId ? page.posts.filter((post) => post.communityId === communityId) : page.posts;
      setPages((current) => (reset ? filtered : [...current, ...filtered]));
      setNext(page.nextCursor);
      setCursor(start);
    } catch (err) {
      if (request !== requestId.current) return;
      setError(errorText(err));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    void load(true, null, mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, communityId, feedTick]);

  return (
    <div className="space-y-4">
      {filter ? null : (
        <div className="panel flex p-1">
          {(["foryou", "friends", "recent"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`flex-1 rounded-full py-2 text-sm font-semibold ${mode === item ? "bg-surface-2 text-ink" : "text-muted"}`}
              onClick={() => setMode(item)}
            >
              {item === "foryou" ? "For you" : item === "friends" ? "Friends" : "Recent"}
            </button>
          ))}
        </div>
      )}
      {pages.map((post) => (
        <PostCard key={post.id} post={post} onChange={() => void load(true, null, mode)} />
      ))}
      {loading ? <div className="panel h-40 animate-pulse" /> : null}
      {error ? <p className="text-bad">{error}</p> : null}
      {!loading && pages.length === 0 ? (
        <div className="panel px-6 py-10 text-center">
          <h2 className="font-display text-2xl">Nothing here yet</h2>
          <p className="mt-2 text-muted">Posts from real people will show up once someone publishes. Your own post is the fastest way to start.</p>
        </div>
      ) : null}
      {next && !loading ? (
        <button type="button" className="btn btn-ghost w-full" onClick={() => void load(false, next, mode)}>
          Load more
        </button>
      ) : null}
      <span className="sr-only">{cursor}</span>
    </div>
  );
}
