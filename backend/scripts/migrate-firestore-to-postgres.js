#!/usr/bin/env node
/**
 * One-time (and repeatable) copy of Firestore collections into PostgreSQL.
 *
 * Usage:
 *   cd backend
 *   npm run db:migrate-firebase
 *
 * Requires the same Firebase credentials used by the backend plus PostgreSQL
 * connection settings (DATABASE_URL or PGHOST/PGUSER/PGPASSWORD/PGDATABASE).
 *
 * Optional:
 *   node scripts/migrate-firestore-to-postgres.js --collections=users,tickets
 */
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const { Pool } = require('pg');

try {
  const dotenv = require('dotenv');
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });
} catch {
  // dotenv is optional
}

const TABLE = 'pg_documents';

function stripOuterQuotes(value) {
  if (!value) return undefined;
  const trimmed = String(value).trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseServiceAccountJson(raw) {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned || !cleaned.startsWith('{')) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function resolveServiceAccount() {
  let account =
    parseServiceAccountJson(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    parseServiceAccountJson(process.env.FIREBASE_CREDENTIALS_JSON) ||
    parseServiceAccountJson(process.env.GOOGLE_APPLICATION_CREDENTIALS);

  if (!account) {
    const candidates = [
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
      path.resolve(process.cwd(), 'serviceAccountKey.json'),
      path.resolve(process.cwd(), 'backend/serviceAccountKey.json'),
      path.resolve(__dirname, '../serviceAccountKey.json'),
    ].filter((p) => p && !String(p).trim().startsWith('{'));

    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        try {
          account = JSON.parse(fs.readFileSync(candidate, 'utf8'));
          break;
        } catch {
          // ignore invalid file
        }
      }
    }
  }
  return account;
}

function initFirebase() {
  if (admin.apps.length) return admin.firestore();
  const account = resolveServiceAccount();
  const projectId =
    stripOuterQuotes(process.env.FIREBASE_PROJECT_ID) || account?.project_id;
  const clientEmail =
    stripOuterQuotes(process.env.FIREBASE_CLIENT_EMAIL) || account?.client_email;
  const privateKey = (
    stripOuterQuotes(process.env.FIREBASE_PRIVATE_KEY) || account?.private_key
  )?.replace(/\\n/g, '\n');
  const storageBucket =
    stripOuterQuotes(process.env.FIREBASE_STORAGE_BUCKET) ||
    (projectId ? `${projectId}.appspot.com` : undefined);

  if (projectId && clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
      storageBucket,
    });
  } else if (
    process.env.GOOGLE_APPLICATION_CREDENTIALS &&
    !String(process.env.GOOGLE_APPLICATION_CREDENTIALS).trim().startsWith('{')
  ) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId,
      storageBucket,
    });
  } else {
    throw new Error(
      'Firebase credentials not found. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON / serviceAccountKey.json).',
    );
  }
  const db = admin.firestore();
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}

function createPool() {
  const connectionString =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRESQL_URL;
  const host = process.env.PGHOST || process.env.POSTGRES_HOST;
  if (!connectionString && !host) {
    throw new Error(
      'PostgreSQL not configured. Set DATABASE_URL or PGHOST/PGUSER/PGPASSWORD/PGDATABASE.',
    );
  }
  const useSsl =
    ['1', 'true', 'require'].includes(
      String(process.env.DATABASE_SSL || process.env.PGSSL || '').toLowerCase(),
    ) ||
    /sslmode=(require|verify-ca|verify-full)/i.test(connectionString || '');

  return new Pool({
    connectionString: connectionString || undefined,
    host: connectionString ? undefined : host || 'localhost',
    port: connectionString
      ? undefined
      : parseInt(process.env.PGPORT || process.env.POSTGRES_PORT || '5432', 10),
    user: connectionString
      ? undefined
      : process.env.PGUSER || process.env.POSTGRES_USER || 'postgres',
    password: connectionString
      ? undefined
      : process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD || '',
    database: connectionString
      ? undefined
      : process.env.PGDATABASE || process.env.POSTGRES_DB || 'sci_itsm',
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: 5,
    connectionTimeoutMillis: 15_000,
  });
}

