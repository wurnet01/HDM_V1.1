import type { Sql } from "@/lib/db";
import { signedMediaUrl, versionOf } from "./media-url.server";
import {
  emptyReactions,
  FEELINGS,
  REACTIONS,
  type Bootstrap,
  type ChatMessage,
  type Comment,
  type CommunityCard,
  type Conversation,
  type EventCard,
  type FeedFilter,
  type FeedPage,
  type Media,
  type NotificationItem,
  type Post,
  type Profile,
  type PublicUser,
  type ReactionCounts,
  type ReactionKind,
  type Relation,
  type SharedPost,
  type StoryCard,
  type StoryDetail,
  type StoryGroup,
  type Trend,
  type Visibility,
} from "@/lib/social/types";

type ProfileRow = {
  user_id: string;
  username: string;
  display_name: string;
  bio: string;
  location: string;
  website: string;
  avatar_url: string | null;
  cover_url: string | null;
  is_private: boolean;
  message_policy: "everyone" | "friends";
  last_seen_at: unknown;
  created_at: unknown;
  updated_at?: unknown;
};

const MEDIA_MARKER = "@media";

type PostRow = {
  id: number;
  author_id: string;
  community_id: number | null;
  body: string;
  feeling: string | null;
  location_name: string | null;
  visibility: Visibility;
  shared_post_id: number | null;
  created_at: unknown;
  updated_at: unknown;
};

const RESERVED = new Set([
  "admin",
  "support",
  "hdm",
  "help",
  "api",
  "login",
  "settings",
  "messages",
  "friends",
  "search",
  "notifications",
  "communities",
  "events",
  "memories",
  "saved",
  "post",
  "null",
  "me",
]);

const REPORT_REASONS = new Set(["spam", "harassment", "hate", "nudity", "violence", "other"]);

function fail(message: string): never {
  throw new Error(message);
}

async function database() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date(0).toISOString();
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function slugify(name: string): string {
  const raw = name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16);
  let base = raw.length >= 3 ? raw : `member${raw}`;
  if (base.length < 3) base = "member";
  if (RESERVED.has(base)) base = `${base}hq`.slice(0, 24);
  return base;
}

function pub(row: {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  last_seen_at?: unknown;
  updated_at?: unknown;
}): PublicUser {
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl:
      row.avatar_url === MEDIA_MARKER
        ? signedMediaUrl("avatar", row.user_id, versionOf(row.updated_at))
        : row.avatar_url,
    lastSeenAt: row.last_seen_at ? iso(row.last_seen_at) : null,
  };
}

function assertImage(url: string | null | undefined, label: string) {
  if (!url) return;
  if (!/^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=]+$/i.test(url)) {
    fail(`${label} must be a JPEG, PNG, WebP, or GIF`);
  }
  if (url.length > 1_400_000) fail(`${label} is too large`);
}

function assertVideo(url: string) {
  if (!/^data:video\/(mp4|webm|quicktime);base64,[a-z0-9+/=]+$/i.test(url)) {
    fail("Video must be an MP4, WebM, or MOV file");
  }
  if (url.length > 5_500_000) fail("Video is too large (max about 4 MB)");
}

function cleanText(value: unknown, max: number, label: string, required = false): string {
  if (typeof value !== "string") fail(`${label} is invalid`);
  const text = value.split("\u0000").join("").trim();
  if (required && !text) fail(`${label} is required`);
  if (text.length > max) fail(`${label} is too long`);
  return text;
}

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

async function isBlocked(sql: Sql, a: string, b: string) {
  const rows = await sql`
    select 1 as ok from blocks
    where (blocker_id = ${a} and blocked_id = ${b})
       or (blocker_id = ${b} and blocked_id = ${a})
    limit 1
  `;
  return rows.length > 0;
}

async function areFriends(sql: Sql, a: string, b: string) {
  const rows = await sql`
    select 1 as ok from friendships
    where status = 'accepted'
      and (
        (requester_id = ${a} and addressee_id = ${b})
        or (requester_id = ${b} and addressee_id = ${a})
      )
    limit 1
  `;
  return rows.length > 0;
}

async function isMember(sql: Sql, communityId: number, userId: string) {
  const rows = await sql`
    select 1 as ok from community_members
    where community_id = ${communityId} and user_id = ${userId}
    limit 1
  `;
  return rows.length > 0;
}

async function relationOf(sql: Sql, me: string, other: string): Promise<Relation> {
  if (me === other) return "self";
  const blocked = await sql<{ blocker_id: string }>`
    select blocker_id from blocks
    where (blocker_id = ${me} and blocked_id = ${other})
       or (blocker_id = ${other} and blocked_id = ${me})
  `;
  // "blocked" means *I* blocked them, so Unblock can undo it.
  // If only they blocked me, hide the relationship instead of offering a no-op Unblock.
  if (blocked.some((row) => row.blocker_id === me)) return "blocked";
  const ship = await sql<{ requester_id: string; status: string }>`
    select requester_id, status from friendships
    where (requester_id = ${me} and addressee_id = ${other})
       or (requester_id = ${other} and addressee_id = ${me})
    order by case when status = 'accepted' then 0 else 1 end, id desc
  `;
  if (blocked.length || !ship.length) return "none";
  if (ship[0].status === "accepted") return "friends";
  return ship[0].requester_id === me ? "outgoing" : "incoming";
}

async function ensureProfile(sql: Sql, userId: string) {
  const existing = await sql<{ stale: boolean }>`
    select last_seen_at < now() - interval '1 minute' as stale
    from profiles where user_id = ${userId} limit 1
  `;
  if (existing.length) {
    // Every server call lands here; writing on each one turned reads into row-lock contention.
    if (existing[0].stale) {
      await sql`update profiles set last_seen_at = now() where user_id = ${userId}`;
    }
    return;
  }
  const users = await sql<{ name: string; image: string | null }>`
    select name, image from "user" where id = ${userId} limit 1
  `;
  if (!users.length) fail("Account not found");
  const name = (users[0].name || "Member").trim().slice(0, 80) || "Member";
  const base = slugify(name);
  for (let i = 0; i < 8; i += 1) {
    const username = i === 0 ? base : `${base.slice(0, 14)}${1000 + Math.floor(Math.random() * 9000)}`;
    try {
      await sql`
        insert into profiles (user_id, username, display_name, avatar_url)
        values (${userId}, ${username}, ${name}, ${users[0].image?.startsWith("data:") ? null : users[0].image})
      `;
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/unique|duplicate/i.test(message)) throw error;
    }
  }
  fail("Could not create your profile");
}

async function loadProfileRow(sql: Sql, userId: string) {
  const rows = await sql<ProfileRow>`select * from profile_cards where user_id = ${userId} limit 1`;
  if (!rows.length) fail("Profile not found");
  return rows[0];
}

async function toProfile(sql: Sql, me: string, row: ProfileRow, restricted = false): Promise<Profile> {
  const [profile] = await toProfiles(sql, me, [row], () => restricted);
  return profile;
}

/**
 * Builds many profiles with three queries total. The previous per-row version ran six
 * queries per profile, so lists of 8–80 people fanned out into hundreds of queries.
 */
async function toProfiles(
  sql: Sql,
  me: string,
  rows: ProfileRow[],
  isRestricted: (row: ProfileRow, relation: Relation) => boolean = () => false,
): Promise<Profile[]> {
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((row) => row.user_id))];
  const [stats, ships, blocks] = await Promise.all([
    sql<{ id: string; friends: number; posts: number; stories: number; mutuals: number }>`
      with mine as (
        select case when requester_id = ${me} then addressee_id else requester_id end as id
        from friendships
        where status = 'accepted' and (requester_id = ${me} or addressee_id = ${me})
      )
      select u.id,
        (select count(*)::int from friendships f
          where f.status = 'accepted' and (f.requester_id = u.id or f.addressee_id = u.id)) as friends,
        (select count(*)::int from posts p where p.author_id = u.id) as posts,
        (select count(*)::int from stories s where s.author_id = u.id and s.expires_at > now()) as stories,
        (select count(*)::int from friendships f
          where f.status = 'accepted'
            and (
              (f.requester_id = u.id and f.addressee_id in (select id from mine))
              or (f.addressee_id = u.id and f.requester_id in (select id from mine))
            )) as mutuals
      from unnest(${ids}::text[]) as u(id)
    `,
    sql<{ id: number; requester_id: string; addressee_id: string; status: string }>`
      select id, requester_id, addressee_id, status from friendships
      where (requester_id = ${me} and addressee_id = any(${ids}::text[]))
         or (addressee_id = ${me} and requester_id = any(${ids}::text[]))
      order by case when status = 'accepted' then 0 else 1 end, id desc
    `,
    sql<{ blocker_id: string; blocked_id: string }>`
      select blocker_id, blocked_id from blocks
      where (blocker_id = ${me} and blocked_id = any(${ids}::text[]))
         or (blocked_id = ${me} and blocker_id = any(${ids}::text[]))
    `,
  ]);
  const statsById = new Map(stats.map((row) => [row.id, row]));
  const relationFor = (other: string): Relation => {
    if (other === me) return "self";
    const blockRows = blocks.filter((row) => row.blocker_id === other || row.blocked_id === other);
    if (blockRows.some((row) => row.blocker_id === me)) return "blocked";
    const ship = ships.find((row) => row.requester_id === other || row.addressee_id === other);
    if (blockRows.length || !ship) return "none";
    if (ship.status === "accepted") return "friends";
    return ship.requester_id === me ? "outgoing" : "incoming";
  };
  return rows.map((row) => {
    const relation = relationFor(row.user_id);
    const restricted = isRestricted(row, relation);
    const stat = statsById.get(row.user_id);
    const cover =
      row.cover_url === MEDIA_MARKER
        ? signedMediaUrl("cover", row.user_id, versionOf(row.updated_at))
        : row.cover_url;
    return {
      ...pub(row),
      bio: restricted ? "" : row.bio,
      location: restricted ? "" : row.location,
      website: restricted ? "" : row.website,
      coverUrl: restricted ? null : cover,
      isPrivate: row.is_private,
      messagePolicy: row.message_policy,
      createdAt: iso(row.created_at),
      relation,
      friendCount: num(stat?.friends),
      postCount: restricted ? 0 : num(stat?.posts),
      storyCount: restricted ? 0 : num(stat?.stories),
      mutuals: num(stat?.mutuals),
      restricted,
    };
  });
}

