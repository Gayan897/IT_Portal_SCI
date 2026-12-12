const dotenv = require('dotenv');
const path = require('path');
const admin = require('firebase-admin');
const argon2 = require('argon2');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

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

async function run() {
  console.log('=== Configuring Admin Account in Firestore ===');
  const password = 'Admin@#$543';
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const now = new Date().toISOString();

  // 1. Check existing users
  const usersSnap = await db.collection('users').get();
  console.log(`Found ${usersSnap.size} total users in Firestore:`);
  usersSnap.forEach((doc) => {
    const u = doc.data();
    console.log(`- [${doc.id}] ${u.email} | ${u.role} | Active: ${u.isActive}`);
  });

  // 2. Set up int.it@steradiancapital.com as SYSTEM_ADMIN
  const targetEmail = 'int.it@steradiancapital.com';
  const existingTargetSnap = await db.collection('users').where('email', '==', targetEmail).get();

  let targetDocId = 'usr-admin-steradian';
  if (!existingTargetSnap.empty) {
    targetDocId = existingTargetSnap.docs[0].id;
    console.log(`Updating existing doc ${targetDocId} for ${targetEmail}`);
  } else {
    console.log(`Creating new doc ${targetDocId} for ${targetEmail}`);
  }

  await db.collection('users').doc(targetDocId).set({
    id: targetDocId,
    email: targetEmail,
    firstName: 'IT',
    lastName: 'Admin',
    displayName: 'IT Administrator',
    role: 'SYSTEM_ADMIN',
    company: 'SCI',
    departmentName: 'IT Operations',
    departmentId: 'dept-ops',
    passwordHash,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    createdAt: now,
    updatedAt: now,
  }, { merge: true });

  console.log(`✔ Configured ${targetEmail} as SYSTEM_ADMIN with password ${password}`);

  // 3. Also alias it.int@steradiancapital.com in case of transposition typo
  const aliasEmail = 'it.int@steradiancapital.com';
  const aliasSnap = await db.collection('users').where('email', '==', aliasEmail).get();
  if (!aliasSnap.empty) {
    const aliasDocId = aliasSnap.docs[0].id;
    console.log(`Found alias account ${aliasDocId} for ${aliasEmail}, setting role SYSTEM_ADMIN and syncing password.`);
    await db.collection('users').doc(aliasDocId).set({
      role: 'SYSTEM_ADMIN',
      passwordHash,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    }, { merge: true });
    console.log(`✔ Synced ${aliasEmail} as SYSTEM_ADMIN with password ${password}`);
  }

  // 4. Also update usr-admin default sysadmin to int.it@steradiancapital.com if desired
  const usrAdminDoc = await db.collection('users').doc('usr-admin').get();
  if (usrAdminDoc.exists) {
    console.log('Updating usr-admin to ensure password matches Admin@#$543 as well');
    await db.collection('users').doc('usr-admin').set({
      passwordHash,
      updatedAt: now,
    }, { merge: true });
  }

  // 5. Ensure hw@steradiancapital.com remains IT_MANAGER (manager's account)
  const hwSnap = await db.collection('users').where('email', '==', 'hw@steradiancapital.com').get();
  if (!hwSnap.empty) {
    const hwDocId = hwSnap.docs[0].id;
    await db.collection('users').doc(hwDocId).set({
      role: 'IT_MANAGER',
      displayName: 'Hariharan Wijayasekaran (IT Manager)',
      updatedAt: now,
    }, { merge: true });
    console.log(`✔ Preserved hw@steradiancapital.com as IT_MANAGER for Hariharan Wijayasekaran`);
  }

  console.log('=== Admin Account Setup Complete ===');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error during setup:', err);
    process.exit(1);
  });
