import { ImagePlus, MapPin, Smile, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { createPost } from "@/lib/social/api";
import { FEELINGS, type Visibility } from "@/lib/social/types";
import { fileToMedia, type LocalMedia } from "@/lib/media";
import { queryClient } from "@/lib/query";
import { useBootstrap } from "@/components/hdm/data";
import { Avatar, errorText, Modal } from "@/components/hdm/ui";
import { useUI } from "@/lib/ui-store";

export function Composer({
  modal = false,
  communityId = null,
  onDone,
}: {
  modal?: boolean;
  communityId?: number | null;
  onDone?: () => void;
}) {
  const boot = useBootstrap();
  const me = boot.data?.me;
  const [body, setBody] = useState("");
  const [feeling, setFeeling] = useState<string>("");
  const [location, setLocation] = useState("");
  const [showLocation, setShowLocation] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [media, setMedia] = useState<LocalMedia[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  if (!me) return null;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const next = [...media];
    for (const file of Array.from(files)) {
      if (next.length >= 6) break;
      try {
        setProgress(0.05);
        const item = await fileToMedia(file, setProgress);
        next.push(item);
      } catch (error) {
        toast.error(errorText(error));
      }
    }
    setMedia(next);
    setProgress(null);
  }

  async function publish() {
    setBusy(true);
    try {
      await createPost({
        data: {
          body,
          feeling: feeling || null,
          location: location || null,
          visibility,
          communityId,
          sharedPostId: null,
          media,
        },
      });
      setBody("");
      setFeeling("");
      setLocation("");
      setMedia([]);
      toast.success("Posted");
      useUI.getState().bumpFeed();
      await queryClient.invalidateQueries();
      onDone?.();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <div className={modal ? "" : "panel p-4"}>
      <div className="flex gap-3">
        <Avatar user={me} />
        <textarea
          className="field min-h-24 flex-1 resize-y"
          placeholder={communityId ? "Share something with the community" : "What's happening in your world?"}
          value={body}
          maxLength={5000}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
      {media.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {media.map((item, index) => (
            <div key={item.url.slice(0, 48) + index} className="relative overflow-hidden rounded-2xl bg-bg">
              {item.kind === "image" ? (
                <img src={item.url} alt="" className="h-36 w-full object-cover" />
              ) : (
                <video src={item.url} className="h-36 w-full object-cover" muted />
              )}
              <button
                type="button"
                className="icon-btn absolute top-2 right-2 h-8 w-8 bg-bg/80"
                aria-label="Remove attachment"
                onClick={() => setMedia(media.filter((_, itemIndex) => itemIndex !== index))}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {progress !== null ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg">
          <div className="h-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="btn btn-ghost min-h-10 cursor-pointer">
          <ImagePlus className="h-4 w-4" />
          Photo or video
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
            multiple
            className="sr-only"
            onChange={(event) => {
              void onFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        <label className="btn btn-ghost min-h-10">
          <Smile className="h-4 w-4" />
          <select className="bg-transparent" value={feeling} onChange={(event) => setFeeling(event.target.value)} aria-label="Feeling">
            <option value="">Feeling</option>
            {FEELINGS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-ghost min-h-10" onClick={() => setShowLocation((value) => !value)}>
          <MapPin className="h-4 w-4" />
          Location
        </button>
        <select
          className="field w-auto py-2"
          value={visibility}
          aria-label="Post visibility"
          onChange={(event) => setVisibility(event.target.value as Visibility)}
        >
          <option value="public">Public</option>
          <option value="friends">Friends</option>
          <option value="only_me">Only me</option>
        </select>
        <button type="button" className="btn btn-primary ml-auto" disabled={busy || (!body.trim() && media.length === 0)} onClick={() => void publish()}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
      {showLocation ? (
        <input
          className="field mt-3"
          placeholder="Add a place"
          value={location}
          maxLength={80}
          onChange={(event) => setLocation(event.target.value)}
        />
      ) : null}
    </div>
  );

  if (modal) {
    return (
      <Modal title="Create post" onClose={() => onDone?.()} wide>
        {form}
      </Modal>
    );
  }
  return form;
}