async function displayName(sql: Sql, userId: string) {
  const rows = await sql<{ display_name: string }>`
    select display_name from profiles where user_id = ${userId} limit 1
  `;
  return rows[0]?.display_name ?? "Someone";
}

async function notify(
  sql: Sql,
  input: {
    userId: string;
    actorId: string;
    kind: string;
    entityType: string;
    entityId: number;
    body: string;
    link: string;
  },
) {
  if (input.userId === input.actorId) return;
  if (await isBlocked(sql, input.userId, input.actorId)) return;
  await sql`
    insert into notifications (user_id, actor_id, kind, entity_type, entity_id, body, link)
    values (
      ${input.userId}, ${input.actorId}, ${input.kind}, ${input.entityType},
      ${input.entityId}, ${input.body}, ${input.link}
    )
    on conflict (user_id, actor_id, kind, entity_type, entity_id)
    do update set
      body = excluded.body,
      link = excluded.link,
      read_at = null,
      created_at = now()
  `;
}

async function countSince(sql: Sql, table: "posts" | "comments" | "messages" | "stories" | "friendships", userId: string) {
  if (table === "posts") {
    const rows = await sql<{ n: number }>`
      select count(*)::int as n from posts
      where author_id = ${userId} and created_at > now() - interval '1 hour'
    `;
    return num(rows[0]?.n);
  }
  if (table === "comments") {
    const rows = await sql<{ n: number }>`
      select count(*)::int as n from comments
      where author_id = ${userId} and created_at > now() - interval '1 hour'
    `;
    return num(rows[0]?.n);
  }
  if (table === "messages") {
    const rows = await sql<{ n: number }>`
      select count(*)::int as n from messages
      where sender_id = ${userId} and created_at > now() - interval '1 hour'
    `;
    return num(rows[0]?.n);
  }
  if (table === "stories") {
    const rows = await sql<{ n: number }>`
      select count(*)::int as n from stories
      where author_id = ${userId} and created_at > now() - interval '1 day'
    `;
    return num(rows[0]?.n);
  }
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from friendships
    where requester_id = ${userId} and created_at > now() - interval '1 hour'
  `;
  return num(rows[0]?.n);
}

function edited(created: unknown, updated: unknown) {
  return new Date(iso(updated)).getTime() - new Date(iso(created)).getTime() > 2000;
}

async function usersByIds(sql: Sql, ids: string[]) {
  const map = new Map<string, PublicUser>();
  if (!ids.length) return map;
  const rows = await sql<ProfileRow>`
    select * from profile_cards where user_id = any(${ids}::text[])
  `;
  for (const row of rows) map.set(row.user_id, pub(row));
  return map;
}

async function hydratePosts(sql: Sql, me: string, rows: PostRow[], nestShared: boolean): Promise<Post[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  const [authors, mediaRows, reactionRows, mineRows, commentRows, shareRows, savedRows] = await Promise.all([
    usersByIds(sql, authorIds),
    sql<{ id: number; post_id: number; kind: "image" | "video"; url: string | null }>`
      select id, post_id, kind,
        case when substr(url, 1, 5) = 'data:' then null else url end as url
      from post_media
      where post_id = any(${ids}::int[])
      order by sort_order asc, id asc
    `,
    sql<{ target_id: number; kind: ReactionKind; n: number }>`
      select target_id, kind, count(*)::int as n from reactions
      where target_type = 'post' and target_id = any(${ids}::int[])
      group by target_id, kind
    `,
    sql<{ target_id: number; kind: ReactionKind }>`
      select target_id, kind from reactions
      where user_id = ${me} and target_type = 'post' and target_id = any(${ids}::int[])
    `,
    sql<{ post_id: number; n: number }>`
      select post_id, count(*)::int as n from comments
      where post_id = any(${ids}::int[])
      group by post_id
    `,
    sql<{ shared_post_id: number; n: number }>`
      select shared_post_id, count(*)::int as n from posts
      where shared_post_id = any(${ids}::int[])
      group by shared_post_id
    `,
    sql<{ post_id: number }>`
      select post_id from saved_posts
      where user_id = ${me} and post_id = any(${ids}::int[])
    `,
  ]);

  const media = new Map<number, Media[]>();
  for (const row of mediaRows) {
    const list = media.get(row.post_id) ?? [];
    list.push({ id: row.id, kind: row.kind, url: row.url ?? signedMediaUrl("post", row.id) });
    media.set(row.post_id, list);
  }
  const reactions = new Map<number, ReactionCounts>();
  for (const row of reactionRows) {
    const bag = reactions.get(row.target_id) ?? emptyReactions();
    if (REACTIONS.includes(row.kind)) bag[row.kind] = num(row.n);
    reactions.set(row.target_id, bag);
  }
  const mine = new Map(mineRows.map((row) => [row.target_id, row.kind]));
  const comments = new Map(commentRows.map((row) => [row.post_id, num(row.n)]));
  const shares = new Map(shareRows.map((row) => [row.shared_post_id, num(row.n)]));
  const saved = new Set(savedRows.map((row) => row.post_id));

  const sharedMap = new Map<number, SharedPost>();
  if (nestShared) {
    const sharedIds = [...new Set(rows.map((row) => row.shared_post_id).filter((id): id is number => !!id))];
    if (sharedIds.length) {
      const sharedRows = await sql<PostRow>`
        select * from posts where id = any(${sharedIds}::int[])
      `;
      const visible: PostRow[] = [];
      for (const row of sharedRows) {
        if (await canSeePostRow(sql, me, row)) visible.push(row);
      }
      const nested = await hydratePosts(sql, me, visible, false);
      const byId = new Map(nested.map((post) => [post.id, post]));
      for (const id of sharedIds) {
        const post = byId.get(id);
        sharedMap.set(
          id,
          post
            ? {
                unavailable: false,
                id: post.id,
                author: post.author,
                body: post.body,
                media: post.media,
                createdAt: post.createdAt,
              }
            : { unavailable: true },
        );
      }
    }
  }

  return rows.map((row) => {
    const author = authors.get(row.author_id) ?? {
      userId: row.author_id,
      username: "member",
      displayName: "Member",
      avatarUrl: null,
      lastSeenAt: null,
    };
    return {
      id: row.id,
      author,
      body: row.body,
      feeling: row.feeling,
      location: row.location_name,
      visibility: row.visibility,
      communityId: row.community_id,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      edited: edited(row.created_at, row.updated_at),
      media: media.get(row.id) ?? [],
      reactions: reactions.get(row.id) ?? emptyReactions(),
      myReaction: mine.get(row.id) ?? null,
      commentCount: comments.get(row.id) ?? 0,
      shareCount: shares.get(row.id) ?? 0,
      saved: saved.has(row.id),
      shared: row.shared_post_id ? (sharedMap.get(row.shared_post_id) ?? { unavailable: true }) : null,
    };
  });
}

async function canSeePostRow(sql: Sql, me: string, row: PostRow) {
  if (await isBlocked(sql, me, row.author_id)) return false;
  if (row.community_id && row.author_id !== me && !(await isMember(sql, row.community_id, me))) return false;
  if (row.author_id === me) return true;
  if (row.visibility === "only_me") return false;
  const friends = await areFriends(sql, me, row.author_id);
  if (row.visibility === "friends" && !friends) return false;
  const profile = await sql<{ is_private: boolean }>`
    select is_private from profiles where user_id = ${row.author_id} limit 1
  `;
  if (profile[0]?.is_private && !friends) return false;
  return true;
}

async function requirePost(sql: Sql, me: string, postId: number) {
  const rows = await sql<PostRow>`select * from posts where id = ${postId} limit 1`;
  if (!rows.length || !(await canSeePostRow(sql, me, rows[0]))) fail("Post not found");
  return rows[0];
}

async function visibleFeedWhere(me: string, filter: FeedFilter, cursor: string | null) {
  const params: unknown[] = [me];
  let cursorSql = "";
  let offset = 0;
  if (cursor && filter === "foryou" && cursor.startsWith("p:")) {
    offset = Number(cursor.slice(2)) || 0;
  } else if (cursor && filter !== "foryou") {
    const [stamp, idRaw] = cursor.split("|");
    const id = Number(idRaw);
    if (stamp && Number.isInteger(id)) {
      params.push(stamp, id);
      cursorSql = `and (p.created_at < $2::timestamptz or (p.created_at = $2::timestamptz and p.id < $3))`;
    }
  }
  const friendOnly =
    filter === "friends"
      ? `and (p.author_id = $1 or p.author_id in (select id from friends))`
      : "";
  const order =
    filter === "foryou"
      ? `order by (select count(*) from reactions r where r.target_type = 'post' and r.target_id = p.id) desc, p.created_at desc, p.id desc`
      : `order by p.created_at desc, p.id desc`;
  const limit = 10;
  const offsetSql = filter === "foryou" ? `offset ${offset}` : "";
  const text = `
    with friends as (
      select case when requester_id = $1 then addressee_id else requester_id end as id
      from friendships
      where status = 'accepted' and (requester_id = $1 or addressee_id = $1)
    ),
    member_of as (
      select community_id as id from community_members where user_id = $1
    )
    select p.*
    from posts p
    join profile_cards pr on pr.user_id = p.author_id
    where not exists (
      select 1 from blocks b
      where (b.blocker_id = $1 and b.blocked_id = p.author_id)
         or (b.blocker_id = p.author_id and b.blocked_id = $1)
    )
    and (p.community_id is null or p.community_id in (select id from member_of) or p.author_id = $1)
    and (
      p.author_id = $1
      or (
        p.visibility <> 'only_me'
        and (p.visibility = 'public' or p.author_id in (select id from friends))
        and (pr.is_private = false or p.author_id in (select id from friends))
      )
    )
    ${friendOnly}
    ${cursorSql}
    ${order}
    limit ${limit}
    ${offsetSql}
  `;
  return { text, params, limit, offset };
}

function storyCards(
  rows: Array<{
    id: number;
    kind: StoryCard["kind"];
    media_url: string | null;
    caption: string;
    bg: string;
    audience: "friends" | "public";
    created_at: unknown;
    expires_at: unknown;
    seen: boolean;
    view_count: number;
  }>,
  reactionMap: Map<number, ReactionCounts>,
  mine: Map<number, ReactionKind>,
): StoryCard[] {
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    mediaUrl: row.media_url === MEDIA_MARKER ? signedMediaUrl("story", row.id) : row.media_url,
    caption: row.caption,
    bg: row.bg,
    audience: row.audience,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
    seen: row.seen,
    viewCount: num(row.view_count),
    reactions: reactionMap.get(row.id) ?? emptyReactions(),
    myReaction: mine.get(row.id) ?? null,
  }));
}

async function reactionBag(sql: Sql, me: string, type: string, ids: number[]) {
  const bag = new Map<number, ReactionCounts>();
  const mine = new Map<number, ReactionKind>();
  if (!ids.length) return { bag, mine };
  const [counts, own] = await Promise.all([
    sql<{ target_id: number; kind: ReactionKind; n: number }>`
      select target_id, kind, count(*)::int as n from reactions
      where target_type = ${type} and target_id = any(${ids}::int[])
      group by target_id, kind
    `,
    sql<{ target_id: number; kind: ReactionKind }>`
      select target_id, kind from reactions
      where user_id = ${me} and target_type = ${type} and target_id = any(${ids}::int[])
    `,
  ]);
  for (const row of counts) {
    const item = bag.get(row.target_id) ?? emptyReactions();
    if (REACTIONS.includes(row.kind)) item[row.kind] = num(row.n);
    bag.set(row.target_id, item);
  }
  for (const row of own) mine.set(row.target_id, row.kind);
  return { bag, mine };
}

async function canSeeStory(sql: Sql, me: string, storyId: number) {
  const rows = await sql<{
    id: number;
    author_id: string;
    audience: "friends" | "public";
    expires_at: unknown;
  }>`
    select id, author_id, audience, expires_at from stories where id = ${storyId} limit 1
  `;
  const story = rows[0];
  if (!story || new Date(iso(story.expires_at)).getTime() <= Date.now()) return null;
  if (await isBlocked(sql, me, story.author_id)) return null;
  if (story.author_id === me) return story;
  const friends = await areFriends(sql, me, story.author_id);
  if (friends) return story;
  const profile = await sql<{ is_private: boolean }>`
    select is_private from profiles where user_id = ${story.author_id} limit 1
  `;
  if (story.audience === "public" && profile[0] && !profile[0].is_private) return story;
  return null;
}

async function assertDmAllowed(sql: Sql, me: string, other: string) {
  if (me === other) fail("You can't message yourself");
  if (await isBlocked(sql, me, other)) fail("You can't message this person");
  const profile = await loadProfileRow(sql, other);
  if (profile.message_policy === "friends" && !(await areFriends(sql, me, other))) {
    fail("This person only accepts messages from friends");
  }
}

async function ensureConversation(sql: Sql, me: string, other: string) {
  await assertDmAllowed(sql, me, other);
  const key = [me, other].sort().join(":");
  const found = await sql<{ id: number }>`select id from conversations where dm_key = ${key} limit 1`;
  let id = found[0]?.id;
  if (!id) {
    try {
      const inserted = await sql<{ id: number }>`
        insert into conversations (dm_key) values (${key}) returning id
      `;
      id = inserted[0].id;
    } catch {
      const again = await sql<{ id: number }>`select id from conversations where dm_key = ${key} limit 1`;
      id = again[0]?.id;
    }
  }
  if (!id) fail("Could not open the conversation");
  await sql`
    insert into conversation_members (conversation_id, user_id)
    values (${id}, ${me})
    on conflict (conversation_id, user_id) do nothing
  `;
  await sql`
    insert into conversation_members (conversation_id, user_id)
    values (${id}, ${other})
    on conflict (conversation_id, user_id) do nothing
  `;
  return id;
}

async function requireMember(sql: Sql, me: string, conversationId: number) {
  const rows = await sql`
    select 1 as ok from conversation_members
    where conversation_id = ${conversationId} and user_id = ${me}
    limit 1
  `;
  if (!rows.length) fail("Conversation not found");
}

function guard<T>(work: Promise<T>, fallback: string) {
  return work.catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "";
    const leaked = /select |insert |update |delete |syntax|violates|relation |duplicate key/i.test(message);
    if (message && message.length < 180 && !leaked) throw error;
    console.error("[hdm]", error);
    throw new Error(fallback);
  });
}

export function getBootstrap(userId: string) {
  return guard(database().then((sql) => bootstrap(sql, userId)), "Could not load HDM");
}

async function bootstrap(sql: Sql, me: string): Promise<Bootstrap> {
  await ensureProfile(sql, me);
  // A table-wide delete on every poll from every user serialized the database; sweep occasionally.
  if (Math.random() < 0.02) {
    await sql`delete from stories where expires_at < now() - interval '2 days'`;
  }
  const meRow = await loadProfileRow(sql, me);
  const meProfile = await toProfile(sql, me, meRow);
  const [suggestions, trending, communities, events, activeFriends, stories, notes, unreadMessages, incoming] =
    await Promise.all([
      suggest(sql, me),
      trends(sql),
      listCommunitiesInner(sql, me, 4),
      listEventsInner(sql, me, 3),
      active(sql, me),
      storyRings(sql, me),
      sql<{ n: number }>`
        select count(*)::int as n from notifications where user_id = ${me} and read_at is null
      `,
      sql<{ n: number }>`
        select count(*)::int as n
        from messages m
        join conversation_members cm
          on cm.conversation_id = m.conversation_id and cm.user_id = ${me}
        where m.sender_id <> ${me}
          and m.deleted_at is null
          and m.created_at > cm.last_read_at
      `,
      sql<{ n: number }>`
        select count(*)::int as n from friendships
        where addressee_id = ${me} and status = 'pending'
      `,
    ]);
  return {
    me: meProfile,
    suggestions,
    trending,
    communities,
    events,
    activeFriends,
    stories,
    unreadNotifications: num(notes[0]?.n),
    unreadMessages: num(unreadMessages[0]?.n),
    incomingRequests: num(incoming[0]?.n),
  };
}

async function suggest(sql: Sql, me: string): Promise<Profile[]> {
  const rows = await sql<ProfileRow & { mutuals: number }>`
    with mine as (
      select case when requester_id = ${me} then addressee_id else requester_id end as id
      from friendships
      where status = 'accepted' and (requester_id = ${me} or addressee_id = ${me})
    )
    select p.*, (
      select count(*)::int from friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = p.user_id and f.addressee_id in (select id from mine))
          or (f.addressee_id = p.user_id and f.requester_id in (select id from mine))
        )
    ) as mutuals
    from profile_cards p
    where p.user_id <> ${me}
      and not exists (
        select 1 from blocks b
        where (b.blocker_id = ${me} and b.blocked_id = p.user_id)
           or (b.blocker_id = p.user_id and b.blocked_id = ${me})
      )
      and not exists (
        select 1 from friendships f
        where (f.requester_id = ${me} and f.addressee_id = p.user_id)
           or (f.requester_id = p.user_id and f.addressee_id = ${me})
      )
    order by mutuals desc, p.created_at desc
    limit 8
  `;
  return toProfiles(sql, me, rows, (row, relation) => row.is_private && relation !== "friends");
}

async function trends(sql: Sql): Promise<Trend[]> {
  const rows = await sql<{ body: string }>`
    select p.body
    from posts p
    join profile_cards pr on pr.user_id = p.author_id
    where p.created_at > now() - interval '14 days'
      and p.visibility = 'public'
      and pr.is_private = false
      and p.community_id is null
      and p.body like '%#%'
    order by p.created_at desc
    limit 300
  `;
  const counts = new Map<string, number>();
  for (const row of rows) {
    const found = row.body.match(/#([a-zA-Z0-9_]{2,30})/g) ?? [];
    const seen = new Set<string>();
    for (const tag of found) {
      const key = tag.slice(1).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([tag, count]) => ({ tag, count }));
}

async function active(sql: Sql, me: string): Promise<PublicUser[]> {
  const rows = await sql<ProfileRow>`
    with mine as (
      select case when requester_id = ${me} then addressee_id else requester_id end as id
      from friendships
      where status = 'accepted' and (requester_id = ${me} or addressee_id = ${me})
    )
    select p.* from profile_cards p
    where p.user_id in (select id from mine)
      and p.last_seen_at > now() - interval '3 minutes'
    order by p.last_seen_at desc
    limit 8
  `;
  return rows.map((row) => pub(row));
}

async function storyRings(sql: Sql, me: string): Promise<StoryGroup[]> {
  const rows = await sql<{
    id: number;
    author_id: string;
    kind: StoryCard["kind"];
    bg: string;
    created_at: unknown;
    seen: boolean;
    username: string;
    display_name: string;
    avatar_url: string | null;
    last_seen_at: unknown;
    updated_at: unknown;
  }>`
    with friends as (
      select case when requester_id = ${me} then addressee_id else requester_id end as id
      from friendships
      where status = 'accepted' and (requester_id = ${me} or addressee_id = ${me})
    )
    select s.id, s.author_id, s.kind, s.bg, s.created_at,
      exists (
        select 1 from story_views v where v.story_id = s.id and v.viewer_id = ${me}
      ) as seen,
      p.username, p.display_name, p.avatar_url, p.last_seen_at, p.updated_at
    from stories s
    join profile_cards p on p.user_id = s.author_id
    where s.expires_at > now()
      and not exists (
        select 1 from blocks b
        where (b.blocker_id = ${me} and b.blocked_id = s.author_id)
           or (b.blocker_id = s.author_id and b.blocked_id = ${me})
      )
      and (
        s.author_id = ${me}
        or s.author_id in (select id from friends)
        or (s.audience = 'public' and p.is_private = false)
      )
    order by s.created_at asc
  `;
  const groups = new Map<string, StoryGroup>();
  for (const row of rows) {
    let group = groups.get(row.author_id);
    if (!group) {
      group = {
        author: pub({
          user_id: row.author_id,
          username: row.username,
          display_name: row.display_name,
          avatar_url: row.avatar_url,
          last_seen_at: row.last_seen_at,
          updated_at: row.updated_at,
        }),
        mine: row.author_id === me,
        hasUnseen: false,
        items: [],
      };
      groups.set(row.author_id, group);
    }
    const seen = row.author_id === me ? true : Boolean(row.seen);
    if (!seen) group.hasUnseen = true;
    group.items.push({
      id: row.id,
      kind: row.kind,
      createdAt: iso(row.created_at),
      seen,
      bg: row.bg,
    });
  }
  return [...groups.values()].sort((a, b) => {
    if (a.mine !== b.mine) return a.mine ? -1 : 1;
    if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
    return 0;
  });
}

export function getFeed(userId: string, filter: FeedFilter, cursor: string | null) {
  return guard(database().then((sql) => feed(sql, userId, filter, cursor)), "Could not load the feed");
}

async function feed(sql: Sql, me: string, filter: FeedFilter, cursor: string | null): Promise<FeedPage> {
  await ensureProfile(sql, me);
  const query = await visibleFeedWhere(me, filter, cursor);
  const rows = await sql.query<PostRow>(query.text, query.params);
  const posts = await hydratePosts(sql, me, rows, true);
  let nextCursor: string | null = null;
  if (rows.length === query.limit) {
    if (filter === "foryou") nextCursor = `p:${query.offset + query.limit}`;
    else {
      const last = rows[rows.length - 1];
      nextCursor = `${iso(last.created_at)}|${last.id}`;
    }
  }
  return { posts, nextCursor };
}

export function getPost(userId: string, postId: number) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const row = await requirePost(sql, userId, postId);
    const [post] = await hydratePosts(sql, userId, [row], true);
    return post;
  }), "Could not load that post");
}

export function createPost(
  userId: string,
  input: {
    body: string;
    feeling: string | null;
    location: string | null;
    visibility: Visibility;
    communityId: number | null;
    sharedPostId: number | null;
    media: { kind: "image" | "video"; url: string }[];
  },
) {
  return guard(database().then((sql) => insertPost(sql, userId, input)), "Could not publish that post");
}

async function insertPost(
  sql: Sql,
  me: string,
  input: {
    body: string;
    feeling: string | null;
    location: string | null;
    visibility: Visibility;
    communityId: number | null;
    sharedPostId: number | null;
    media: { kind: "image" | "video"; url: string }[];
  },
) {
  await ensureProfile(sql, me);
  if ((await countSince(sql, "posts", me)) >= 30) fail("You're posting too quickly. Try again soon.");
  const body = cleanText(input.body, 5000, "Post");
  if (!body && input.media.length === 0) fail("Write something or add a photo");
  if (input.media.length > 6) fail("You can attach up to 6 files");
  for (const file of input.media) {
    if (file.kind === "image") assertImage(file.url, "Image");
    else assertVideo(file.url);
  }
  let feeling: string | null = input.feeling;
  if (feeling && !FEELINGS.includes(feeling as (typeof FEELINGS)[number])) feeling = null;
  const location = input.location ? cleanText(input.location, 80, "Location") : null;
  if (!["public", "friends", "only_me"].includes(input.visibility)) fail("Invalid visibility");
  if (input.communityId) {
    if (!(await isMember(sql, input.communityId, me))) fail("Join the community before posting");
  }
  if (input.sharedPostId) await requirePost(sql, me, input.sharedPostId);
  const inserted = await sql<{ id: number }>`
    insert into posts (author_id, community_id, body, feeling, location_name, visibility, shared_post_id)
    values (
      ${me}, ${input.communityId}, ${body}, ${feeling}, ${location || null},
      ${input.visibility}, ${input.sharedPostId}
    )
    returning id
  `;
  const id = inserted[0].id;
  for (let i = 0; i < input.media.length; i += 1) {
    const file = input.media[i];
    await sql`
      insert into post_media (post_id, kind, url, sort_order)
      values (${id}, ${file.kind}, ${file.url}, ${i})
    `;
  }
  if (input.sharedPostId) {
    const original = await sql<{ author_id: string }>`select author_id from posts where id = ${input.sharedPostId}`;
    if (original[0]) {
      const name = await displayName(sql, me);
      await notify(sql, {
        userId: original[0].author_id,
        actorId: me,
        kind: "share",
        entityType: "post",
        entityId: input.sharedPostId,
        body: `${name} shared your post`,
        link: `/post/${input.sharedPostId}`,
      });
    }
  }
  return getPost(me, id);
}

export function updatePost(
  userId: string,
  input: { id: number; body: string; feeling: string | null; location: string | null; visibility: Visibility },
) {
  return guard(database().then(async (sql) => {
    const row = await requirePost(sql, userId, input.id);
    if (row.author_id !== userId) fail("You can only edit your own posts");
    const body = cleanText(input.body, 5000, "Post");
    const media = await sql`select 1 as ok from post_media where post_id = ${input.id} limit 1`;
    if (!body && !media.length && !row.shared_post_id) fail("Write something or keep a photo");
    let feeling: string | null = input.feeling;
    if (feeling && !FEELINGS.includes(feeling as (typeof FEELINGS)[number])) feeling = null;
    const location = input.location ? cleanText(input.location, 80, "Location") : null;
    if (!["public", "friends", "only_me"].includes(input.visibility)) fail("Invalid visibility");
    await sql`
      update posts
      set body = ${body}, feeling = ${feeling}, location_name = ${location || null},
          visibility = ${input.visibility}, updated_at = now()
      where id = ${input.id} and author_id = ${userId}
    `;
    return getPost(userId, input.id);
  }), "Could not update that post");
}

export function deletePost(userId: string, postId: number) {
  return guard(database().then(async (sql) => {
    const row = await requirePost(sql, userId, postId);
    if (row.author_id !== userId) fail("You can only delete your own posts");
    await sql`delete from posts where id = ${postId} and author_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that post");
}

