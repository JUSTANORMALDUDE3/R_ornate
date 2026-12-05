import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { hashPassword } from '../auth/password.js';
import { env } from '../config/env.js';
import { getDb } from './database.js';

interface SeedCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

const DEFAULT_CATEGORIES: SeedCategory[] = [
  {
    id: 'cat-general',
    slug: 'general',
    name: 'General',
    description: 'Everyday neighborhood chat, updates, and casual conversations.',
    sortOrder: 1,
  },
  {
    id: 'cat-announcements',
    slug: 'announcements',
    name: 'Announcements',
    description: 'Official community updates, maintenance alerts, and shared notices.',
    sortOrder: 2,
  },
  {
    id: 'cat-questions',
    slug: 'questions',
    name: 'Questions',
    description: 'Ask neighbors about building facilities, local services, or anything else.',
    sortOrder: 3,
  },
  {
    id: 'cat-recommendations',
    slug: 'recommendations',
    name: 'Recommendations',
    description: 'Trusted restaurants, repair specialists, movies, books, and local spots.',
    sortOrder: 4,
  },
  {
    id: 'cat-events',
    slug: 'events',
    name: 'Events',
    description: 'Weekend gatherings, game nights, rooftop meetups, and community plans.',
    sortOrder: 5,
  },
  {
    id: 'cat-marketplace',
    slug: 'marketplace',
    name: 'Marketplace',
    description: 'Buy, sell, swap, or give away items with neighbors you know.',
    sortOrder: 6,
  },
  {
    id: 'cat-lost-found',
    slug: 'lost-and-found',
    name: 'Lost & Found',
    description: 'Report misplaced keys, packages, pets, or items found around the building.',
    sortOrder: 7,
  },
  {
    id: 'cat-discussions',
    slug: 'discussions',
    name: 'Discussions',
    description: 'Open threads for sharing ideas to make our community even better.',
    sortOrder: 8,
  },
  {
    id: 'cat-help-support',
    slug: 'help-and-support',
    name: 'Help & Support',
    description: 'Lend a hand, borrow a tool, or request quick neighborly assistance.',
    sortOrder: 9,
  },
];

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export function seedDatabase(
  db: DatabaseSync,
  options: { resetAdmin?: boolean; includeDemo?: boolean } = {}
): void {
  const adminCountRow = db
    .prepare("SELECT COUNT(*) as count FROM profiles WHERE role = 'admin'")
    .get() as { count: number };

  const adminId = 'user-admin';
  const now = new Date().toISOString();

  if (adminCountRow.count === 0 || options.resetAdmin) {
    if (!env.adminUsername || !env.adminPassword) {
      throw new Error(
        'ADMIN_USERNAME and ADMIN_PASSWORD must be set in .env before seeding the initial administrator account.'
      );
    }

    const existingAdmin = db
      .prepare('SELECT id FROM profiles WHERE id = ? OR username = ?')
      .get(adminId, env.adminUsername) as { id: string } | undefined;

    const passwordHash = hashPassword(env.adminPassword);

    if (!existingAdmin) {
      db.prepare(
        `INSERT INTO profiles (id, username, display_name, avatar_url, avatar_color, bio, role, status, is_demo, created_at)
         VALUES (?, ?, ?, NULL, '#8E5E53', ?, 'admin', 'active', 0, ?)`
      ).run(
        adminId,
        env.adminUsername,
        env.adminDisplayName || 'Community Admin',
        'Community steward and administrator for R/ornate.',
        hoursAgo(240)
      );

      db.prepare(
        `INSERT INTO auth_credentials (profile_id, password_hash, updated_at)
         VALUES (?, ?, ?)`
      ).run(adminId, passwordHash, now);
    } else if (options.resetAdmin) {
      db.prepare(
        `UPDATE profiles SET username = ?, display_name = ?, role = 'admin', status = 'active' WHERE id = ?`
      ).run(env.adminUsername, env.adminDisplayName || 'Community Admin', existingAdmin.id);

      db.prepare(
        `INSERT INTO auth_credentials (profile_id, password_hash, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(profile_id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`
      ).run(existingAdmin.id, passwordHash, now);
    }
  }

  // Seed forum settings
  const insertSetting = db.prepare(
    `INSERT OR IGNORE INTO forum_settings (key, value) VALUES (?, ?)`
  );
  insertSetting.run('community_created_at', hoursAgo(240));
  insertSetting.run(
    'community_notice',
    options.includeDemo
      ? 'Courtyard lighting maintenance is scheduled for Saturday from 10:00 AM to 12:30 PM. Please use the East Wing stairwell during that window.'
      : ''
  );

  // Seed categories idempotently
  const insertCategory = db.prepare(
    `INSERT OR IGNORE INTO categories (id, slug, name, description, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const cat of DEFAULT_CATEGORIES) {
    insertCategory.run(cat.id, cat.slug, cat.name, cat.description, cat.sortOrder, hoursAgo(240));
  }

  // Only seed demonstration data when explicitly requested (e.g. `npm run seed -- --demo`)
  if (!options.includeDemo) {
    return;
  }

  const postCountRow = db.prepare('SELECT COUNT(*) as count FROM posts').get() as { count: number };
  if (postCountRow.count > 0) {
    return;
  }

  // Fictional demo-only profiles (no rows in auth_credentials -> cannot log in)
  const demoAuthors = [
    {
      id: 'demo-maya',
      username: 'maya_apt4b',
      displayName: 'Maya Lin',
      avatarColor: '#10B981',
      bio: '4th floor resident, weekend baker, and plant swap enthusiast.',
      createdAt: hoursAgo(210),
    },
    {
      id: 'demo-dev',
      username: 'dev_blockb',
      displayName: 'Dev Patel',
      avatarColor: '#3B82F6',
      bio: 'Block B neighbor. Always up for board games, coffee walks, and good food recs.',
      createdAt: hoursAgo(195),
    },
    {
      id: 'demo-elena',
      username: 'elena_3f',
      displayName: 'Elena Vance',
      avatarColor: '#EC4899',
      bio: 'Third floor resident, film buff, and evening runner.',
      createdAt: hoursAgo(180),
    },
    {
      id: 'demo-sam',
      username: 'sam_garden',
      displayName: 'Samira Kapoor',
      avatarColor: '#F59E0B',
      bio: 'Garden wing resident helping coordinate courtyard events.',
      createdAt: hoursAgo(160),
    },
  ];

  const insertDemoProfile = db.prepare(
    `INSERT OR IGNORE INTO profiles (id, username, display_name, avatar_url, avatar_color, bio, role, status, is_demo, created_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'member', 'active', 1, ?)`
  );
  for (const author of demoAuthors) {
    insertDemoProfile.run(
      author.id,
      author.username,
      author.displayName,
      author.avatarColor,
      author.bio,
      author.createdAt
    );
  }

  const demoPosts = [
    {
      id: 'post-welcome',
      authorId: adminId,
      categoryId: 'cat-announcements',
      title: 'Welcome to R/ornate!',
      content: `Hello neighbors and friends,\n\nWelcome to R/ornate — our private, central community forum for apartment residents, nearby friends, and our shared network.\n\nUnlike sprawling social networks, everything here lives in one shared space. Use categories like Questions, Recommendations, Events, Marketplace, or Lost & Found to keep topics easy to browse.\n\nA few quick reminders:\n• Keep conversations respectful and constructive.\n• Avoid sharing sensitive personal details publicly.\n• Use the Help & Support or Questions category anytime you need a hand.\n\nGlad to have you here — feel free to start a thread and say hello!`,
      tags: ['welcome', 'community', 'getting-started'],
      isPinned: 1,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(96),
    },
    {
      id: 'post-announcement-maintenance',
      authorId: adminId,
      categoryId: 'cat-announcements',
      title: 'Important community announcement: Weekend courtyard maintenance & parcel locker update',
      content: `Quick heads-up for everyone in the building:\n\n1. Courtyard pathway lighting will undergo routine maintenance this Saturday between 10:00 AM and 12:30 PM.\n2. The new parcel locker keypad firmware update is complete — if your pickup code doesn't scan immediately, enter the 6-digit code manually.\n3. Please keep bikes and strollers clear of the East Wing fire corridor.\n\nReply below if you spot any issues after Saturday afternoon.`,
      tags: ['maintenance', 'parcel-lockers', 'notice'],
      isPinned: 1,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(14),
    },
    {
      id: 'post-weekend-gathering',
      authorId: 'demo-sam',
      categoryId: 'cat-events',
      title: 'Anyone interested in organizing a weekend gathering?',
      content: `The weather forecast looks great for Sunday evening! Would anyone be up for a casual courtyard potluck or tea-and-snacks meetup around 5:30 PM?\n\nI can bring a folding table, iced lemonade, and some samosas. Nothing formal — just a relaxed hour or two to catch up with neighbors we haven't seen in a while.\n\nComment below if Sunday works or if Saturday afternoon is better for most people.`,
      tags: ['potluck', 'weekend', 'courtyard'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(22),
    },
    {
      id: 'post-food-recs',
      authorId: 'demo-dev',
      categoryId: 'cat-recommendations',
      title: 'Best food recommendations nearby?',
      content: `Just finished unpacking the last of my kitchen boxes and I am officially too tired to cook tonight.\n\nWhat are your go-to spots within a 15-minute walk or quick delivery? Bonus points for great noodles, wood-fired pizza, or solid late-evening takeout that actually travels well.`,
      tags: ['food', 'local-spots', 'takeout'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(30),
    },
    {
      id: 'post-electrician',
      authorId: 'demo-maya',
      categoryId: 'cat-questions',
      title: 'Does anyone know a reliable electrician?',
      content: `One of the dimmer switches in our living room started flickering intermittently, and I'd rather have a licensed electrician inspect it properly than guess.\n\nHas anyone worked with a trustworthy, fairly priced electrician nearby recently? Ideally someone comfortable with older apartment wiring panels.`,
      tags: ['electrician', 'repairs', 'trusted-trades'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(38),
    },
    {
      id: 'post-community-suggestions',
      authorId: 'demo-elena',
      categoryId: 'cat-discussions',
      title: 'Suggestions for improving our apartment community?',
      content: `Now that we have one central place to share ideas, what small improvements would make daily life in our building noticeably better?\n\nA couple of ideas I've been thinking about:\n- A small "take one, leave one" paperback shelf in the lobby\n- Clearly labeled compost/recycling reminder cards near the bin room\n- A shared tool lending list (drills, step ladders, bike pump)\n\nCurious to hear what everyone else thinks would be genuinely useful!`,
      tags: ['ideas', 'shared-tools', 'building'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(48),
    },
    {
      id: 'post-movie-recs',
      authorId: 'demo-elena',
      categoryId: 'cat-general',
      title: 'Looking for recommendations for a good movie.',
      content: `Planning a quiet Friday night in and looking for something engaging — open to smart thrillers, cozy comedies, or underrated sci-fi from the last few years.\n\nWhat did you watch recently that actually stuck with you?`,
      tags: ['movies', 'weekend-watch'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(58),
    },
    {
      id: 'post-gaming-evening',
      authorId: 'demo-dev',
      categoryId: 'cat-events',
      title: 'Anyone interested in a gaming evening?',
      content: `Thinking about hosting a laid-back gaming evening next Friday around 7:30 PM — could be cooperative board games (Codenames, Azul, Ticket to Ride) or casual couch co-op like Mario Kart / Overcooked.\n\nBeginners totally welcome! Drop a reply with what games you enjoy and whether Friday works.`,
      tags: ['board-games', 'co-op', 'friday-night'],
      isPinned: 0,
      isLocked: 0,
      isDemo: 1,
      createdAt: hoursAgo(72),
    },
  ];

  const insertPost = db.prepare(
    `INSERT INTO posts (id, author_id, category_id, title, content, tags, image_url, is_pinned, is_locked, is_draft, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, ?)`
  );

  for (const post of demoPosts) {
    insertPost.run(
      post.id,
      post.authorId,
      post.categoryId,
      post.title,
      post.content,
      JSON.stringify(post.tags),
      post.isPinned,
      post.isLocked,
      post.isDemo,
      post.createdAt,
      post.createdAt
    );
  }

  const demoComments = [
    {
      id: 'cmt-1',
      postId: 'post-welcome',
      authorId: 'demo-maya',
      parentId: null,
      content: 'This layout is super clean and so much easier to follow than cluttered group chats!',
      createdAt: hoursAgo(90),
    },
    {
      id: 'cmt-2',
      postId: 'post-welcome',
      authorId: adminId,
      parentId: 'cmt-1',
      content: 'Thanks Maya! Keeping everything searchable in one forum should save everyone from digging through old chat messages.',
      createdAt: hoursAgo(88),
    },
    {
      id: 'cmt-3',
      postId: 'post-weekend-gathering',
      authorId: 'demo-maya',
      parentId: null,
      content: 'Sunday at 5:30 PM sounds great! I can bake a batch of lemon bars and bring extra napkins.',
      createdAt: hoursAgo(20),
    },
    {
      id: 'cmt-4',
      postId: 'post-weekend-gathering',
      authorId: 'demo-dev',
      parentId: 'cmt-3',
      content: 'Count me in for Sunday too — especially if lemon bars are involved. I will bring sparkling water and chips.',
      createdAt: hoursAgo(18),
    },
    {
      id: 'cmt-5',
      postId: 'post-weekend-gathering',
      authorId: 'demo-sam',
      parentId: 'cmt-4',
      content: 'Awesome, Sunday 5:30 PM it is! I will post a quick reminder on Saturday morning.',
      createdAt: hoursAgo(16),
    },
    {
      id: 'cmt-6',
      postId: 'post-food-recs',
      authorId: 'demo-elena',
      parentId: null,
      content: 'Try Cedar Street Noodle House just two blocks east — their hand-pulled sesame noodles stay hot even on delivery.',
      createdAt: hoursAgo(28),
    },
    {
      id: 'cmt-7',
      postId: 'post-food-recs',
      authorId: 'demo-sam',
      parentId: null,
      content: 'Seconding Cedar Street! Also Cornerstone Bakery does phenomenal sourdough flatbread pizzas until 9:30 PM.',
      createdAt: hoursAgo(25),
    },
    {
      id: 'cmt-8',
      postId: 'post-electrician',
      authorId: 'demo-dev',
      parentId: null,
      content: 'We used Rao & Sons Electrical last month for a breaker issue — punctual, licensed, and explained everything clearly.',
      createdAt: hoursAgo(34),
    },
    {
      id: 'cmt-9',
      postId: 'post-community-suggestions',
      authorId: 'demo-maya',
      parentId: null,
      content: 'Huge +1 to the shared tool lending list! Having a quick thread for borrowing a stud finder or ladder would save everyone money.',
      createdAt: hoursAgo(44),
    },
    {
      id: 'cmt-10',
      postId: 'post-movie-recs',
      authorId: 'demo-sam',
      parentId: null,
      content: 'If you missed "Arrival" or "Knives Out", both are fantastic rewatches. For something newer and funny, "The Holdovers" was wonderful.',
      createdAt: hoursAgo(52),
    },
    {
      id: 'cmt-11',
      postId: 'post-gaming-evening',
      authorId: 'demo-elena',
      parentId: null,
      content: 'I would love to join for Codenames or Azul! Happy to bring Catan as well if we have 4+ players.',
      createdAt: hoursAgo(65),
    },
  ];

  const insertComment = db.prepare(
    `INSERT INTO comments (id, post_id, author_id, parent_comment_id, content, is_deleted, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`
  );
  for (const c of demoComments) {
    insertComment.run(c.id, c.postId, c.authorId, c.parentId, c.content, c.createdAt, c.createdAt);
  }

  // Seed initial demo votes so Popular sorting works meaningfully out of the box
  const demoVotes: Array<[string, 'post' | 'comment', string, 1 | -1]> = [
    ['demo-maya', 'post', 'post-welcome', 1],
    ['demo-dev', 'post', 'post-welcome', 1],
    ['demo-elena', 'post', 'post-welcome', 1],
    ['demo-sam', 'post', 'post-welcome', 1],
    ['demo-maya', 'post', 'post-weekend-gathering', 1],
    ['demo-dev', 'post', 'post-weekend-gathering', 1],
    ['demo-elena', 'post', 'post-weekend-gathering', 1],
    ['demo-elena', 'post', 'post-food-recs', 1],
    ['demo-sam', 'post', 'post-food-recs', 1],
    ['demo-maya', 'post', 'post-community-suggestions', 1],
    ['demo-dev', 'post', 'post-community-suggestions', 1],
    ['demo-sam', 'post', 'post-community-suggestions', 1],
    ['demo-elena', 'post', 'post-gaming-evening', 1],
    ['demo-maya', 'post', 'post-announcement-maintenance', 1],
    ['demo-dev', 'post', 'post-announcement-maintenance', 1],
    ['demo-dev', 'comment', 'cmt-3', 1],
    ['demo-sam', 'comment', 'cmt-3', 1],
    ['demo-maya', 'comment', 'cmt-6', 1],
  ];

  const insertVote = db.prepare(
    `INSERT OR IGNORE INTO votes (id, user_id, target_type, target_id, vote_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const [userId, targetType, targetId, voteType] of demoVotes) {
    insertVote.run(crypto.randomUUID(), userId, targetType, targetId, voteType, hoursAgo(12));
  }

  // Seed one welcome notification for admin
  db.prepare(
    `INSERT INTO notifications (id, recipient_id, actor_id, type, reference_id, message, is_read, created_at)
     VALUES (?, ?, 'demo-maya', 'reply_post', 'post-welcome', ?, 0, ?)`
  ).run(
    'notif-welcome-1',
    adminId,
    'Maya Lin replied to "Welcome to R/ornate!"',
    hoursAgo(10)
  );
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const resetAdmin = process.argv.includes('--reset-admin');
  const includeDemo = process.argv.includes('--demo');
  const db = getDb();
  seedDatabase(db, { resetAdmin, includeDemo });
  console.log('R/ornate database initialized and seeded successfully.');
}
