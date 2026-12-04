-- HDM social graph. Applied once; never edit after it lands — add 0003+ instead.

create table if not exists profiles (
  user_id text primary key references "user"("id") on delete cascade,
  username text not null,
  display_name text not null,
  bio text not null default '',
  location text not null default '',
  website text not null default '',
  avatar_url text,
  cover_url text,
  is_private boolean not null default false,
  message_policy text not null default 'everyone',
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_message_policy_chk check (message_policy in ('everyone', 'friends')),
  constraint profiles_username_len check (char_length(username) between 3 and 24)
);

create unique index if not exists profiles_username_lower_idx on profiles (lower(username));

create table if not exists friendships (
  id serial primary key,
  requester_id text not null references "user"("id") on delete cascade,
  addressee_id text not null references "user"("id") on delete cascade,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_status_chk check (status in ('pending', 'accepted')),
  constraint friendships_distinct_chk check (requester_id <> addressee_id),
  constraint friendships_pair_uniq unique (requester_id, addressee_id)
);

create index if not exists friendships_addressee_idx on friendships (addressee_id, status);
create index if not exists friendships_requester_idx on friendships (requester_id, status);

create table if not exists blocks (
  blocker_id text not null references "user"("id") on delete cascade,
  blocked_id text not null references "user"("id") on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_distinct_chk check (blocker_id <> blocked_id)
);

create index if not exists blocks_blocked_idx on blocks (blocked_id);

create table if not exists communities (
  id serial primary key,
  slug text not null unique,
  name text not null,
  description text not null default '',
  owner_id text not null references "user"("id") on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists community_members (
  community_id integer not null references communities(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id),
  constraint community_role_chk check (role in ('owner', 'member'))
);

create index if not exists community_members_user_idx on community_members (user_id);

create table if not exists posts (
  id serial primary key,
  author_id text not null references "user"("id") on delete cascade,
  community_id integer references communities(id) on delete cascade,
  body text not null default '',
  feeling text,
  location_name text,
  visibility text not null default 'public',
  shared_post_id integer references posts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_visibility_chk check (visibility in ('public', 'friends', 'only_me'))
);

create index if not exists posts_author_idx on posts (author_id, created_at desc);
create index if not exists posts_created_idx on posts (created_at desc);
create index if not exists posts_community_idx on posts (community_id, created_at desc);
create index if not exists posts_shared_idx on posts (shared_post_id);

create table if not exists post_media (
  id serial primary key,
  post_id integer not null references posts(id) on delete cascade,
  kind text not null,
  url text not null,
  sort_order integer not null default 0,
  constraint post_media_kind_chk check (kind in ('image', 'video'))
);

create index if not exists post_media_post_idx on post_media (post_id, sort_order);

create table if not exists comments (
  id serial primary key,
  post_id integer not null references posts(id) on delete cascade,
  author_id text not null references "user"("id") on delete cascade,
  parent_id integer references comments(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists comments_post_idx on comments (post_id, created_at);

create table if not exists reactions (
  user_id text not null references "user"("id") on delete cascade,
  target_type text not null,
  target_id integer not null,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, target_type, target_id),
  constraint reactions_kind_chk check (kind in ('like', 'love', 'care', 'haha', 'wow', 'sad', 'angry')),
  constraint reactions_target_chk check (target_type in ('post', 'comment', 'story'))
);

create index if not exists reactions_target_idx on reactions (target_type, target_id);

create table if not exists saved_posts (
  user_id text not null references "user"("id") on delete cascade,
  post_id integer not null references posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists stories (
  id serial primary key,
  author_id text not null references "user"("id") on delete cascade,
  kind text not null,
  media_url text,
  caption text not null default '',
  bg text not null default 'violet',
  audience text not null default 'friends',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint stories_kind_chk check (kind in ('image', 'video', 'text')),
  constraint stories_audience_chk check (audience in ('friends', 'public'))
);

create index if not exists stories_author_exp_idx on stories (author_id, expires_at desc);

create table if not exists story_views (
  story_id integer not null references stories(id) on delete cascade,
  viewer_id text not null references "user"("id") on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create table if not exists story_replies (
  id serial primary key,
  story_id integer not null references stories(id) on delete cascade,
  author_id text not null references "user"("id") on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists story_replies_story_idx on story_replies (story_id, created_at);

create table if not exists conversations (
  id serial primary key,
  dm_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists conversation_members (
  conversation_id integer not null references conversations(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx on conversation_members (user_id);

create table if not exists messages (
  id serial primary key,
  conversation_id integer not null references conversations(id) on delete cascade,
  sender_id text not null references "user"("id") on delete cascade,
  body text not null default '',
  shared_post_id integer references posts(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists messages_conv_idx on messages (conversation_id, id);

create table if not exists notifications (
  id serial primary key,
  user_id text not null references "user"("id") on delete cascade,
  actor_id text not null references "user"("id") on delete cascade,
  kind text not null,
  entity_type text not null,
  entity_id integer not null default 0,
  body text not null default '',
  link text not null default '/',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists notifications_dedupe_idx
  on notifications (user_id, actor_id, kind, entity_type, entity_id);

create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists reports (
  id serial primary key,
  reporter_id text not null references "user"("id") on delete cascade,
  target_type text not null,
  target_key text not null,
  reason text not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint reports_unique unique (reporter_id, target_type, target_key),
  constraint reports_reason_chk check (reason in ('spam', 'harassment', 'hate', 'nudity', 'violence', 'other'))
);

create table if not exists events (
  id serial primary key,
  host_id text not null references "user"("id") on delete cascade,
  title text not null,
  description text not null default '',
  location_name text not null default '',
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists events_starts_idx on events (starts_at);

create table if not exists event_rsvps (
  event_id integer not null references events(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  status text not null,
  primary key (event_id, user_id),
  constraint event_rsvp_chk check (status in ('going', 'interested'))
);

create table if not exists support_requests (
  id serial primary key,
  user_id text not null references "user"("id") on delete cascade,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);
