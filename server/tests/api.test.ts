import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import { env } from '../src/config/env.js';
import { getDb } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';
import { createApp } from '../src/index.js';

let server: http.Server;
let baseUrl: string;
let sessionCookie = '';

async function api(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (sessionCookie) {
    headers.Cookie = sessionCookie;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    sessionCookie = setCookie.split(';')[0];
  }

  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

before(async () => {
  env.adminUsername = env.adminUsername || 'admin';
  env.adminPassword = env.adminPassword || 'admin@123';

  const db = getDb(':memory:');
  seedDatabase(db);
  const app = createApp(db);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('R/ornate API', () => {
  it('blocks unauthenticated access to forum endpoints', async () => {
    const res = await api('/api/posts');
    assert.equal(res.status, 401);
  });

  it('rejects invalid credentials and accepts seeded admin credentials', async () => {
    const bad = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: env.adminUsername, password: 'wrong-password' }),
    });
    assert.equal(bad.status, 401);

    const good = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: env.adminUsername, password: env.adminPassword }),
    });
    assert.equal(good.status, 200);
    assert.equal(good.body.user.username, env.adminUsername);
    assert.equal(good.body.user.role, 'admin');
    assert.equal(good.body.user.password_hash, undefined);
  });

  it('returns seeded categories with no demo posts or demo members by default', async () => {
    const meta = await api('/api/forum/meta');
    assert.equal(meta.status, 200);
    assert.ok(meta.body.categories.length >= 9);
    assert.equal(meta.body.stats.totalMembers, 1);

    const posts = await api('/api/posts');
    assert.equal(posts.status, 200);
    assert.equal(posts.body.posts.length, 0);
  });

  it('creates, edits, votes, bookmarks, and deletes a post cleanly', async () => {
    const created = await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Rooftop herb garden watering schedule',
        content: 'Sharing the weekly watering rotation for the shared basil and mint planters.',
        categoryId: 'cat-general',
        tags: ['garden', 'rooftop'],
        imageUrl: null,
        isDraft: false,
      }),
    });
    assert.equal(created.status, 201);
    const postId = created.body.post.id;
    assert.equal(created.body.post.isDemo, false);

    // Upvote, switch to downvote, remove vote
    const up = await api(`/api/posts/${postId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ voteType: 1 }),
    });
    assert.equal(up.status, 200);
    assert.equal(up.body.score, 1);
    assert.equal(up.body.userVote, 1);

    const down = await api(`/api/posts/${postId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ voteType: -1 }),
    });
    assert.equal(down.body.score, -1);
    assert.equal(down.body.userVote, -1);

    const clear = await api(`/api/posts/${postId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ voteType: 0 }),
    });
    assert.equal(clear.body.score, 0);
    assert.equal(clear.body.userVote, 0);

    // Bookmark toggle
    const bmOn = await api(`/api/posts/${postId}/bookmark`, { method: 'POST' });
    assert.equal(bmOn.body.isBookmarked, true);

    const savedList = await api('/api/posts?filter=saved');
    assert.ok(savedList.body.posts.some((p: { id: string }) => p.id === postId));

    const bmOff = await api(`/api/posts/${postId}/bookmark`, { method: 'POST' });
    assert.equal(bmOff.body.isBookmarked, false);

    // Enforces 3-level threaded comment limit
    const c1 = await api(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Level 1 comment' }),
    });
    assert.equal(c1.status, 201);

    const c2 = await api(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Level 2 reply', parentCommentId: c1.body.comment.id }),
    });
    assert.equal(c2.status, 201);

    const c3 = await api(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Level 3 reply', parentCommentId: c2.body.comment.id }),
    });
    assert.equal(c3.status, 201);

    const c4 = await api(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Level 4 too deep', parentCommentId: c3.body.comment.id }),
    });
    assert.equal(c4.status, 400);

    // Delete created post
    const del = await api(`/api/posts/${postId}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
  });

  it('allows creating a post with optional empty body and attached linkUrl', async () => {
    const res = await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Neighborhood recycling schedule link',
        content: '',
        categoryId: 'cat-general',
        tags: ['recycling'],
        imageUrl: null,
        linkUrl: 'https://example.com/recycling-guide',
        isDraft: false,
      }),
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.post.content, '');
    assert.equal(res.body.post.linkUrl, 'https://example.com/recycling-guide');

    const del = await api(`/api/posts/${res.body.post.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
  });

  it('logs out cleanly', async () => {
    const out = await api('/api/auth/logout', { method: 'POST' });
    assert.equal(out.status, 200);
    sessionCookie = '';

    const me = await api('/api/auth/me');
    assert.equal(me.status, 401);
  });
});