export function setSaved(userId: string, postId: number, saved: boolean) {
  return guard(database().then(async (sql) => {
    await requirePost(sql, userId, postId);
    if (saved) {
      await sql`
        insert into saved_posts (user_id, post_id) values (${userId}, ${postId})
        on conflict (user_id, post_id) do nothing
      `;
    } else {
      await sql`delete from saved_posts where user_id = ${userId} and post_id = ${postId}`;
    }
    return { saved };
  }), "Could not update saved posts");
}

export function setReaction(
  userId: string,
  input: { targetType: "post" | "comment" | "story"; targetId: number; kind: ReactionKind | null },
) {
  return guard(database().then((sql) => react(sql, userId, input)), "Could not save that reaction");
}

async function react(
  sql: Sql,
  me: string,
  input: { targetType: "post" | "comment" | "story"; targetId: number; kind: ReactionKind | null },
) {
  let owner = "";
  let link = "/";
  let entityType = input.targetType;
  let entityId = input.targetId;
  if (input.targetType === "post") {
    const post = await requirePost(sql, me, input.targetId);
    owner = post.author_id;
    link = `/post/${post.id}`;
  } else if (input.targetType === "comment") {
    const rows = await sql<{ id: number; author_id: string; post_id: number }>`
      select id, author_id, post_id from comments where id = ${input.targetId} limit 1
    `;
    if (!rows.length) fail("Comment not found");
    await requirePost(sql, me, rows[0].post_id);
    owner = rows[0].author_id;
    link = `/post/${rows[0].post_id}`;
    entityType = "comment";
    entityId = rows[0].id;
  } else {
    const story = await canSeeStory(sql, me, input.targetId);
    if (!story) fail("Story not found");
    owner = story.author_id;
    link = `/?story=${story.author_id}`;
  }
  if (input.kind && !REACTIONS.includes(input.kind)) fail("Unknown reaction");
  const current = await sql<{ kind: ReactionKind }>`
    select kind from reactions
    where user_id = ${me} and target_type = ${input.targetType} and target_id = ${input.targetId}
    limit 1
  `;
  const next = input.kind && current[0]?.kind === input.kind ? null : input.kind;
  if (!next) {
    await sql`
      delete from reactions
      where user_id = ${me} and target_type = ${input.targetType} and target_id = ${input.targetId}
    `;
  } else {
    await sql`
      insert into reactions (user_id, target_type, target_id, kind)
      values (${me}, ${input.targetType}, ${input.targetId}, ${next})
      on conflict (user_id, target_type, target_id)
      do update set kind = excluded.kind, created_at = now()
    `;
    const name = await displayName(sql, me);
    await notify(sql, {
      userId: owner,
      actorId: me,
      kind: input.targetType === "story" ? "story_reaction" : "reaction",
      entityType,
      entityId,
      body: `${name} reacted to your ${input.targetType}`,
      link,
    });
  }
  return { kind: next };
}

