-- ============================================================================
-- Blozee Production Demo Seed: 15 Users + 43 Domain-Specific Posts (2-4 each)
-- Safe & Idempotent: Uses email/slug lookups so existing IDs are never touched.
-- Demo password for all 15 accounts: DemoPass!2026
-- Usage: psql "$DATABASE_URL" -f src/db/production_demo_seed.sql
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.upsert_demo_post(
  p_author_id INTEGER,
  p_slug TEXT,
  p_title TEXT,
  p_subtitle TEXT,
  p_category TEXT,
  p_content TEXT,
  p_excerpt TEXT,
  p_read_mins INTEGER,
  p_views INTEGER,
  p_likes INTEGER,
  p_days_ago INTEGER,
  p_tags TEXT[]
) RETURNS VOID AS $$
DECLARE
  v_post_id INTEGER;
  v_tag TEXT;
BEGIN
  SELECT id INTO v_post_id FROM posts WHERE slug = p_slug LIMIT 1;
  IF v_post_id IS NULL THEN
    INSERT INTO posts (
      author_id, slug, title, subtitle, content_type, content, excerpt,
      category, status, visibility, type, template_type,
      reading_time_minutes, views_count, likes_count, published_at
    ) VALUES (
      p_author_id, p_slug, p_title, p_subtitle, 'markdown', p_content, p_excerpt,
      p_category, 'published', 'public', 'feed', 'text',
      p_read_mins, p_views, p_likes, NOW() - (p_days_ago || ' days')::INTERVAL
    )
    RETURNING id INTO v_post_id;

    FOREACH v_tag IN ARRAY p_tags LOOP
      INSERT INTO post_tags (post_id, tag)
      VALUES (v_post_id, lower(v_tag))
      ON CONFLICT (post_id, tag) DO NOTHING;
    END LOOP;
  END IF;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  v_hash CONSTANT TEXT := '1d2e6c9a5d3e0b3fbe694cb128cb556d:b55cad8cca94e4db3a2f4bf753621949cfecc564044a2b992e573e69ae782bda34452014de528a37dd6432ceb024ffe1d696d65d4c333e864f9f05883e606a56';
  v_uid INTEGER;
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. Elena Vance — Distributed Systems & Databases (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'elenavance', 'elena.vance@demo.blozee.org', v_hash, 'Elena Vance',
    'Principal Systems Engineer focused on PostgreSQL internals, consensus protocols, and high-throughput storage engines.',
    '["PostgreSQL", "Distributed Systems", "Go", "Rust"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'elena.vance@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-pg-connection-pooling-at-scale',
    'Why Your PostgreSQL Connection Pool Is Silently Bottlenecking Tail Latency',
    'How transaction-mode pooling, prepared statements, and queue wait times interact under burst traffic.',
    'Engineering',
    E'Most teams tune `max_connections` by guessing a large number and hoping PgBouncer absorbs the rest. Under bursty microservices traffic, oversized pools thrash CPU caches and inflate p99 query latency.\n\n### Three Rules We Use in Production\n\n- **Size the backend pool to CPU cores**: Start at `(core_count * 2) + effective_spindle_count` and measure context-switch overhead before scaling up.\n- **Watch `cl_waiting` instead of CPU %**: Saturated connection queues cause cascading request timeouts long before database CPU hits 90%.\n- **Enforce statement timeouts per role**: Never let an analytics query share the same timeout budget as checkout transactions.\n\n```sql\nALTER ROLE app_oltp SET statement_timeout = ''2500ms'';\nALTER ROLE app_oltp SET lock_timeout = ''500ms'';\n```',
    'How transaction-mode pooling, prepared statements, and queue wait times interact under burst traffic.',
    4, 1420, 94, 2, ARRAY['postgresql', 'databases', 'performance']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-idempotency-keys-in-distributed-apis',
    'Designing Idempotency Keys That Survive Partial Failures',
    'A practical pattern for preventing duplicate writes across retries, timeouts, and worker crashes.',
    'Engineering',
    E'Network timeouts leave clients unable to tell whether a mutation committed or failed before reaching the database. Idempotency keys turn ambiguous retries into safe, deterministic replays.\n\n### Key Implementation Details\n\n1. **Store the key in the same ACID transaction** as the domain mutation so you never record a key without its side effect.\n2. **Hash the request payload** alongside the key and reject mismatched payloads with `422 Unprocessable Entity`.\n3. **Set an explicit TTL** (24–72 hours) and clean up expired keys in small batched deletes to avoid table bloat.',
    'A practical pattern for preventing duplicate writes across retries, timeouts, and worker crashes.',
    3, 980, 67, 7, ARRAY['distributed-systems', 'api-design', 'backend']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-zero-downtime-schema-migrations',
    'Zero-Downtime PostgreSQL Migrations Without Locking Production',
    'Using expand-and-contract, NOT VALID constraints, and concurrent index builds.',
    'Engineering',
    E'A single `ALTER TABLE ... ADD CONSTRAINT` or non-concurrent index build can stall every read and write behind an `ACCESS EXCLUSIVE` lock.\n\n### Safe Migration Checklist\n\n- Always run `CREATE INDEX CONCURRENTLY` outside a transaction block.\n- Add foreign keys and check constraints with `NOT VALID`, then run `VALIDATE CONSTRAINT` in a separate step.\n- Drop columns only after the previous application deployment is completely drained.',
    'Using expand-and-contract, NOT VALID constraints, and concurrent index builds.',
    3, 1150, 81, 14, ARRAY['postgresql', 'migrations', 'devops']
  );

  -- --------------------------------------------------------------------------
  -- 2. Marcus Chen — Design Systems & UI Architecture (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'marcuschen', 'marcus.chen@demo.blozee.org', v_hash, 'Marcus Chen',
    'Staff Design Technologist building accessible component libraries, semantic color tokens, and editorial web interfaces.',
    '["Design Systems", "CSS", "Accessibility", "React"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'marcus.chen@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-semantic-tokens-over-palette-names',
    'Stop Naming CSS Tokens After Colors—Name Them After Roles',
    'Why `--surface-elevated` and `--text-muted` outlive every brand refresh.',
    'Design',
    E'When teams hardcode `stone-200` or `blue-600` directly into feature components, supporting dark mode or high-contrast themes turns into a codebase-wide find-and-replace.\n\n### Two-Tier Token Architecture\n\n- **Primitive tokens** define the raw palette (`--palette-ink-900`).\n- **Semantic tokens** map intent (`--surface-card`, `--border-subtle`, `--accent-primary`) to primitives per theme.\n\nComponents should only ever consume semantic tokens.',
    'Why --surface-elevated and --text-muted outlive every brand refresh.',
    3, 1310, 88, 3, ARRAY['design-systems', 'css', 'theming']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-accessible-focus-rings-without-clutter',
    'Keyboard Focus Rings That Look Intentional Instead of Accidental',
    'Replacing outline: none with :focus-visible and consistent ring offsets.',
    'Design',
    E'Removing focus outlines breaks keyboard navigation, yet default browser outlines often clip against `overflow-hidden` cards.\n\n### Practical Rules\n\n- Use `:focus-visible` so mouse clicks stay clean while keyboard users get a crisp `2px` ring.\n- Pair `ring-offset-2` with your semantic canvas background so the ring remains legible on dark and light surfaces alike.',
    'Replacing outline: none with :focus-visible and consistent ring offsets.',
    2, 740, 52, 9, ARRAY['accessibility', 'ui', 'frontend']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-editorial-typography-rhythm',
    'Optical Line-Height and Measure for Longform Reading on the Web',
    'Tuning 65ch line lengths, tabular numerals, and heading balance.',
    'Design',
    E'Readability is mostly spacing and proportion. Lines wider than `75ch` force the eye to hunt for the next line start, while lines under `45ch` break reading cadence.\n\n- Cap prose containers at `65ch–70ch`.\n- Apply `font-variant-numeric: tabular-nums` to timestamps, counters, and pricing tables so columns never jitter.',
    'Tuning 65ch line lengths, tabular numerals, and heading balance.',
    3, 890, 61, 16, ARRAY['typography', 'design', 'readability']
  );

  -- --------------------------------------------------------------------------
  -- 3. Priya Patel — FinTech & Payment Infrastructure (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'priyapatel', 'priya.patel@demo.blozee.org', v_hash, 'Priya Patel',
    'Payments Architect specializing in double-entry ledgers, reconciliation pipelines, and multi-currency settlement.',
    '["FinTech", "Ledgers", "Payments", "SQL"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'priya.patel@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-double-entry-ledger-in-postgres',
    'Building an Immutable Double-Entry Ledger in PostgreSQL',
    'Why updating a `balance` column directly will eventually fail your audit.',
    'FinTech',
    E'Mutable `account_balance` columns lose history and invite race conditions under concurrent payouts. A double-entry ledger records every cent moved as balanced debit and credit entries.\n\n### Core Invariants\n\n- **Append-only entries**: Never `UPDATE` or `DELETE` posted ledger lines; issue a reversing entry instead.\n- **Zero-sum transactions**: Every transaction group must sum to `0` across debits and credits.\n- **Integer minor units**: Store `$12.50` as `1250` cents (`BIGINT`) alongside an explicit ISO-4217 currency code.',
    'Why updating a balance column directly will eventually fail your audit.',
    4, 1640, 112, 1, ARRAY['fintech', 'payments', 'architecture']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-webhook-reconciliation-patterns',
    'Why Payment Webhooks Are Hints, Not Truth',
    'Combining webhook ingestion with scheduled settlement reconciliation.',
    'FinTech',
    E'Webhooks arrive out of order, duplicate under retries, and occasionally drop during upstream outages. Treat every webhook as a trigger to fetch authoritative state or enqueue a state transition.\n\n- Verify HMAC signatures using constant-time comparison.\n- Run a nightly settlement diff comparing internal ledger totals against processor payout reports.',
    'Combining webhook ingestion with scheduled settlement reconciliation.',
    3, 910, 63, 6, ARRAY['webhooks', 'payments', 'reliability']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-reducing-false-declines-at-checkout',
    'Cutting False Payment Declines Without Raising Fraud Losses',
    'Smart retry routing, network tokens, and 3DS2 exemption tuning.',
    'FinTech',
    E'Over-aggressive fraud rules quietly reject legitimate international customers. Replacing static country blocks with velocity signals and network tokenization typically recovers 2–4% of lost checkout volume.',
    'Smart retry routing, network tokens, and 3DS2 exemption tuning.',
    3, 720, 49, 13, ARRAY['checkout', 'fraud', 'fintech']
  );

  -- --------------------------------------------------------------------------
  -- 4. David Okafor — Application Security & Zero-Trust (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'davidokafor', 'david.okafor@demo.blozee.org', v_hash, 'David Okafor',
    'Staff Application Security Engineer writing about threat modeling, OAuth/OIDC pitfalls, and supply-chain hardening.',
    '["AppSec", "OAuth2", "Threat Modeling", "Kubernetes"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'david.okafor@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-csrf-and-cookie-hardening-checklist',
    'Session Cookie Hardening Beyond HttpOnly',
    'Combining SameSite=Lax, __Host- prefixes, and Origin checks for modern web apps.',
    'Security',
    E'Setting `HttpOnly` and `Secure` is table stakes, not a complete defense. Subdomain takeover or misconfigured CORS can still undermine weak cookie scoping.\n\n- Prefix session cookies with `__Host-` so browsers enforce `Secure`, `Path=/`, and reject `Domain` attributes.\n- Validate `Origin` / `Sec-Fetch-Site` headers on all state-changing routes.',
    'Combining SameSite=Lax, __Host- prefixes, and Origin checks for modern web apps.',
    3, 1280, 91, 4, ARRAY['security', 'auth', 'web']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-ssrf-prevention-for-user-urls',
    'Stopping SSRF When Your App Fetches User-Provided URLs',
    'Why regex URL blocklists fail and how DNS-resolved IP validation works.',
    'Security',
    E'Any feature that previews links, imports webhooks, or renders remote images is a potential Server-Side Request Forgery vector against cloud metadata endpoints (`169.254.169.254`).\n\n- Resolve DNS once, reject private/loopback/link-local CIDR ranges, and connect directly to the validated IP.\n- Disable HTTP redirects or re-validate every redirect hop.',
    'Why regex URL blocklists fail and how DNS-resolved IP validation works.',
    4, 1050, 77, 10, ARRAY['security', 'ssrf', 'backend']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-practical-threat-modeling-in-30-minutes',
    'A 30-Minute Threat Modeling Format Engineers Actually Enjoy',
    'Four lightweight questions to catch auth and data-exposure bugs before coding.',
    'Security',
    E'Heavyweight security reviews slow teams down and happen too late. Run a 30-minute whiteboard session during RFC review using four prompts: What are we building? What can go wrong? What are we doing about it? Did we verify it?',
    'Four lightweight questions to catch auth and data-exposure bugs before coding.',
    2, 680, 44, 18, ARRAY['threat-modeling', 'appsec', 'engineering']
  );

  -- --------------------------------------------------------------------------
  -- 5. Sofia Lindqvist — Climate Tech & Grid Storage (2 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'sofialindqvist', 'sofia.lindqvist@demo.blozee.org', v_hash, 'Sofia Lindqvist',
    'Grid Software Lead working on utility-scale battery dispatch optimization and renewable forecasting.',
    '["Climate Tech", "Energy", "Python", "Time-Series"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'sofia.lindqvist@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-grid-battery-dispatch-telemetry',
    'Handling 100ms Telemetry Streams From Utility-Scale Battery Sites',
    'Edge buffering, downsampling, and anomaly detection over unreliable cellular links.',
    'Climate',
    E'Remote solar and battery sites frequently drop LTE connectivity during storms. If edge gateways discard frames on disconnect, operators lose visibility during the exact moments that matter most.\n\n- Ring-buffer raw 100ms telemetry locally on NVMe.\n- Stream 1-second aggregates in real time and backfill high-resolution windows when links recover.',
    'Edge buffering, downsampling, and anomaly detection over unreliable cellular links.',
    4, 830, 58, 5, ARRAY['climate-tech', 'energy', 'iot']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-marginal-emissions-scheduling',
    'Carbon-Aware Batch Scheduling: Cutting Compute Emissions Without Slowing SLAs',
    'Shifting non-urgent ML training and ETL jobs to low-carbon grid windows.',
    'Climate',
    E'Grid carbon intensity swings by 3–5x within a single day depending on solar and wind curtailment. Deferring flexible batch workloads by even 4 hours often cuts operational emissions by 25% or more.',
    'Shifting non-urgent ML training and ETL jobs to low-carbon grid windows.',
    3, 710, 47, 15, ARRAY['sustainability', 'cloud', 'climate-tech']
  );

  -- --------------------------------------------------------------------------
  -- 6. Liam Gallagher — Bootstrapped SaaS & Pricing Strategy (4 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'liamgallagher', 'liam.gallagher@demo.blozee.org', v_hash, 'Liam Gallagher',
    'Bootstrapped founder sharing transparent numbers on B2B SaaS pricing, churn diagnostics, and calm product operations.',
    '["Bootstrapping", "SaaS", "Pricing", "Product"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'liam.gallagher@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-why-we-killed-our-free-tier',
    'What Happened 90 Days After We Replaced Our Free Tier With a 14-Day Trial',
    'Support tickets dropped 62% while paid conversion velocity improved.',
    'Business',
    E'A forever-free tier feels generous, yet for small teams it often creates a support burden from users who never intend to upgrade.\n\n- **Support load**: Free accounts generated 68% of our tickets.\n- **Conversion clarity**: A time-boxed trial with full features lets buyers evaluate real workflows immediately.',
    'Support tickets dropped 62% while paid conversion velocity improved.',
    3, 1920, 143, 1, ARRAY['bootstrapping', 'pricing', 'saas']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-annual-billing-upgrades',
    'How We Increased Annual Plan Adoption From 14% to 39%',
    'Timing the upgrade prompt right after a customer achieves their first milestone.',
    'Business',
    E'Asking for an annual commitment on day one rarely works. Asking right after a customer completes their third successful export—with two months free—converts dramatically better.',
    'Timing the upgrade prompt right after a customer achieves their first milestone.',
    2, 1120, 79, 5, ARRAY['saas', 'growth', 'revenue']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-calm-oncall-for-small-teams',
    'Running Reliable SaaS With a Five-Person Team and Zero Burnout',
    'Automated rollbacks, boring dependencies, and strict alert hygiene.',
    'Business',
    E'Every noisy alert trains engineers to ignore real outages. Audit your alerts monthly: if an alert did not require human action, delete it or turn it into a daily digest.',
    'Automated rollbacks, boring dependencies, and strict alert hygiene.',
    3, 870, 64, 11, ARRAY['operations', 'bootstrapping', 'reliability']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-customer-interview-questions',
    'Five Questions That Reveal Real Willingness to Pay',
    'Skip hypotheticals and ask about current workarounds and budget owners.',
    'Business',
    E'Never ask "Would you use this feature?" Ask "How did your team solve this problem last Tuesday, and what did that workaround cost in hours or dollars?"',
    'Skip hypotheticals and ask about current workarounds and budget owners.',
    2, 690, 51, 19, ARRAY['product', 'customers', 'strategy']
  );

  -- --------------------------------------------------------------------------
  -- 7. Aisha Al-Mansoor — AI Inference & LLM Evaluation (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'aishaalmansoor', 'aisha.almansoor@demo.blozee.org', v_hash, 'Aisha Al-Mansoor',
    'ML Systems Engineer focused on deterministic LLM evals, structured extraction, and latency-optimized inference.',
    '["AI", "LLM Evals", "Python", "Inference"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'aisha.almansoor@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-golden-eval-datasets-before-prompts',
    'Build Your 100-Example Eval Set Before Touching the Prompt',
    'Why vibe-checking three outputs hides silent regressions in production.',
    'AI',
    E'Prompt tweaks that fix one edge case routinely break five others. A curated 100-row golden dataset with deterministic assertions (JSON schema validity, citation presence, latency budget) turns prompt engineering into measurable engineering.',
    'Why vibe-checking three outputs hides silent regressions in production.',
    4, 1540, 108, 2, ARRAY['ai', 'evals', 'engineering']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-routing-simple-queries-to-small-models',
    'Model Routing: Cutting Inference Spend 60% Without Hurting Quality',
    'Sending classification and extraction to fast models while reserving reasoning models for hard tasks.',
    'AI',
    E'Using a frontier reasoning model for simple intent classification wastes both money and latency. A lightweight router or confidence cascade handles 70% of traffic in under 200ms.',
    'Sending classification and extraction to fast models while reserving reasoning models for hard tasks.',
    3, 1210, 84, 8, ARRAY['ai', 'inference', 'cost-optimization']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-structured-outputs-and-fallbacks',
    'Making Structured JSON Extraction Resilient in Production',
    'Schema validation, bounded retries, and graceful partial degradation.',
    'AI',
    E'Even with constrained decoding, upstream timeouts and truncated responses happen. Wrap every extraction call in strict schema validation and log malformed outputs for your eval suite.',
    'Schema validation, bounded retries, and graceful partial degradation.',
    3, 790, 55, 17, ARRAY['llm', 'typescript', 'reliability']
  );

  -- --------------------------------------------------------------------------
  -- 8. Noah Takahashi — Frontend Performance & Web Vitals (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'noahtakahashi', 'noah.takahashi@demo.blozee.org', v_hash, 'Noah Takahashi',
    'Web Performance Engineer obsessed with INP, zero-CLS layouts, and lean React Server Component boundaries.',
    '["Next.js", "Web Vitals", "React", "Performance"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'noah.takahashi@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-fixing-inp-in-large-react-feeds',
    'Diagnosing Interaction to Next Paint (INP) Spikes in Rich Feeds',
    'Avoiding synchronous state cascades and heavy markdown parsing on click.',
    'Engineering',
    E'Users notice sluggish clicks long before they notice bundle size. Deferring non-urgent updates with `startTransition` and virtualizing offscreen cards keeps INP well below 100ms.',
    'Avoiding synchronous state cascades and heavy markdown parsing on click.',
    3, 1040, 73, 3, ARRAY['react', 'performance', 'web-vitals']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-eliminating-cls-on-media-cards',
    'Zero Layout Shift Media Cards: Aspect-Ratio Boxes Done Right',
    'Reserving intrinsic space before images or embeds finish decoding.',
    'Engineering',
    E'Every time an image loads without an explicit `aspect-ratio` or width/height reservation, the feed jumps under the reader''s thumb. Reserve the container box in CSS first.',
    'Reserving intrinsic space before images or embeds finish decoding.',
    2, 820, 59, 9, ARRAY['css', 'performance', 'frontend']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-keeping-client-bundles-small-in-nextjs',
    'Where to Draw the "use client" Boundary in App Router Apps',
    'Keeping heavy formatters, DB helpers, and static wrappers strictly on the server.',
    'Engineering',
    E'Marking a top-level page wrapper as a Client Component pulls every child dependency into the browser bundle. Push `"use client"` down to the smallest interactive leaf.',
    'Keeping heavy formatters, DB helpers, and static wrappers strictly on the server.',
    3, 1180, 86, 15, ARRAY['nextjs', 'react', 'architecture']
  );

  -- --------------------------------------------------------------------------
  -- 9. Clara Moreau — Product Management & Roadmapping (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'claramoreau', 'clara.moreau@demo.blozee.org', v_hash, 'Clara Moreau',
    'VP of Product writing about outcome-driven roadmaps, killing zombie features, and crisp product specs.',
    '["Product Management", "Strategy", "UX Research"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'clara.moreau@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-one-page-product-briefs',
    'Why We Replaced 12-Page PRDs With One-Page Problem Briefs',
    'Separating the customer problem and constraints from premature UI mockups.',
    'Product',
    E'Long PRDs create the illusion of certainty while hiding the core hypothesis. A one-page brief states the user pain, target metric, non-goals, and open risks—leaving room for engineering and design to co-create the cleanest solution.',
    'Separating the customer problem and constraints from premature UI mockups.',
    3, 1340, 95, 4, ARRAY['product-management', 'writing', 'strategy']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-sunsetting-unused-features',
    'The Case for Deleting Features Nobody Uses',
    'Every rarely used toggle taxes onboarding, testing, and future refactors.',
    'Product',
    E'Teams celebrate launches and rarely measure maintenance drag. Run a quarterly usage audit: if a feature has under 1% adoption and zero retention lift, deprecate it gracefully.',
    'Every rarely used toggle taxes onboarding, testing, and future refactors.',
    2, 760, 54, 10, ARRAY['product', 'design', 'simplicity']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-measuring-activation-truthfully',
    'Vanity Signups vs. True Product Activation',
    'Defining the exact moment a new user experiences recurring value.',
    'Product',
    E'Account creation is not activation. Track the first meaningful workflow completed within 48 hours and correlate it with 30-day retention.',
    'Defining the exact moment a new user experiences recurring value.',
    3, 880, 62, 16, ARRAY['analytics', 'product', 'growth']
  );

  -- --------------------------------------------------------------------------
  -- 10. Mateo Rojas — Data Engineering & Streaming Pipelines (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'mateorojas', 'mateo.rojas@demo.blozee.org', v_hash, 'Mateo Rojas',
    'Data Platform Architect building reliable CDC pipelines, Parquet lakes, and cost-effective DuckDB analytics.',
    '["Data Engineering", "DuckDB", "SQL", "Kafka"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'mateo.rojas@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-you-might-not-need-spark-yet',
    'Before Spinning Up Spark, Benchmark DuckDB on a Single Fast Node',
    'Processing 50GB of Parquet in seconds without cluster orchestration overhead.',
    'Data',
    E'Most analytics datasets fit comfortably on a single modern NVMe instance. Eliminating distributed cluster startup and shuffle overhead cuts both pipeline complexity and cloud bills by an order of magnitude.',
    'Processing 50GB of Parquet in seconds without cluster orchestration overhead.',
    3, 1480, 104, 2, ARRAY['data-engineering', 'duckdb', 'analytics']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-schema-contracts-for-analytics-events',
    'Stopping Broken Analytics Dashboards With Upstream Schema Contracts',
    'Validating event payloads in CI before they ever hit the warehouse.',
    'Data',
    E'Silent column renames in application code break downstream revenue dashboards days later. Enforce versioned event schemas at publish time.',
    'Validating event payloads in CI before they ever hit the warehouse.',
    3, 790, 53, 8, ARRAY['data-quality', 'pipelines', 'engineering']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-backfilling-incremental-models-safely',
    'Idempotent Backfills for Daily Aggregation Tables',
    'Partition-level atomic swaps instead of partial row updates.',
    'Data',
    E'Re-running a failed daily job should always produce identical totals. Write each date partition to a staging table and swap atomically.',
    'Partition-level atomic swaps instead of partial row updates.',
    2, 640, 41, 14, ARRAY['sql', 'etl', 'data-engineering']
  );

  -- --------------------------------------------------------------------------
  -- 11. Hannah Brooks — Developer Experience & Documentation (2 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'hannahbrooks', 'hannah.brooks@demo.blozee.org', v_hash, 'Hannah Brooks',
    'Staff Developer Advocate crafting SDK quickstarts, error messages that teach, and runnable API guides.',
    '["DevRel", "Documentation", "TypeScript", "API Design"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'hannah.brooks@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-error-messages-as-documentation',
    'The Best Documentation Lives Inside Your API Error Messages',
    'Turning generic 400 Bad Request responses into self-healing developer guidance.',
    'Engineering',
    E'Developers rarely read docs from page one—they arrive when something breaks. Include the exact invalid field, expected format, and a link to the relevant guide in every 4xx payload.',
    'Turning generic 400 Bad Request responses into self-healing developer guidance.',
    3, 960, 71, 6, ARRAY['dx', 'api-design', 'documentation']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-five-minute-sdk-quickstart',
    'The Five-Minute Quickstart Rule for Developer Tools',
    'From `npm install` to a working authenticated response without reading five pages.',
    'Engineering',
    E'Every extra configuration step before the first successful API call loses half your evaluators. Ship copy-pasteable defaults and verify them in CI on every release.',
    'From npm install to a working authenticated response without reading five pages.',
    2, 710, 48, 13, ARRAY['sdk', 'devrel', 'onboarding']
  );

  -- --------------------------------------------------------------------------
  -- 12. Samuel Boateng — Supply Chain & Logistics Software (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'samuelboateng', 'samuel.boateng@demo.blozee.org', v_hash, 'Samuel Boateng',
    'Principal Logistics Architect designing warehouse inventory systems, offline-first scanners, and ETA prediction.',
    '["Logistics", "Offline-First", "Distributed Systems"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'samuel.boateng@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-offline-first-warehouse-scanners',
    'Designing Offline-First Barcode Scanners for Steel-Walled Warehouses',
    'Local SQLite queues, optimistic stock reservations, and conflict resolution.',
    'Engineering',
    E'Wi-Fi dead zones inside metal racking are inevitable. Warehouse handhelds must commit scans locally in <20ms and reconcile inventory deltas gracefully when connectivity returns.',
    'Local SQLite queues, optimistic stock reservations, and conflict resolution.',
    4, 890, 65, 5, ARRAY['offline-first', 'logistics', 'mobile']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-honest-delivery-eta-windows',
    'Why Percentile ETA Ranges Beat Single-Timestamp Promises',
    'Communicating uncertainty cleanly to reduce support calls.',
    'Product',
    E'Predicting an exact arrival minute sets customers up for disappointment. Showing an honest p50–p90 window calibrated by carrier and route builds far more trust.',
    'Communicating uncertainty cleanly to reduce support calls.',
    3, 670, 46, 11, ARRAY['logistics', 'product', 'ux']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-inventory-reservation-expiry',
    'Preventing Ghost Stock With Time-Bounded Cart Reservations',
    'Releasing abandoned inventory automatically without race conditions.',
    'Engineering',
    E'Holding inventory indefinitely for abandoned checkouts starves real buyers. Use short-lived reservation records with atomic compare-and-swap release jobs.',
    'Releasing abandoned inventory automatically without race conditions.',
    3, 740, 52, 18, ARRAY['inventory', 'backend', 'ecommerce']
  );

  -- --------------------------------------------------------------------------
  -- 13. Mei-Ling Zhou — Biotech & Clinical Data Platforms (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'meilingzhou', 'meiling.zhou@demo.blozee.org', v_hash, 'Mei-Ling Zhou',
    'Director of Clinical Data Engineering building audit-ready pipelines and reproducible bioinformatics workflows.',
    '["Biotech", "Compliance", "Python", "Data Pipelines"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'meiling.zhou@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-reproducible-bioinformatics-containers',
    'Pinning Every Dependency for Reproducible Genomic Pipelines',
    'Why `latest` tags are unacceptable in regulated clinical research.',
    'Science',
    E'When a diagnostic pipeline runs six months later, it must produce byte-identical results. Pin container digests, reference genome checksums, and workflow versions.',
    'Why latest tags are unacceptable in regulated clinical research.',
    3, 780, 56, 4, ARRAY['biotech', 'reproducibility', 'science']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-audit-trails-without-slowing-clinicians',
    'Designing Immutable Audit Logs That Stay Invisible Until Needed',
    'Capturing who, what, when, and why in regulated health apps.',
    'Security',
    E'Compliance shouldn''t feel like pop-up friction. Capture structured audit events automatically at the service layer with tamper-evident timestamps.',
    'Capturing who, what, when, and why in regulated health apps.',
    3, 650, 43, 12, ARRAY['healthcare', 'audit', 'security']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-deidentifying-clinical-text',
    'Practical PII Redaction Before Running Research Models on Clinical Notes',
    'Layered NER, regex patterns, and human spot-check sampling.',
    'AI',
    E'Automated redaction is never 100% on its own. Combine deterministic identifiers, domain-tuned NER, and mandatory human QA sampling before data leaves the enclave.',
    'Layered NER, regex patterns, and human spot-check sampling.',
    4, 810, 60, 19, ARRAY['privacy', 'biotech', 'ai']
  );

  -- --------------------------------------------------------------------------
  -- 14. Lucas Meyer — Robotics & Embedded Firmware (2 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'lucasmeyer', 'lucas.meyer@demo.blozee.org', v_hash, 'Lucas Meyer',
    'Embedded Systems Lead working on deterministic RTOS control loops, OTA firmware rollbacks, and CAN bus diagnostics.',
    '["Embedded", "Rust", "C++", "Robotics"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'lucas.meyer@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-ab-partition-ota-updates',
    'A/B Partition OTA Updates: Never Brick a Field Robot Again',
    'Watchdog-verified boot confirmation and automatic fallback to known-good firmware.',
    'Engineering',
    E'Shipping firmware updates to devices behind cellular links requires assuming power can drop mid-flash. Dual A/B root partitions with a hardware watchdog rollback guarantee recovery.',
    'Watchdog-verified boot confirmation and automatic fallback to known-good firmware.',
    4, 920, 68, 7, ARRAY['robotics', 'embedded', 'ota']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-deterministic-memory-in-control-loops',
    'Zero-Allocation Control Loops for 1kHz Actuator Telemetry',
    'Pre-allocated ring buffers and bounded execution times.',
    'Engineering',
    E'A single unexpected heap allocation or garbage-collection pause in a 1kHz motor loop causes visible mechanical jitter. Pre-allocate every buffer at boot.',
    'Pre-allocated ring buffers and bounded execution times.',
    3, 730, 51, 16, ARRAY['firmware', 'rust', 'robotics']
  );

  -- --------------------------------------------------------------------------
  -- 15. Nadia Kowalski — Engineering Leadership & Org Design (3 posts)
  -- --------------------------------------------------------------------------
  INSERT INTO users (username, email, password_hash, display_name, bio, skills, auth_provider, email_verified)
  VALUES (
    'nadiakowalski', 'nadia.kowalski@demo.blozee.org', v_hash, 'Nadia Kowalski',
    'VP of Engineering sharing field notes on technical RFCs, incident reviews without blame, and high-trust engineering teams.',
    '["Leadership", "Engineering Management", "Culture"]'::jsonb, 'email', true
  ) ON CONFLICT (email) DO NOTHING;
  SELECT id INTO v_uid FROM users WHERE email = 'nadia.kowalski@demo.blozee.org';

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-blameless-postmortems-that-change-systems',
    'Why Most Postmortems Fail—and How to Make Action Items Stick',
    'Focusing on systemic guardrails instead of "be more careful next time".',
    'Leadership',
    E'Any action item that reads "remind engineers to check X" is guaranteed to fail within three months. Fix the tooling, add a pre-flight check, or automate the rollback.',
    'Focusing on systemic guardrails instead of "be more careful next time".',
    3, 1410, 102, 2, ARRAY['leadership', 'incidents', 'culture']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-async-rfcs-over-status-meetings',
    'Replacing Weekly Architecture Syncs With Written 48-Hour RFCs',
    'Giving introverted engineers and distributed timezones equal voice.',
    'Leadership',
    E'Live architecture meetings reward the loudest voice in the room. Circulate a crisp RFC with clear trade-offs and give the team 48 hours of async comment time before deciding.',
    'Giving introverted engineers and distributed timezones equal voice.',
    3, 1090, 78, 9, ARRAY['management', 'remote-work', 'writing']
  );

  PERFORM pg_temp.upsert_demo_post(v_uid, 'demo-measuring-engineering-delivery-honestly',
    'Four Signals of Healthy Engineering Velocity (None of Them Are Story Points)',
    'Tracking deploy frequency, PR review turnaround, change failure rate, and recovery time.',
    'Leadership',
    E'Story points are easily gamed and tell you nothing about customer value. Watch how fast small, safe changes reach production and how quickly the team recovers when something breaks.',
    'Tracking deploy frequency, PR review turnaround, change failure rate, and recovery time.',
    3, 940, 69, 15, ARRAY['engineering-management', 'metrics', 'delivery']
  );
