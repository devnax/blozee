export const BLOG_CATEGORIES = [
  'Technology',
  'Engineering',
  'Design',
  'Architecture',
  'Science',
  'Business',
  'Productivity',
  'Culture',
  'Lifestyle',
  'Essays',
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  BIO_MAX: 300,
  TITLE_MAX: 160,
  SUBTITLE_MAX: 260,
  EXCERPT_MAX: 320,
  CONTENT_HTML_MAX: 450000,
  IMAGE_URL_MAX: 4096,
  COMMENT_BODY_MAX: 2000,
  TAG_MAX_COUNT: 5,
  TAG_MAX_LENGTH: 32,
  SKILLS_MAX_COUNT: 12,
  SKILLS_MAX_LENGTH: 32,
  REPOST_COMMENT_MAX: 500,
  NOTIF_EXCERPT_MAX: 180,
} as const;

export const POST_TYPES = [
  'feed',
  'product',
  'article',
  'course',
  'job',
] as const;

export type PostType = (typeof POST_TYPES)[number];

export const POST_TEMPLATE_TYPES = [
  'post',
  'product',
  'article',
  'course',
  'jobs',
  'text',
  'carousel',
  'gallery',
  'poll',
  'quote',
] as const;

export type PostTemplateType = (typeof POST_TEMPLATE_TYPES)[number];

export const POST_VISIBILITY_OPTIONS = ['public', 'only_me', 'specific'] as const;

export type PostVisibility = (typeof POST_VISIBILITY_OPTIONS)[number];

export const LOCAL_ASSET_R2_KEYS: Record<string, string> = {
  '/assets/aistudio/blozee_mark_562692c0.png': 'assets/blozee_mark_562692c0.png',
  '/images/blozee_mark_uploaded_dark.png': 'assets/blozee_mark_uploaded_dark.png',
  '/images/blozee_mark.png': 'assets/blozee_mark.png',
  '/images/blozee_mark_dark.png': 'assets/blozee_mark_dark.png',
  '/images/blozee_mark_1795285654324.jpg': 'assets/blozee_mark_1795285654324.jpg',
  '/images/monograph_logo_1795278385050.jpg': 'assets/monograph_logo_1795278385050.jpg',
  '/images/profile_banner_default_1795286658738.jpg':
    'banners/profile_banner_default_1795286658738.jpg',
  '/images/cover_architecture_light_1795278385520.jpg':
    'covers/cover_architecture_light_1795278385520.jpg',
  '/images/cover_typography_craft_1795278385414.jpg':
    'covers/cover_typography_craft_1795278385414.jpg',
  '/images/cover_quiet_engineering_1795278386854.jpg':
    'covers/cover_quiet_engineering_1795278386854.jpg',
  '/images/cover_library_reading_1795278385788.jpg':
    'covers/cover_library_reading_1795278385788.jpg',
  '/images/cover_science_optics_1795334822574.jpg':
    'covers/cover_science_optics_1795334822574.jpg',
  '/images/cover_design_studio_1795334823592.jpg':
    'covers/cover_design_studio_1795334823592.jpg',
  '/images/cover_culture_gallery_1795334822224.jpg':
    'covers/cover_culture_gallery_1795334822224.jpg',
  '/images/cover_systems_desk_1795334822928.jpg':
    'covers/cover_systems_desk_1795334822928.jpg',
  '/images/avatar_portrait_01.jpg': 'avatars/avatar_portrait_01.jpg',
  '/images/avatar_portrait_02.jpg': 'avatars/avatar_portrait_02.jpg',
  '/images/avatar_portrait_03.jpg': 'avatars/avatar_portrait_03.jpg',
  '/images/avatar_portrait_04.jpg': 'avatars/avatar_portrait_04.jpg',
  '/images/avatar_portrait_05.jpg': 'avatars/avatar_portrait_05.jpg',
  '/images/avatar_portrait_06.jpg': 'avatars/avatar_portrait_06.jpg',
  '/images/avatar_portrait_07.jpg': 'avatars/avatar_portrait_07.jpg',
  '/images/avatar_portrait_08.jpg': 'avatars/avatar_portrait_08.jpg',
  '/images/avatar_portrait_09.jpg': 'avatars/avatar_portrait_09.jpg',
  '/images/avatar_portrait_10.jpg': 'avatars/avatar_portrait_10.jpg',
  '/images/avatar_portrait_11.jpg': 'avatars/avatar_portrait_11.jpg',
  '/images/avatar_portrait_12.jpg': 'avatars/avatar_portrait_12.jpg',
};

export function resolveAssetToR2Url(
  localPath: string,
  r2BaseUrl?: string | null
): string {
  if (!localPath) return localPath;
  const key = LOCAL_ASSET_R2_KEYS[localPath];
  if (!key || !r2BaseUrl) return localPath;
  return `${r2BaseUrl.replace(/\/$/, '')}/${key}`;
}

export const GENERATED_ASSETS = {
  logo: '/assets/aistudio/blozee_mark_562692c0.png',
  logoDark: '/images/blozee_mark_uploaded_dark.png',
  socialLogo: '/images/blozee_social_logo.png',
  wordmark: '/images/blozee_wordmark_light.png',
  wordmarkDark: '/images/blozee_wordmark_dark.png',
  defaultBanner: '/images/profile_banner_default_1795286658738.jpg',
  avatars: [
    '/images/avatar_portrait_01.jpg',
    '/images/avatar_portrait_02.jpg',
    '/images/avatar_portrait_03.jpg',
    '/images/avatar_portrait_04.jpg',
    '/images/avatar_portrait_05.jpg',
    '/images/avatar_portrait_06.jpg',
    '/images/avatar_portrait_07.jpg',
    '/images/avatar_portrait_08.jpg',
    '/images/avatar_portrait_09.jpg',
    '/images/avatar_portrait_10.jpg',
    '/images/avatar_portrait_11.jpg',
    '/images/avatar_portrait_12.jpg',
  ],
  covers: [
    {
      label: 'Architectural Courtyard',
      url: '/images/cover_architecture_light_1795278385520.jpg',
    },
    {
      label: 'Typography Specimen',
      url: '/images/cover_typography_craft_1795278385414.jpg',
    },
    {
      label: 'Engineering Desk',
      url: '/images/cover_quiet_engineering_1795278386854.jpg',
    },
    {
      label: 'Reading Room',
      url: '/images/cover_library_reading_1795278385788.jpg',
    },
    {
      label: 'Optical Lab',
      url: '/images/cover_science_optics_1795334822574.jpg',
    },
    {
      label: 'Design Studio',
      url: '/images/cover_design_studio_1795334823592.jpg',
    },
    {
      label: 'Gallery Hall',
      url: '/images/cover_culture_gallery_1795334822224.jpg',
    },
    {
      label: 'Systems Workspace',
      url: '/images/cover_systems_desk_1795334822928.jpg',
    },
  ],
} as const;