export function listReactors(userId: string, targetType: "post" | "comment" | "story", targetId: number) {
  return guard(database().then(async (sql) => {
    if (targetType === "post") await requirePost(sql, userId, targetId);
    else if (targetType === "comment") {
      const rows = await sql<{ post_id: number }>`select post_id from comments where id = ${targetId}`;
      if (!rows.length) fail("Comment not found");
      await requirePost(sql, userId, rows[0].post_id);
    } else if (!(await canSeeStory(sql, userId, targetId))) fail("Story not found");
    const rows = await sql<ProfileRow & { kind: ReactionKind }>`
      select p.*, r.kind
      from reactions r
      join profile_cards p on p.user_id = r.user_id
      where r.target_type = ${targetType} and r.target_id = ${targetId}
      order by r.created_at desc
      limit 80
    `;
    return rows.map((row) => ({ user: pub(row), kind: row.kind }));
  }), "Could not load reactions");
}

async function hydrateComments(sql: Sql, me: string, rows: Array<{
  id: number;
  post_id: number;
  parent_id: number | null;
  author_id: string;
  body: string;
  created_at: unknown;
  updated_at: unknown;
}>): Promise<Comment[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const authors = await usersByIds(sql, [...new Set(rows.map((row) => row.author_id))]);
  const { bag, mine } = await reactionBag(sql, me, "comment", ids);
  return rows.map((row) => ({
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id,
    body: row.body,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    edited: edited(row.created_at, row.updated_at),
    author: authors.get(row.author_id) ?? {
      userId: row.author_id,
      username: "member",
      displayName: "Member",
      avatarUrl: null,
      lastSeenAt: null,
    },
    reactions: bag.get(row.id) ?? emptyReactions(),
    myReaction: mine.get(row.id) ?? null,
    replies: [],
  }));
}

