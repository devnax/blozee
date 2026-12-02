-- =============================================================================
-- Production PostgreSQL Migration: Normalize `posts` & Add Feature Tables
-- =============================================================================
-- Run inside a transaction on your production PostgreSQL / Neon database.
-- Safe & idempotent: checks column existence before backfilling, then drops
-- deprecated columns from `posts`.
-- =============================================================================

BEGIN;

-- 1. Create `post_counts` table (stores views, likes, comments, reposts counts)
CREATE TABLE IF NOT EXISTS post_counts (
  id serial PRIMARY KEY,
  post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  views_count integer NOT NULL DEFAULT 0,
  likes_count integer NOT NULL DEFAULT 0,
  comments_count integer NOT NULL DEFAULT 0,
  reposts_count integer NOT NULL DEFAULT 0,
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS post_counts_post_idx ON post_counts (post_id);

-- 2. Create `post_allowed_users` table (replaces `posts.allowed_user_ids`)
CREATE TABLE IF NOT EXISTS post_allowed_users (
  id serial PRIMARY KEY,
  post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS post_allowed_users_post_user_idx ON post_allowed_users (post_id, user_id);
CREATE INDEX IF NOT EXISTS post_allowed_users_user_idx ON post_allowed_users (user_id);

-- 3. Create `course_enrollments` table (for course enrollment tracking)
CREATE TABLE IF NOT EXISTS course_enrollments (
  id serial PRIMARY KEY,
  post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  progress integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS course_enrollments_post_user_idx ON course_enrollments (post_id, user_id);
CREATE INDEX IF NOT EXISTS course_enrollments_user_idx ON course_enrollments (user_id);

-- 4. Ensure `post_reposts` has `repost_post_id` and `comment` columns
ALTER TABLE post_reposts
  ADD COLUMN IF NOT EXISTS repost_post_id integer REFERENCES posts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS comment text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS post_reposts_repost_post_idx ON post_reposts (repost_post_id);

-- 5. Ensure `post_comments` supports image & GIF attachments
ALTER TABLE post_comments
  ADD COLUMN IF NOT EXISTS media_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT '';

-- 6. Ensure `post_metas` exists with unique constraint for safe upserts
CREATE TABLE IF NOT EXISTS post_metas (
  id serial PRIMARY KEY,
  post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  meta_key text NOT NULL,
  meta_value text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS post_metas_post_key_idx ON post_metas (post_id, meta_key);
CREATE INDEX IF NOT EXISTS post_metas_key_idx ON post_metas (meta_key);

-- 7. Backfill all legacy `posts` data into normalized tables before dropping columns
DO $$
BEGIN
  -- 7a. Backfill counts into `post_counts`
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'posts' AND column_name = 'views_count'
  ) THEN
    INSERT INTO post_counts (post_id, views_count, likes_count, comments_count, reposts_count, updated_at)
    SELECT
      id,
      COALESCE(views_count, 0),
      COALESCE(likes_count, 0),
      COALESCE(comments_count, 0),
      COALESCE(reposts_count, 0),
      NOW()
    FROM posts
    ON CONFLICT (post_id) DO UPDATE
      SET views_count = GREATEST(post_counts.views_count, EXCLUDED.views_count),
          likes_count = GREATEST(post_counts.likes_count, EXCLUDED.likes_count),
          comments_count = GREATEST(post_counts.comments_count, EXCLUDED.comments_count),
          reposts_count = GREATEST(post_counts.reposts_count, EXCLUDED.reposts_count),
          updated_at = NOW();
  ELSE
    INSERT INTO post_counts (post_id, views_count, likes_count, comments_count, reposts_count, updated_at)
    SELECT id, 0, 0, 0, 0, NOW()
    FROM posts
    ON CONFLICT (post_id) DO NOTHING;
  END IF;

  -- 7b. Backfill `allowed_user_ids` jsonb into `post_allowed_users`
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'posts' AND column_name = 'allowed_user_ids'
  ) THEN
    INSERT INTO post_allowed_users (post_id, user_id)
    SELECT p.id, (elem::text)::int
    FROM posts p, jsonb_array_elements(p.allowed_user_ids) AS elem
    WHERE jsonb_typeof(p.allowed_user_ids) = 'array'
      AND (elem::text) ~ '^[0-9]+$'
      AND EXISTS (SELECT 1 FROM users u WHERE u.id = (elem::text)::int)
    ON CONFLICT (post_id, user_id) DO NOTHING;
  END IF;

  -- 7c. Backfill `repost_of_id` into `post_reposts`
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'posts' AND column_name = 'repost_of_id'
  ) THEN
    INSERT INTO post_reposts (post_id, user_id, repost_post_id, comment, created_at)
    SELECT
      p.repost_of_id,
      p.author_id,
      p.id,
      COALESCE(p.subtitle, ''),
      p.created_at
    FROM posts p
    WHERE p.repost_of_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM posts orig WHERE orig.id = p.repost_of_id)
    ON CONFLICT (post_id, user_id) DO UPDATE
      SET repost_post_id = COALESCE(post_reposts.repost_post_id, EXCLUDED.repost_post_id),
          comment = CASE WHEN post_reposts.comment = '' THEN EXCLUDED.comment ELSE post_reposts.comment END;
  END IF;

  -- 7d. Backfill `title`, `subtitle`, `excerpt`, `cover_image`, `category`, `content_type` into `post_metas`
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'title') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'title', title FROM posts WHERE COALESCE(title, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'subtitle') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'subtitle', subtitle FROM posts WHERE COALESCE(subtitle, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'excerpt') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'excerpt', excerpt FROM posts WHERE COALESCE(excerpt, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'cover_image') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'coverImage', cover_image FROM posts WHERE COALESCE(cover_image, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'category') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'category', category FROM posts WHERE COALESCE(category, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'posts' AND column_name = 'content_type') THEN
    INSERT INTO post_metas (post_id, meta_key, meta_value)
    SELECT id, 'contentType', content_type FROM posts WHERE COALESCE(content_type, '') <> ''
    ON CONFLICT (post_id, meta_key) DO NOTHING;
  END IF;
END $$;

-- 8. Drop deprecated columns from `posts`
ALTER TABLE posts
  DROP COLUMN IF EXISTS title,
  DROP COLUMN IF EXISTS subtitle,
  DROP COLUMN IF EXISTS excerpt,
  DROP COLUMN IF EXISTS cover_image,
  DROP COLUMN IF EXISTS category,
  DROP COLUMN IF EXISTS repost_of_id,
  DROP COLUMN IF EXISTS content_type,
  DROP COLUMN IF EXISTS reading_time_minutes,
  DROP COLUMN IF EXISTS views_count,
  DROP COLUMN IF EXISTS likes_count,
  DROP COLUMN IF EXISTS comments_count,
  DROP COLUMN IF EXISTS reposts_count,
  DROP COLUMN IF EXISTS allowed_user_ids,
  DROP COLUMN IF EXISTS template_type;

ALTER TABLE course_topics
  DROP COLUMN IF EXISTS template_type;

COMMIT;
