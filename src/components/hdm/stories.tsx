import { Link } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { createStory, deleteStory, getStoryDetail, replyStory, setReaction, viewStory } from "@/lib/social/api";
import { fileToMedia } from "@/lib/media";
import { queryClient } from "@/lib/query";
import { REACTIONS, type ReactionKind, type StoryCard, type StoryDetail } from "@/lib/social/types";
import { useBootstrap } from "@/components/hdm/data";
import { Avatar, Modal, ReactionGlyph, TimeAgo, errorText, reactionLabel } from "@/components/hdm/ui";

const BACKGROUNDS: Record<string, string> = {
  violet: "linear-gradient(160deg, #2a2158, #7c6bff 55%, #3aa0ff)",
  ocean: "linear-gradient(160deg, #072038, #145a8a, #3aa0ff)",
  dusk: "linear-gradient(160deg, #1a1030, #4c2d73, #c46b8a)",
  ember: "linear-gradient(160deg, #2a120c, #8a3a22, #f0b429)",
  forest: "linear-gradient(160deg, #071810, #14583a, #3dcc9a)",
};

export function StoriesBar({ initialAuthor = "" }: { initialAuthor?: string }) {
  const boot = useBootstrap();
  const [createOpen, setCreateOpen] = useState(false);
  const [authorId, setAuthorId] = useState<string | null>(initialAuthor || null);
  const me = boot.data?.me;
  const rings = boot.data?.stories ?? [];
  const mine = rings.find((ring) => ring.mine);

  useEffect(() => {
    if (initialAuthor) setAuthorId(initialAuthor);
  }, [initialAuthor]);

  if (!me) return null;

  return (
    <>
      <div className="panel flex gap-4 overflow-x-auto p-4">
        <div className="w-20 shrink-0 text-center">
          <button type="button" className="relative mx-auto block" onClick={() => (mine ? setAuthorId(me.userId) : setCreateOpen(true))} aria-label="Your story">
            <span className={mine?.hasUnseen || !mine ? "story-ring unseen grid" : "story-ring grid"}>
              <Avatar user={me} className="h-16 w-16 ring-2 ring-bg" />
            </span>
            <span
              className="absolute right-0 bottom-1 grid h-7 w-7 place-items-center rounded-full bg-accent text-bg"
              onClick={(event) => {
                event.stopPropagation();
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
            </span>
          </button>
          <p className="mt-2 truncate text-xs">Your story</p>
        </div>
        {rings.filter((ring) => !ring.mine).map((ring) => (
          <button key={ring.author.userId} type="button" className="w-20 shrink-0 text-center" onClick={() => setAuthorId(ring.author.userId)}>
            <span className={ring.hasUnseen ? "story-ring unseen mx-auto grid w-fit" : "story-ring mx-auto grid w-fit"}>
              <Avatar user={ring.author} className="h-16 w-16 ring-2 ring-bg" />
            </span>
            <p className="mt-2 truncate text-xs">{ring.author.displayName.split(" ")[0]}</p>
          </button>
        ))}
      </div>
      {createOpen ? <StoryCreator onClose={() => setCreateOpen(false)} /> : null}
      {authorId ? <StoryViewer authorId={authorId} onClose={() => setAuthorId(null)} /> : null}
    </>
  );
}

function StoryCreator({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<"image" | "text" | "video">("image");
  const [caption, setCaption] = useState("");
  const [bg, setBg] = useState("violet");
  const [audience, setAudience] = useState<"friends" | "public">("friends");
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function publish() {
    setBusy(true);
    try {
      await createStory({ data: { kind, mediaUrl, caption, bg, audience } });
      toast.success("Story is live for 24 hours");
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Create story" onClose={onClose} wide>
      <div className="mb-3 flex gap-2">
        {(["image", "video", "text"] as const).map((item) => (
          <button key={item} type="button" className={`btn ${kind === item ? "btn-primary" : "btn-ghost"}`} onClick={() => { setKind(item); setMediaUrl(null); }}>
            {item === "image" ? "Photo" : item === "video" ? "Video" : "Text"}
          </button>
        ))}
      </div>
      {kind === "text" ? (
        <div className="grid min-h-56 place-items-center rounded-3xl p-6 text-center" style={{ background: BACKGROUNDS[bg] }}>
          <textarea className="w-full bg-transparent text-center text-2xl font-semibold text-on-primary outline-none" placeholder="Type a story" value={caption} maxLength={280} onChange={(event) => setCaption(event.target.value)} />
        </div>
      ) : (
        <label className="grid min-h-56 cursor-pointer place-items-center overflow-hidden rounded-3xl border border-dashed border-line bg-surface">
          {mediaUrl ? (
            kind === "image" ? <img src={mediaUrl} alt="" className="max-h-80 w-full object-contain" /> : <video src={mediaUrl} className="max-h-80 w-full" controls />
          ) : (
            <span className="text-muted">Choose a file to preview</span>
          )}
          <input
            type="file"
            accept={kind === "video" ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp,image/gif"}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setProgress(0.1);
              void fileToMedia(file, setProgress)
                .then((media) => {
                  setMediaUrl(media.url);
                  setKind(media.kind);
                })
                .catch((error: unknown) => toast.error(errorText(error)))
                .finally(() => setProgress(null));
            }}
          />
        </label>
      )}
      {progress !== null ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg">
          <div className="h-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      ) : null}
      {kind !== "text" ? (
        <input className="field mt-3" placeholder="Caption" value={caption} maxLength={280} onChange={(event) => setCaption(event.target.value)} />
      ) : (
        <div className="mt-3 flex gap-2">
          {Object.keys(BACKGROUNDS).map((name) => (
            <button key={name} type="button" aria-label={name} className="h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-bg-2" style={{ background: BACKGROUNDS[name], outline: bg === name ? "2px solid var(--color-ink)" : undefined }} onClick={() => setBg(name)} />
          ))}
        </div>
      )}
      <label className="mt-3 flex items-center gap-2 text-sm text-muted">
        <select className="field w-auto" value={audience} onChange={(event) => setAudience(event.target.value as "friends" | "public")}>
          <option value="friends">Friends</option>
          <option value="public">Public</option>
        </select>
        Private accounts always stay friends-only.
      </label>
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn btn-primary" disabled={busy || (kind === "text" ? !caption.trim() : !mediaUrl)} onClick={() => void publish()}>{busy ? "Publishing…" : "Publish story"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function StoryViewer({ authorId, onClose }: { authorId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<StoryDetail | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let gone = false;
    setDetail(null);
    setIndex(0);
    setError(null);
    void getStoryDetail({ data: { authorId } })
      .then((next) => {
        if (!gone) setDetail(next);
      })
      .catch((err: unknown) => {
        if (!gone) setError(errorText(err));
      });
    return () => {
      gone = true;
    };
  }, [authorId]);

  const item = detail?.items[index];

  useEffect(() => {
    if (!item) return;
    setProgress(0);
    void viewStory({ data: { id: item.id } }).catch(() => undefined);
  }, [item?.id]);

  useEffect(() => {
    if (!item || paused || item.kind === "video") return;
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const value = Math.min(1, (now - started) / 6500);
      setProgress(value);
      if (value >= 1) {
        if (detail && index < detail.items.length - 1) setIndex(index + 1);
        else onClose();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [item?.id, paused, index, detail, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") setIndex((value) => Math.min((detail?.items.length ?? 1) - 1, value + 1));
      if (event.key === "ArrowLeft") setIndex((value) => Math.max(0, value - 1));
      if (event.key === " ") {
        event.preventDefault();
        setPaused((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) video.pause();
    else void video.play().catch(() => undefined);
  }, [paused, item?.id]);

  async function react(kind: ReactionKind) {
    if (!item) return;
    try {
      await setReaction({ data: { targetType: "story", targetId: item.id, kind } });
      toast.success(reactionLabel(kind));
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-story bg-bg text-ink" role="dialog" aria-modal="true" aria-label="Story">
      <button type="button" className="absolute inset-y-0 left-0 z-10 w-1/3" aria-label="Previous story" onClick={() => setIndex((value) => Math.max(0, value - 1))} />
      <button type="button" className="absolute inset-y-0 right-0 z-10 w-1/3" aria-label="Next story" onClick={() => {
        if (!detail) return;
        if (index < detail.items.length - 1) setIndex(index + 1);
        else onClose();
      }} />
      <div className="relative mx-auto flex h-full max-w-lg flex-col px-3 py-4">
        <div className="relative z-20 flex gap-1">
          {(detail?.items ?? [{ id: 0 }]).map((bar, barIndex) => (
            <span key={bar.id} className="h-1 flex-1 overflow-hidden rounded-full bg-line">
              <span
                className="block h-full bg-ink"
                style={{ width: barIndex < index ? "100%" : barIndex === index ? `${progress * 100}%` : "0%" }}
              />
            </span>
          ))}
        </div>
        <div className="relative z-20 mt-3 flex items-center gap-3">
          {detail ? (
            <Link to="/u/$username" params={{ username: detail.author.username }} onClick={onClose}>
              <Avatar user={detail.author} className="h-10 w-10" />
            </Link>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{detail?.author.displayName ?? "Story"}</p>
            {item ? <p className="text-xs text-muted"><TimeAgo iso={item.createdAt} /></p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Resume" : "Pause"}>
            {paused ? "Play" : "Pause"}
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close story">
            <X />
          </button>
        </div>
        <div
          className="relative z-0 mt-4 grid min-h-0 flex-1 place-items-center overflow-hidden rounded-3xl"
          style={{ background: item?.kind === "text" ? BACKGROUNDS[item.bg] ?? BACKGROUNDS.violet : item ? "#000" : undefined }}
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
        >
          {error ? <p className="px-6 text-center">{error}</p> : null}
          {!detail && !error ? <p className="text-muted">Opening story…</p> : null}
          {item?.kind === "text" ? <p className="px-8 text-center text-3xl font-semibold">{item.caption}</p> : null}
          {item?.kind === "image" && item.mediaUrl ? <img src={item.mediaUrl} alt="" className="absolute inset-0 h-full w-full object-contain" /> : null}
          {item?.kind === "video" && item.mediaUrl ? (
            <video
              ref={videoRef}
              src={item.mediaUrl}
              className="absolute inset-0 h-full w-full object-contain"
              autoPlay
              playsInline
              onEnded={() => {
                if (detail && index < detail.items.length - 1) setIndex(index + 1);
                else onClose();
              }}
            />
          ) : null}
          {item && item.kind !== "text" && item.caption ? (
            <p className="absolute right-4 bottom-4 left-4 rounded-2xl bg-bg/70 px-3 py-2 text-sm">{item.caption}</p>
          ) : null}
        </div>
        {item ? (
          <div className="relative z-20 mt-3 space-y-2">
            <div className="flex justify-center gap-2">
              {REACTIONS.map((kind) => (
                <button key={kind} type="button" aria-label={reactionLabel(kind)} onClick={() => void react(kind)}>
                  <ReactionGlyph kind={kind} className="h-8 w-8" />
                </button>
              ))}
            </div>
            {detail?.mine ? (
              <div className="flex items-center justify-between text-sm text-muted">
                <span className="tabular-nums">{item.viewCount} {item.viewCount === 1 ? "view" : "views"}</span>
                <button
                  type="button"
                  className="btn btn-danger min-h-10"
                  onClick={() => {
                    void deleteStory({ data: { id: item.id } })
                      .then(async () => {
                        toast.success("Story deleted");
                        await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
                        onClose();
                      })
                      .catch((err: unknown) => toast.error(errorText(err)));
                  }}
                >
                  Delete
                </button>
              </div>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const body = reply.trim();
                  if (!body) return;
                  void replyStory({ data: { id: item.id, body } })
                    .then(() => {
                      setReply("");
                      toast.success("Reply sent");
                    })
                    .catch((err: unknown) => toast.error(errorText(err)));
                }}
              >
                <input className="field" placeholder="Reply to story" value={reply} onChange={(event) => setReply(event.target.value)} />
                <button className="btn btn-primary" type="submit">Send</button>
              </form>
            )}
            {detail?.mine && detail.replies.length > 0 ? (
              <ul className="max-h-28 overflow-auto text-sm">
                {detail.replies.map((entry) => (
                  <li key={entry.id} className="py-1">
                    <span className="font-semibold">{entry.author.displayName}: </span>
                    {entry.body}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export type { StoryCard };
