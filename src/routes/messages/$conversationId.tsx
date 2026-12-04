import { createFileRoute } from "@tanstack/react-router";
import { MessagesScreen } from "@/components/hdm/messages";

export const Route = createFileRoute("/messages/$conversationId")({
  component: ConversationPage,
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  return <MessagesScreen conversationId={Number(conversationId)} />;
}
