import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { friendAction } from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import type { PublicUser, ReactionKind, Relation } from "@/lib/social/types";
import { cn } from "@/lib/cn";
import { toast } from "sonner";

export function errorText(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong";
}

export async function copyText(value: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    /* fall through to the textarea path */
  }
  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();
  const ok = document.execCommand("copy");
  input.remove();
  if (!ok) throw new Error("Could not copy that link");
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return (parts.map((part) => part[0]).join("") || "?").toUpperCase();
}

export function Avatar({
  user,
  className = "h-11 w-11",
}: {
  user: Pick<PublicUser, "displayName" | "avatarUrl">;
  className?: string;
}) {
  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt="" className={cn("rounded-full object-cover", className)} />;
  }
  return (
    <span className={cn("grid place-items-center rounded-full bg-surface-2 text-sm font-semibold text-ink", className)}>
      {initials(user.displayName)}
    </span>
  );
}

export function TimeAgo({ iso }: { iso: string }) {
  const [label, setLabel] = useState("just now");
  useEffect(() => {
    const update = () => setLabel(formatDistanceToNow(new Date(iso), { addSuffix: true }));
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, [iso]);
  return (
    <time dateTime={iso} className="text-faint">
      {label}
    </time>
  );
}

export function activeLabel(iso: string | null) {
  if (!iso) return null;
  const delta = Date.now() - new Date(iso).getTime();
  if (delta < 3 * 60 * 1000) return "Active";
  return null;
}

const REACTION_LABEL: Record<ReactionKind, string> = {
  like: "Like",
  love: "Love",
  care: "Care",
  haha: "Haha",
  wow: "Wow",
  sad: "Sad",
  angry: "Angry",
};

export function reactionLabel(kind: ReactionKind) {
  return REACTION_LABEL[kind];
}

export function ReactionGlyph({ kind, className = "h-7 w-7" }: { kind: ReactionKind; className?: string }) {
  const fill = `var(--color-${kind})`;
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill={fill} />
      {kind === "like" && <path d="M10 15.5 14.2 20 22 11" fill="none" stroke="#06101f" strokeWidth="2.4" strokeLinecap="round" />}
      {kind === "love" && <path d="M16 22s-6.2-3.7-6.2-8A3.3 3.3 0 0 1 16 12a3.3 3.3 0 0 1 6.2 2c0 4.3-6.2 8-6.2 8z" fill="#fff" />}
      {kind === "care" && (
        <>
          <circle cx="12" cy="14" r="1.3" fill="#3a2508" />
          <circle cx="20" cy="14" r="1.3" fill="#3a2508" />
          <path d="M12 19c1.2 1.4 6.8 1.4 8 0" fill="none" stroke="#3a2508" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === "haha" && (
        <>
          <path d="M10 13c.8-1.4 2-1.4 2.6 0M19.2 13c.8-1.4 2-1.4 2.6 0" stroke="#3a2508" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          <path d="M11 18.5c1.4 2.4 8.6 2.4 10 0" fill="#fff" />
        </>
      )}
      {kind === "wow" && (
        <>
          <circle cx="12" cy="14" r="1.4" fill="#3a2508" />
          <circle cx="20" cy="14" r="1.4" fill="#3a2508" />
          <circle cx="16" cy="20" r="2.2" fill="#3a2508" />
        </>
      )}
      {kind === "sad" && (
        <>
          <circle cx="12" cy="14" r="1.3" fill="#1b1444" />
          <circle cx="20" cy="14" r="1.3" fill="#1b1444" />
          <path d="M12 21c1.3-1.6 6.7-1.6 8 0" fill="none" stroke="#1b1444" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === "angry" && (
        <>
          <path d="M9 12.5 14 14M23 12.5 18 14" stroke="#3a0d0d" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="12.2" cy="15.2" r="1.2" fill="#3a0d0d" />
          <circle cx="19.8" cy="15.2" r="1.2" fill="#3a0d0d" />
          <path d="M12 21.5c1.2-1.5 6.8-1.5 8 0" fill="none" stroke="#3a0d0d" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function BodyText({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  const re = /https?:\/\/[^\s]+|@[a-zA-Z0-9_]{3,24}|#[a-zA-Z0-9_]{2,30}/g;
  let last = 0;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const token = match[0];
    if (token.startsWith("http")) {
      nodes.push(
        <a key={index} href={token} target="_blank" rel="noreferrer noopener" className="linkish break-all">
          {token}
        </a>,
      );
    } else if (token.startsWith("@")) {
      nodes.push(
        <Link key={index} to="/u/$username" params={{ username: token.slice(1) }} className="linkish">
          {token}
        </Link>,
      );
    } else {
      nodes.push(
        <Link key={index} to="/search" search={{ q: token }} className="linkish">
          {token}
        </Link>,
      );
    }
    last = index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <p className="whitespace-pre-wrap break-words text-[1.02rem] leading-relaxed">{nodes}</p>;
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel px-6 py-10 text-center">
      <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-surface-2 ring-1 ring-line" />
      <h2 className="font-display text-2xl text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-muted">{body}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="presentation">
      <button type="button" className="absolute inset-0 bg-bg/75" aria-label="Close dialog" onClick={onClose} />
      <div className={cn("modal-card relative max-h-[88vh] w-full overflow-auto p-5", wide ? "max-w-xl" : "max-w-md")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl">{title}</h2>
          <button type="button" className="btn btn-ghost min-h-10 px-3" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className="mb-4">
      <h1 className="font-display text-4xl tracking-tight">{title}</h1>
      {sub ? <p className="mt-1 text-muted">{sub}</p> : null}
    </header>
  );
}

export function ConnectButton({ userId, relation }: { userId: string; relation: Relation }) {
  const [rel, setRel] = useState(relation);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRel(relation), [relation]);

  async function run(action: "request" | "accept" | "reject" | "cancel" | "unfriend" | "block" | "unblock") {
    setBusy(true);
    try {
      const result = await friendAction({ data: { userId, action } });
      setRel(result.relation);
      await queryClient.invalidateQueries();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (rel === "self") return null;
  if (rel === "friends") {
    return (
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run("unfriend")}>
        Friends
      </button>
    );
  }
  if (rel === "outgoing") {
    return (
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run("cancel")}>
        Cancel request
      </button>
    );
  }
  if (rel === "incoming") {
    return (
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run("accept")}>
          Confirm
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run("reject")}>
          Decline
        </button>
      </div>
    );
  }
  if (rel === "blocked") {
    return (
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run("unblock")}>
        Unblock
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run("request")}>
      Add friend
    </button>
  );
}
