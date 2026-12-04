import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  Bookmark,
  Calendar,
  Compass,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { signOut } from "@/lib/auth/client";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { searchAll, touchPresence } from "@/lib/social/api";
import type { Bootstrap, Profile } from "@/lib/social/types";
import { useUI } from "@/lib/ui-store";
import { useBootstrap } from "@/components/hdm/data";
import { Composer } from "@/components/hdm/composer";
import { Avatar, activeLabel, errorText } from "@/components/hdm/ui";
import { cn } from "@/lib/cn";

const subscribe = () => () => {};

function completion(me: Profile) {
  const checks = [me.avatarUrl, me.coverUrl, me.bio, me.location, me.website];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function Shell({ children, rail = false }: { children: ReactNode; rail?: boolean }) {
  const { user, isPending } = useCurrentUserState();
  const boot = useBootstrap();
  const menu = useUI((state) => state.menu);
  const setMenu = useUI((state) => state.setMenu);
  const composer = useUI((state) => state.composer);

  useEffect(() => {
    if (!user) return;
    const ping = () => {
      void touchPresence().catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 45_000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  if (isPending || (user && boot.isLoading)) return <ShellSkeleton />;
  if (!user) return <RedirectToSignIn />;
  if (boot.isError || !boot.data) {
    return (
      <div className="app-bg grid min-h-screen place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-3xl">HDM couldn't load</h1>
          <p className="mt-2 text-muted">{errorText(boot.error)}</p>
          <button type="button" className="btn btn-primary mt-4" onClick={() => boot.refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const data = boot.data;
  return (
    <div className="app-bg">
      <Header data={data} />
      <div className={cn("shell", rail && "shell-rail")}>
        <aside className="hidden lg:block">
          <LeftNav me={data.me} />
        </aside>
        <main className="min-w-0">{children}</main>
        {rail ? (
          <aside className="hidden lg:block">
            <RightRail data={data} />
          </aside>
        ) : null}
      </div>
      <TabBar data={data} />
      {composer ? <Composer modal onDone={() => useUI.getState().closeComposer()} /> : null}
      {menu ? <MobileMenu me={data.me} onClose={() => setMenu(false)} /> : null}
    </div>
  );
}

function Header({ data }: { data: Bootstrap }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [q]);
  const suggestions = useQuery({
    queryKey: ["header-search", debounced],
    enabled: debounced.length >= 2,
    queryFn: () => searchAll({ data: { q: debounced } }),
  });

  return (
    <header className="topbar">
      <div className="mx-auto flex w-[min(1440px,calc(100%-1.25rem))] items-center gap-3 py-3">
        <Link to="/" search={{ story: "" }} className="font-display text-3xl tracking-tight text-ink">
          HDM
        </Link>
        <form
          className="relative hidden min-w-0 flex-1 md:block"
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            void navigate({ to: "/search", search: { q } });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            className="field pl-10"
            placeholder="Search people, posts, communities"
            value={q}
            aria-label="Search HDM"
            onChange={(event) => {
              setQ(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
          />
          {open && debounced.length >= 2 ? (
            <div className="menu-card absolute top-[calc(100%+0.4rem)] z-menu w-full p-2">
              {suggestions.isLoading ? <p className="px-3 py-2 text-sm text-muted">Searching…</p> : null}
              {suggestions.data?.users.slice(0, 5).map((person) => (
                <Link
                  key={person.userId}
                  to="/u/$username"
                  params={{ username: person.username }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-surface"
                  onClick={() => setOpen(false)}
                >
                  <Avatar user={person} className="h-9 w-9" />
                  <span>
                    <span className="block font-semibold">{person.displayName}</span>
                    <span className="block text-sm text-muted">@{person.username}</span>
                  </span>
                </Link>
              ))}
              <button
                type="submit"
                className="mt-1 w-full rounded-xl px-3 py-2 text-left text-sm text-accent hover:bg-surface"
              >
                See all results for “{debounced}”
              </button>
            </div>
          ) : null}
        </form>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/search" search={{ q: "" }} className="icon-btn md:hidden" aria-label="Search">
            <Search className="h-5 w-5" />
          </Link>
          <Link to="/messages" className="icon-btn" aria-label="Messages">
            <MessageCircle className="h-5 w-5" />
            {data.unreadMessages > 0 ? <span className="badge">{data.unreadMessages}</span> : null}
          </Link>
          <Link to="/notifications" className="icon-btn" aria-label="Notifications">
            <Bell className="h-5 w-5" />
            {data.unreadNotifications > 0 ? <span className="badge">{data.unreadNotifications}</span> : null}
          </Link>
          <AccountMenu me={data.me} />
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ me }: { me: Profile }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ top: 0, right: 12 });
  const gate = useSyncExternalStore(subscribe, hasGateSessionMarker, () => false);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setBox({ top: rect.bottom + 8, right: Math.max(12, window.innerWidth - rect.right) });
    };
    place();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  const items = [
    { to: "/u/$username" as const, params: { username: me.username }, label: "My profile", icon: UserRound },
    { to: "/settings" as const, search: { tab: "profile" as const }, label: "Edit profile", icon: Sparkles },
    { to: "/settings" as const, search: { tab: "account" as const }, label: "Settings", icon: Settings },
    { to: "/settings" as const, search: { tab: "privacy" as const }, label: "Privacy and security", icon: Settings },
    { to: "/saved" as const, label: "Saved posts", icon: Bookmark },
    { to: "/help" as const, label: "Help and support", icon: Compass },
  ];

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="flex items-center gap-2 rounded-full py-1 pr-2 pl-1 hover:bg-surface"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar user={me} className="h-10 w-10" />
        <span className="hidden max-w-28 truncate text-sm font-semibold lg:block">{me.displayName}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              role="menu"
              className="menu-card fixed z-menu w-72 p-2"
              style={{ top: box.top, right: box.right }}
            >
              <div className="flex items-center gap-3 px-2 py-2">
                <Avatar user={me} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{me.displayName}</p>
                  <p className="truncate text-sm text-muted">@{me.username}</p>
                </div>
              </div>
              {items.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  params={"params" in item ? item.params : undefined}
                  search={"search" in item ? item.search : undefined}
                  role="menuitem"
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface"
                  onClick={() => setOpen(false)}
                >
                  <item.icon className="h-4 w-4 text-accent" />
                  {item.label}
                </Link>
              ))}
              {gate ? null : (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void signOut("/login").catch((error: unknown) => {
                      setBusy(false);
                      toast.error(errorText(error));
                    });
                  }}
                >
                  <LogOut className="h-4 w-4" />
                  {busy ? "Signing out…" : "Log out"}
                </button>
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function LeftNav({ me }: { me: Profile }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const percent = completion(me);
  const links = [
    { to: "/", label: "Home", icon: Home },
    { to: "/friends", label: "Friends", icon: Users },
    { to: "/communities", label: "Communities", icon: Compass },
    { to: "/saved", label: "Saved", icon: Bookmark },
    { to: "/memories", label: "Memories", icon: Sparkles },
    { to: "/events", label: "Events", icon: Calendar },
    { to: "/messages", label: "Messages", icon: MessageCircle },
  ] as const;
  return (
    <div className="sticky top-24 space-y-4">
      <div className="panel overflow-hidden">
        <div className="h-16 bg-gradient-to-r from-primary to-accent" />
        <div className="-mt-7 px-4 pb-4">
          <Link to="/u/$username" params={{ username: me.username }}>
            <Avatar user={me} className="h-14 w-14 ring-4 ring-surface" />
          </Link>
          <Link to="/u/$username" params={{ username: me.username }} className="mt-2 block font-semibold">
            {me.displayName}
          </Link>
          <p className="text-sm text-muted">@{me.username}</p>
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Profile</span>
              <span className="tabular-nums">{percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-bg">
              <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
          </div>
        </div>
      </div>
      <nav className="panel p-2" aria-label="Shortcuts">
        {links.map((link) => {
          const active = link.to === "/" ? path === "/" : path.startsWith(link.to);
          return (
            <Link
              key={link.to}
              to={link.to}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium",
                active ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <link.icon className="h-4 w-4" />
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function RightRail({ data }: { data: Bootstrap }) {
  return (
    <div className="sticky top-24 space-y-4">
      <section className="panel p-4">
        <h2 className="font-semibold">People you may know</h2>
        {data.suggestions.length === 0 ? (
          <p className="mt-3 text-sm text-muted">When other people join HDM, real suggestions will show up here. Nothing is invented.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.suggestions.slice(0, 4).map((person) => (
              <li key={person.userId} className="flex items-center gap-3">
                <Link to="/u/$username" params={{ username: person.username }}>
                  <Avatar user={person} className="h-10 w-10" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to="/u/$username" params={{ username: person.username }} className="block truncate font-semibold">
                    {person.displayName}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {person.mutuals > 0 ? `${person.mutuals} mutual` : `@${person.username}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link to="/friends" search={{ tab: "people" }} className="mt-3 inline-block text-sm font-semibold text-accent">
          Find people
        </Link>
      </section>
      <section className="panel p-4">
        <h2 className="font-semibold">Trending</h2>
        {data.trending.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Hashtags from real public posts will land here.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.trending.map((trend) => (
              <li key={trend.tag}>
                <Link to="/search" search={{ q: `#${trend.tag}` }} className="block rounded-xl px-2 py-1 hover:bg-surface-2">
                  <span className="font-semibold">#{trend.tag}</span>
                  <span className="ml-2 text-xs text-muted tabular-nums">{trend.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel p-4">
        <h2 className="font-semibold">Communities</h2>
        {data.communities.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No communities yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.communities.map((community) => (
              <li key={community.id}>
                <Link to="/communities/$slug" params={{ slug: community.slug }} className="block rounded-xl px-2 py-1 hover:bg-surface-2">
                  <span className="font-semibold">{community.name}</span>
                  <span className="ml-2 text-xs text-muted tabular-nums">{community.memberCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel p-4">
        <h2 className="font-semibold">Upcoming</h2>
        {data.events.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No upcoming events.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {data.events.map((event) => (
              <li key={event.id}>
                <Link to="/events" className="font-semibold hover:text-accent">
                  {event.title}
                </Link>
                <p className="text-xs text-muted">{new Date(event.startsAt).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel p-4">
        <h2 className="font-semibold">Active friends</h2>
        {data.activeFriends.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Friends show here only after they've actually been on HDM in the last few minutes.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.activeFriends.map((person) => (
              <li key={person.userId} className="flex items-center gap-2">
                <span className="relative">
                  <Avatar user={person} className="h-8 w-8" />
                  <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-good ring-2 ring-surface" />
                </span>
                <span className="text-sm">{person.displayName}</span>
                <span className="text-xs text-good">{activeLabel(person.lastSeenAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TabBar({ data }: { data: Bootstrap }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const openComposer = useUI((state) => state.openComposer);
  const setMenu = useUI((state) => state.setMenu);
  return (
    <nav className="tabbar" aria-label="Primary">
      <Link to="/" search={{ story: "" }} className={cn("grid place-items-center text-xs", path === "/" ? "text-accent" : "text-muted")} aria-label="Home">
        <Home className="h-5 w-5" />
        Home
      </Link>
      <Link to="/friends" search={{ tab: "people" }} className={cn("relative grid place-items-center text-xs", path.startsWith("/friends") ? "text-accent" : "text-muted")} aria-label="Friends">
        <Users className="h-5 w-5" />
        {data.incomingRequests > 0 ? <span className="badge">{data.incomingRequests}</span> : null}
        Friends
      </Link>
      <button type="button" className="grid place-items-center text-xs text-ink" onClick={openComposer} aria-label="Create post">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary">
          <Plus className="h-5 w-5" />
        </span>
      </button>
      <Link to="/notifications" className={cn("grid place-items-center text-xs", path.startsWith("/notifications") ? "text-accent" : "text-muted")} aria-label="Alerts">
        <Bell className="h-5 w-5" />
        Alerts
      </Link>
      <button type="button" className="grid place-items-center text-xs text-muted" onClick={() => setMenu(true)} aria-label="Menu">
        <Menu className="h-5 w-5" />
        Menu
      </button>
    </nav>
  );
}

function MobileMenu({ me, onClose }: { me: Profile; onClose: () => void }) {
  const gate = useSyncExternalStore(subscribe, hasGateSessionMarker, () => false);
  const links = [
    ["/u/$username", "My profile"],
    ["/messages", "Messages"],
    ["/communities", "Communities"],
    ["/events", "Events"],
    ["/saved", "Saved"],
    ["/memories", "Memories"],
    ["/settings", "Settings"],
    ["/help", "Help"],
  ] as const;
  return createPortal(
    <div className="fixed inset-0 z-story">
      <button type="button" className="absolute inset-0 bg-bg/70" aria-label="Close menu" onClick={onClose} />
      <div className="menu-card absolute right-3 bottom-20 left-3 p-3">
        <div className="mb-2 flex items-center gap-3 px-2">
          <Avatar user={me} />
          <div>
            <p className="font-semibold">{me.displayName}</p>
            <p className="text-sm text-muted">@{me.username}</p>
          </div>
        </div>
        {links.map(([to, label]) =>
          to === "/u/$username" ? (
            <Link key={label} to={to} params={{ username: me.username }} className="block rounded-xl px-3 py-3 hover:bg-surface" onClick={onClose}>
              {label}
            </Link>
          ) : (
            <Link key={label} to={to} className="block rounded-xl px-3 py-3 hover:bg-surface" onClick={onClose}>
              {label}
            </Link>
          ),
        )}
        {gate ? null : (
          <button
            type="button"
            className="block w-full rounded-xl px-3 py-3 text-left hover:bg-surface"
            onClick={() => {
              void signOut("/login");
            }}
          >
            Log out
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

function ShellSkeleton() {
  return (
    <div className="app-bg min-h-screen">
      <div className="topbar h-16" />
      <div className="shell shell-rail">
        <div className="panel hidden h-64 animate-pulse lg:block" />
        <div className="space-y-4">
          <div className="panel h-28 animate-pulse" />
          <div className="panel h-40 animate-pulse" />
          <div className="panel h-72 animate-pulse" />
        </div>
        <div className="panel hidden h-80 animate-pulse lg:block" />
      </div>
    </div>
  );
}
