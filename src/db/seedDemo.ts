import { count, eq, inArray, like, or, sql } from 'drizzle-orm';
import { hashPassword } from '@/lib/auth';
import {
  GENERATED_ASSETS,
  resolveAssetToR2Url,
  type BlogCategory,
} from '@/lib/constants';
import { getR2ConfigStatus } from '@/lib/r2';
import {
  buildExcerpt,
  slugifyTitle,
  slugifyUsernameSeed,
} from '@/lib/sanitize';
import { db } from './index.ts';
import { invalidatePublicPostCaches } from './queries.ts';
import {
  dailyPostStats,
  postComments,
  postCounts,
  postLikes,
  postMetas,
  postReposts,
  posts,
  savedPosts,
  userFollows,
  users,
} from './schema.ts';

export interface CuratedContributorSeed {
  displayName: string;
  email: string;
  password: string;
  role: string;
  bio: string;
  websiteUrl: string;
  twitterUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  bannerIndex: number;
  posts: Array<{
    title: string;
    subtitle: string;
    category: BlogCategory;
    tags: string[];
    coverIndex: number | null;
    daysAgo: number;
    viewsCount: number;
    contentHtml: string;
    sampleComments: string[];
  }>;
}

const CONTRIBUTOR_AVATAR_INDEX_BY_EMAIL: Record<string, number> = {
  'elena.rostova@blozee.org': 6, // Scandinavian/European woman
  'marcus.thorne@blozee.org': 1, // European man with glasses
  'priya.nair@blozee.org': 2, // South Asian woman
  'lukas.lindqvist@blozee.org': 3, // Man in 40s
  'amara.okafor@blozee.org': 8, // Black Nigerian woman
  'julian.brooks@blozee.org': 9, // Black man with glasses
  'tariq.mansoor@blozee.org': 5, // Middle Eastern man
  'claire.beaumont@blozee.org': 4, // French woman
  'mateo.silva@blozee.org': 7, // Latin American man
  'hannah.kim@blozee.org': 0, // East Asian woman
};

function getContributorAvatarUrl(
  email: string,
  idx: number,
  r2BaseUrl: string | null
): string {
  const avatarIndex =
    CONTRIBUTOR_AVATAR_INDEX_BY_EMAIL[email.toLowerCase()] ??
    idx % GENERATED_ASSETS.avatars.length;
  const localPath =
    GENERATED_ASSETS.avatars[avatarIndex % GENERATED_ASSETS.avatars.length];
  return resolveAssetToR2Url(localPath, r2BaseUrl);
}