export function listComments(userId: string, postId: number, offset: number) {
  return guard(database().then(async (sql) => {
    await requirePost(sql, userId, postId);
    const safeOffset = Math.max(0, offset);
    const parents = await sql<{
      id: number;
      post_id: number;
      parent_id: number | null;
      author_id: string;
      body: string;
      created_at: unknown;
      updated_at: unknown;
    }>`
      select * from comments
      where post_id = ${postId} and parent_id is null
      order by created_at desc
      limit 20 offset ${safeOffset}
    `;
    const comments = await hydrateComments(sql, userId, parents);
    const parentIds = comments.map((comment) => comment.id);
    if (parentIds.length) {
      const replies = await sql<{
        id: number;
        post_id: number;
        parent_id: number | null;
        author_id: string;
        body: string;
        created_at: unknown;
        updated_at: unknown;
      }>`
        select * from comments
        where parent_id = any(${parentIds}::int[])
        order by created_at asc
      `;
      const nested = await hydrateComments(sql, userId, replies);
      const byParent = new Map<number, Comment[]>();
      for (const reply of nested) {
        if (!reply.parentId) continue;
        const list = byParent.get(reply.parentId) ?? [];
        list.push(reply);
        byParent.set(reply.parentId, list);
      }
      for (const comment of comments) comment.replies = byParent.get(comment.id) ?? [];
    }
    return { comments, nextOffset: parents.length === 20 ? safeOffset + 20 : null };
  }), "Could not load comments");
}

export function addComment(userId: string, input: { postId: number; parentId: number | null; body: string }) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    if ((await countSince(sql, "comments", userId)) >= 80) fail("You're commenting too quickly.");
    const post = await requirePost(sql, userId, input.postId);
    const body = cleanText(input.body, 2000, "Comment", true);
    let parentId: number | null = null;
    let notifyUser = post.author_id;
    let kind = "comment";
    if (input.parentId) {
      const parents = await sql<{ id: number; post_id: number; parent_id: number | null; author_id: string }>`
        select id, post_id, parent_id, author_id from comments where id = ${input.parentId} limit 1
      `;
      if (!parents.length || parents[0].post_id !== input.postId) fail("That reply target is missing");
      parentId = parents[0].parent_id ?? parents[0].id;
      const root = parentId === parents[0].id
        ? parents[0]
        : (await sql<{ author_id: string }>`select author_id from comments where id = ${parentId}`)[0];
      notifyUser = parents[0].author_id;
      if (root && parentId !== parents[0].id) notifyUser = parents[0].author_id;
      kind = "reply";
    }
    const inserted = await sql<{ id: number }>`
      insert into comments (post_id, author_id, parent_id, body)
      values (${input.postId}, ${userId}, ${parentId}, ${body})
      returning id
    `;
    const name = await displayName(sql, userId);
    await notify(sql, {
      userId: notifyUser,
      actorId: userId,
      kind,
      entityType: "comment",
      entityId: inserted[0].id,
      body: kind === "reply" ? `${name} replied to your comment` : `${name} commented on your post`,
      link: `/post/${input.postId}`,
    });
    if (kind === "reply" && post.author_id !== notifyUser) {
      await notify(sql, {
        userId: post.author_id,
        actorId: userId,
        kind: "comment",
        entityType: "comment",
        entityId: inserted[0].id,
        body: `${name} replied on your post`,
        link: `/post/${input.postId}`,
      });
    }
    const rows = await sql<{
      id: number;
      post_id: number;
      parent_id: number | null;
      author_id: string;
      body: string;
      created_at: unknown;
      updated_at: unknown;
    }>`select * from comments where id = ${inserted[0].id}`;
    const [comment] = await hydrateComments(sql, userId, rows);
    return comment;
  }), "Could not post that comment");
}

export function updateComment(userId: string, commentId: number, body: string) {
  return guard(database().then(async (sql) => {
    const text = cleanText(body, 2000, "Comment", true);
    const rows = await sql<{ author_id: string }>`
      select author_id from comments where id = ${commentId} limit 1
    `;
    if (!rows.length || rows[0].author_id !== userId) fail("You can only edit your own comments");
    await sql`
      update comments set body = ${text}, updated_at = now()
      where id = ${commentId} and author_id = ${userId}
    `;
    return { ok: true };
  }), "Could not edit that comment");
}

