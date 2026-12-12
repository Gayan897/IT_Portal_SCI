import * as fs from 'fs';
import * as path from 'path';

export default () => {
  let serviceAccount: any = null;
  const candidatePaths = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(process.cwd(), 'serviceAccountKey.json'),
    path.resolve(process.cwd(), 'backend/serviceAccountKey.json'),
    path.resolve(__dirname, '../../../serviceAccountKey.json'),
    path.resolve(__dirname, '../../serviceAccountKey.json'),
  ].filter(Boolean) as string[];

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

  const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount?.project_id;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || serviceAccount?.client_email;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY || serviceAccount?.private_key;
  const privateKey = rawKey?.replace(/\\n/g, '\n');
  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET ||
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

