import { createFileRoute } from "@tanstack/react-router";
import { MessagesScreen } from "@/components/hdm/messages";

export const Route = createFileRoute("/messages/")({
  component: () => <MessagesScreen />,
});
