import * as fs from 'fs';
import * as path from 'path';

function stripOuterQuotes(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseServiceAccountJson(raw?: string): any | null {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned || !cleaned.startsWith('{')) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

export default () => {
  let serviceAccount: any =
    parseServiceAccountJson(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    parseServiceAccountJson(process.env.FIREBASE_CREDENTIALS_JSON) ||
    parseServiceAccountJson(process.env.GOOGLE_APPLICATION_CREDENTIALS);

  if (!serviceAccount) {
    const candidatePaths = [
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
      path.resolve(process.cwd(), 'serviceAccountKey.json'),
      path.resolve(process.cwd(), 'backend/serviceAccountKey.json'),
      path.resolve(__dirname, '../../../serviceAccountKey.json'),
      path.resolve(__dirname, '../../serviceAccountKey.json'),
    ].filter((p): p is string => Boolean(p && !p.trim().startsWith('{')));

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        try {
          serviceAccount = JSON.parse(fs.readFileSync(p, 'utf8'));
          break;
        } catch {
          // ignore invalid json
        }
      }
    }
  }

  const projectId =
    stripOuterQuotes(process.env.FIREBASE_PROJECT_ID) || serviceAccount?.project_id;
  const clientEmail =
    stripOuterQuotes(process.env.FIREBASE_CLIENT_EMAIL) || serviceAccount?.client_email;
  const rawKey =
    stripOuterQuotes(process.env.FIREBASE_PRIVATE_KEY) || serviceAccount?.private_key;
  const privateKey = rawKey?.replace(/\\n/g, '\n');
  const storageBucket =
    stripOuterQuotes(process.env.FIREBASE_STORAGE_BUCKET) ||
    (projectId ? `${projectId}.appspot.com` : undefined);

  return {
    port: parseInt(process.env.PORT || '3000', 10),
    jwt: {
      secret: process.env.JWT_SECRET || 'dev-secret',
      refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret',
      expiration: process.env.JWT_EXPIRATION || '15m',
      refreshExpiration: process.env.JWT_REFRESH_EXPIRATION || '7d',
    },
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    firebase: {
      projectId,
      clientEmail,
      privateKey,
      storageBucket,
    },
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    },
    ai: {
      apiKey: process.env.AI_API_KEY,
      apiUrl: process.env.AI_API_URL,
    },
  };
};

