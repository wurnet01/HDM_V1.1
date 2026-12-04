import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth/client";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { friendAction, listBlocked, updateProfile } from "@/lib/social/api";
import { fileToMedia } from "@/lib/media";
import { queryClient } from "@/lib/query";
import { useBootstrap } from "@/components/hdm/data";
import { Shell } from "@/components/hdm/shell";
import { Avatar, PageTitle, errorText } from "@/components/hdm/ui";

const tabs = ["profile", "privacy", "account"] as const;

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: tabs.includes(search.tab as (typeof tabs)[number]) ? (search.tab as (typeof tabs)[number]) : "profile",
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const boot = useBootstrap();
  const session = useCurrentUser();
  const me = boot.data?.me;
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [website, setWebsite] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [isPrivate, setPrivate] = useState(false);
  const [messagePolicy, setPolicy] = useState<"everyone" | "friends">("everyone");
  const [busy, setBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setUsername(me.username);
    setBio(me.bio);
    setLocation(me.location);
    setWebsite(me.website);
    setAvatarUrl(me.avatarUrl);
    setCoverUrl(me.coverUrl);
    setPrivate(me.isPrivate);
    setPolicy(me.messagePolicy);
  }, [me]);

  const blocked = useQuery({
    queryKey: ["blocked"],
    enabled: tab === "privacy",
    queryFn: () => listBlocked(),
  });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await updateProfile({
        data: { displayName, username, bio, location, website, avatarUrl, coverUrl, isPrivate, messagePolicy },
      });
      toast.success("Profile saved");
      await queryClient.invalidateQueries();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <PageTitle title="Settings" sub="Your name, privacy, and password." />
      <div className="panel mb-4 flex gap-2 p-2">
        {tabs.map((item) => (
          <button key={item} type="button" className={`btn min-h-10 capitalize ${tab === item ? "btn-primary" : "btn-ghost"}`} onClick={() => void navigate({ search: { tab: item } })}>
            {item}
          </button>
        ))}
      </div>
      {tab === "account" ? (
        <form
          className="panel space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            void authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: false })
              .then((result) => {
                if (result.error) throw new Error(result.error.message || "Could not change password");
                setCurrentPassword("");
                setNewPassword("");
                toast.success("Password updated");
              })
              .catch((error: unknown) => toast.error(errorText(error)))
              .finally(() => setBusy(false));
          }}
        >
          <p className="text-sm text-muted">Signed in as {session?.primaryEmail ?? "your account"}.</p>
          <input className="field" type="password" placeholder="Current password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
          <input className="field" type="password" placeholder="New password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
          <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "Saving…" : "Update password"}</button>
          <p className="text-xs text-faint">Password reset by email isn't available. Change it here while you're signed in.</p>
        </form>
      ) : (
        <form className="panel space-y-3 p-4" onSubmit={(event) => void save(event)}>
          {tab === "profile" ? (
            <>
              <div className="overflow-hidden rounded-2xl bg-surface-2">
                {coverUrl ? <img src={coverUrl} alt="" className="h-36 w-full object-cover" /> : <div className="h-36 bg-gradient-to-r from-primary to-accent" />}
              </div>
              <div className="flex items-center gap-3">
                {me ? <Avatar user={{ displayName, avatarUrl }} /> : null}
                <label className="btn btn-ghost cursor-pointer">
                  Profile photo
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void fileToMedia(file).then((media) => setAvatarUrl(media.url)).catch((error: unknown) => toast.error(errorText(error)));
                  }} />
                </label>
                <label className="btn btn-ghost cursor-pointer">
                  Cover
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void fileToMedia(file).then((media) => setCoverUrl(media.url)).catch((error: unknown) => toast.error(errorText(error)));
                  }} />
                </label>
              </div>
              <input className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} aria-label="Name" />
              <input className="field" value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} aria-label="Username" />
              <textarea className="field min-h-24" value={bio} maxLength={280} onChange={(event) => setBio(event.target.value)} aria-label="Bio" />
              <input className="field" value={location} placeholder="Location" onChange={(event) => setLocation(event.target.value)} />
              <input className="field" value={website} placeholder="https://" onChange={(event) => setWebsite(event.target.value)} />
            </>
          ) : (
            <>
              <label className="flex items-center justify-between gap-3">
                <span>Private account</span>
                <input type="checkbox" checked={isPrivate} onChange={(event) => setPrivate(event.target.checked)} />
              </label>
              <p className="text-sm text-muted">Private accounts hide posts and stories from people who aren't friends. This is enforced on the server.</p>
              <label className="block text-sm">
                Who can message you
                <select className="field mt-1" value={messagePolicy} onChange={(event) => setPolicy(event.target.value as "everyone" | "friends")}>
                  <option value="everyone">Everyone</option>
                  <option value="friends">Friends only</option>
                </select>
              </label>
              <h3 className="pt-2 font-semibold">Blocked</h3>
              {blocked.data && blocked.data.length === 0 ? <p className="text-sm text-muted">You haven't blocked anyone.</p> : null}
              <ul className="space-y-2">
                {blocked.data?.map((person) => (
                  <li key={person.userId} className="flex items-center justify-between gap-2">
                    <span>{person.displayName}</span>
                    <button
                      type="button"
                      className="btn btn-ghost min-h-10"
                      onClick={() => {
                        void friendAction({ data: { userId: person.userId, action: "unblock" } }).then(() => queryClient.invalidateQueries());
                      }}
                    >
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button className="btn btn-primary" disabled={busy || !me} type="submit">{busy ? "Saving…" : "Save"}</button>
        </form>
      )}
    </Shell>
  );
}
