import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { FEELINGS, REACTIONS, type FeedFilter, type ReactionKind, type Visibility } from "@/lib/social/types";

function intId(value: unknown, label: string) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid ${label}`);
  return n;
}

function str(value: unknown) {
  return typeof value === "string" ? value : "";
}

function obj(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") throw new Error("Invalid request");
  return value as Record<string, unknown>;
}

const filters = new Set<FeedFilter>(["foryou", "friends", "recent"]);
const vis = new Set<Visibility>(["public", "friends", "only_me"]);

async function eng() {
  return import("./engine");
}

export const getBootstrap = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).getBootstrap(context.userId));

export const getFeed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const filter = filters.has(data.filter as FeedFilter) ? (data.filter as FeedFilter) : "recent";
    const cursor = typeof data.cursor === "string" && data.cursor.length < 80 ? data.cursor : null;
    return { filter, cursor };
  })
  .handler(async ({ context, data }) => (await eng()).getFeed(context.userId, data.filter, data.cursor));

export const getPostById = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "post"))
  .handler(async ({ context, data }) => (await eng()).getPost(context.userId, data));

export const createPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const mediaIn = Array.isArray(data.media) ? data.media : [];
    const media = mediaIn.slice(0, 6).map((item) => {
      const row = obj(item);
      const kind = row.kind === "video" ? "video" : "image";
      return { kind: kind as "image" | "video", url: str(row.url) };
    });
    const feeling = typeof data.feeling === "string" && FEELINGS.includes(data.feeling as (typeof FEELINGS)[number])
      ? data.feeling
      : null;
    return {
      body: str(data.body),
      feeling,
      location: str(data.location) || null,
      visibility: vis.has(data.visibility as Visibility) ? (data.visibility as Visibility) : "public",
      communityId: data.communityId ? intId(data.communityId, "community") : null,
      sharedPostId: data.sharedPostId ? intId(data.sharedPostId, "post") : null,
      media,
    };
  })
  .handler(async ({ context, data }) => (await eng()).createPost(context.userId, data));

export const updatePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const feeling = typeof data.feeling === "string" && FEELINGS.includes(data.feeling as (typeof FEELINGS)[number])
      ? data.feeling
      : null;
    return {
      id: intId(data.id, "post"),
      body: str(data.body),
      feeling,
      location: str(data.location) || null,
      visibility: vis.has(data.visibility as Visibility) ? (data.visibility as Visibility) : "public",
    };
  })
  .handler(async ({ context, data }) => (await eng()).updatePost(context.userId, data));

export const deletePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "post"))
  .handler(async ({ context, data }) => (await eng()).deletePost(context.userId, data));

export const setSaved = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { id: intId(data.id, "post"), saved: Boolean(data.saved) };
  })
  .handler(async ({ context, data }) => (await eng()).setSaved(context.userId, data.id, data.saved));

export const setReaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const targetType: "post" | "comment" | "story" =
      data.targetType === "story" ? "story" : data.targetType === "comment" ? "comment" : "post";
    const kind = typeof data.kind === "string" && REACTIONS.includes(data.kind as ReactionKind)
      ? (data.kind as ReactionKind)
      : null;
    return { targetType, targetId: intId(data.targetId, "target"), kind };
  })
  .handler(async ({ context, data }) => (await eng()).setReaction(context.userId, data));

export const listReactors = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const targetType: "post" | "comment" | "story" =
      data.targetType === "story" ? "story" : data.targetType === "comment" ? "comment" : "post";
    return { targetType, targetId: intId(data.targetId, "target") };
  })
  .handler(async ({ context, data }) => (await eng()).listReactors(context.userId, data.targetType, data.targetId));

export const listComments = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { postId: intId(data.postId, "post"), offset: Math.max(0, Number(data.offset) || 0) };
  })
  .handler(async ({ context, data }) => (await eng()).listComments(context.userId, data.postId, data.offset));

export const addComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return {
      postId: intId(data.postId, "post"),
      parentId: data.parentId ? intId(data.parentId, "comment") : null,
      body: str(data.body),
    };
  })
  .handler(async ({ context, data }) => (await eng()).addComment(context.userId, data));

export const updateComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { id: intId(data.id, "comment"), body: str(data.body) };
  })
  .handler(async ({ context, data }) => (await eng()).updateComment(context.userId, data.id, data.body));

export const deleteComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "comment"))
  .handler(async ({ context, data }) => (await eng()).deleteComment(context.userId, data));

export const reportContent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return {
      targetType: str(data.targetType),
      targetKey: str(data.targetKey),
      reason: str(data.reason),
      note: str(data.note),
    };
  })
  .handler(async ({ context, data }) => (await eng()).reportContent(context.userId, data));

export const getProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).username).slice(0, 32))
  .handler(async ({ context, data }) => (await eng()).getProfile(context.userId, data));

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const policy = data.messagePolicy === "friends" ? "friends" : "everyone";
    return {
      displayName: str(data.displayName),
      username: str(data.username),
      bio: str(data.bio),
      location: str(data.location),
      website: str(data.website),
      avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
      coverUrl: typeof data.coverUrl === "string" ? data.coverUrl : null,
      isPrivate: Boolean(data.isPrivate),
      messagePolicy: policy as "everyone" | "friends",
    };
  })
  .handler(async ({ context, data }) => (await eng()).updateProfile(context.userId, data));

export const searchAll = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).q).slice(0, 80))
  .handler(async ({ context, data }) => (await eng()).searchAll(context.userId, data));

export const friendAction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const actions = ["request", "accept", "reject", "cancel", "unfriend", "block", "unblock"] as const;
    const action = actions.find((item) => item === data.action);
    if (!action) throw new Error("Unknown action");
    return { otherId: str(data.userId), action };
  })
  .handler(async ({ context, data }) => (await eng()).friendAction(context.userId, data.otherId, data.action));

export const listFriendBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tab = str(obj(input).tab);
    if (tab === "requests" || tab === "friends" || tab === "sent") return tab;
    return "people" as const;
  })
  .handler(async ({ context, data }) => (await eng()).listFriendBoard(context.userId, data));

export const listBlocked = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listBlocked(context.userId));

export const createStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const kind: "image" | "video" | "text" = data.kind === "video" ? "video" : data.kind === "text" ? "text" : "image";
    const audience = data.audience === "public" ? "public" : "friends";
    return {
      kind,
      mediaUrl: typeof data.mediaUrl === "string" ? data.mediaUrl : null,
      caption: str(data.caption),
      bg: str(data.bg) || "violet",
      audience: audience as "friends" | "public",
    };
  })
  .handler(async ({ context, data }) => (await eng()).createStory(context.userId, data));

export const getStoryDetail = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).authorId))
  .handler(async ({ context, data }) => (await eng()).getStoryDetail(context.userId, data));

export const viewStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "story"))
  .handler(async ({ context, data }) => (await eng()).viewStory(context.userId, data));

export const deleteStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "story"))
  .handler(async ({ context, data }) => (await eng()).deleteStory(context.userId, data));

export const replyStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { id: intId(data.id, "story"), body: str(data.body) };
  })
  .handler(async ({ context, data }) => (await eng()).replyStory(context.userId, data.id, data.body));

export const listConversations = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listConversations(context.userId));

export const getThread = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return {
      id: intId(data.id, "conversation"),
      before: data.before ? intId(data.before, "message") : null,
    };
  })
  .handler(async ({ context, data }) => (await eng()).getThread(context.userId, data.id, data.before));

export const openConversation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).userId))
  .handler(async ({ context, data }) => (await eng()).openConversation(context.userId, data));

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return {
      conversationId: data.conversationId ? intId(data.conversationId, "conversation") : null,
      otherId: str(data.otherId) || null,
      body: str(data.body),
      sharedPostId: data.sharedPostId ? intId(data.sharedPostId, "post") : null,
    };
  })
  .handler(async ({ context, data }) => (await eng()).sendMessage(context.userId, data));

export const deleteMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "message"))
  .handler(async ({ context, data }) => (await eng()).deleteMessage(context.userId, data));

export const searchMessages = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).q).slice(0, 80))
  .handler(async ({ context, data }) => (await eng()).searchMessages(context.userId, data));

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listNotifications(context.userId));

export const markNotifications = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return data.id ? intId(data.id, "notification") : null;
  })
  .handler(async ({ context, data }) => (await eng()).markNotifications(context.userId, data));

export const listCommunities = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listCommunities(context.userId));

export const createCommunity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { name: str(data.name), description: str(data.description) };
  })
  .handler(async ({ context, data }) => (await eng()).createCommunity(context.userId, data.name, data.description));

export const getCommunity = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => str(obj(input).slug).slice(0, 40))
  .handler(async ({ context, data }) => (await eng()).getCommunity(context.userId, data));

export const joinCommunity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { id: intId(data.id, "community"), leave: Boolean(data.leave) };
  })
  .handler(async ({ context, data }) => (await eng()).joinCommunity(context.userId, data.id, data.leave));

export const deleteCommunity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "community"))
  .handler(async ({ context, data }) => (await eng()).deleteCommunity(context.userId, data));

export const listEvents = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listEvents(context.userId));

export const createEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return {
      title: str(data.title),
      description: str(data.description),
      location: str(data.location),
      startsAt: str(data.startsAt),
    };
  })
  .handler(async ({ context, data }) => (await eng()).createEvent(context.userId, data));

export const rsvpEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    const status: "going" | "interested" | null =
      data.status === "going" ? "going" : data.status === "interested" ? "interested" : null;
    return { id: intId(data.id, "event"), status };
  })
  .handler(async ({ context, data }) => (await eng()).rsvpEvent(context.userId, data.id, data.status));

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => intId(obj(input).id, "event"))
  .handler(async ({ context, data }) => (await eng()).deleteEvent(context.userId, data));

export const listMemories = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listMemories(context.userId));

export const listSaved = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).listSaved(context.userId));

export const submitSupport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const data = obj(input);
    return { subject: str(data.subject), body: str(data.body) };
  })
  .handler(async ({ context, data }) => (await eng()).submitSupport(context.userId, data.subject, data.body));

export const touchPresence = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await eng()).touchPresence(context.userId));