END $$;

-- ----------------------------------------------------------------------------
-- Enrich all 15 demo users & 43 demo posts with avatars, banners, social links,
-- cover images, followers, likes, comments, saves, and daily analytics stats.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_demo_ids INTEGER[];
  v_post RECORD;
  v_u RECORD;
  v_idx INTEGER := 0;
  v_follower_id INTEGER;
  v_comment_bodies TEXT[] := ARRAY[
    'Sharp breakdown—we hit this exact bottleneck in production last quarter and switching to smaller bounded pools dropped p99 by 40%.',
    'Bookmarked for our architecture review next week. The distinction between theoretical throughput and real tail latency is spot on.',
    'Really appreciate concrete numbers instead of vague advice. Have you tested how this behaves under sudden burst traffic?',
    'This matches what our team saw after simplifying the workflow. Removing the extra coordination layer paid for itself in two weeks.',
    'Clean, practical write-up. Sharing this with our platform engineering group.'
  ];
  v_avatars TEXT[] := ARRAY[
    'https://i.pravatar.cc/160?img=47',
    'https://i.pravatar.cc/160?img=11',
    'https://i.pravatar.cc/160?img=32',
    'https://i.pravatar.cc/160?img=12',
    'https://i.pravatar.cc/160?img=44',
    'https://i.pravatar.cc/160?img=15',
    'https://i.pravatar.cc/160?img=49',
    'https://i.pravatar.cc/160?img=53',
    'https://i.pravatar.cc/160?img=25',
    'https://i.pravatar.cc/160?img=59',
    'https://i.pravatar.cc/160?img=29',
    'https://i.pravatar.cc/160?img=60',
    'https://i.pravatar.cc/160?img=36',
    'https://i.pravatar.cc/160?img=68',
    'https://i.pravatar.cc/160?img=41'
  ];
  v_covers TEXT[] := ARRAY[
    'https://picsum.photos/seed/blozee-arch/960/540',
    'https://picsum.photos/seed/blozee-type/960/540',
    'https://picsum.photos/seed/blozee-desk/960/540',
    'https://picsum.photos/seed/blozee-read/960/540',
    'https://picsum.photos/seed/blozee-sys/960/540',
    'https://picsum.photos/seed/blozee-design/960/540',
    'https://picsum.photos/seed/blozee-optics/960/540',
    'https://picsum.photos/seed/blozee-art/960/540'
  ];
  v_n INTEGER;
  v_i INTEGER;
  v_day INTEGER;
  v_existing_comments INTEGER;