async function ensureSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLE} (
      collection text NOT NULL,
      id text NOT NULL,
      data jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (collection, id)
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_${TABLE}_collection ON ${TABLE} (collection)`,
  );
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_${TABLE}_updated_at ON ${TABLE} (updated_at)`,
  );
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_${TABLE}_data_gin ON ${TABLE} USING gin (data jsonb_path_ops)`,
  );
}

function convertValue(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => {
      const converted = convertValue(item);
      return converted === undefined ? null : converted;
    });
  }
  if (Buffer.isBuffer(value)) {
    return { __type: 'Buffer', base64: value.toString('base64') };
  }
  if (typeof value === 'object') {
    // Firestore Timestamp
    if (
      typeof value.toDate === 'function' &&
      (typeof value.seconds === 'number' || typeof value._seconds === 'number')
    ) {
      return value.toDate().toISOString();
    }
    // Firestore GeoPoint
    if (
      typeof value.latitude === 'number' &&
      typeof value.longitude === 'number' &&
      typeof value.toJSON === 'function' &&
      Object.keys(value).length <= 2
    ) {
      return { latitude: value.latitude, longitude: value.longitude };
    }
    // Firestore DocumentReference
    if (typeof value.path === 'string' && value.firestore) {
      return value.path;
    }
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      const converted = convertValue(item);
      if (converted !== undefined) result[key] = converted;
    }
    return result;
  }
  return value;
}

async function upsertDocs(pool, collection, docs) {
  if (docs.length === 0) return;
  const chunkSize = 100;
  for (let i = 0; i < docs.length; i += chunkSize) {
    const chunk = docs.slice(i, i + chunkSize);
    const params = [];
    const values = [];
    chunk.forEach((doc, idx) => {
      const base = idx * 3;
      values.push(
        `($${base + 1}, $${base + 2}, $${base + 3}::jsonb, now(), now())`,
      );
      params.push(collection, doc.id, JSON.stringify(doc.data));
    });
    await pool.query(
      `INSERT INTO ${TABLE} (collection, id, data, created_at, updated_at)
       VALUES ${values.join(', ')}
       ON CONFLICT (collection, id)
       DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      params,
    );
  }
}

async function migrateCollection(db, pool, collectionRef, collectionPath, stats, pageSize = 300) {
  let lastId = null;
  let copied = 0;
  for (;;) {
    let query = collectionRef.orderBy(admin.firestore.FieldPath.documentId());
    if (lastId) query = query.startAfter(lastId);
    const snap = await query.limit(pageSize).get();
    if (snap.empty) break;
    const docs = snap.docs.map((doc) => ({
      id: doc.id,
      data: convertValue(doc.data()) || {},
    }));
    await upsertDocs(pool, collectionPath, docs);
    copied += docs.length;
    stats.set(collectionPath, (stats.get(collectionPath) || 0) + docs.length);

    // Firestore subcollections (for example tickets/{id}/comments) are stored
    // under their full collection path in PostgreSQL.
    for (const doc of snap.docs) {
      let subCollections = [];
      try {
        subCollections = await doc.ref.listCollections();
      } catch (err) {
        console.warn(
          `  Could not list subcollections of ${collectionPath}/${doc.id}: ${err?.message || err}`,
        );
      }
      for (const sub of subCollections) {
        const subPath = `${collectionPath}/${doc.id}/${sub.id}`;
        copied += await migrateCollection(
          db,
          pool,
          sub,
          subPath,
          stats,
          pageSize,
        );
      }
    }

    lastId = snap.docs[snap.docs.length - 1].id;
    if (snap.docs.length < pageSize) break;
  }
  return copied;
}

async function main() {
  const collectionsArg = process.argv
    .find((arg) => arg.startsWith('--collections='))
    ?.split('=')[1];
  const only = collectionsArg
    ? new Set(collectionsArg.split(',').map((item) => item.trim()).filter(Boolean))
    : null;

  const firestore = initFirebase();
  const pool = createPool();
  await ensureSchema(pool);

  const collectionRefs = await firestore.listCollections();
  const targets = collectionRefs.filter(
    (ref) => !only || only.has(ref.id),
  );

  if (targets.length === 0) {
    console.log('No Firestore collections found to migrate.');
  }

  let total = 0;
  const stats = new Map();
  for (const collectionRef of targets) {
    const before = total;
    total += await migrateCollection(
      firestore,
      pool,
      collectionRef,
      collectionRef.id,
      stats,
    );
    console.log(
      `  ${collectionRef.id}: ${total - before} document(s) copied (including subcollections)`,
    );
  }
  if (stats.size > 0) {
    console.log('\nPer collection path:');
    for (const [path, count] of Array.from(stats.entries()).sort()) {
      console.log(`  ${path}: ${count}`);
    }
  }

  const dbCounts = await pool.query(
    `SELECT collection, COUNT(*)::int AS count FROM ${TABLE} GROUP BY collection ORDER BY collection`,
  );
  console.log(`\nMigration finished: ${total} Firestore document(s) processed.`);
  console.log('PostgreSQL pg_documents totals:');
  for (const row of dbCounts.rows) {
    console.log(`  ${row.collection}: ${row.count}`);
  }

  await pool.end();
}

main().catch((err) => {
  console.error('Migration failed:', err?.message || err);
  process.exitCode = 1;
});
