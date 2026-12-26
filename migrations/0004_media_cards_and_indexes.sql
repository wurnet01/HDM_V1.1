-- Read-side profile shape that never ships base64 photos. Inline data URLs are replaced
-- by the '@media' marker; the app turns that into a signed /api/media URL. substr() lets
-- Postgres read only the first bytes of the TOASTed value instead of the whole blob.
create or replace view profile_cards as
select
  user_id,
  username,
  display_name,
  bio,
  location,
  website,
  case when substr(avatar_url, 1, 5) = 'data:' then '@media' else avatar_url end as avatar_url,
  case when substr(cover_url, 1, 5) = 'data:' then '@media' else cover_url end as cover_url,
  is_private,
  message_policy,
  last_seen_at,
  created_at,
  updated_at
from profiles;

create index if not exists stories_expires_idx on stories (expires_at);
create index if not exists notifications_unread_idx on notifications (user_id) where read_at is null;
create index if not exists messages_sender_created_idx on messages (sender_id, created_at);
create index if not exists comments_author_created_idx on comments (author_id, created_at);
create index if not exists story_views_viewer_idx on story_views (viewer_id);