BEGIN
  -- 1. Update avatars, banners, and social links on all 15 demo users
  FOR v_u IN
    SELECT id, username FROM users
    WHERE email LIKE '%@demo.blozee.org'
    ORDER BY id
  LOOP
    v_idx := v_idx + 1;
    UPDATE users
    SET
      photo_url = v_avatars[((v_idx - 1) % array_length(v_avatars, 1)) + 1],
      banner_url = 'https://picsum.photos/seed/blozee-banner-' || v_idx || '/1200/360',
      website_url = CASE WHEN website_url = '' THEN 'https://' || username || '.dev' ELSE website_url END,
      twitter_url = CASE WHEN twitter_url = '' THEN 'https://x.com/' || username ELSE twitter_url END,
      github_url = CASE WHEN github_url = '' THEN 'https://github.com/' || username ELSE github_url END,
      linkedin_url = CASE WHEN linkedin_url = '' THEN 'https://linkedin.com/in/' || username ELSE linkedin_url END
    WHERE id = v_u.id;
  END LOOP;

  SELECT ARRAY_AGG(id ORDER BY id) INTO v_demo_ids
  FROM users
  WHERE email LIKE '%@demo.blozee.org';

  v_n := COALESCE(array_length(v_demo_ids, 1), 0);
  IF v_n > 1 THEN
    -- 2. Cross-follow demo users so each has realistic followers (6-11 followers)
    FOR v_i IN 1..v_n LOOP
      FOR v_idx IN 1..(6 + (v_i % 6)) LOOP
        v_follower_id := v_demo_ids[((v_i + v_idx - 1) % v_n) + 1];
        IF v_follower_id <> v_demo_ids[v_i] THEN
          INSERT INTO user_follows (follower_id, following_id)
          VALUES (v_follower_id, v_demo_ids[v_i])
          ON CONFLICT (follower_id, following_id) DO NOTHING;
        END IF;
      END LOOP;
    END LOOP;

    -- 3. Enrich every demo post with cover_image (selected posts), likes, saves, comments & daily stats
    v_idx := 0;
    FOR v_post IN
      SELECT p.id, p.author_id, p.views_count
      FROM posts p
      JOIN users u ON u.id = p.author_id
      WHERE u.email LIKE '%@demo.blozee.org' AND p.slug LIKE 'demo-%'
      ORDER BY p.id
    LOOP
      v_idx := v_idx + 1;

      -- Add editorial cover images to every 2nd post for feed visual variety
      IF v_idx % 2 = 1 THEN
        UPDATE posts
        SET cover_image = v_covers[((v_idx - 1) % array_length(v_covers, 1)) + 1]
        WHERE id = v_post.id;
      END IF;

      -- Insert real post_likes from demo users (6 to 12 likes per post)
      FOR v_i IN 1..(6 + (v_idx % 7)) LOOP
        v_follower_id := v_demo_ids[((v_idx + v_i - 1) % v_n) + 1];
        IF v_follower_id <> v_post.author_id THEN
          INSERT INTO post_likes (post_id, user_id)
          VALUES (v_post.id, v_follower_id)
          ON CONFLICT (post_id, user_id) DO NOTHING;
        END IF;
      END LOOP;

      -- Insert real saved_posts (2 to 4 saves per post)
      FOR v_i IN 1..(2 + (v_idx % 3)) LOOP
        v_follower_id := v_demo_ids[((v_idx + v_i + 2) % v_n) + 1];
        IF v_follower_id <> v_post.author_id THEN
          INSERT INTO saved_posts (post_id, user_id)
          VALUES (v_post.id, v_follower_id)
          ON CONFLICT (post_id, user_id) DO NOTHING;
        END IF;
      END LOOP;

      -- Insert 2-3 real comments if none exist yet on this post
      SELECT COUNT(*) INTO v_existing_comments FROM post_comments WHERE post_id = v_post.id;
      IF v_existing_comments = 0 THEN
        FOR v_i IN 1..(2 + (v_idx % 2)) LOOP
          v_follower_id := v_demo_ids[((v_idx + v_i) % v_n) + 1];
          IF v_follower_id <> v_post.author_id THEN
            INSERT INTO post_comments (post_id, author_id, body, created_at)
            VALUES (
              v_post.id,
              v_follower_id,
              v_comment_bodies[((v_idx + v_i - 1) % array_length(v_comment_bodies, 1)) + 1],
              NOW() - ((v_i * 3) || ' hours')::INTERVAL
            );
          END IF;
        END LOOP;
      END IF;

      -- Sync exact likes_count and comments_count on posts
      UPDATE posts
      SET
        likes_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = v_post.id),
        comments_count = (SELECT COUNT(*) FROM post_comments WHERE post_id = v_post.id)
      WHERE id = v_post.id;

      -- Populate last 7 days of daily_post_stats for trending & analytics
      FOR v_day IN 0..6 LOOP
        INSERT INTO daily_post_stats (post_id, date_key, views, likes, comments)
        VALUES (
          v_post.id,
          TO_CHAR(NOW() - (v_day || ' days')::INTERVAL, 'YYYY-MM-DD'),
          GREATEST(12, (v_post.views_count / 10) + ((7 - v_day) * 5)),
          GREATEST(1, (v_idx % 3) + 1),
          CASE WHEN v_day = 0 THEN 1 ELSE 0 END
        )
        ON CONFLICT (post_id, date_key) DO NOTHING;
      END LOOP;
    END LOOP;
  END IF;
END $$;

COMMIT;
