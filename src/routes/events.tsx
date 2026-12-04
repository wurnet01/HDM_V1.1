import { createFileRoute } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { createEvent, deleteEvent, listEvents, rsvpEvent } from "@/lib/social/api";
import { queryClient } from "@/lib/query";
import { Shell } from "@/components/hdm/shell";
import { Avatar, EmptyState, PageTitle, errorText } from "@/components/hdm/ui";

export const Route = createFileRoute("/events")({ component: EventsPage });

function EventsPage() {
  const query = useQuery({ queryKey: ["events"], queryFn: () => listEvents() });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Shell>
      <PageTitle title="Events" sub="Things people on HDM are actually hosting." />
      <form
        className="panel mb-4 grid gap-3 p-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim() || !startsAt) {
            toast.error(!title.trim() ? "Add a title" : "Choose when it starts");
            return;
          }
          const when = new Date(startsAt);
          if (Number.isNaN(when.getTime())) {
            toast.error("Choose a valid date");
            return;
          }
          setBusy(true);
          void createEvent({ data: { title, description, location, startsAt: when.toISOString() } })
            .then(() => {
              setTitle("");
              setDescription("");
              setLocation("");
              setStartsAt("");
              toast.success("Event created");
              return queryClient.invalidateQueries();
            })
            .catch((error: unknown) => toast.error(errorText(error)))
            .finally(() => setBusy(false));
        }}
      >
        <input className="field sm:col-span-2" placeholder="Event title" value={title} onChange={(event) => setTitle(event.target.value)} />
        <textarea className="field sm:col-span-2" placeholder="Details" value={description} onChange={(event) => setDescription(event.target.value)} />
        <input className="field" placeholder="Place" value={location} onChange={(event) => setLocation(event.target.value)} />
        <input className="field" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} aria-label="Starts" />
        <button className="btn btn-primary sm:col-span-2" disabled={busy} type="submit">{busy ? "Saving…" : "Create event"}</button>
      </form>
      {query.isLoading ? <div className="panel h-32 animate-pulse" /> : null}
      {query.data && query.data.length === 0 ? <EmptyState title="No upcoming events" body="Create one above. RSVPs are counted from real responses." /> : null}
      <ul className="space-y-3">
        {query.data?.map((event) => (
          <li key={event.id} className="panel p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl">{event.title}</h2>
                <p className="text-sm text-muted">{new Date(event.startsAt).toLocaleString()}{event.location ? ` · ${event.location}` : ""}</p>
              </div>
              <Link to="/u/$username" params={{ username: event.host.username }} className="flex items-center gap-2 text-sm">
                <Avatar user={event.host} className="h-8 w-8" />
                {event.host.displayName}
              </Link>
            </div>
            {event.description ? <p className="mt-2 whitespace-pre-wrap text-muted">{event.description}</p> : null}
            <p className="mt-2 text-sm tabular-nums text-faint">{event.going} going · {event.interested} interested</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={`btn ${event.myRsvp === "going" ? "btn-primary" : "btn-ghost"}`} onClick={() => void rsvpEvent({ data: { id: event.id, status: event.myRsvp === "going" ? null : "going" } }).then(() => queryClient.invalidateQueries({ queryKey: ["events"] })).catch((error: unknown) => toast.error(errorText(error)))}>Going</button>
              <button type="button" className={`btn ${event.myRsvp === "interested" ? "btn-primary" : "btn-ghost"}`} onClick={() => void rsvpEvent({ data: { id: event.id, status: event.myRsvp === "interested" ? null : "interested" } }).then(() => queryClient.invalidateQueries({ queryKey: ["events"] })).catch((error: unknown) => toast.error(errorText(error)))}>Interested</button>
              {event.mine ? (
                <button type="button" className="btn btn-danger" onClick={() => void deleteEvent({ data: { id: event.id } }).then(() => queryClient.invalidateQueries({ queryKey: ["events"] })).catch((error: unknown) => toast.error(errorText(error)))}>Delete</button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
