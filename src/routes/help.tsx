import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { submitSupport } from "@/lib/social/api";
import { Shell } from "@/components/hdm/shell";
import { PageTitle, errorText } from "@/components/hdm/ui";

const FAQS = [
  ["How do stories work?", "Publish a photo, video, or text story. It stays up for 24 hours. Friends can view it once, react, and reply. You can delete it anytime."],
  ["Why is my feed empty?", "HDM never invents people or posts. Publish something, or connect with someone who has."],
  ["Who can see a private profile?", "Only you and accepted friends. The server enforces that, not just the page."],
  ["How do I log out?", "Open your photo in the header. Log out is at the bottom of that menu and ends the session."],
  ["Can I edit a comment without reloading?", "Yes. Comments and replies save in place. Refresh the page and they are still there."],
];

export const Route = createFileRoute("/help")({ component: HelpPage });

function HelpPage() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Shell>
      <PageTitle title="Help and support" sub="How HDM works, and a way to reach us." />
      <div className="space-y-3">
        {FAQS.map(([q, a]) => (
          <details key={q} className="panel p-4" open>
            <summary className="cursor-pointer font-semibold">{q}</summary>
            <p className="mt-2 text-muted">{a}</p>
          </details>
        ))}
      </div>
      <form
        className="panel mt-6 space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          void submitSupport({ data: { subject, body } })
            .then(() => {
              setSubject("");
              setBody("");
              toast.success("Message received");
            })
            .catch((error: unknown) => toast.error(errorText(error)))
            .finally(() => setBusy(false));
        }}
      >
        <h2 className="font-display text-2xl">Contact support</h2>
        <input className="field" placeholder="Subject" value={subject} onChange={(event) => setSubject(event.target.value)} />
        <textarea className="field min-h-28" placeholder="What do you need?" value={body} onChange={(event) => setBody(event.target.value)} />
        <button className="btn btn-primary" disabled={busy} type="submit">{busy ? "Sending…" : "Send"}</button>
      </form>
    </Shell>
  );
}
