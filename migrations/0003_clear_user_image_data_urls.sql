-- Profile photos were copied into "user"."image" as base64 data URLs. Better Auth puts the
-- user row into the session_data cookie, so those rows produced cookies large enough to
-- trigger 494 REQUEST_HEADER_TOO_LARGE. Keep the photo in profiles.avatar_url only.

update profiles p
set avatar_url = u."image"
from "user" u
where u."id" = p.user_id
  and p.avatar_url is null
  and u."image" like 'data:%';

update "user" set "image" = null where "image" like 'data:%';