export function deleteComment(userId: string, commentId: number) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ author_id: string }>`select author_id from comments where id = ${commentId}`;
    if (!rows.length || rows[0].author_id !== userId) fail("You can only delete your own comments");
    await sql`delete from comments where id = ${commentId} and author_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that comment");
}

export function reportContent(
  userId: string,
  input: { targetType: string; targetKey: string; reason: string; note: string },
) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    if (!["post", "comment", "profile", "story", "message"].includes(input.targetType)) fail("Invalid report");
    if (!REPORT_REASONS.has(input.reason)) fail("Choose a reason");
    const note = cleanText(input.note ?? "", 500, "Note");
    const key = cleanText(input.targetKey, 80, "Target", true);
    await sql`
      insert into reports (reporter_id, target_type, target_key, reason, note)
      values (${userId}, ${input.targetType}, ${key}, ${input.reason}, ${note})
      on conflict (reporter_id, target_type, target_key) do nothing
    `;
    return { ok: true };
  }), "Could not send that report");
}

export function getProfile(userId: string, username: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const rows = await sql<ProfileRow>`
      select * from profile_cards where lower(username) = lower(${username}) limit 1
    `;
    if (!rows.length) return null;
    const row = rows[0];
    if (await isBlocked(sql, userId, row.user_id)) {
      return { profile: await toProfile(sql, userId, row, true), posts: [] as Post[], hidden: true };
    }
    const relation = await relationOf(sql, userId, row.user_id);
    const restricted = row.is_private && relation !== "self" && relation !== "friends";
    const profile = await toProfile(sql, userId, row, restricted);
    if (restricted) return { profile, posts: [] as Post[], hidden: false };
    const postRows = await sql<PostRow>`
      select * from posts where author_id = ${row.user_id} and community_id is null
      order by created_at desc limit 30
    `;
    const visible: PostRow[] = [];
    for (const post of postRows) {
      if (await canSeePostRow(sql, userId, post)) visible.push(post);
    }
    return { profile, posts: await hydratePosts(sql, userId, visible, true), hidden: false };
  }), "Could not load that profile");
}

export function updateProfile(
  userId: string,
  input: {
    displayName: string;
    username: string;
    bio: string;
    location: string;
    website: string;
    avatarUrl: string | null;
    coverUrl: string | null;
    isPrivate: boolean;
    messagePolicy: "everyone" | "friends";
  },
) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const displayNameText = cleanText(input.displayName, 80, "Name", true);
    const username = cleanText(input.username, 24, "Username", true).toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(username) || RESERVED.has(username)) {
      fail("Username must be 3–24 letters, numbers, or underscores");
    }
    const bio = cleanText(input.bio ?? "", 280, "Bio");
    const location = cleanText(input.location ?? "", 80, "Location");
    const website = cleanText(input.website ?? "", 200, "Website");
    if (website && !/^https?:\/\/\S+$/i.test(website)) fail("Website must start with http:// or https://");
    if (input.messagePolicy !== "everyone" && input.messagePolicy !== "friends") fail("Invalid message setting");
    // The client echoes back the URL it was given (/api/media/... or an OAuth avatar).
    // Only a fresh data URL is a new upload; anything else keeps the stored value.
    const keepAvatar = typeof input.avatarUrl === "string" && !input.avatarUrl.startsWith("data:");
    const keepCover = typeof input.coverUrl === "string" && !input.coverUrl.startsWith("data:");
    const nextAvatar = keepAvatar ? null : input.avatarUrl;
    const nextCover = keepCover ? null : input.coverUrl;
    assertImage(nextAvatar, "Profile photo");
    assertImage(nextCover, "Cover photo");
    const taken = await sql`
      select user_id from profiles
      where lower(username) = ${username} and user_id <> ${userId}
      limit 1
    `;
    if (taken.length) fail("That username is taken");
    await sql`
      update profiles set
        display_name = ${displayNameText},
        username = ${username},
        bio = ${bio},
        location = ${location},
        website = ${website},
        avatar_url = case when ${keepAvatar}::boolean then avatar_url else ${nextAvatar}::text end,
        cover_url = case when ${keepCover}::boolean then cover_url else ${nextCover}::text end,
        is_private = ${input.isPrivate},
        message_policy = ${input.messagePolicy},
        updated_at = now()
      where user_id = ${userId}
    `;
    // Never copy the avatar into "user".image: it is a base64 data URL, and Better Auth
    // serializes the user row into the session_data cookie, which then overflows the
    // request header limit (494 REQUEST_HEADER_TOO_LARGE). The avatar lives in profiles.avatar_url.
    await sql`update "user" set name = ${displayNameText} where id = ${userId}`;
    const row = await loadProfileRow(sql, userId);
    return toProfile(sql, userId, row);
  }), "Could not save your profile");
}

export function searchAll(userId: string, q: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const query = cleanText(q, 80, "Search");
    if (query.length < 2) return { users: [] as Profile[], posts: [] as Post[], communities: [] as CommunityCard[] };
    const pattern = likePattern(query);
    const users = await sql<ProfileRow>`
      select * from profile_cards p
      where (p.username ilike ${pattern} or p.display_name ilike ${pattern})
        and p.user_id <> ${userId}
        and not exists (
          select 1 from blocks b
          where (b.blocker_id = ${userId} and b.blocked_id = p.user_id)
             or (b.blocker_id = p.user_id and b.blocked_id = ${userId})
        )
      order by p.display_name asc
      limit 12
    `;
    const profiles = await toProfiles(sql, userId, users, (row, relation) => row.is_private && relation !== "friends");
    const postRows = await sql<PostRow>`
      with friends as (
        select case when requester_id = ${userId} then addressee_id else requester_id end as id
        from friendships
        where status = 'accepted' and (requester_id = ${userId} or addressee_id = ${userId})
      ),
      member_of as (
        select community_id as id from community_members where user_id = ${userId}
      )
      select p.*
      from posts p
      join profile_cards pr on pr.user_id = p.author_id
      where (p.body ilike ${pattern} or pr.display_name ilike ${pattern} or pr.username ilike ${pattern})
        and not exists (
          select 1 from blocks b
          where (b.blocker_id = ${userId} and b.blocked_id = p.author_id)
             or (b.blocker_id = p.author_id and b.blocked_id = ${userId})
        )
        and (p.community_id is null or p.community_id in (select id from member_of) or p.author_id = ${userId})
        and (
          p.author_id = ${userId}
          or (
            p.visibility <> 'only_me'
            and (p.visibility = 'public' or p.author_id in (select id from friends))
            and (pr.is_private = false or p.author_id in (select id from friends))
          )
        )
      order by p.created_at desc
      limit 12
    `;
    const communities = await sql<CommunityCard & { member_count: number; joined: boolean; owner: boolean }>`
      select c.id, c.slug, c.name, c.description,
        (select count(*)::int from community_members m where m.community_id = c.id) as member_count,
        exists (select 1 from community_members m where m.community_id = c.id and m.user_id = ${userId}) as joined,
        c.owner_id = ${userId} as owner
      from communities c
      where c.name ilike ${pattern} or c.description ilike ${pattern}
      order by member_count desc, c.name asc
      limit 8
    `;
    return {
      users: profiles,
      posts: await hydratePosts(sql, userId, postRows, true),
      communities: communities.map(mapCommunity),
    };
  }), "Search failed");
}

export function friendAction(userId: string, otherId: string, action: "request" | "accept" | "reject" | "cancel" | "unfriend" | "block" | "unblock") {
  return guard(database().then((sql) => friends(sql, userId, otherId, action)), "Could not update that connection");
}

async function friends(sql: Sql, me: string, otherId: string, action: string) {
  await ensureProfile(sql, me);
  if (!otherId || otherId === me) fail("That person isn't available");
  const other = await sql`select user_id from profiles where user_id = ${otherId} limit 1`;
  if (!other.length) fail("That person isn't available");
  if (action === "block") {
    await sql`
      insert into blocks (blocker_id, blocked_id) values (${me}, ${otherId})
      on conflict (blocker_id, blocked_id) do nothing
    `;
    await sql`
      delete from friendships
      where (requester_id = ${me} and addressee_id = ${otherId})
         or (requester_id = ${otherId} and addressee_id = ${me})
    `;
    return { relation: "blocked" as Relation };
  }
  if (action === "unblock") {
    await sql`delete from blocks where blocker_id = ${me} and blocked_id = ${otherId}`;
    return { relation: await relationOf(sql, me, otherId) };
  }
  if (await isBlocked(sql, me, otherId)) fail("You can't connect with this person");
  if (action === "request") {
    if ((await countSince(sql, "friendships", me)) >= 40) fail("Too many requests. Try later.");
    const existing = await sql<{ id: number; requester_id: string; status: string }>`
      select id, requester_id, status from friendships
      where (requester_id = ${me} and addressee_id = ${otherId})
         or (requester_id = ${otherId} and addressee_id = ${me})
    `;
    if (existing.some((row) => row.status === "accepted")) return { relation: "friends" as Relation };
    const incoming = existing.find((row) => row.status === "pending" && row.requester_id !== me);
    if (incoming) {
      await sql`update friendships set status = 'accepted', updated_at = now() where id = ${incoming.id}`;
      await sql`
        delete from friendships
        where requester_id = ${me} and addressee_id = ${otherId} and status = 'pending'
      `;
      const name = await displayName(sql, me);
      await notify(sql, {
        userId: otherId,
        actorId: me,
        kind: "friend_accept",
        entityType: "friendship",
        entityId: incoming.id,
        body: `${name} accepted your friend request`,
        link: `/friends`,
      });
      return { relation: "friends" as Relation };
    }
    if (existing.some((row) => row.status === "pending" && row.requester_id === me)) {
      return { relation: "outgoing" as Relation };
    }
    const inserted = await sql<{ id: number }>`
      insert into friendships (requester_id, addressee_id, status)
      values (${me}, ${otherId}, 'pending')
      returning id
    `;
    const name = await displayName(sql, me);
    await notify(sql, {
      userId: otherId,
      actorId: me,
      kind: "friend_request",
      entityType: "friendship",
      entityId: inserted[0].id,
      body: `${name} sent you a friend request`,
      link: `/friends?tab=requests`,
    });
    return { relation: "outgoing" as Relation };
  }
  if (action === "cancel") {
    await sql`
      delete from friendships
      where requester_id = ${me} and addressee_id = ${otherId} and status = 'pending'
    `;
    return { relation: "none" as Relation };
  }
  if (action === "reject") {
    await sql`
      delete from friendships
      where requester_id = ${otherId} and addressee_id = ${me} and status = 'pending'
    `;
    return { relation: "none" as Relation };
  }
  if (action === "accept") {
    const pending = await sql<{ id: number }>`
      select id from friendships
      where requester_id = ${otherId} and addressee_id = ${me} and status = 'pending'
      limit 1
    `;
    if (!pending.length) fail("That request is no longer available");
    await sql`update friendships set status = 'accepted', updated_at = now() where id = ${pending[0].id}`;
    const name = await displayName(sql, me);
    await notify(sql, {
      userId: otherId,
      actorId: me,
      kind: "friend_accept",
      entityType: "friendship",
      entityId: pending[0].id,
      body: `${name} accepted your friend request`,
      link: `/friends`,
    });
    return { relation: "friends" as Relation };
  }
  if (action === "unfriend") {
    await sql`
      delete from friendships
      where status = 'accepted'
        and (
          (requester_id = ${me} and addressee_id = ${otherId})
          or (requester_id = ${otherId} and addressee_id = ${me})
        )
    `;
    return { relation: "none" as Relation };
  }
  fail("Unknown action");
}

export function listFriendBoard(userId: string, tab: "people" | "requests" | "friends" | "sent") {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    if (tab === "people") return { people: await suggest(sql, userId) };
    const rows = await sql<ProfileRow & { requester_id: string; addressee_id: string }>`
      select p.*, f.requester_id, f.addressee_id
      from friendships f
      join profile_cards p on p.user_id = case when f.requester_id = ${userId} then f.addressee_id else f.requester_id end
      where (
        (${tab} = 'friends' and f.status = 'accepted' and (f.requester_id = ${userId} or f.addressee_id = ${userId}))
        or (${tab} = 'requests' and f.status = 'pending' and f.addressee_id = ${userId})
        or (${tab} = 'sent' and f.status = 'pending' and f.requester_id = ${userId})
      )
      order by f.updated_at desc
      limit 80
    `;
    return { people: await toProfiles(sql, userId, rows) };
  }), "Could not load friends");
}

export function listBlocked(userId: string) {
  return guard(database().then(async (sql) => {
    const rows = await sql<ProfileRow>`
      select p.* from blocks b
      join profile_cards p on p.user_id = b.blocked_id
      where b.blocker_id = ${userId}
      order by b.created_at desc
    `;
    return rows.map((row) => pub(row));
  }), "Could not load blocked people");
}

export function createStory(
  userId: string,
  input: { kind: "image" | "video" | "text"; mediaUrl: string | null; caption: string; bg: string; audience: "friends" | "public" },
) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    if ((await countSince(sql, "stories", userId)) >= 30) fail("Story limit reached for today");
    const caption = cleanText(input.caption ?? "", 280, "Caption", input.kind === "text");
    const bg = ["violet", "ocean", "dusk", "ember", "forest"].includes(input.bg) ? input.bg : "violet";
    const profile = await loadProfileRow(sql, userId);
    const audience = profile.is_private ? "friends" : input.audience === "public" ? "public" : "friends";
    let media: string | null = null;
    if (input.kind === "image") {
      if (!input.mediaUrl) fail("Add an image");
      assertImage(input.mediaUrl, "Story");
      media = input.mediaUrl;
    } else if (input.kind === "video") {
      if (!input.mediaUrl) fail("Add a video");
      assertVideo(input.mediaUrl);
      media = input.mediaUrl;
    }
    const inserted = await sql<{ id: number }>`
      insert into stories (author_id, kind, media_url, caption, bg, audience, expires_at)
      values (${userId}, ${input.kind}, ${media}, ${caption}, ${bg}, ${audience}, now() + interval '24 hours')
      returning id
    `;
    return { id: inserted[0].id };
  }), "Could not publish that story");
}

export function getStoryDetail(userId: string, authorId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const authors = await sql<ProfileRow>`select * from profile_cards where user_id = ${authorId} limit 1`;
    if (!authors.length) fail("Story not found");
    const rows = await sql<{
      id: number;
      kind: StoryCard["kind"];
      media_url: string | null;
      caption: string;
      bg: string;
      audience: "friends" | "public";
      created_at: unknown;
      expires_at: unknown;
      seen: boolean;
      view_count: number;
      author_id: string;
    }>`
      select s.id, s.kind,
        case when substr(s.media_url, 1, 5) = 'data:' then '@media' else s.media_url end as media_url,
        s.caption, s.bg, s.audience, s.created_at, s.expires_at, s.author_id,
        exists (select 1 from story_views v where v.story_id = s.id and v.viewer_id = ${userId}) as seen,
        (select count(*)::int from story_views v where v.story_id = s.id) as view_count
      from stories s
      where s.author_id = ${authorId} and s.expires_at > now()
      order by s.created_at asc
    `;
    const visible = [];
    for (const row of rows) {
      if (await canSeeStory(sql, userId, row.id)) visible.push(row);
    }
    if (!visible.length) fail("Story not found");
    const ids = visible.map((row) => row.id);
    const { bag, mine } = await reactionBag(sql, userId, "story", ids);
    const detail: StoryDetail = {
      author: pub(authors[0]),
      mine: authorId === userId,
      items: storyCards(visible, bag, mine),
      replies: [],
      viewers: [],
    };
    if (authorId === userId) {
      const replies = await sql<ProfileRow & { id: number; body: string; created_at: unknown }>`
        select r.id, r.body, r.created_at, p.*
        from story_replies r
        join profile_cards p on p.user_id = r.author_id
        where r.story_id = any(${ids}::int[])
        order by r.created_at asc
        limit 40
      `;
      detail.replies = replies.map((row) => ({
        id: row.id,
        body: row.body,
        createdAt: iso(row.created_at),
        author: pub(row),
      }));
      const viewers = await sql<ProfileRow & { viewed_at: unknown }>`
        select p.*, v.viewed_at
        from story_views v
        join profile_cards p on p.user_id = v.viewer_id
        where v.story_id = any(${ids}::int[])
        order by v.viewed_at desc
        limit 40
      `;
      detail.viewers = viewers.map((row) => ({ ...pub(row), viewedAt: iso(row.viewed_at) }));
    }
    return detail;
  }), "Could not open that story");
}

export function viewStory(userId: string, storyId: number) {
  return guard(database().then(async (sql) => {
    const story = await canSeeStory(sql, userId, storyId);
    if (!story) fail("Story not found");
    if (story.author_id !== userId) {
      await sql`
        insert into story_views (story_id, viewer_id)
        values (${storyId}, ${userId})
        on conflict (story_id, viewer_id) do nothing
      `;
    }
    const rows = await sql<{ n: number }>`select count(*)::int as n from story_views where story_id = ${storyId}`;
    return { viewCount: num(rows[0]?.n) };
  }), "Could not record that view");
}

export function deleteStory(userId: string, storyId: number) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ author_id: string }>`select author_id from stories where id = ${storyId}`;
    if (!rows.length || rows[0].author_id !== userId) fail("You can only delete your own stories");
    await sql`delete from stories where id = ${storyId} and author_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that story");
}

