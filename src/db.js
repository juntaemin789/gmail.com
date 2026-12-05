'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    -- 광고주 계정
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      pw_hash TEXT NOT NULL,
      pw_salt TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    -- 광고. 게재 중 = status 'approved' 이고 ends_at 이 지나지 않음
    CREATE TABLE IF NOT EXISTS ads (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      link_url TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      image BLOB,
      image_type TEXT,
      tier TEXT NOT NULL DEFAULT 'basic' CHECK (tier IN ('basic','premium','banner')),
      status TEXT NOT NULL DEFAULT 'review'
        CHECK (status IN ('review','approved','rejected','removed','deleted')),
      reason TEXT NOT NULL DEFAULT '',
      starts_at INTEGER,
      ends_at INTEGER NOT NULL DEFAULT 0,
      impressions INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ads_live ON ads (status, ends_at);

    -- 결제(주문). 무통장입금 확인 후 관리자가 승인하면 광고가 게재·연장됩니다.
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      ad_id INTEGER NOT NULL REFERENCES ads(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      plan TEXT NOT NULL,
      tier TEXT NOT NULL,
      days INTEGER NOT NULL,
      price INTEGER NOT NULL,
      depositor TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','canceled','rejected')),
      reason TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      paid_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS orders_status ON orders (status);

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY,
      ad_id INTEGER NOT NULL REFERENCES ads(id),
      reporter TEXT NOT NULL,
      reason TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE (ad_id, reporter)
    );
  `);
  return db;
}

module.exports = { openDb };
