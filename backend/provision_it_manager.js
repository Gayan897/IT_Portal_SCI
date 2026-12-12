const dotenv = require('dotenv');
const path = require('path');
const admin = require('firebase-admin');
const argon2 = require('argon2');

dotenv.config({ path: path.resolve(__dirname, '.env') });

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;
const privateKey = rawPrivateKey ? rawPrivateKey.replace(/\\n/g, '\n') : undefined;

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
}

const db = admin.firestore();

async function provision() {
  console.log('--- Setting up IT Manager (hw@steradiancapital.com) ---');

  const password = 'Admin@#$543';
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  const now = new Date().toISOString();

  // 1. Remove or deactivate any old duplicate IT Manager if not hw@steradiancapital.com
  const existingManagerSnap = await db
    .collection('users')
    .where('role', '==', 'IT_MANAGER')
    .get();

  for (const doc of existingManagerSnap.docs) {
    const data = doc.data();
    if (data.email !== 'hw@steradiancapital.com') {
      console.log(`Deactivating previous IT Manager: ${data.email} (${doc.id})`);
      await db.collection('users').doc(doc.id).update({
        isActive: false,
        role: 'EMPLOYEE', // Free up IT_MANAGER quota
        updatedAt: now,
      });
    }
  }

  // 2. Check if hw@steradiancapital.com already exists
  const hwSnap = await db
    .collection('users')
    .where('email', '==', 'hw@steradiancapital.com')
    .limit(1)
    .get();

  if (!hwSnap.empty) {
    const docId = hwSnap.docs[0].id;
    console.log(`Updating existing hw@steradiancapital.com user (${docId})...`);
    await db.collection('users').doc(docId).set({
      id: docId,
      email: 'hw@steradiancapital.com',
      firstName: 'Hariharan',
      lastName: 'Wijayasekaran',
      displayName: 'Hariharan Wijayasekaran (IT Manager)',
      role: 'IT_MANAGER',
      company: 'SCI',
      departmentName: 'IT',
      departmentId: 'dept-it',
      passwordHash,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    }, { merge: true });
  } else {
    console.log('Creating new hw@steradiancapital.com IT_MANAGER user...');
    const newDocRef = db.collection('users').doc('usr-it-manager');
    await newDocRef.set({
      id: 'usr-it-manager',
      email: 'hw@steradiancapital.com',
      firstName: 'Hariharan',
      lastName: 'Wijayasekaran',
      displayName: 'Hariharan Wijayasekaran (IT Manager)',
      role: 'IT_MANAGER',
      company: 'SCI',
      departmentName: 'IT',
      departmentId: 'dept-it',
      passwordHash,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Ensure int.it@steradiancapital.com has SYSTEM_ADMIN role and Admin@#$543 password
  const adminDocRef = db.collection('users').doc('efe5VQIlxPcjTcqMMZkm');
  await adminDocRef.set({
    id: 'efe5VQIlxPcjTcqMMZkm',
    email: 'int.it@steradiancapital.com',
    firstName: 'IT',
    lastName: 'Admin',
    displayName: 'Steradian IT Admin',
    role: 'SYSTEM_ADMIN',
    company: 'SCI',
    departmentName: 'IT Operations',
    departmentId: 'dept-ops',
    passwordHash,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    updatedAt: now,
  }, { merge: true });

  console.log('✅ IT Manager verified:');
  console.log('   Email:    hw@steradiancapital.com');
  console.log('   Password: Admin@#$543');
  console.log('   Role:     IT_MANAGER');
  console.log('✅ System Admin verified:');
  console.log('   Email:    int.it@steradiancapital.com');
  console.log('   Password: Admin@#$543');
  console.log('   Role:     SYSTEM_ADMIN');
}

provision()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Provision failed:', e);
    process.exit(1);
  });