export function replyStory(userId: string, storyId: number, body: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const story = await canSeeStory(sql, userId, storyId);
    if (!story) fail("Story not found");
    const text = cleanText(body, 500, "Reply", true);
    const inserted = await sql<{ id: number }>`
      insert into story_replies (story_id, author_id, body)
      values (${storyId}, ${userId}, ${text})
      returning id
    `;
    const name = await displayName(sql, userId);
    await notify(sql, {
      userId: story.author_id,
      actorId: userId,
      kind: "story_reply",
      entityType: "story",
      entityId: storyId,
      body: `${name} replied to your story`,
      link: `/?story=${story.author_id}`,
    });
    return { id: inserted[0].id };
  }), "Could not send that reply");
}

export function listConversations(userId: string) {
  return guard(database().then(async (sql) => convoList(sql, userId)), "Could not load messages");
}

async function convoList(sql: Sql, me: string): Promise<Conversation[]> {
  await ensureProfile(sql, me);
  const convos = await sql<{ id: number; updated_at: unknown }>`
    select c.id, c.updated_at
    from conversations c
    join conversation_members cm on cm.conversation_id = c.id
    where cm.user_id = ${me}
    order by c.updated_at desc
    limit 40
  `;
  if (!convos.length) return [];
  const ids = convos.map((row) => row.id);
  const others = await sql<ProfileRow & { conversation_id: number }>`
    select cm.conversation_id, p.*
    from conversation_members cm
    join profile_cards p on p.user_id = cm.user_id
    where cm.conversation_id = any(${ids}::int[]) and cm.user_id <> ${me}
  `;
  const lasts = await sql<{
    conversation_id: number;
    body: string;
    sender_id: string;
    created_at: unknown;
    deleted_at: unknown;
    shared_post_id: number | null;
  }>`
    select distinct on (conversation_id)
      conversation_id, body, sender_id, created_at, deleted_at, shared_post_id
    from messages
    where conversation_id = any(${ids}::int[])
    order by conversation_id, id desc
  `;
  const unread = await sql<{ conversation_id: number; n: number }>`
    select m.conversation_id, count(*)::int as n
    from messages m
    join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = ${me}
    where m.conversation_id = any(${ids}::int[])
      and m.sender_id <> ${me}
      and m.deleted_at is null
      and m.created_at > cm.last_read_at
    group by m.conversation_id
  `;
  const otherMap = new Map(others.map((row) => [row.conversation_id, row]));
  const lastMap = new Map(lasts.map((row) => [row.conversation_id, row]));
  const unreadMap = new Map(unread.map((row) => [row.conversation_id, num(row.n)]));
  return convos
    .filter((row) => otherMap.has(row.id))
    .map((row) => {
      const other = otherMap.get(row.id)!;
      const last = lastMap.get(row.id);
      const preview = !last
        ? "No messages yet"
        : last.deleted_at
          ? "Message deleted"
          : last.shared_post_id
            ? last.body || "Shared a post"
            : last.body;
      return {
        id: row.id,
        updatedAt: iso(row.updated_at),
        other: pub(other),
        lastBody: preview,
        lastAt: last ? iso(last.created_at) : null,
        lastMine: last?.sender_id === me,
        unread: unreadMap.get(row.id) ?? 0,
      };
    });
}

export function getThread(userId: string, conversationId: number, before: number | null) {
  return guard(database().then(async (sql) => {
    await requireMember(sql, userId, conversationId);
    const messages = await sql<{
      id: number;
      sender_id: string;
      body: string;
      shared_post_id: number | null;
      created_at: unknown;
      deleted_at: unknown;
    }>`
      select id, sender_id, body, shared_post_id, created_at, deleted_at
      from messages
      where conversation_id = ${conversationId}
        and (${before}::int is null or id < ${before})
      order by id desc
      limit 60
    `;
    await sql`
      update conversation_members set last_read_at = now()
      where conversation_id = ${conversationId} and user_id = ${userId}
    `;
    await sql`
      update notifications set read_at = now()
      where user_id = ${userId} and kind = 'message' and entity_id = ${conversationId} and read_at is null
    `;
    const others = await sql<ProfileRow>`
      select p.* from conversation_members cm
      join profile_cards p on p.user_id = cm.user_id
      where cm.conversation_id = ${conversationId} and cm.user_id <> ${userId}
      limit 1
    `;
    const ordered = messages.reverse();
    const chat: ChatMessage[] = ordered.map((row) => ({
      id: row.id,
      senderId: row.sender_id,
      body: row.deleted_at ? "" : row.body,
      sharedPostId: row.deleted_at ? null : row.shared_post_id,
      createdAt: iso(row.created_at),
      deleted: Boolean(row.deleted_at),
    }));
    return {
      other: others[0] ? pub(others[0]) : null,
      messages: chat,
      hasMore: messages.length === 60,
    };
  }), "Could not load that conversation");
}

export function openConversation(userId: string, otherId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const id = await ensureConversation(sql, userId, otherId);
    return { id };
  }), "Could not open that conversation");
}

export function sendMessage(
  userId: string,
  input: { conversationId: number | null; otherId: string | null; body: string; sharedPostId: number | null },
) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    if ((await countSince(sql, "messages", userId)) >= 150) fail("You're sending messages too quickly.");
    let conversationId = input.conversationId;
    if (!conversationId) {
      if (!input.otherId) fail("Choose someone to message");
      conversationId = await ensureConversation(sql, userId, input.otherId);
    }
    await requireMember(sql, userId, conversationId);
    const body = cleanText(input.body ?? "", 4000, "Message");
    if (!body && !input.sharedPostId) fail("Write a message");
    if (input.sharedPostId) await requirePost(sql, userId, input.sharedPostId);
    const inserted = await sql<{ id: number; created_at: unknown }>`
      insert into messages (conversation_id, sender_id, body, shared_post_id)
      values (${conversationId}, ${userId}, ${body}, ${input.sharedPostId})
      returning id, created_at
    `;
    await sql`update conversations set updated_at = now() where id = ${conversationId}`;
    await sql`
      update conversation_members set last_read_at = now()
      where conversation_id = ${conversationId} and user_id = ${userId}
    `;
    const members = await sql<{ user_id: string }>`
      select user_id from conversation_members
      where conversation_id = ${conversationId} and user_id <> ${userId}
    `;
    const name = await displayName(sql, userId);
    for (const member of members) {
      await notify(sql, {
        userId: member.user_id,
        actorId: userId,
        kind: "message",
        entityType: "conversation",
        entityId: conversationId,
        body: `${name} sent you a message`,
        link: `/messages/${conversationId}`,
      });
    }
    const message: ChatMessage = {
      id: inserted[0].id,
      senderId: userId,
      body,
      sharedPostId: input.sharedPostId,
      createdAt: iso(inserted[0].created_at),
      deleted: false,
    };
    return { conversationId, message };
  }), "Could not send that message");
}

