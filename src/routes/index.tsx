import { createFileRoute } from "@tanstack/react-router";
import { Composer } from "@/components/hdm/composer";
import { Feed } from "@/components/hdm/post-card";
import { Shell } from "@/components/hdm/shell";
import { StoriesBar } from "@/components/hdm/stories";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => ({
    story: typeof search.story === "string" ? search.story : "",
  }),
  component: Home,
});

function Home() {
  const { story } = Route.useSearch();
  return (
    <Shell rail>
      <div className="space-y-4">
        <StoriesBar initialAuthor={story} />
        <Composer />
        <Feed />
      </div>
    </Shell>
  );
}
