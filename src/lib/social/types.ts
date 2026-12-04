export const REACTIONS = ["like", "love", "care", "haha", "wow", "sad", "angry"] as const;
export type ReactionKind = (typeof REACTIONS)[number];

export const FEELINGS = [
  "Happy",
  "Grateful",
  "Excited",
  "Loved",
  "Thoughtful",
  "Tired",
  "Celebrating",
  "Motivated",
  "Chill",
  "Proud",
] as const;

export type Visibility = "public" | "friends" | "only_me";
export type Relation = "self" | "none" | "friends" | "outgoing" | "incoming" | "blocked";

export type ReactionCounts = Record<ReactionKind, number>;

export type PublicUser = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  lastSeenAt: string | null;
};

export type Media = { id: number; kind: "image" | "video"; url: string };

export type SharedPost =
  | { unavailable: true }
  | {
      unavailable: false;
      id: number;
      author: PublicUser;
      body: string;
      media: Media[];
      createdAt: string;
    };

export type Post = {
  id: number;
  author: PublicUser;
  body: string;
  feeling: string | null;
  location: string | null;
  visibility: Visibility;
  communityId: number | null;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  media: Media[];
  reactions: ReactionCounts;
  myReaction: ReactionKind | null;
  commentCount: number;
  shareCount: number;
  saved: boolean;
  shared: SharedPost | null;
};

export type Comment = {
  id: number;
  postId: number;
  parentId: number | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  author: PublicUser;
  reactions: ReactionCounts;
  myReaction: ReactionKind | null;
  replies: Comment[];
};

export type Profile = PublicUser & {
  bio: string;
  location: string;
  website: string;
  coverUrl: string | null;
  isPrivate: boolean;
  messagePolicy: "everyone" | "friends";
  createdAt: string;
  relation: Relation;
  friendCount: number;
  postCount: number;
  storyCount: number;
  mutuals: number;
  restricted: boolean;
};

export type StoryCard = {
  id: number;
  kind: "image" | "video" | "text";
  mediaUrl: string | null;
  caption: string;
  bg: string;
  audience: "friends" | "public";
  createdAt: string;
  expiresAt: string;
  seen: boolean;
  viewCount: number;
  reactions: ReactionCounts;
  myReaction: ReactionKind | null;
};

export type StoryReply = {
  id: number;
  body: string;
  createdAt: string;
  author: PublicUser;
};

export type StoryViewer = PublicUser & { viewedAt: string };

export type StoryGroup = {
  author: PublicUser;
  mine: boolean;
  hasUnseen: boolean;
  items: { id: number; kind: StoryCard["kind"]; createdAt: string; seen: boolean; bg: string }[];
};

export type StoryDetail = {
  author: PublicUser;
  mine: boolean;
  items: StoryCard[];
  replies: StoryReply[];
  viewers: StoryViewer[];
};

export type Conversation = {
  id: number;
  updatedAt: string;
  other: PublicUser;
  lastBody: string;
  lastAt: string | null;
  lastMine: boolean;
  unread: number;
};

export type ChatMessage = {
  id: number;
  senderId: string;
  body: string;
  sharedPostId: number | null;
  createdAt: string;
  deleted: boolean;
};

export type NotificationItem = {
  id: number;
  kind: string;
  body: string;
  link: string;
  createdAt: string;
  read: boolean;
  actor: PublicUser;
};

export type CommunityCard = {
  id: number;
  slug: string;
  name: string;
  description: string;
  memberCount: number;
  joined: boolean;
  owner: boolean;
};

export type EventCard = {
  id: number;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  host: PublicUser;
  going: number;
  interested: number;
  mine: boolean;
  myRsvp: "going" | "interested" | null;
};

export type Trend = { tag: string; count: number };

export type Bootstrap = {
  me: Profile;
  suggestions: Profile[];
  trending: Trend[];
  communities: CommunityCard[];
  events: EventCard[];
  activeFriends: PublicUser[];
  stories: StoryGroup[];
  unreadNotifications: number;
  unreadMessages: number;
  incomingRequests: number;
};

export type FeedFilter = "foryou" | "friends" | "recent";

export type FeedPage = { posts: Post[]; nextCursor: string | null };

export function emptyReactions(): ReactionCounts {
  return { like: 0, love: 0, care: 0, haha: 0, wow: 0, sad: 0, angry: 0 };
}