export function deleteMessage(userId: string, messageId: number) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ sender_id: string }>`select sender_id from messages where id = ${messageId}`;
    if (!rows.length || rows[0].sender_id !== userId) fail("You can only delete your own messages");
    await sql`update messages set deleted_at = now(), body = '' where id = ${messageId} and sender_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that message");
}

export function searchMessages(userId: string, q: string) {
  return guard(database().then(async (sql) => {
    const query = cleanText(q, 80, "Search");
    if (query.length < 2) return [];
    const rows = await sql<{ id: number; conversation_id: number; body: string; created_at: unknown }>`
      select m.id, m.conversation_id, m.body, m.created_at
      from messages m
      join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = ${userId}
      where m.deleted_at is null and m.body ilike ${likePattern(query)}
      order by m.created_at desc
      limit 20
    `;
    return rows.map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      body: row.body,
      createdAt: iso(row.created_at),
    }));
  }), "Could not search messages");
}

export function listNotifications(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const rows = await sql<ProfileRow & {
      id: number;
      kind: string;
      body: string;
      link: string;
      created_at: unknown;
      read_at: unknown;
    }>`
      select n.id, n.kind, n.body, n.link, n.created_at, n.read_at, p.*
      from notifications n
      join profile_cards p on p.user_id = n.actor_id
      where n.user_id = ${userId}
      order by n.created_at desc
      limit 50
    `;
    const items: NotificationItem[] = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      body: row.body,
      link: row.link,
      createdAt: iso(row.created_at),
      read: Boolean(row.read_at),
      actor: pub(row),
    }));
    return items;
  }), "Could not load notifications");
}

export function markNotifications(userId: string, id: number | null) {
  return guard(database().then(async (sql) => {
    if (id) {
      await sql`
        update notifications set read_at = now()
        where id = ${id} and user_id = ${userId} and read_at is null
      `;
    } else {
      await sql`
        update notifications set read_at = now()
        where user_id = ${userId} and read_at is null
      `;
    }
    return { ok: true };
  }), "Could not update notifications");
}

function mapCommunity(row: {
  id: number;
  slug: string;
  name: string;
  description: string;
  member_count?: number;
  memberCount?: number;
  joined: boolean;
  owner: boolean;
}): CommunityCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    memberCount: num(row.member_count ?? row.memberCount),
    joined: Boolean(row.joined),
    owner: Boolean(row.owner),
  };
}

async function listCommunitiesInner(sql: Sql, me: string, limit: number) {
  const rows = await sql<{
    id: number;
    slug: string;
    name: string;
    description: string;
    member_count: number;
    joined: boolean;
    owner: boolean;
  }>`
    select c.id, c.slug, c.name, c.description,
      (select count(*)::int from community_members m where m.community_id = c.id) as member_count,
      exists (select 1 from community_members m where m.community_id = c.id and m.user_id = ${me}) as joined,
      c.owner_id = ${me} as owner
    from communities c
    order by member_count desc, c.created_at desc
    limit ${limit}
  `;
  return rows.map(mapCommunity);
}

export function listCommunities(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    return listCommunitiesInner(sql, userId, 40);
  }), "Could not load communities");
}

export function createCommunity(userId: string, name: string, description: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const title = cleanText(name, 60, "Name", true);
    const about = cleanText(description ?? "", 500, "Description");
    const slug = slugify(title);
    for (let i = 0; i < 6; i += 1) {
      const candidate = i === 0 ? slug : `${slug.slice(0, 14)}${10 + i}`;
      try {
        const inserted = await sql<{ id: number; slug: string }>`
          insert into communities (slug, name, description, owner_id)
          values (${candidate}, ${title}, ${about}, ${userId})
          returning id, slug
        `;
        await sql`
          insert into community_members (community_id, user_id, role)
          values (${inserted[0].id}, ${userId}, 'owner')
        `;
        return { slug: inserted[0].slug };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/unique|duplicate/i.test(message)) throw error;
      }
    }
    fail("Could not create that community");
  }), "Could not create that community");
}

export function getCommunity(userId: string, slug: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const rows = await sql<{
      id: number;
      slug: string;
      name: string;
      description: string;
      owner_id: string;
      member_count: number;
    }>`
      select c.*, (select count(*)::int from community_members m where m.community_id = c.id) as member_count
      from communities c where c.slug = ${slug} limit 1
    `;
    if (!rows.length) return null;
    const community = rows[0];
    const joined = await isMember(sql, community.id, userId);
    const members = await sql<ProfileRow>`
      select p.* from community_members m
      join profile_cards p on p.user_id = m.user_id
      where m.community_id = ${community.id}
      order by m.joined_at asc
      limit 24
    `;
    let posts: Post[] = [];
    if (joined) {
      const postRows = await sql<PostRow>`
        select * from posts where community_id = ${community.id}
        order by created_at desc limit 30
      `;
      const visible: PostRow[] = [];
      for (const post of postRows) if (await canSeePostRow(sql, userId, post)) visible.push(post);
      posts = await hydratePosts(sql, userId, visible, true);
    }
    return {
      id: community.id,
      slug: community.slug,
      name: community.name,
      description: community.description,
      memberCount: num(community.member_count),
      joined,
      owner: community.owner_id === userId,
      members: members.map((row) => pub(row)),
      posts,
    };
  }), "Could not load that community");
}

export function joinCommunity(userId: string, communityId: number, leave: boolean) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ owner_id: string }>`select owner_id from communities where id = ${communityId}`;
    if (!rows.length) fail("Community not found");
    if (leave) {
      if (rows[0].owner_id === userId) fail("Owners stay until the community is deleted");
      await sql`delete from community_members where community_id = ${communityId} and user_id = ${userId}`;
      return { joined: false };
    }
    await sql`
      insert into community_members (community_id, user_id, role)
      values (${communityId}, ${userId}, 'member')
      on conflict (community_id, user_id) do nothing
    `;
    return { joined: true };
  }), "Could not update membership");
}

export function deleteCommunity(userId: string, communityId: number) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ owner_id: string }>`select owner_id from communities where id = ${communityId}`;
    if (!rows.length || rows[0].owner_id !== userId) fail("Only the owner can delete this community");
    await sql`delete from communities where id = ${communityId} and owner_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that community");
}

async function listEventsInner(sql: Sql, me: string, limit: number): Promise<EventCard[]> {
  const rows = await sql<{
    id: number;
    title: string;
    description: string;
    location_name: string;
    starts_at: unknown;
    host_id: string;
    going: number;
    interested: number;
    my_rsvp: "going" | "interested" | null;
  }>`
    select e.id, e.title, e.description, e.location_name, e.starts_at, e.host_id,
      (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going') as going,
      (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'interested') as interested,
      (select status from event_rsvps r where r.event_id = e.id and r.user_id = ${me}) as my_rsvp
    from events e
    where e.starts_at > now() - interval '12 hours'
    order by e.starts_at asc
    limit ${limit}
  `;
  const hosts = await usersByIds(sql, [...new Set(rows.map((row) => row.host_id))]);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    location: row.location_name,
    startsAt: iso(row.starts_at),
    host: hosts.get(row.host_id) ?? {
      userId: row.host_id,
      username: "member",
      displayName: "Member",
      avatarUrl: null,
      lastSeenAt: null,
    },
    going: num(row.going),
    interested: num(row.interested),
    mine: row.host_id === me,
    myRsvp: row.my_rsvp,
  }));
}

export function listEvents(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    return listEventsInner(sql, userId, 40);
  }), "Could not load events");
}

export function createEvent(
  userId: string,
  input: { title: string; description: string; location: string; startsAt: string },
) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const title = cleanText(input.title, 80, "Title", true);
    const description = cleanText(input.description ?? "", 1000, "Description");
    const location = cleanText(input.location ?? "", 80, "Location");
    const starts = new Date(input.startsAt);
    if (Number.isNaN(starts.getTime())) fail("Choose a valid date");
    const inserted = await sql<{ id: number }>`
      insert into events (host_id, title, description, location_name, starts_at)
      values (${userId}, ${title}, ${description}, ${location}, ${starts.toISOString()})
      returning id
    `;
    await sql`
      insert into event_rsvps (event_id, user_id, status) values (${inserted[0].id}, ${userId}, 'going')
    `;
    return { id: inserted[0].id };
  }), "Could not create that event");
}

export function rsvpEvent(userId: string, eventId: number, status: "going" | "interested" | null) {
  return guard(database().then(async (sql) => {
    const rows = await sql`select id from events where id = ${eventId}`;
    if (!rows.length) fail("Event not found");
    if (!status) {
      await sql`delete from event_rsvps where event_id = ${eventId} and user_id = ${userId}`;
      return { status: null };
    }
    if (status !== "going" && status !== "interested") fail("Invalid RSVP");
    await sql`
      insert into event_rsvps (event_id, user_id, status)
      values (${eventId}, ${userId}, ${status})
      on conflict (event_id, user_id) do update set status = excluded.status
    `;
    return { status };
  }), "Could not update your RSVP");
}

export function deleteEvent(userId: string, eventId: number) {
  return guard(database().then(async (sql) => {
    const rows = await sql<{ host_id: string }>`select host_id from events where id = ${eventId}`;
    if (!rows.length || rows[0].host_id !== userId) fail("Only the host can delete this event");
    await sql`delete from events where id = ${eventId} and host_id = ${userId}`;
    return { ok: true };
  }), "Could not delete that event");
}

export function listMemories(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const rows = await sql<PostRow>`
      select * from posts
      where author_id = ${userId}
        and community_id is null
        and extract(month from created_at) = extract(month from now())
        and extract(day from created_at) = extract(day from now())
        and extract(year from created_at) < extract(year from now())
      order by created_at asc
    `;
    return hydratePosts(sql, userId, rows, true);
  }), "Could not load memories");
}

export function listSaved(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const ids = await sql<{ post_id: number }>`
      select post_id from saved_posts where user_id = ${userId}
      order by created_at desc limit 50
    `;
    const posts: Post[] = [];
    for (const row of ids) {
      const found = await sql<PostRow>`select * from posts where id = ${row.post_id}`;
      if (found[0] && (await canSeePostRow(sql, userId, found[0]))) {
        const [post] = await hydratePosts(sql, userId, [found[0]], true);
        if (post) posts.push(post);
      }
    }
    return posts;
  }), "Could not load saved posts");
}

export function submitSupport(userId: string, subject: string, body: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    const title = cleanText(subject, 120, "Subject", true);
    const text = cleanText(body, 4000, "Message", true);
    await sql`
      insert into support_requests (user_id, subject, body) values (${userId}, ${title}, ${text})
    `;
    return { ok: true };
  }), "Could not send that message");
}

export function touchPresence(userId: string) {
  return guard(database().then(async (sql) => {
    await ensureProfile(sql, userId);
    return { ok: true };
  }), "Could not update presence");
}