// Deterministic PRNG so engagement metrics are reproducible yet varied
function makeRng(seed: number) {
  let a = seed;
  return function next() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CURATED_CONTRIBUTORS: CuratedContributorSeed[] = [
  {
    displayName: 'Elena Rostova',
    email: 'elena.rostova@blozee.org',
    password: 'BlozeeWriter#201',
    role: 'Principal Distributed Systems Engineer',
    bio: 'Principal Distributed Systems Engineer focused on fault-tolerant payment ledgers, PostgreSQL reliability, and incident postmortems.',
    websiteUrl: 'https://elenarostova.dev',
    twitterUrl: 'https://x.com/elenarostova',
    githubUrl: 'https://github.com/elenarostova',
    linkedinUrl: 'https://linkedin.com/in/elenarostova',
    bannerIndex: 2,
    posts: [
      {
        title: 'How Idempotency Keys Prevent Double-Charges in Payment Pipelines',
        subtitle:
          'A practical architecture for atomic key reservation, payload-hash verification, and safe webhook retries under network failures.',
        category: 'Engineering',
        tags: ['engineering', 'payments', 'postgres'],
        coverIndex: 2,
        daysAgo: 2,
        viewsCount: 940,
        contentHtml: `<p>Every distributed payment integration eventually faces the same failure mode: a client sends a charge request, the gateway processes it successfully, and the HTTP response drops on the way back. Without strict idempotency guarantees, the client retries and charges the customer twice.</p><h2>Reserve the Key Before Calling the External Gateway</h2><p>A common mistake is inserting an idempotency record only after the third-party payment API responds. If two concurrent retries arrive before the first request finishes, both pass the check simultaneously. Instead, insert the key inside a unique-indexed PostgreSQL row <strong>before</strong> executing the external call.</p><pre><code class="language-typescript">export async function reserveIdempotencyKey(
  key: string,
  payloadHash: string
): Promise&lt;'acquired' | 'replay' | 'conflict'&gt; {
  const inserted = await db.execute(sql\`
    INSERT INTO idempotency_keys (key, payload_hash, status)
    VALUES (\${key}, \${payloadHash}, 'in_flight')
    ON CONFLICT (key) DO NOTHING
    RETURNING key
  \`);
  if (inserted.rows.length &gt; 0) return 'acquired';

  const existing = await findKey(key);
  if (existing.payloadHash !== payloadHash) return 'conflict';
  return 'replay';
}</code></pre><h2>Validate the Payload Digest on Replays</h2><p>Always hash the normalized request body alongside the key. If a caller accidentally reuses an old idempotency key with a different dollar amount or destination account, returning <code>409 Conflict</code> prevents silent financial corruption.</p><ul><li>Keep idempotency keys for at least 72 hours for checkout flows and permanently for ledger settlements.</li><li>Store the exact serialized JSON status code and body once the gateway responds so replays never re-run business side effects.</li><li>Return an explicit <code>Retry-After</code> header when a duplicate request arrives while the original is still <code>in_flight</code>.</li></ul>`,
        sampleComments: [
          'Storing the payload SHA-256 digest saved us during a mobile client bug where the same UUID was accidentally reused across two carts.',
          'Clean pattern. Do you use a background reaper to expire stale in_flight locks if a worker pod crashes mid-request?',
          'Adding the unique insert before the Stripe/processor call is the single detail most tutorials skip.',
        ],
      },
      {
        title: 'Why Database Connection Pooling Behaves Differently on Edge Workers',
        subtitle:
          'Understanding TCP and TLS handshake costs in stateless serverless isolates and designing read queries that stay fast across regions.',
        category: 'Engineering',
        tags: ['serverless', 'postgres', 'performance'],
        coverIndex: 7,
        daysAgo: 6,
        viewsCount: 785,
        contentHtml: `<p>Teams migrating a Node.js web app onto edge workers are often surprised when a page that rendered in 80 milliseconds locally suddenly takes over a second in production. The bottleneck is rarely SQL execution speed—it is connection setup.</p><h2>Why Traditional Pools Cannot Span Requests on Workers</h2><p>Long-lived Node servers hold a warm pool of persistent PostgreSQL sockets in memory. When a query arrives, it skips TCP setup, skips TLS negotiation, and skips SCRAM authentication. Stateless isolates, by contrast, restrict cross-request I/O handles, meaning every unpooled request pays three full network round-trips across continents before Postgres parses a single character of SQL.</p><blockquote>Latency in globally distributed apps is governed less by CPU cycles than by the number of sequential round-trips between compute and storage.</blockquote><h2>Three Concrete Ways to Cut Cold Request Latency</h2><ol><li><strong>Use an edge connection pooler:</strong> Services like Cloudflare Hyperdrive or PgBouncer terminate TLS close to the database and multiplex short-lived worker connections over warm upstream sockets.</li><li><strong>Eliminate startup schema DDL from read paths:</strong> Never run <code>ALTER TABLE</code> or index existence checks inside request handlers serving public pages.</li><li><strong>Collapse dependent reads with scalar subqueries:</strong> Fetching follower counts or comment totals in one query avoids paying a second network round-trip after the first query returns.</li></ol><p>When your read path requires only one parallel query batch over a pooled socket, edge rendering feels indistinguishable from a co-located monolith.</p>`,
        sampleComments: [
          'Moving our DDL checks into deploy scripts instead of cold request handlers shaved ~400ms off cold starts immediately.',
          'Scalar subqueries vs. a follow-up hydration query made a massive difference for our feed latency too.',
        ],
      },
      {
        title: 'Writing Incident Postmortems Teams Actually Read Six Months Later',
        subtitle:
          'How blameless timelines, explicit trigger separation, and verifiable corrective actions turn outages into durable engineering memory.',
        category: 'Essays',
        tags: ['reliability', 'postmortems', 'engineering-culture'],
        coverIndex: null,
        daysAgo: 12,
        viewsCount: 612,
        contentHtml: `<p>Most incident documents fail quietly. A week after an outage ends, someone writes a hurried summary full of Slack timestamps, files three vague Jira tickets to "improve monitoring," and nobody opens the page again until the exact same failure recurs next winter.</p><h2>Separate the Trigger from the Underlying Condition</h2><p>A database migration or a traffic spike is almost never the true root cause—it is merely the trigger. Useful postmortems distinguish what lit the match from why the room was filled with dry tinder: missing query timeouts, unindexed foreign keys, or alert thresholds tuned only for average load.</p><h2>Structure Every Document Around Three Questions</h2><ul><li><strong>What happened to users?</strong> Quantify error rates, affected routes, and exact duration in plain language.</li><li><strong>Where did detection or recovery stall?</strong> Note which dashboard misled responders or which runbook step was outdated.</li><li><strong>What changes prevent recurrence structurally?</strong> Every action item needs a single named owner, a concrete verification test, and a target date.</li></ul><p>When teams treat postmortems as technical essays written for future engineers rather than compliance paperwork, institutional reliability compounds with every mistake.</p>`,
        sampleComments: [
          'Distinguishing the trigger from the underlying vulnerability changed how our team prioritizes post-incident work.',
          'Adding a "where did detection stall" section is huge—half the time our slowest step was simply finding the right log stream.',
        ],
      },
      {
        title: 'Structured Concurrency: Why Dangling Background Tasks Leak Production State',
        subtitle:
          'Binding async child tasks to explicit lexical lifetimes so cancelled HTTP requests never leave orphan work behind.',
        category: 'Engineering',
        tags: ['concurrency', 'systems', 'reliability'],
        coverIndex: 2,
        daysAgo: 1.4,
        viewsCount: 845,
        contentHtml: `<p>Fire-and-forget promises look harmless during local development. A handler sends its JSON response early and kicks off an unawaited background task to warm a cache or emit telemetry. Under production tail latency, those untethered tasks accumulate invisibly until connection pools saturate or half-finished mutations collide after a retry.</p><h2>Tie Every Child Task to a Parent Scope</h2><p>Structured concurrency borrows a lesson from structured control flow: a function that spawns concurrent sub-tasks must wait for—or explicitly cancel and await—all of them before returning. When the parent HTTP request aborts, every child task receives the same <code>AbortSignal</code> and tears down cleanly.</p><pre><code class="language-typescript">export async function runWithScope&lt;T&gt;(
  parentSignal: AbortSignal,
  work: (signal: AbortSignal) =&gt; Promise&lt;T&gt;
): Promise&lt;T&gt; {
  const controller = new AbortController();
  const onAbort = () =&gt; controller.abort(parentSignal.reason);
  parentSignal.addEventListener('abort', onAbort, { once: true });
  try {
    return await work(controller.signal);
  } finally {
    parentSignal.removeEventListener('abort', onAbort);
    controller.abort();
  }
}</code></pre><ul><li>Propagate <code>AbortSignal</code> all the way into fetch wrappers and database timeouts.</li><li>Treat detached background work as an explicit queue job rather than an unawaited in-memory promise.</li></ul>`,
        sampleComments: [
          'Propagating `AbortSignal` from the incoming request down into outbound fetches saved us from cascading retries during a downstream slowdown.',
        ],
      },
    ],
  },
  {
    displayName: 'Marcus Thorne',
    email: 'marcus.thorne@blozee.org',
    password: 'BlozeeWriter#202',
    role: 'Staff Product & Design Systems Architect',
    bio: 'Staff Design Systems Architect exploring editorial typography, tactile paper surfaces, and accessible color architecture.',
    websiteUrl: 'https://marcusthorne.design',
    twitterUrl: 'https://x.com/marcusthorne',
    githubUrl: 'https://github.com/marcusthorne',
    linkedinUrl: 'https://linkedin.com/in/marcusthorne',
    bannerIndex: 5,
    posts: [
      {
        title: 'Why Neutral Paper Canvases Make Longform Interfaces Effortless to Read',
        subtitle:
          'Using figure-ground separation, hairline borders, and unboxed sidebars to direct reader focus without visual clutter.',
        category: 'Design',
        tags: ['design-systems', 'layout', 'typography'],
        coverIndex: 5,
        daysAgo: 1,
        viewsCount: 1120,
        contentHtml: `<p>Open a cluttered dashboard and your eye immediately bounces between competing cards, gradients, and badge pills. Open a well-edited publication and your attention settles onto the headline within half a second. The difference comes down to deliberate figure-ground separation.</p><h2>Let Only the Primary Content Hold Elevated Surface</h2><p>When navigation rails, secondary lists, and primary articles all sit inside heavy white boxes, nothing feels primary. By keeping left and right sidebars transparent against a cool neutral canvas like <code>#f0f2f5</code> and reserving crisp white surfaces strictly for the central feed or essay card, the hierarchy becomes self-evident without a single instructional tooltip.</p><pre><code class="language-css">.canvas-shell {
  background: #f0f2f5;
}

.essay-paper {
  background: #ffffff;
  border: 1px solid rgba(28, 25, 23, 0.08);
  border-radius: 0.75rem;
}</code></pre><h2>Replace Decorative Pills With Typographic Rhythm</h2><p>Metadata—publication date, reading time, view counts—rarely needs colored pill containers. Clean middot separators and tabular numerals communicate exact figures in a fraction of the visual noise, letting headlines and photography carry the page.</p>`,
        sampleComments: [
          'Keeping sidebars transparent against the canvas while elevating only the center paper card immediately calmed down our layout.',
          'Tabular numerals (`tabular-nums`) on view and like counts is one of those subtle details you immediately miss once you notice it.',
        ],
      },
      {
        title: 'Fluid Typography Scales Without Breakpoint Spaghetti',
        subtitle:
          'How CSS clamp(), optical line-height curves, and 68-character prose measures create balanced reading layouts across viewports.',
        category: 'Design',
        tags: ['css', 'typography', 'frontend'],
        coverIndex: 1,
        daysAgo: 5,
        viewsCount: 830,
        contentHtml: `<p>Hard-coding five media-query breakpoints for every heading size creates brittle stylesheets where text jumps awkwardly between tablet and laptop widths. Modern CSS gives us a cleaner alternative: continuous interpolation clamped to sensible upper and lower bounds.</p><h2>Pairing Clamp With Optical Leading</h2><p>Display headings need tighter line-height (around <code>1.15–1.22</code>) and negative letter-spacing as font size grows, whereas body copy requires generous breathing room (<code>1.65–1.78</code>) so the eye returns effortlessly to the left margin on the next line.</p><pre><code class="language-css">.editorial-h1 {
  font-size: clamp(1.85rem, 1.35rem + 2.1vw, 2.75rem);
  line-height: 1.18;
  letter-spacing: -0.025em;
}</code></pre><ul><li>Cap longform prose containers at <code>65ch–72ch</code> even inside wide desktop grids.</li><li>Never drop body copy below <code>16px</code> on mobile devices.</li><li>Use <code>text-wrap: balance</code> on multi-line headlines to avoid orphaned single words.</li></ul>`,
        sampleComments: [
          '`text-wrap: balance` on display headlines has saved me from manually inserting non-breaking spaces.',
          '65-72ch is really the sweet spot for essays; anything wider starts tiring out your eyes after two paragraphs.',
        ],
      },
      {
        title: 'Auditing Color Contrast in Warm Dark Mode Themes',
        subtitle:
          'Why pure #000000 causes halation on OLED screens and how warm stone neutrals keep evening reading comfortable.',
        category: 'Design',
        tags: ['dark-mode', 'accessibility', 'color'],
        coverIndex: null,
        daysAgo: 9,
        viewsCount: 695,
        contentHtml: `<p>Many dark interfaces fail readers for a counterintuitive reason: they push contrast too high in the wrong places. Pure white text (<code>#ffffff</code>) on pure black (<code>#000000</code>) creates optical halation—light bleeds across letter edges for readers with astigmatism, making long paragraphs exhausting after ten minutes.</p><h2>Aim for Ink-and-Charcoal Elevation, Not Void Black</h2><p>Stepping background surfaces to deep slate-charcoal (<code>#0d0f14</code> canvas with <code>#161922</code> paper cards) and warming primary prose slightly toward off-white stone (<code>#e7e2d9</code>) maintains WCAG AA/AAA readability while eliminating harsh glare.</p><blockquote>Dark mode should feel like reading beside a warm desk lamp at dusk, not staring at a neon sign in a tunnel.</blockquote><p>Notice also how accent colors shift: saturated rust terracotta (<code>#9a3412</code>) shines against crisp white paper, while lifting slightly to warm copper-amber (<code>#ea8c55</code>) preserves crispness against dark charcoal surfaces.</p>`,
        sampleComments: [
          'Warm off-white prose on deep slate feels miles ahead of pure #FFFFFF on #000000.',
          'Great note on shifting accent luminance between light and dark modes—most themes forget that deep rust disappears on dark backgrounds.',
        ],
      },
      {
        title: 'Design Critiques That Raise Quality Without Slowing Shipping',
        subtitle:
          'Separating subjective aesthetic preference from structural usability blockers during weekly product reviews.',
        category: 'Business',
        tags: ['design-ops', 'product', 'collaboration'],
        coverIndex: 3,
        daysAgo: 16,
        viewsCount: 510,
        contentHtml: `<p>Design critiques stall when feedback mixes foundational usability questions with personal color preferences in the same breath. A reviewer remarks that a button shadow feels slightly heavy, and suddenly an urgent onboarding flow waits three more days for polish.</p><h2>Label Feedback by Severity</h2><p>In our studio reviews, every comment carries one of three explicit prefixes: <strong>Blocker</strong> (breaks accessibility, hierarchy, or user comprehension), <strong>Suggestion</strong> (worth considering if time permits), or <strong>Question</strong> (clarifying product intent). Authors know immediately what must change before merge versus what can wait for a follow-up pass.</p><p>Pair this with short asynchronous screen recordings walking through real interactive states—loading skeletons, empty states, and error messages—and live meetings shrink from an hour of status narration to fifteen minutes of sharp decision-making.</p>`,
        sampleComments: [
          'Prefixing comments with [Blocker] vs [Suggestion] removes so much unnecessary friction in PR and design reviews.',
        ],
      },
      {
        title: 'Why Independent Software Teams Stay Small and Profitable on Purpose',
        subtitle:
          'Keeping communication overhead flat, shipping cohesive product taste, and choosing durable revenue over headcount vanity.',
        category: 'Business',
        tags: ['bootstrapping', 'product', 'strategy'],
        coverIndex: 5,
        daysAgo: 0.6,
        viewsCount: 930,
        contentHtml: `<p>Conventional startup wisdom treats team size as shorthand for ambition. Yet once an organization crosses twenty or thirty people, half the engineering week quietly shifts from solving customer problems to coordinating handoffs between sub-teams that no longer share context.</p><h2>Preserve Direct Line-of-Sight to the Product</h2><p>A five-to-eight-person team holds the entire architecture, support queue, and customer feedback loop in shared memory. When a user reports friction on Tuesday morning, the engineer who ships the fix by Thursday afternoon felt the pain firsthand—no translation layers required.</p><ul><li>Measure leverage by solved workflows per customer rather than features shipped per quarter.</li><li>Automate billing, monitoring, and regression checks relentlessly before hiring extra coordinators.</li><li>Charge straightforward prices that fund calm, multi-year product craftsmanship.</li></ul>`,
        sampleComments: [
          'Once a team needs weekly alignment meetings just to know what everyone else is building, half the magic of small product teams is already gone.',
        ],
      },
    ],
  },
  {
    displayName: 'Dr. Priya Nair',
    email: 'priya.nair@blozee.org',
    password: 'BlozeeWriter#203',
    role: 'Computational Biologist & Open Science Lead',
    bio: 'Computational Biologist building reproducible research pipelines, sensor calibration workflows, and transparent data visualizations.',
    websiteUrl: 'https://priyanair.science',
    twitterUrl: 'https://x.com/priyanair_sci',
    githubUrl: 'https://github.com/priyanair',
    linkedinUrl: 'https://linkedin.com/in/priyanair',
    bannerIndex: 4,
    posts: [
      {
        title: 'Reproducible Lab Pipelines Using Plaintext Notebooks and Versioned Data',
        subtitle:
          'Moving beyond brittle hidden notebook state by separating exploratory cells from deterministic transformation scripts.',
        category: 'Science',
        tags: ['open-science', 'reproducibility', 'python'],
        coverIndex: 4,
        daysAgo: 3,
        viewsCount: 740,
        contentHtml: `<p>Every computational researcher has inherited an interactive notebook that only produces its published chart if cells are executed out of order—cell 14 before cell 9, followed by a manual edit in memory. That hidden state quietly undermines scientific trust.</p><h2>Keep Exploration Interactive, Keep Pipelines Deterministic</h2><p>Interactive notebooks excel at inspecting distributions and tuning visualization labels, but all primary data cleaning and model fitting should live in plain, tested Python modules invoked linearly from raw immutable inputs.</p><ul><li>Store raw sensor exports read-only alongside SHA-256 checksums so silent overwrites are impossible.</li><li>Commit clean Markdown or Jupytext-paired files rather than multi-megabyte base64-encoded JSON blobs.</li><li>Pin random seeds and package lockfiles explicitly inside every experiment manifest.</li></ul><p>When any collaborator can clone the repository and regenerate Figure 2 byte-for-byte in ninety seconds, peer review shifts from debugging environments to evaluating scientific claims.</p>`,
        sampleComments: [
          'Pairing Jupytext with immutable raw checksums completely eliminated our "works only in my kernel state" headaches.',
          'Separating exploratory plotting from core data transforms is mandatory once a project has more than two collaborators.',
        ],
      },
      {
        title: 'Why Calibration Drift Silently Corrupts Sensor Benchmarks',
        subtitle:
          'Accounting for ambient thermal shifts, optical alignment decay, and baseline detrending in continuous telemetry experiments.',
        category: 'Science',
        tags: ['instrumentation', 'data', 'physics'],
        coverIndex: null,
        daysAgo: 8,
        viewsCount: 580,
        contentHtml: `<p>Raw hardware measurements rarely stay stationary over multi-hour runs. Room temperatures climb two degrees after noon, optical mounts expand microscopically, and electrode impedance shifts slowly. Without baseline detrending, slow environmental drift masquerades as a meaningful experimental trend.</p><h2>Normalize Against Sliding Baseline Windows</h2><p>Before comparing peak amplitudes across runs, inspect the quiet floor between events. Applying a clean causal rolling baseline reveals whether signal-to-noise genuinely improved or whether the background simply drifted upward.</p><pre><code class="language-python">def rolling_baseline(samples: list[float], window: int = 5) -> list[float]:
    if window &lt;= 0:
        raise ValueError("window must be positive")
    return [
        sum(samples[max(0, i - window + 1) : i + 1]) / min(i + 1, window)
        for i in range(len(samples))
    ]</code></pre><p>Documenting the exact smoothing window alongside raw uncalibrated captures lets future analysts test alternative detrending assumptions without repeating wet-lab work.</p>`,
        sampleComments: [
          'Logging ambient bench temperature right alongside primary sensor channels caught a subtle afternoon drift for us last month.',
        ],
      },
      {
        title: 'Teaching Non-Specialists to Read Uncertainty Intervals Correctly',
        subtitle:
          'Why confusing standard error bars with prediction intervals leads teams to overestimate precision in real-world decisions.',
        category: 'Science',
        tags: ['statistics', 'visualization', 'science'],
        coverIndex: 6,
        daysAgo: 15,
        viewsCount: 640,
        contentHtml: `<p>Put two overlapping error bars on a slide and half the room assumes the difference is meaningless, while a tiny standard error bar tricks the other half into thinking individual outcomes are tightly predictable. Clarity starts with naming exactly what each interval measures.</p><h2>Three Intervals People Routinely Confuse</h2><ul><li><strong>Standard Deviation (SD):</strong> Describes spread across individual observations in the sample—it does not shrink as sample size grows.</li><li><strong>Confidence Interval (CI):</strong> Describes uncertainty around the estimated mean—it narrows as <code>n</code> increases, even when individuals vary wildly.</li><li><strong>Prediction Interval:</strong> Estimates where a <em>future single observation</em> will likely fall, incorporating both parameter uncertainty and natural population spread.</li></ul><p>Whenever publishing charts for policy or engineering decisions, label the interval type directly inside the subtitle and plot underlying scatter points lightly behind summary bars whenever possible.</p>`,
        sampleComments: [
          'Showing faint raw scatter points behind summary bars is my favorite visual upgrade—readers instantly grasp spread vs. mean uncertainty.',
          'Prediction intervals vs. confidence intervals should be taught on day one of every data visualization course.',
        ],
      },
      {
        title: 'The Friday Shutdown Checklist That Protects Weekend Mental Bandwidth',
        subtitle:
          'Closing open cognitive loops in twenty minutes so unfinished experiments stop humming in the background until Monday.',
        category: 'Productivity',
        tags: ['focus', 'habits', 'work-life'],
        coverIndex: null,
        daysAgo: 1.75,
        viewsCount: 760,
        contentHtml: `<p>Unfinished technical problems rarely exhaust us because the hours were long; they exhaust us because our brains keep rehearsing half-remembered next steps all Saturday morning. Psychologists call this the Zeigarnik effect—open loops demand active background attention until safely externalized.</p><h2>Leave Yourself a Clean Monday Runway</h2><p>Every Friday at 4:30 PM, spend twenty quiet minutes writing three concrete items in a dated note before closing your laptop:</p><ol><li><strong>The exact next physical action</strong> for any active project—not "finish benchmark," but "re-run <code>sensor_calib.py</code> with 500ms window and inspect variance."</li><li><strong>One open question</strong> awaiting a colleague’s reply, already sent before the weekend.</li><li><strong>A clean desk and closed browser tabs</strong> except the single document you will open Monday at nine.</li></ol><p>Once the state lives reliably on paper, your mind finally gets permission to log off.</p>`,
        sampleComments: [
          'Writing the exact next command to run on Monday morning makes Friday shutdowns genuinely restful.',
        ],
      },
    ],
  },
  {
    displayName: 'Lukas Lindqvist',
    email: 'lukas.lindqvist@blozee.org',
    password: 'BlozeeWriter#204',
    role: 'Architect & Urban Timber Researcher',
    bio: 'Architect researching low-carbon mass timber buildings, acoustic comfort, and courtyard microclimates.',
    websiteUrl: 'https://lukaslindqvist.arch',
    twitterUrl: 'https://x.com/lukaslindqvist',
    githubUrl: '',
    linkedinUrl: 'https://linkedin.com/in/lukaslindqvist',
    bannerIndex: 0,
    posts: [
      {
        title: 'Cross-Laminated Timber vs. Concrete: An Acoustic and Carbon Reality Check',
        subtitle:
          'Measured embodied-carbon savings, flanking sound transmission paths, and hybrid floor detailing from mid-rise European builds.',
        category: 'Architecture',
        tags: ['architecture', 'timber', 'sustainability'],
        coverIndex: 0,
        daysAgo: 4,
        viewsCount: 890,
        contentHtml: `<p>Mass timber has moved quickly from pavilion prototypes into eight-story residential blocks and municipal libraries. Yet honest post-occupancy evaluations show that treating cross-laminated timber (CLT) as a drop-in substitute for cast concrete creates predictable acoustic and moisture surprises.</p><h2>Respecting Acoustic Mass and Flanking Paths</h2><p>Because wood weighs roughly one-fifth as much as reinforced concrete, low-frequency footfall thuds travel readily through continuous floor plates unless junctions are decoupled with elastomeric bearings and topped with dry screed ballast or composite concrete layers.</p><blockquote>Timber buildings succeed when structural lightness is paired deliberately with acoustic decoupling and inspectable moisture details.</blockquote><h2>Where Hybrid Structural Assemblies Shine</h2><ul><li>Use steel-doweled or timber-concrete composite slabs for long civic spans where vibration stiffness governs sizing.</li><li>Leave interior timber soffits exposed only after verifying fire char calculations and acoustic absorption balances.</li><li>Detail wet rooms and roof parapets with ventilated drainage planes so leaks dry rapidly rather than soaking structural laminations.</li></ul>`,
        sampleComments: [
          'Elastomeric isolation strips at wall-to-floor bearings make all the difference for impact noise in timber apartments.',
          'Appreciate the balanced take here—honest detailing matters far more than hype if mass timber is going to scale.',
        ],
      },
      {
        title: 'Why Courtyard Housing Remains the Best Antidote to Dense Urban Heat',
        subtitle:
          'How shaded interior voids, night-flush ventilation, and semi-private thresholds cool dense neighborhoods naturally.',
        category: 'Architecture',
        tags: ['urbanism', 'climate', 'courtyards'],
        coverIndex: null,
        daysAgo: 14,
        viewsCount: 625,
        contentHtml: `<p>Sealed glass towers trap solar gain all afternoon and dump waste heat from chillers onto surrounding sidewalks. Across warm and temperate cities alike, perimeter courtyard blocks offer an old, empirically validated spatial answer: achieving high neighborhood density without sacrificing daylight or cross-breezes.</p><h2>Stack Ventilation Across Two Orientations</h2><p>When every apartment spans from a lively street facade to a quiet planted courtyard, residents gain dual aspect windows. Opening shaded courtyard vents alongside leeward street windows pulls cool night air stored beneath courtyard tree canopies straight through bedrooms after sunset.</p><p>Just as importantly, the courtyard edge establishes a human-scale threshold between public bustle and domestic calm—giving neighbors a shared visual garden without forcing constant social interaction.</p>`,
        sampleComments: [
          'Dual-aspect cross ventilation is something single-loaded glass corridors completely lost—great architectural reminder.',
        ],
      },
      {
        title: 'Daylighting Deep Floorplates With Clerestories and Interior Light Wells',
        subtitle:
          'Bringing balanced sky illumination thirty feet inward without overheating perimeter glazing or flattening room character.',
        category: 'Architecture',
        tags: ['daylighting', 'architecture', 'interiors'],
        coverIndex: 0,
        daysAgo: 1.1,
        viewsCount: 810,
        contentHtml: `<p>Deep urban footprints often leave the center of apartments and studios trapped in permanent twilight, forcing occupants to burn overhead LEDs at noon even on bright spring days. Simply enlarging street-facing windows rarely fixes the core—it just creates blinding glare near the glass and deep shadow twenty feet behind it.</p><h2>Drop Daylight From Above Instead of Fighting Horizontal Depth</h2><p>High clerestory transoms, stepped ceiling coffers, and compact planted light wells transform deep plans by bouncing diffuse zenith sky light off matte limewashed walls. Because light from above carries a steep vertical angle, it reaches reading tables and kitchen counters evenly without harsh afternoon sunbeams.</p><blockquote>Good daylighting balances brightness ratios across the whole room rather than flooding one corner while abandoning the rest.</blockquote>`,
        sampleComments: [
          'Clerestory transoms between rooms let borrowable daylight travel way deeper into narrow rowhouses.',
        ],
      },
    ],
  },
  {
    displayName: 'Amara Okafor',
    email: 'amara.okafor@blozee.org',
    password: 'BlozeeWriter#205',
    role: 'Full-Stack Performance & Accessibility Engineer',
    bio: 'Web Performance & Accessibility Engineer focused on zero-layout-shift UI, keyboard navigation, and fast server-rendered apps.',
    websiteUrl: 'https://amaraokafor.dev',
    twitterUrl: 'https://x.com/amaraokafor',
    githubUrl: 'https://github.com/amaraokafor',
    linkedinUrl: 'https://linkedin.com/in/amaraokafor',
    bannerIndex: 7,
    posts: [
      {
        title: 'Fixing Cumulative Layout Shift Caused by Web Fonts and Dynamic Avatars',
        subtitle:
          'Practical checklists for font metric overrides, stable aspect-ratio media wrappers, and flicker-free client hydration.',
        category: 'Technology',
        tags: ['performance', 'frontend', 'web-vitals'],
        coverIndex: 7,
        daysAgo: 2,
        viewsCount: 970,
        contentHtml: `<p>Nothing erodes perceived quality faster than clicking an essay link only to watch the page jump downward half a second later as a banner image pops in or a navigation bar swaps from a login button to an avatar.</p><h2>Reserve Every Box Before Bytes Arrive</h2><p>Every dynamic media slot needs intrinsic dimensions on initial HTML paint. Cover photography should sit inside fixed <code>aspect-[16/9]</code> containers, and account controls should reserve an exact 40×40px circular placeholder while session hydration completes.</p><pre><code class="language-tsx">&lt;div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-stone-200"&gt;
  &lt;img
    src={coverUrl}
    alt={title}
    className="h-full w-full object-cover"
    loading="lazy"
  /&gt;
&lt;/div&gt;</code></pre><ul><li>Load Google Fonts through build-time metric-matched loaders so fallback system fonts share nearly identical x-height and advance width.</li><li>Match route <code>loading.tsx</code> skeleton geometry column-for-column with the final SSR page so transitions feel seamless.</li></ul>`,
        sampleComments: [
          'Reserving exact dimensions on the header auth slot fixed our worst CLS spike on slow 3G connections.',
          'Matching `loading.tsx` columns to the real three-column layout makes route transitions feel twice as fast.',
        ],
      },
      {
        title: 'Keyboard-First Dropdowns and Modals: Five Bugs Most Web Apps Ship',
        subtitle:
          'Testing Escape dismissal, outside pointer clicks, focus restoration, and ARIA state attributes on real interactive menus.',
        category: 'Design',
        tags: ['accessibility', 'ui', 'keyboard'],
        coverIndex: null,
        daysAgo: 7,
        viewsCount: 540,
        contentHtml: `<p>Custom dropdown menus look effortless in static screenshots, yet half the menus shipped in production break as soon as someone puts down their trackpad and presses <code>Tab</code> or <code>Escape</code>.</p><h2>Five Details Worth Checking Before Every Release</h2><ol><li><strong>Escape must close the menu immediately</strong> and return focus to the trigger button that opened it.</li><li><strong>Outside-click listeners</strong> should attach only while the popover is open, checking containment against a single wrapper ref.</li><li><strong>Never rely on hover alone</strong> to reveal edit, delete, or share actions—touch and keyboard users cannot hover.</li><li><strong>Always pair state with <code>aria-expanded</code></strong> and descriptive <code>aria-label</code> values on icon-only buttons.</li><li><strong>Destructive confirmations</strong> belong inside a proper modal dialog with explicit Cancel and Confirm actions, never browser <code>window.confirm()</code> alerts.</li></ol><p>Spending twenty minutes testing every new popover strictly with Tab, Enter, Space, and Escape catches almost every accessibility regression before users encounter it.</p>`,
        sampleComments: [
          'Returning focus to the trigger button on Escape is such an underrated touch for keyboard users.',
        ],
      },
      {
        title: 'The Hidden Latency Tax of Client-Side Data Waterfalls',
        subtitle:
          'Why rendering empty skeleton shells and fetching JSON after hydration doubles load times—and how SSR + React.cache fixes it.',
        category: 'Engineering',
        tags: ['nextjs', 'ssr', 'architecture'],
        coverIndex: 2,
        daysAgo: 11,
        viewsCount: 1050,
        contentHtml: `<p>When a page ships an empty loading shell and waits until <code>useEffect</code> runs to call <code>fetch('/api/posts')</code>, the browser endures an avoidable serial waterfall: download HTML, download React bundles, parse JavaScript, mount components, only <em>then</em> start the database request.</p><h2>Stream Real Content in the Initial Document Response</h2><p>By moving initial feed and article queries into Server Components and deduplicating metadata + page lookups with <code>React.cache</code>, the browser receives complete, crawlable HTML on the very first round-trip. Syntax highlighting and Markdown sanitization happen once on the server instead of bloating client bundles with parser libraries.</p><blockquote>The fastest JavaScript bundle is the parser you never had to ship to the visitor’s browser.</blockquote><p>Client components then remain lean and interactive: handling optimistic likes, bookmark toggles, comments, and infinite scroll smoothly after first paint.</p>`,
        sampleComments: [
          'Moving highlight.js strictly to the server cut our post page client JS significantly—smart architectural move.',
          'Pairing `React.cache` between `generateMetadata` and the page component is so clean in Next.js App Router.',
        ],
      },
      {
        title: 'Local-First Sync Engines: Why Offline-Capable Apps Feel Instantaneous',
        subtitle:
          'Writing mutations to an embedded client store first and reconciling deterministically in the background.',
        category: 'Technology',
        tags: ['local-first', 'sync', 'frontend'],
        coverIndex: 7,
        daysAgo: 0.8,
        viewsCount: 1015,
        contentHtml: `<p>We have accepted 300-millisecond spinner delays on every button click for so long that an application responding in under four milliseconds feels almost magical. Local-first architecture delivers that responsiveness by flipping the default: user edits commit immediately to an indexed local store, while a sync engine replicates deltas asynchronously whenever connectivity permits.</p><h2>Design Mutations Around Explicit Intent</h2><p>Instead of shipping blind whole-document overwrites that stomp concurrent edits, record semantic operations—reordering a checklist item, toggling a bookmark, appending a paragraph—backed by monotonic timestamps or hybrid logical clocks. When a laptop reconnects on a train, conflicts resolve predictably without losing a single sentence.</p>`,
        sampleComments: [
          'Zero-spinner optimistic writes backed by a local store completely change how pleasant a writing tool feels to use.',
        ],
      },
    ],
  },
  {
    displayName: 'Julian Brooks',
    email: 'julian.brooks@blozee.org',
    password: 'BlozeeWriter#206',
    role: 'Cultural Critic & Independent Publishing Editor',
    bio: 'Essayist and editor writing about independent publications, neighborhood bookshops, and clear editorial prose.',
    websiteUrl: 'https://julianbrooks.press',
    twitterUrl: 'https://x.com/julianbrooks',
    githubUrl: '',
    linkedinUrl: 'https://linkedin.com/in/julianbrooks',
    bannerIndex: 3,
    posts: [
      {
        title: 'Why Small Independent Publications Build Higher Reader Trust',
        subtitle:
          'Transparent bylines, slower publishing cadences, and thoughtful comment threads outperform viral engagement traps.',
        category: 'Culture',
        tags: ['publishing', 'trust', 'media'],
        coverIndex: 3,
        daysAgo: 1,
        viewsCount: 1240,
        contentHtml: `<p>Readers have grown understandably skeptical of anonymous listicles optimized purely for ad impressions. When an article looks indistinguishable from automated filler, visitors close the tab within seconds. Trust returns only when a publication signals real human accountability.</p><h2>What Credible Writing Environments Share</h2><ul><li><strong>Real author identity:</strong> Readers want to see who wrote an essay, what else they have published, and their track record across topics.</li><li><strong>Calm presentation:</strong> Generous typography and clean code or citation formatting show respect for the reader’s time.</li><li><strong>Considered discussion:</strong> When comment sections reward specific experiences rather than outrage, essays evolve into lasting reference seminars.</li></ul><p>Small publications win not by publishing hundreds of shallow posts per day, but by ensuring every piece on the front page was written by someone who genuinely cares whether it holds up next year.</p>`,
        sampleComments: [
          'Completely agree—quality over volume is what makes people actually bookmark and revisit a platform.',
          'Seeing an author’s full body of work right alongside their essay makes a huge difference in building credibility.',
        ],
      },
      {
        title: 'The Return of Third Spaces: What Neighborhood Bookshops Get Right',
        subtitle:
          'Why physical curation, handwritten staff picks, and unhurried reading rooms still hold magnetic pull in digital cities.',
        category: 'Culture',
        tags: ['bookshops', 'third-spaces', 'cities'],
        coverIndex: 6,
        daysAgo: 6,
        viewsCount: 790,
        contentHtml: `<p>Step inside an independent neighborhood bookshop on a quiet Sunday afternoon and notice how physical arrangement alters your pace. Nobody shouts for clicks; instead, small handwritten cards tucked into spines explain why a bookseller stayed up until midnight finishing a novel.</p><h2>Curation Without Secret Algorithms</h2><p>Those three-sentence notes work precisely because they carry human taste and vulnerability. You know why a book sits on the front table—not because a bid cleared an auction, but because someone behind the counter staked their taste on it.</p><p>Digital spaces rarely capture that warmth unless they preserve room for unhurried browsing, topic-based discovery, and direct links between thoughtful readers and writers.</p>`,
        sampleComments: [
          'Handwritten staff pick cards are still the gold standard of trustworthy recommendation systems.',
        ],
      },
      {
        title: 'Editing Your Own Drafts: A Three-Pass Method for Cutting Fluff',
        subtitle:
          'How structural passes, opening-paragraph surgery, and reading aloud turn rambling notes into crisp essays.',
        category: 'Essays',
        tags: ['writing', 'editing', 'craft'],
        coverIndex: null,
        daysAgo: 10,
        viewsCount: 915,
        contentHtml: `<p>Most first drafts contain a sharp essay buried beneath two paragraphs of warm-up throat-clearing. Writers ease into their subject with grand historical windups ("Since the dawn of software..."), losing half their readers before reaching the actual insight in paragraph three.</p><h2>Run Three Separate Passes Instead of Tweaking Adjectives</h2><ol><li><strong>Structural Pass:</strong> Delete your opening paragraph if it merely introduces the topic instead of stating a concrete tension or claim. Reorder sections so every subheading answers a logical follow-up question.</li><li><strong>Evidence Pass:</strong> Replace vague adjectives ("very fast," "much cleaner") with concrete numbers, examples, or short snippets.</li><li><strong>Rhythm Pass:</strong> Read the entire piece aloud. Wherever you stumble for breath, split the long clause in two.</li></ol><p>Cutting twenty percent of a draft’s word count almost always doubles its persuasive force.</p>`,
        sampleComments: [
          'Deleting the warm-up first paragraph is painful every time—and improves the opening line 95% of the time.',
          'Reading drafts aloud catches clunky transitions instantly that silent skimming glides right past.',
        ],
      },
      {
        title: 'Why Print Periodicals Still Shape Serious Digital Design',
        subtitle:
          'Lessons from classic magazine grids, drop caps, and proportional margins that survive every screen resolution.',
        category: 'Design',
        tags: ['editorial', 'print', 'typography'],
        coverIndex: 1,
        daysAgo: 19,
        viewsCount: 670,
        contentHtml: `<p>Long before responsive CSS existed, magazine art directors solved the hardest problem in visual communication: guiding readers effortlessly from quick headlines to 3,000-word features without fatigue.</p><h2>Contrast Serif Voice With Sans Utility</h2><p>Notice the classic pairing still used by enduring journals: an expressive display serif for headlines and blockquotes, paired with a crisp geometric sans-serif for navigation, timestamps, and interactive controls. That typographic boundary tells readers instantaneously what is prose to savor versus interface chrome to skim.</p><p>Add restrained drop caps on opening paragraphs and clear horizontal rules between sections, and digital essays inherit the quiet authority of print without sacrificing searchability or hyperlinks.</p>`,
        sampleComments: [
          'Pairing Fraunces/serif display headlines with crisp sans metadata always feels immediately authoritative.',
        ],
      },
      {
        title: 'Keeping a Personal Commonplace Book in an Era of Instant Search',
        subtitle:
          'Why transcribing memorable passages by hand builds a living index of ideas that bookmark folders never match.',
        category: 'Essays',
        tags: ['reading', 'commonplace-book', 'writing'],
        coverIndex: 1,
        daysAgo: 0.22,
        viewsCount: 980,
        contentHtml: `<p>Most of us save hundreds of browser bookmarks and highlight thousands of digital lines we never revisit. Search engines make retrieval cheap, yet retrieval is not synthesis. For centuries, writers kept <em>commonplace books</em>—bound notebooks devoted to copying out striking sentences, arguments, and recipes alongside brief marginal reflections.</p><h2>Friction Is the Filter</h2><p>Having to physically copy a paragraph forces an immediate editorial test: is this passage actually sharp enough to spend three minutes transcribing? Almost nothing trivial survives that filter. Better still, flipping back through sixty pages of your own handwriting months later reveals unexpected connections between architecture, software, and literature sitting side by side on facing spreads.</p>`,
        sampleComments: [
          'The physical act of copying a quote slows you down just enough to remember why it mattered a year later.',
        ],
      },
    ],
  },
  {
    displayName: 'Tariq Al-Mansoor',
    email: 'tariq.mansoor@blozee.org',
    password: 'BlozeeWriter#207',
    role: 'PostgreSQL & Backend Reliability Engineer',
    bio: 'Backend Reliability Engineer focused on PostgreSQL query plans, indexing strategies, and zero-downtime migrations.',
    websiteUrl: 'https://tariqmansoor.io',
    twitterUrl: 'https://x.com/tariq_pg',
    githubUrl: 'https://github.com/tariqmansoor',
    linkedinUrl: 'https://linkedin.com/in/tariqmansoor',
    bannerIndex: 2,
    posts: [
      {
        title: 'Indexing Social Feeds in PostgreSQL Without Full-Table Scans',
        subtitle:
          'Composite status-and-timestamp indexes, partial unique slug indexes, and avoiding unnecessary column projections.',
        category: 'Engineering',
        tags: ['postgres', 'indexing', 'sql'],
        coverIndex: 2,
        daysAgo: 3,
        viewsCount: 860,
        contentHtml: `<p>As a publishing platform grows from fifty essays to tens of thousands, a harmless-looking feed query can quietly degrade from two milliseconds to half a second if PostgreSQL has to sort full rows on disk or pull megabytes of HTML bodies just to count cards.</p><h2>Match Index Order to Filter and Sort Direction</h2><p>Your primary timeline index should match both the equality predicate (<code>status = 'published'</code>) and the sort key (<code>published_at DESC</code>):</p><pre><code class="language-sql">CREATE INDEX IF NOT EXISTS posts_status_published_at_idx
  ON posts (status, published_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS posts_slug_unique_idx
  ON posts (slug)
  WHERE slug &lt;&gt; '';</code></pre><h2>Project Only What Cards Render</h2><p>Never select <code>content_html</code> in feed or sidebar list queries. Fetching a 20KB essay body for twelve feed cards wastes 240KB of Postgres heap reads and JSON serialization per request when the feed only displays title, subtitle, and metadata.</p>`,
        sampleComments: [
          'Dropping `content_html` from feed projections cut our API payload size by over 85% immediately.',
          'Partial unique indexes (`WHERE slug <> ""`) are so clean during gradual slug backfills.',
        ],
      },
      {
        title: 'Designing Safe Slug Migrations Without Breaking Legacy Links',
        subtitle:
          'Backfilling deterministic URL slugs, preventing collisions, and issuing HTTP 308 permanent redirects from numeric IDs.',
        category: 'Technology',
        tags: ['urls', 'seo', 'migrations'],
        coverIndex: null,
        daysAgo: 13,
        viewsCount: 605,
        contentHtml: `<p>Switching from <code>/post/42</code> to readable URLs like <code>/post/how-idempotency-keys-work</code> boosts reader trust and search visibility, provided you never strand old bookmarks or shared links on 404 pages.</p><h2>A Zero-Downtime Slug Rollout Checklist</h2><ol><li>Add a nullable or default-empty <code>slug</code> column first without locking existing writes.</li><li>Backfill missing slugs deterministically from titles, appending <code>-2</code>, <code>-3</code> when two authors pick identical headlines.</li><li>Enforce uniqueness with a partial index once every row is populated.</li><li>Resolve incoming route parameters by checking <code>slug</code> first, then falling back to numeric <code>id</code> and issuing a permanent redirect to the canonical slug URL.</li></ol><p>That sequence preserves every previously shared URL forever while ensuring new shares always carry human-readable links.</p>`,
        sampleComments: [
          'Supporting both slug lookup and numeric ID redirect made our transition completely invisible to existing readers.',
        ],
      },
    ],
  },
  {
    displayName: 'Claire Beaumont',
    email: 'claire.beaumont@blozee.org',
    password: 'BlozeeWriter#208',
    role: 'Environmental Physicist & Instrumentation Writer',
    bio: 'Environmental Physicist studying passive cooling materials, urban climate telemetry, and breathable historic masonry.',
    websiteUrl: 'https://clairebeaumont.org',
    twitterUrl: 'https://x.com/cbeaumont_phys',
    githubUrl: 'https://github.com/clairebeaumont',
    linkedinUrl: 'https://linkedin.com/in/clairebeaumont',
    bannerIndex: 4,
    posts: [
      {
        title: 'How Passive Cooling Materials Lower Peak Temperatures Without Extra Power',
        subtitle:
          'Comparing high-albedo roof coatings, thermal phase-lag walls, and night-flush strategies in real summer heatwaves.',
        category: 'Science',
        tags: ['climate', 'materials', 'physics'],
        coverIndex: 4,
        daysAgo: 4,
        viewsCount: 730,
        contentHtml: `<p>Before sizing mechanical chillers for urban buildings, material physics offers two surprisingly large levers: reflecting incoming shortwave radiation at the roof plane and delaying heat wave penetration through dense interior thermal mass.</p><h2>Phase Lag Matters as Much as R-Value</h2><p>High-density mineral assemblies absorb daytime heat slowly, delaying peak interior wall warmth by eight to ten hours—until cooler evening outdoor air arrives to flush that stored energy back outside through operable vents.</p><ul><li>High-albedo mineral coatings reflect up to 80% of midday solar flux compared to dark asphalt membranes.</li><li>Exterior shading louvers intercept sunlight before it crosses window glazing, where greenhouse trapping begins.</li></ul><p>Combining high surface reflectance with night ventilation routinely lowers peak indoor rooms by 4–6°C during multi-day heat events.</p>`,
        sampleComments: [
          'Exterior shading before sunlight hits the glass is always ten times more effective than interior blinds.',
          'Thermal phase lag is such a clear concept—wish more residential renovations talked about mass + night flush together.',
        ],
      },
      {
        title: 'Reading Weather Telemetry: Why Station Siting Changes Everything',
        subtitle:
          'How asphalt proximity, radiation shield airflow, and metadata audits separate genuine climate signals from local bias.',
        category: 'Science',
        tags: ['telemetry', 'weather', 'data-quality'],
        coverIndex: null,
        daysAgo: 10,
        viewsCount: 495,
        contentHtml: `<p>Two thermometers sitting half a kilometer apart can disagree by three degrees Celsius at 2:00 PM—not because either sensor is broken, but because one sits over irrigated grass in an aspirated radiation shield while the other sits two meters above dark rooftop tar.</p><h2>Audit Metadata Before Merging Open Networks</h2><p>Crowdsourced weather maps provide unprecedented spatial resolution, yet combining uncalibrated backyard sensors with reference meteorological stations requires checking sun exposure, ground cover, and elevation metadata carefully.</p><p>Clean environmental datasets treat siting photographs and calibration logs as first-class records alongside temperature numbers.</p>`,
        sampleComments: [
          'Sensor siting metadata is underrated—saw a rooftop weather station reading 5°C hot every sunny afternoon just from reflected heat.',
        ],
      },
      {
        title: 'Restoring Historic Masonry Without Trapping Moisture Inside Walls',
        subtitle:
          'Why breathable lime mortar protects brick and limestone facades far better than impermeable modern Portland cement.',
        category: 'Architecture',
        tags: ['architecture', 'masonry', 'conservation'],
        coverIndex: 0,
        daysAgo: 18,
        viewsCount: 560,
        contentHtml: `<p>Drive past a nineteenth-century brick rowhouse repointed with hard Portland cement mortar and you will often notice spalled brick faces flaking away after only a few winters. The repair itself caused the damage.</p><h2>The Mortar Must Stay Softer Than the Stone</h2><p>Historic solid masonry walls breathe: rain enters microscopically and evaporates outward through sacrificial lime mortar joints. Replacing flexible lime with dense, impermeable cement traps moisture behind the brick face. When winter temperatures drop below freezing, expanding ice fractures the irreplaceable brick instead of the easily repointed mortar.</p><blockquote>Conservation succeeds when repair materials respect the original vapor permeability of the wall.</blockquote><p>Matching aggregate sand color and hydraulic lime strength lets restored facades weather gracefully for another century.</p>`,
        sampleComments: [
          'Classic conservation rule: the mortar should always be sacrificial compared to the brick or stone.',
        ],
      },
      {
        title: 'Cooking One Seasonal Market Meal Every Sunday From Scratch',
        subtitle:
          'Trading hurried weeknight delivery habits for a single unhurried afternoon ritual around raw ingredients and cast iron.',
        category: 'Lifestyle',
        tags: ['cooking', 'seasonal', 'rituals'],
        coverIndex: 6,
        daysAgo: 0.38,
        viewsCount: 875,
        contentHtml: `<p>Cooking after a long workday often degenerates into efficiency optimization: pre-chopped bags, microwave shortcuts, and dishes chosen purely for ten-minute cleanup. Reserving Sunday afternoon for one deliberate meal cooked entirely from seasonal produce restores cooking from a chore back into tangible craft.</p><h2>Shop Without a Rigid Script</h2><p>Visit a neighborhood market or grocer with room in your plan for whatever looks genuinely vibrant that week—sweet autumn squash, bitter chicory, fresh herbs, crusty sourdough. Roasting bones or simmering beans quietly on the back burner fills the apartment with warmth while giving you two effortless lunches ready for Tuesday and Wednesday.</p>`,
        sampleComments: [
          'Sunday pot-of-beans or roasted vegetables makes the whole upcoming workweek feel calmer.',
        ],
      },
    ],
  },
  {
    displayName: 'Mateo Silva',
    email: 'mateo.silva@blozee.org',
    password: 'BlozeeWriter#209',
    role: 'Staff Security & Authentication Architect',
    bio: 'Security Architect writing practical guides on CSRF defenses, TOTP multi-factor flows, and least-privilege API design.',
    websiteUrl: 'https://mateosilva.sec',
    twitterUrl: 'https://x.com/mateosilva_sec',
    githubUrl: 'https://github.com/mateosilva',
    linkedinUrl: 'https://linkedin.com/in/mateosilva',
    bannerIndex: 7,
    posts: [
      {
        title: 'Practical CSRF Defense for Cookie-Authenticated Next.js APIs',
        subtitle:
          'Combining HttpOnly partitioned cookies, custom XMLHttpRequest headers, and strict Origin/Host checks safely.',
        category: 'Engineering',
        tags: ['security', 'auth', 'nextjs'],
        coverIndex: 2,
        daysAgo: 5,
        viewsCount: 910,
        contentHtml: `<p>When web apps embed inside cross-origin preview frames, developers often disable cookie protections without realizing how easily third-party sites can trigger forged state-changing requests. Safe cookie authentication requires layered checks that hold up inside modern browsers.</p><h2>Layer Origin Verification With Explicit Custom Headers</h2><p>Every mutating route (<code>POST</code>, <code>PATCH</code>, <code>DELETE</code>) should verify either an explicit <code>Authorization: Bearer</code> token, a custom header like <code>X-Requested-With: XMLHttpRequest</code> (which browsers refuse to send cross-origin without an explicit CORS preflight), or an exact match between <code>Origin</code> and <code>Host</code>.</p><pre><code class="language-typescript">export function assertCsrfProtection(request: NextRequest): boolean {
  if (request.headers.get('authorization')?.startsWith('Bearer ')) return true;
  if (request.headers.get('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!origin || !host) return false;
  return new URL(origin).host === host;
}</code></pre><p>Combined with HMAC-signed tokens and <code>HttpOnly</code> flags, mutating endpoints stay protected against cross-site request forgery without breaking iframe workflows.</p>`,
        sampleComments: [
          'Requiring `X-Requested-With` or `Origin === Host` alongside `HttpOnly` cookies is super clean and works reliably inside sandboxed iframes.',
          'Solid reminder never to store session secrets in client-accessible localStorage.',
        ],
      },
      {
        title: 'Adding TOTP Two-Factor Authentication Without Locking Out Real Users',
        subtitle:
          'Handling clock skew windows, short-lived MFA challenge tokens, and clean authenticator app enrollment UX.',
        category: 'Technology',
        tags: ['security', 'mfa', 'authentication'],
        coverIndex: null,
        daysAgo: 11,
        viewsCount: 685,
        contentHtml: `<p>Two-factor authentication dramatically cuts account takeover risk, yet clunky implementations frustrate users with rigid 30-second timeouts or confusing multi-screen redirects.</p><h2>Key Guardrails for Smooth TOTP Verification</h2><ul><li><strong>Accept a ±1 step clock skew window:</strong> Mobile devices occasionally drift by fifteen to twenty seconds; checking the previous, current, and next 30-second window eliminates false rejections.</li><li><strong>Issue short-lived challenge tokens:</strong> After verifying password credentials, issue a 5-minute signed MFA challenge token rather than keeping half-authenticated session cookies active.</li><li><strong>Verify one live code before enabling:</strong> Never mark MFA active until the user enters a valid six-digit code from their newly scanned authenticator entry.</li></ul><p>That single verification check before activation prevents virtually all accidental self-lockouts caused by skipped QR scans.</p>`,
        sampleComments: [
          'Verifying one live 6-digit code before toggling MFA on is non-negotiable—saves users from locking themselves out instantly.',
        ],
      },
      {
        title: 'Why Simple Ownership Defaults Beat Complex Permission Matrices',
        subtitle:
          'Enforcing author ownership directly inside parameterized SQL queries to eliminate entire classes of authorization bugs.',
        category: 'Engineering',
        tags: ['security', 'architecture', 'backend'],
        coverIndex: 7,
        daysAgo: 17,
        viewsCount: 530,
        contentHtml: `<p>Most authorization vulnerabilities do not come from exotic cryptographic flaws—they come from a hurried <code>PATCH</code> handler that updates a record by <code>id</code> after forgetting to check whether the signed-in user actually owns that row.</p><h2>Push Ownership Directly Into the WHERE Clause</h2><p>Instead of fetching a post, checking ownership in an <code>if</code> statement three lines later, and issuing a bare <code>WHERE id = $1</code> update, bind ownership right inside the mutation predicate: <code>WHERE id = $1 AND author_id = $2</code>. Even if another code path refactors around it, the database itself refuses to mutate another user’s work.</p><p>Simple, explicit defaults consistently outlast sprawling permission frameworks because any engineer reading the query can audit access rules in three seconds.</p>`,
        sampleComments: [
          'Binding `AND author_id = $userId` directly in the update/delete WHERE clause is one of the best defensive habits in backend code.',
        ],
      },
    ],
  },
  {
    displayName: 'Hannah Kim',
    email: 'hannah.kim@blozee.org',
    password: 'BlozeeWriter#210',
    role: 'Craft Historian & Longform Essayist',
    bio: 'Craft Historian writing on tactile studio habits, regional ceramic traditions, and calm workspaces.',
    websiteUrl: 'https://hannahkim.studio',
    twitterUrl: 'https://x.com/hannahkim_craft',
    githubUrl: '',
    linkedinUrl: 'https://linkedin.com/in/hannahkim',
    bannerIndex: 6,
    posts: [
      {
        title: 'Why Tactile Notebooks Still Sharpen Technical Thinking Before Code',
        subtitle:
          'Sketching system boundaries, state transitions, and essay outlines away from notifications before opening an editor.',
        category: 'Productivity',
        tags: ['craft', 'notebooks', 'focus'],
        coverIndex: 3,
        daysAgo: 2,
        viewsCount: 820,
        contentHtml: `<p>The moment we open an IDE or a blank browser tab, velocity bias takes over. Autocomplete prompts us to keep typing, Slack badges nudge us toward quick replies, and we start implementing the first plausible architecture before checking whether we even framed the right problem.</p><h2>Paper Rewards Slow Synthesis</h2><p>Ten minutes with an unlined notebook and a fountain pen slows thought down just enough to reveal structural gaps. Sketching data flow boxes by hand forces you to name every boundary clearly; crossing out a bad idea on paper costs zero sunk refactor time.</p><blockquote>The best time to catch an over-engineered design is while the whole system still fits on a single index card.</blockquote><p>Try outlining your next essay or API schema away from screens for fifteen minutes—you will notice half the unnecessary complexity disappears before you type a single line.</p>`,
        sampleComments: [
          'Drawing state machines on blank paper before touching TypeScript always catches edge cases I miss inside an editor.',
          'Nothing beats fifteen quiet minutes with a pen to clarify what you actually want to say.',
        ],
      },
      {
        title: 'Inside Small-Scale Ceramic Studios Keeping Regional Material Traditions Alive',
        subtitle:
          'Local clay prospecting, wood-fired kiln economics, and how direct reader patronage sustains neighborhood workshops.',
        category: 'Culture',
        tags: ['ceramics', 'craft', 'studios'],
        coverIndex: 6,
        daysAgo: 8,
        viewsCount: 645,
        contentHtml: `<p>Across coastal valleys and hillside towns, a quiet generation of studio potters is digging wild stoneware clays locally rather than ordering standardized industrial bags. Each mineral vein carries trace iron and feldspar that melts unpredictably inside wood-fired kilns, leaving subtle toasted warmth no factory glaze imitates.</p><h2>Patience Built Into Firing Schedules</h2><p>Firing an anagama kiln takes four days of round-the-clock stoking shared among five apprentices, followed by a full week of gradual cooling before anyone peeks inside. That collective cadence turns solitary craft into neighborhood ritual—every mug or bowl carries the memory of the community that tended the fire.</p><p>Direct online dispatches have quietly transformed studio sustainability too: potters now document clay tests in essays and share firing notes straight with collectors who value provenance over uniformity.</p>`,
        sampleComments: [
          'Loved the description of wood-fired cooling cycles—such a vivid contrast to instant digital manufacturing.',
        ],
      },
      {
        title: 'Designing Quiet Workspaces That Protect Deep Afternoon Focus',
        subtitle:
          'North-facing diffused daylight, acoustic soft furnishings, and desk layouts that separate creation from inbox triage.',
        category: 'Productivity',
        tags: ['workspaces', 'daylight', 'focus'],
        coverIndex: 5,
        daysAgo: 21,
        viewsCount: 590,
        contentHtml: `<p>A room shapes attention quietly long before you sit down at the desk. Harsh overhead LEDs and glaring south-facing windows strain eyes by three in the afternoon, while cluttered sightlines constantly remind your peripheral vision of unfinished chores.</p><h2>North Light and Acoustic Warmth</h2><p>Architects and painters have prized north-facing windows for centuries because sky light arrives evenly diffused without shifting hard shadows across pages or monitors. Pair diffused daylight with one warm task lamp, wool felt or woven curtains to soften sharp echoes, and an uncluttered wall behind your display—suddenly three hours of focused reading or writing pass without restlessness.</p><p>Even in compact apartments, orienting a desk perpendicular to natural light rather than facing glare straight-on solves half of everyday afternoon fatigue.</p>`,
        sampleComments: [
          'Turning my desk perpendicular to the window instead of facing it directly eliminated eye strain right away.',
        ],
      },
      {
        title: 'Slow Morning Rituals Without Checking a Single Feed Before Coffee',
        subtitle:
          'Reclaiming the first forty minutes of daylight for quiet reading, daylight exposure, and unhurried focus before screens take over.',
        category: 'Lifestyle',
        tags: ['mornings', 'lifestyle', 'mindfulness'],
        coverIndex: 3,
        daysAgo: 0.08,
        viewsCount: 1140,
        contentHtml: `<p>Checking a phone within ninety seconds of waking up hands the steering wheel of your attention to whatever broke overnight across three time zones. Before your feet even touch the floor, your nervous system is processing headlines, urgent threads, and strangers’ opinions.</p><h2>Protect a Forty-Minute Screen-Free Buffer</h2><p>Leave your phone charging in the kitchen or hallway overnight. Brew coffee or tea while natural morning light wakes up your circadian rhythm, read twenty pages of a physical book or write half a page in a notebook, and only open work messages once you sit deliberately at your desk. That small boundary reshapes the emotional cadence of the entire day.</p>`,
        sampleComments: [
          'Charging my phone outside the bedroom was the highest-leverage lifestyle tweak I made all year.',
          'Twenty minutes of print reading with coffee beats doomscrolling in bed every single morning.',
        ],
      },
    ],
  },
];

export async function resetDemoAndSeedCuratedAuthors(): Promise<{
  removedDemoUsers: number;
  usersCreated: number;
  postsCreated: number;
  followsCreated: number;
  likesCreated: number;
  commentsCreated: number;
}> {
  // 1. Ensure schema tables/columns exist on fresh DB
  try {
    await db.execute(sql`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS username text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS banner_url text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS website_url text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS twitter_url text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS github_url text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS linkedin_url text NOT NULL DEFAULT '';
      ALTER TABLE posts
        ADD COLUMN IF NOT EXISTS slug text NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS reposts_count integer NOT NULL DEFAULT 0;
    `);
  } catch {
    // Columns already provisioned
  }

  // 2. Remove ALL old demo users (@blozee-author.example, @blozee.example, @example.com)
  // and any previous curated batch (@blozee.org) so this cleanly resets to the 10 curated contributors.
  // Real registered accounts (e.g. devnaxrul@gmail.com) are strictly preserved.
  const deletedDemoUsers = await db
    .delete(users)
    .where(
      or(
        like(users.email, '%@blozee-author.example'),
        like(users.email, '%@blozee.example'),
        like(users.email, '%@example.com'),
        like(users.email, '%@blozee.org')
      )
    )
    .returning({ id: users.id });

  const rng = makeRng(20261123);
  const r2Status = getR2ConfigStatus();
  const r2BaseUrl = r2Status.configured
    ? r2Status.publicBaseUrl || '/api/media'
    : null;
  const bannerChoices = [
    GENERATED_ASSETS.defaultBanner,
    ...GENERATED_ASSETS.covers.map((c) => c.url),
  ].map((url) => resolveAssetToR2Url(url, r2BaseUrl));

  // 3. Insert the 10 curated contributors
  const userRowsToInsert = CURATED_CONTRIBUTORS.map((c, idx) => ({
    username: slugifyUsernameSeed(c.email.split('@')[0] || c.displayName),
    email: c.email.toLowerCase(),
    passwordHash: hashPassword(c.password),
    displayName: c.displayName,
    photoUrl: getContributorAvatarUrl(c.email, idx, r2BaseUrl),
    bannerUrl: bannerChoices[c.bannerIndex % bannerChoices.length],
    bio: c.bio.slice(0, 290),
    websiteUrl: c.websiteUrl,
    twitterUrl: c.twitterUrl,
    githubUrl: c.githubUrl,
    linkedinUrl: c.linkedinUrl,
    authProvider: 'email' as const,
    emailVerified: true,
    mfaEnabled: false,
    pushNotificationsEnabled: true,
  }));

  const insertedUsers = await db
    .insert(users)
    .values(userRowsToInsert)
    .returning({ id: users.id, email: users.email, displayName: users.displayName });

  const userIdByEmail = new Map(insertedUsers.map((u) => [u.email, u.id]));
  const allUserIds = insertedUsers.map((u) => u.id);

  // 4. Insert 2-4 unique, high-value essays per contributor
  const nowMs = Date.now();
  const postValuesToInsert: Array<typeof posts.$inferInsert> = [];
  const sampleCommentsBySlug = new Map<string, { authorUserId: number; snippets: string[] }>();
  const seedMetaQueue: Array<{
    slug: string;
    title: string;
    subtitle: string;
    excerpt: string;
    coverImage: string;
    category: string;
    viewsCount: number;
  }> = [];

  CURATED_CONTRIBUTORS.forEach((contributor) => {
    const authorId = userIdByEmail.get(contributor.email.toLowerCase());
    if (!authorId) return;

    contributor.posts.forEach((item, idx) => {
      const baseSlug = slugifyTitle(item.title).slice(0, 26).replace(/-+$/, '');
      const suffix = `${authorId}x${idx}x${Math.floor(rng() * 1e9).toString(36)}`.padEnd(10, '0');
      const slug = `${baseSlug}-${suffix}`.slice(0, 40);
      const publishedAt = new Date(
        nowMs - (item.daysAgo * 24 + idx * 3) * 3600 * 1000
      );
      const coverUrl =
        item.coverIndex !== null
          ? resolveAssetToR2Url(
              GENERATED_ASSETS.covers[item.coverIndex % GENERATED_ASSETS.covers.length]
                .url,
              r2BaseUrl
            )
          : '';

      postValuesToInsert.push({
        authorId,
        slug,
        type: 'article',
        content: item.contentHtml,
        status: 'published',
        visibility: 'public',
        templateType: 'article',
        publishedAt,
        createdAt: publishedAt,
        updatedAt: publishedAt,
      });

      seedMetaQueue.push({
        slug,
        title: item.title.slice(0, 160),
        subtitle: item.subtitle.slice(0, 260),
        excerpt: buildExcerpt(item.subtitle, item.contentHtml),
        coverImage: coverUrl,
        category: item.category,
        viewsCount: item.viewsCount,
      });

      sampleCommentsBySlug.set(slug, {
        authorUserId: authorId,
        snippets: item.sampleComments,
      });
    });
  });

  const insertedPosts = await db
    .insert(posts)
    .values(postValuesToInsert)
    .returning({ id: posts.id, slug: posts.slug, authorId: posts.authorId });

  if (insertedPosts.length > 0) {
    const slugToPostId = new Map(insertedPosts.map((p) => [p.slug, p.id]));
    const metaInsertValues: Array<typeof postMetas.$inferInsert> = [];
    const countInsertValues: Array<typeof postCounts.$inferInsert> = [];

    for (const q of seedMetaQueue) {
      const pid = slugToPostId.get(q.slug);
      if (!pid) continue;
      countInsertValues.push({
        postId: pid,
        viewsCount: q.viewsCount,
        likesCount: 0,
        commentsCount: 0,
        repostsCount: 0,
      });
      if (q.title) metaInsertValues.push({ postId: pid, metaKey: 'title', metaValue: q.title });
      if (q.subtitle) metaInsertValues.push({ postId: pid, metaKey: 'subtitle', metaValue: q.subtitle });
      if (q.excerpt) metaInsertValues.push({ postId: pid, metaKey: 'excerpt', metaValue: q.excerpt });
      if (q.coverImage) metaInsertValues.push({ postId: pid, metaKey: 'coverImage', metaValue: q.coverImage });
      if (q.category) metaInsertValues.push({ postId: pid, metaKey: 'category', metaValue: q.category });
      metaInsertValues.push({ postId: pid, metaKey: 'contentType', metaValue: 'text' });
    }

    if (countInsertValues.length > 0) {
      await db.insert(postCounts).values(countInsertValues).onConflictDoNothing();
    }
    if (metaInsertValues.length > 0) {
      await db.insert(postMetas).values(metaInsertValues).onConflictDoNothing();
    }
  }

  // 5. Seed realistic user_follows among the 10 contributors (3 to 7 follows each)
  const followPairs: Array<{ followerId: number; followingId: number }> = [];
  for (const followerId of allUserIds) {
    const targetFollowCount = 3 + Math.floor(rng() * 5);
    const chosen = new Set<number>();
    let attempts = 0;
    while (chosen.size < targetFollowCount && attempts < 30) {
      attempts++;
      const target = allUserIds[Math.floor(rng() * allUserIds.length)];
      if (target !== followerId && !chosen.has(target)) {
        chosen.add(target);
        followPairs.push({ followerId, followingId: target });
      }
    }
  }

  let followsCreated = 0;
  if (followPairs.length > 0) {
    const res = await db
      .insert(userFollows)
      .values(followPairs)
      .onConflictDoNothing()
      .returning({ id: userFollows.id });
    followsCreated = res.length;
  }

  // 6. Seed realistic random likes, topic-aware comments, reposts, and saves per post
  const likeValues: Array<{ postId: number; userId: number }> = [];
  const commentValues: Array<typeof postComments.$inferInsert> = [];
  const saveValues: Array<{ postId: number; userId: number }> = [];
  const repostValues: Array<{ postId: number; userId: number }> = [];

  for (const p of insertedPosts) {
    const otherUsers = allUserIds.filter((uid) => uid !== p.authorId);

    // Random 3 to 9 likes from other contributors
    const numLikes = 3 + Math.floor(rng() * 7);
    const shuffledForLikes = [...otherUsers].sort(() => rng() - 0.5);
    for (const uid of shuffledForLikes.slice(0, Math.min(numLikes, otherUsers.length))) {
      likeValues.push({ postId: p.id, userId: uid });
    }

    // Topic-matched comments (1 to 3 per post, ~85% of posts)
    const commentMeta = sampleCommentsBySlug.get(p.slug);
    if (commentMeta && commentMeta.snippets.length > 0 && rng() < 0.9) {
      const shuffledCommenters = [...otherUsers].sort(() => rng() - 0.5);
      const countForPost = Math.min(
        commentMeta.snippets.length,
        1 + Math.floor(rng() * commentMeta.snippets.length)
      );
      for (let c = 0; c < countForPost; c++) {
        const commenterId = shuffledCommenters[c % shuffledCommenters.length];
        commentValues.push({
          postId: p.id,
          authorId: commenterId,
          body: commentMeta.snippets[c],
        });
      }
    }

    // Random 1 to 3 bookmarks
    if (rng() < 0.75) {
      const numSaves = 1 + Math.floor(rng() * 3);
      const shuffledForSaves = [...otherUsers].sort(() => rng() - 0.5);
      for (const uid of shuffledForSaves.slice(0, numSaves)) {
        saveValues.push({ postId: p.id, userId: uid });
      }
    }

    // Random 1 to 3 reposts (~60% of posts) from other contributors
    if (rng() < 0.6) {
      const numReposts = 1 + Math.floor(rng() * 3);
      const shuffledForReposts = [...otherUsers].sort(() => rng() - 0.5);
      for (const uid of shuffledForReposts.slice(0, numReposts)) {
        repostValues.push({ postId: p.id, userId: uid });
      }
    }
  }

  let likesCreated = 0;
  if (likeValues.length > 0) {
    const res = await db
      .insert(postLikes)
      .values(likeValues)
      .onConflictDoNothing()
      .returning({ id: postLikes.id });
    likesCreated = res.length;
  }

  let commentsCreated = 0;
  if (commentValues.length > 0) {
    const res = await db
      .insert(postComments)
      .values(commentValues)
      .returning({ id: postComments.id });
    commentsCreated = res.length;
  }

  if (saveValues.length > 0) {
    await db.insert(savedPosts).values(saveValues).onConflictDoNothing();
  }

  if (repostValues.length > 0) {
    await db.insert(postReposts).values(repostValues).onConflictDoNothing();
  }

  // Sync accurate likesCount, commentsCount & repostsCount into post_counts
  if (insertedPosts.length > 0) {
    await db.execute(sql`
      INSERT INTO post_counts (post_id, views_count, likes_count, comments_count, reposts_count, updated_at)
      SELECT
        p.id,
        COALESCE(pc.views_count, 50),
        COALESCE((SELECT COUNT(*)::int FROM post_likes l WHERE l.post_id = p.id), 0),
        COALESCE((SELECT COUNT(*)::int FROM post_comments c WHERE c.post_id = p.id), 0),
        COALESCE((SELECT COUNT(*)::int FROM post_reposts r WHERE r.post_id = p.id), 0),
        NOW()
      FROM posts p
      LEFT JOIN post_counts pc ON pc.post_id = p.id
      WHERE p.id IN (${sql.join(
        insertedPosts.map((p) => sql`${p.id}`),
        sql`, `
      )})
      ON CONFLICT (post_id) DO UPDATE
        SET likes_count = EXCLUDED.likes_count,
            comments_count = EXCLUDED.comments_count,
            reposts_count = EXCLUDED.reposts_count,
            updated_at = NOW();
    `);
  }

  // Seed daily_post_stats across recent 7 days for analytics
  const today = new Date();
  const statValues: Array<typeof dailyPostStats.$inferInsert> = [];
  for (const p of insertedPosts) {
    for (let d = 0; d < 7; d++) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - d);
      const dateKey = dt.toISOString().slice(0, 10);
      statValues.push({
        postId: p.id,
        dateKey,
        views: 15 + Math.floor(rng() * 75),
        likes: Math.floor(rng() * 3),
        comments: d % 3 === 0 ? 1 : 0,
      });
    }
  }
  for (let i = 0; i < statValues.length; i += 100) {
    await db
      .insert(dailyPostStats)
      .values(statValues.slice(i, i + 100))
      .onConflictDoNothing();
  }

  invalidatePublicPostCaches();

  return {
    removedDemoUsers: deletedDemoUsers.length,
    usersCreated: insertedUsers.length,
    postsCreated: insertedPosts.length,
    followsCreated,
    likesCreated,
    commentsCreated,
  };
}

// Keep legacy symbol name exported cleanly if referenced
export const seedFiftyDemoAuthors = resetDemoAndSeedCuratedAuthors;

export async function getCuratedSeedCount(): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(users)
    .where(
      inArray(
        users.email,
        CURATED_CONTRIBUTORS.map((c) => c.email.toLowerCase())
      )
    );
  return Number(total ?? 0);
}
