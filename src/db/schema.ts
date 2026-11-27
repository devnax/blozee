import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { PostTemplateType, PostType, PostVisibility } from '@/lib/constants';
import type { PostTemplateData } from '@/lib/types';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().default(''),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  bannerUrl: text('banner_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  websiteUrl: text('website_url').notNull().default(''),
  twitterUrl: text('twitter_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  authProvider: text('auth_provider').notNull().default('email'),
  emailVerified: boolean('email_verified').notNull().default(false),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  totpSecret: text('totp_secret').notNull().default(''),
  pushNotificationsEnabled: boolean('push_notifications_enabled').notNull().default(true),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authTokens = pgTable('auth_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  type: text('type').notNull(), // 'email_verify' | 'password_reset'
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().default(''),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  contentHtml: text('content_html').notNull(),
  excerpt: text('excerpt').notNull().default(''),
  coverImage: text('cover_image').notNull().default(''),
  category: text('category').notNull(),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('published'), // 'draft' | 'published'
  visibility: text('visibility').$type<PostVisibility>().notNull().default('public'),
  allowedUserIds: jsonb('allowed_user_ids').$type<number[]>().notNull().default([]),
  scheduledAt: timestamp('scheduled_at'),
  mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
  type: text('type').$type<PostType>().notNull().default('feed'),
  templateType: text('template_type').$type<PostTemplateType>().notNull().default('text'),
  templateData: jsonb('template_data').$type<PostTemplateData>().notNull().default({}),
  repostOfId: integer('repost_of_id'),
  readingTimeMinutes: integer('reading_time_minutes').notNull().default(1),
  viewsCount: integer('views_count').notNull().default(0),
  likesCount: integer('likes_count').notNull().default(0),
  commentsCount: integer('comments_count').notNull().default(0),
  repostsCount: integer('reposts_count').notNull().default(0),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const postLikes = pgTable(
  'post_likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_likes_post_user_idx').on(table.postId, table.userId)]
);

export const savedPosts = pgTable(
  'saved_posts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_posts_post_user_idx').on(table.postId, table.userId)]
);

export const postReposts = pgTable(
  'post_reposts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_reposts_post_user_idx').on(table.postId, table.userId)]
);

export const postPollVotes = pgTable(
  'post_poll_votes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_poll_votes_post_user_idx').on(table.postId, table.userId)]
);

export const userFollows = pgTable(
  'user_follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_follows_pair_idx').on(table.followerId, table.followingId),
  ]
);

export const postComments = pgTable('post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  parentId: integer('parent_id'),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailyPostStats = pgTable(
  'daily_post_stats',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    dateKey: text('date_key').notNull(),
    views: integer('views').notNull().default(0),
    likes: integer('likes').notNull().default(0),
    comments: integer('comments').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('daily_stats_post_date_idx').on(table.postId, table.dateKey)]
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'like' | 'comment' | 'follow'
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  excerpt: text('excerpt').notNull().default(''),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminSettings = pgTable('admin_settings', {
  id: integer('id').primaryKey(),
  signupEmailAlertEnabled: boolean('signup_email_alert_enabled').notNull().default(true),
  signupAlertRecipient: text('signup_alert_recipient')
    .notNull()
    .default('devnaxrul@gmail.com'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const signupAlertLogs = pgTable('signup_alert_logs', {
  id: serial('id').primaryKey(),
  newUserId: integer('new_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  newUserEmail: text('new_user_email').notNull(),
  newUserName: text('new_user_name').notNull(),
  authProvider: text('auth_provider').notNull().default('email'),
  recipientEmail: text('recipient_email').notNull(),
  deliveryStatus: text('delivery_status').notNull(), // 'sent' | 'disabled' | 'not_configured' | 'failed'
  deliveryChannel: text('delivery_channel').notNull().default('none'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contentReports = pgTable('content_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(), // 'post' | 'comment'
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  commentId: integer('comment_id').references(() => postComments.id, {
    onDelete: 'cascade',
  }),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
  adminNote: text('admin_note').notNull().default(''),
  resolvedById: integer('resolved_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userActivities = pgTable('user_activities', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'search' | 'view_post' | 'like_post' | 'comment_post' | 'visit_profile'
  queryText: text('query_text').notNull().default(''),
  targetType: text('target_type').notNull().default(''),
  targetId: integer('target_id'),
  targetSlug: text('target_slug').notNull().default(''),
  targetTitle: text('target_title').notNull().default(''),
  targetUrl: text('target_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courseLessons = pgTable('course_lessons', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courseTopics = pgTable('course_topics', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id')
    .references(() => courseLessons.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  contentHtml: text('content_html').notNull().default(''),
  templateType: text('template_type').$type<PostTemplateType>().notNull().default('post'),
  templateData: jsonb('template_data').$type<PostTemplateData>().notNull().default({}),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  posts: many(posts),
  likes: many(postLikes),
  saved: many(savedPosts),
  reposts: many(postReposts),
  comments: many(postComments),
  notifications: many(notifications),
  activities: many(userActivities),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  author: one(users, {
    fields: [posts.authorId],
    references: [users.id],
  }),
  likes: many(postLikes),
  savedBy: many(savedPosts),
  repostedBy: many(postReposts),
  comments: many(postComments),
  dailyStats: many(dailyPostStats),
  courseLessons: many(courseLessons),
}));

export const courseLessonsRelations = relations(courseLessons, ({ one, many }) => ({
  post: one(posts, {
    fields: [courseLessons.postId],
    references: [posts.id],
  }),
  topics: many(courseTopics),
}));

export const courseTopicsRelations = relations(courseTopics, ({ one }) => ({
  lesson: one(courseLessons, {
    fields: [courseTopics.lessonId],
    references: [courseLessons.id],
  }),
}));

export const userActivitiesRelations = relations(userActivities, ({ one }) => ({
  user: one(users, {
    fields: [userActivities.userId],
    references: [users.id],
  }),
}));

export const postCommentsRelations = relations(postComments, ({ one }) => ({
  post: one(posts, {
    fields: [postComments.postId],
    references: [posts.id],
  }),
  author: one(users, {
    fields: [postComments.authorId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, {
    fields: [notifications.recipientId],
    references: [users.id],
  }),
  actor: one(users, {
    fields: [notifications.actorId],
    references: [users.id],
  }),
  post: one(posts, {
    fields: [notifications.postId],
    references: [posts.id],
  }),
}));
