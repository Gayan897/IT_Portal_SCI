import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import * as admin from 'firebase-admin';
import * as argon2 from 'argon2';
import { Pool } from 'pg';

// 1. Try loading from all possible locations
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });

async function runSeed() {
  console.log('--- Initializing ITSM Enterprise Seed Script ---');

  let serviceAccount: any = null;
  const candidatePaths = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(process.cwd(), 'serviceAccountKey.json'),
    path.resolve(process.cwd(), 'backend/serviceAccountKey.json'),
    path.resolve(__dirname, '../serviceAccountKey.json'),
  ].filter(Boolean) as string[];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        serviceAccount = JSON.parse(fs.readFileSync(p, 'utf8'));
        console.log(`[Config Check] Found serviceAccountKey.json at: ${p}`);
        break;
      } catch {}
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount?.project_id;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || serviceAccount?.client_email;
  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY || serviceAccount?.private_key;
  const privateKey = rawPrivateKey?.replace(/\\n/g, '\n');

  console.log(`[Config Check] Project ID: "${projectId || 'NOT_FOUND'}"`);
  console.log(`[Config Check] Client Email: "${clientEmail || 'NOT_FOUND'}"`);
  console.log(`[Config Check] Private Key Present: ${Boolean(privateKey)}`);

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      `Missing Firebase credentials! (Project ID: ${projectId}, Email: ${clientEmail}, Key: ${Boolean(privateKey)}).\n` +
      `Please ensure either:\n` +
      `  1) backend/.env contains FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY, or\n` +
      `  2) You save your Firebase Service Account JSON file as "backend/serviceAccountKey.json".`
    );
  }

  if (!admin.apps.length) {
    console.log(`Connecting to Firebase project "${projectId}" using Service Account...`);
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
  }

  const db = admin.firestore();
  db.settings({ ignoreUndefinedProperties: true });

  // Optional PostgreSQL mirror: seed writes go to both Firestore and PostgreSQL
  // when PostgreSQL connection settings are present, so the seed works whether
  // STORAGE_BACKEND is firebase or postgres.
  let pgPool: Pool | null = null;
  const pgConnectionString =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRESQL_URL;
  const pgHost = process.env.PGHOST || process.env.POSTGRES_HOST;
  if (pgConnectionString || pgHost) {
    const useSsl =
      ['1', 'true', 'require'].includes(
        String(process.env.DATABASE_SSL || process.env.PGSSL || '').toLowerCase(),
      ) ||
      /sslmode=(require|verify-ca|verify-full)/i.test(pgConnectionString || '');
    pgPool = new Pool({
      connectionString: pgConnectionString || undefined,
      host: pgConnectionString ? undefined : pgHost || 'localhost',
      port: pgConnectionString
        ? undefined
        : parseInt(process.env.PGPORT || process.env.POSTGRES_PORT || '5432', 10),
      user: pgConnectionString
        ? undefined
        : process.env.PGUSER || process.env.POSTGRES_USER || 'postgres',
      password: pgConnectionString
        ? undefined
        : process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD || '',
      database: pgConnectionString
        ? undefined
        : process.env.PGDATABASE || process.env.POSTGRES_DB || 'sci_itsm',
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS pg_documents (
        collection text NOT NULL,
        id text NOT NULL,
        data jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (collection, id)
      )
    `);
    console.log('[Config Check] PostgreSQL seed mirror enabled');
  }

  const seedSet = async (collection: string, id: string, data: any) => {
    await db.collection(collection).doc(id).set(data);
    if (pgPool) {
      await pgPool.query(
        `INSERT INTO pg_documents (collection, id, data, updated_at)
         VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (collection, id)
         DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [collection, id, JSON.stringify(data)],
      );
    }
  };

  const passwordHash = await argon2.hash('Admin@123', {
    type: argon2.argon2id,
  });

  // IT Manager fixed password
  const itManagerPasswordHash = await argon2.hash('Admin@#$543', {
    type: argon2.argon2id,
  });

  const now = new Date().toISOString();

  console.log('1. Seeding Departments...');
  const departments = [
    { id: 'dept-eng', name: 'Software Engineering', description: 'Core product and infrastructure engineering' },
    { id: 'dept-fin', name: 'Finance & Accounting', description: 'Financial planning, payroll, and auditing' },
    { id: 'dept-hr', name: 'Human Resources', description: 'Talent acquisition, employee relations' },
    { id: 'dept-mkt', name: 'Marketing & Sales', description: 'Brand, demand generation, enterprise sales' },
    { id: 'dept-ops', name: 'Cloud Operations & IT', description: 'Enterprise infrastructure, support, IT ops' },
  ];

  for (const d of departments) {
    await seedSet('departments', d.id, { ...d, isActive: true, createdAt: now, updatedAt: now });
  }

  console.log('2. Seeding Static System Administrator, IT Manager & Sample HOD...');
  const users = [
    {
      id: 'usr-admin',
      email: 'int.it@steradiancapital.com',
      firstName: 'IT',
      lastName: 'Admin',
      displayName: 'Steradian IT Admin',
      role: 'SYSTEM_ADMIN',
      departmentId: 'dept-ops',
    },
    {
      id: 'usr-it-manager',
      email: 'hw@steradiancapital.com',
      firstName: 'Hariharan',
      lastName: 'Wijayasekaran',
      displayName: 'Hariharan Wijayasekaran (IT Manager)',
      role: 'IT_MANAGER',
      company: 'SCI',
      departmentName: 'IT',
      departmentId: 'dept-ops',
    },
    {
      id: 'usr-hod-finance',
      email: 'hod.finance@steradiancapital.com',
      firstName: 'Sarah',
      lastName: 'Jenkins',
      displayName: 'Sarah Jenkins (HOD Finance)',
      role: 'HOD',
      company: 'SCI',
      departmentName: 'Finance',
      departmentId: 'dept-fin',
    },
  ];

  for (const u of users) {
    // IT Manager gets its own fixed password hash
    const hash = u.role === 'IT_MANAGER' ? itManagerPasswordHash : passwordHash;
    await seedSet('users', u.id, {
      ...u,
      passwordHash: hash,
      isActive: true,
      failedLoginAttempts: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  console.log('3. Seeding Categories...');
  const categories = [
    {
      id: 'cat-hw',
      name: 'Hardware & Devices',
      subcategories: ['Laptop', 'Desktop', 'Monitor', 'Docking Station', 'Peripheral'],
    },
    {
      id: 'cat-sw',
      name: 'Software & Applications',
      subcategories: ['OS Issue', 'IDE License', 'Email / Calendar', 'SaaS Access', 'Bug Report'],
    },
    {
      id: 'cat-net',
      name: 'Network & Connectivity',
      subcategories: ['Wi-Fi / LAN', 'Corporate VPN', 'Firewall / Security', 'DNS / Domain'],
    },
    {
      id: 'cat-access',
      name: 'Access & Identity',
      subcategories: ['Password Reset', 'SSO / MFA Token', 'Permission Request', 'Role Upgrade'],
    },
    {
      id: 'cat-cloud',
      name: 'Cloud & Infrastructure',
      subcategories: ['Kubernetes Cluster', 'AWS / GCP Account', 'Database / Redis', 'CI/CD Pipeline'],
    },
  ];

  for (const c of categories) {
    await seedSet('categories', c.id, { ...c, createdAt: now, updatedAt: now });
  }

  console.log('4. Seeding SLA Policies...');
  const slaPolicies = [
    {
      id: 'sla-p1-critical',
      name: 'P1 - Critical Business Outage (24/7)',
      priority: 'P1',
      firstResponseMinutes: 15,
      resolutionMinutes: 120, // 2h
      businessHoursOnly: false,
      escalateAtPercentage: 75,
    },
    {
      id: 'sla-p2-high',
      name: 'P2 - High Priority Impairment',
      priority: 'P2',
      firstResponseMinutes: 60,
      resolutionMinutes: 240, // 4h
      businessHoursOnly: true,
      escalateAtPercentage: 80,
    },
    {
      id: 'sla-p3-medium',
      name: 'P3 - Normal Support Ticket',
      priority: 'P3',
      firstResponseMinutes: 120,
      resolutionMinutes: 480, // 8h
      businessHoursOnly: true,
      escalateAtPercentage: 85,
    },
    {
      id: 'sla-p4-low',
      name: 'P4 - Low Priority Inquiry',
      priority: 'P4',
      firstResponseMinutes: 240,
      resolutionMinutes: 1440, // 24h
      businessHoursOnly: true,
      escalateAtPercentage: 90,
    },
  ];

  for (const s of slaPolicies) {
    await seedSet('sla_policies', s.id, { ...s, createdAt: now, updatedAt: now });
  }

  console.log('5. Seeding Service Catalog...');
  const catalog = [
    {
      id: 'sc-macbook-m3',
      name: 'Apple MacBook Pro 16" (M3 Max / 64GB RAM)',
      description: 'Standard workstation for Software Engineering and Cloud Operations',
      category: 'Hardware',
      estimatedDays: 3,
      approvalRequired: true,
    },
    {
      id: 'sc-dell-ultrasharp',
      name: 'Dell UltraSharp 27" 4K Monitor',
      description: 'Secondary display for desk configuration',
      category: 'Hardware',
      estimatedDays: 2,
      approvalRequired: false,
    },
    {
      id: 'sc-jetbrains-license',
      name: 'JetBrains All Products Pack Enterprise License',
      description: 'Annual license including IntelliJ IDEA, WebStorm, PyCharm, and GoLand',
      category: 'Software Licenses',
      estimatedDays: 1,
      approvalRequired: true,
    },
    {
      id: 'sc-aws-sandbox',
      name: 'AWS Isolated Sandbox Cloud Environment',
      description: 'Temporary dev sandbox with $500 monthly spend limit and auto-teardown',
      category: 'Cloud Infrastructure',
      estimatedDays: 1,
      approvalRequired: true,
    },
  ];

  for (const item of catalog) {
    await seedSet('service_catalog', item.id, { ...item, createdAt: now, updatedAt: now });
  }

  console.log('6. Initializing Ticket Counter...');
  await seedSet('counters', 'tickets', {
    current: 0,
    lastUpdated: now,
  });

  if (pgPool) {
    await pgPool.end().catch(() => {});
  }

  console.log('--- ENTERPRISE SEED COMPLETED SUCCESSFULLY! ---');
  console.log('System is configured with clean enterprise schemas and baseline catalogs.');
  console.log('Root Administrator: admin@itsm.local / Admin@123');
  console.log('Company IT Manager slot: 0/1 (Open for registration)');
  console.log('Employee registrations: Open for staff registration');
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
