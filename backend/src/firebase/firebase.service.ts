import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import { DatabaseService } from '../database/database.service';
import {
  FsBatch,
  FsCollectionRef,
  FsTransaction,
  PgBatch,
  PgCollectionRef,
  PgTransaction,
  StorageContext,
  StorageMode,
  generateAutoId,
  runFsTransaction,
  runPgTransaction,
} from '../database/storage-adapters';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private app: admin.app.App;
  private _firestore: admin.firestore.Firestore;
  private _auth: admin.auth.Auth;
  private _storage: admin.storage.Storage;
  private _isConfigured = false;
  private storageMode: StorageMode = 'firebase';
  private storageContext: StorageContext | null = null;

  constructor(
    private configService: ConfigService,
    private databaseService: DatabaseService,
  ) {}

  onModuleInit() {
    const projectId = this.configService.get<string>('firebase.projectId');
    const clientEmail = this.configService.get<string>('firebase.clientEmail');
    const privateKey = this.configService.get<string>('firebase.privateKey');
    const storageBucket = this.configService.get<string>('firebase.storageBucket');

    if (!projectId || !clientEmail || !privateKey) {
      this._isConfigured = false;
      const missing = [
        !projectId && 'FIREBASE_PROJECT_ID',
        !clientEmail && 'FIREBASE_CLIENT_EMAIL',
        !privateKey && 'FIREBASE_PRIVATE_KEY',
      ]
        .filter(Boolean)
        .join(', ');
      this.logger.warn(
        `Firebase credentials missing (${missing}) - falling back to emulator/default credentials. Set these env vars (or FIREBASE_SERVICE_ACCOUNT_JSON) in production.`,
      );
      if (!admin.apps.length) {
        this.app = admin.initializeApp({
          projectId: projectId || 'itsm-platform-dev',
          storageBucket: storageBucket,
        });
      } else {
        this.app = admin.apps[0]!;
      }
    } else {
      this._isConfigured = true;
      if (!admin.apps.length) {
        this.app = admin.initializeApp({
          credential: admin.credential.cert({
            projectId,
            clientEmail,
            privateKey,
          }),
          storageBucket,
        });
      } else {
        this.app = admin.apps[0]!;
      }
    }

    this._firestore = this.app.firestore();
    this._auth = this.app.auth();
    this._storage = this.app.storage();

    // Firestore settings
    this._firestore.settings({
      ignoreUndefinedProperties: true,
    });

    this.configureStorage();

    this.logger.log('Firebase initialized successfully');
  }

  private configureStorage() {
    const requested = String(process.env.STORAGE_BACKEND || '')
      .trim()
      .toLowerCase();
    const wantsPostgres = ['postgres', 'postgresql', 'pg'].includes(requested);
    const pgAvailable = this.databaseService.isConfigured;

    if (wantsPostgres && !pgAvailable) {
      this.logger.warn(
        'STORAGE_BACKEND=postgres requested but PostgreSQL is not configured (missing DATABASE_URL/PGHOST). Falling back to Firebase/Firestore storage.',
      );
    }

    this.storageMode = wantsPostgres && pgAvailable ? 'postgres' : 'firebase';

    const mirrorToPostgres =
      this.storageMode === 'firebase' && pgAvailable;
    const mirrorToFirebase =
      this.storageMode === 'postgres' &&
      ['1', 'true', 'yes', 'on'].includes(
        String(process.env.FIREBASE_MIRROR_ENABLED || '').toLowerCase(),
      );

    this.storageContext = {
      database: this.databaseService,
      firestore: this._firestore,
      mode: this.storageMode,
      mirrorToPostgres,
      mirrorToFirebase,
      logger: this.logger,
    };

    if (this.storageMode === 'postgres') {
      this.logger.log(
        `Storage backend: PostgreSQL (primary)${
          mirrorToFirebase ? ' with Firestore mirror' : ''
        }; Firebase Auth/Storage remain enabled.`,
      );
    } else if (mirrorToPostgres) {
      this.logger.log(
        'Storage backend: Firebase/Firestore (primary) with PostgreSQL mirror enabled.',
      );
    } else {
      this.logger.log('Storage backend: Firebase/Firestore (primary).');
    }
  }

  private get context(): StorageContext {
    if (!this.storageContext) {
      this.configureStorage();
    }
    return this.storageContext!;
  }

  get isConfigured(): boolean {
    return this._isConfigured;
  }

  get firestore(): admin.firestore.Firestore {
    return this._firestore;
  }

  get auth(): admin.auth.Auth {
    return this._auth;
  }

  get storage(): admin.storage.Storage {
    return this._storage;
  }

  get backend(): StorageMode {
    return this.storageMode;
  }

  get isPostgresPrimary(): boolean {
    return this.storageMode === 'postgres';
  }

  get isPostgresMirrorEnabled(): boolean {
    return this.context.mirrorToPostgres;
  }

  get isFirebaseMirrorEnabled(): boolean {
    return this.context.mirrorToFirebase;
  }

  /** Helper: get a collection reference (Firestore or PostgreSQL-backed) */
  collection(name: string): FirebaseFirestore.CollectionReference {
    if (this.context.mode === 'postgres') {
      return new PgCollectionRef(this.context, name) as unknown as FirebaseFirestore.CollectionReference;
    }
    return new FsCollectionRef(
      this.context,
      this._firestore.collection(name),
    ) as unknown as FirebaseFirestore.CollectionReference;
  }

  /** Helper: get a document reference (Firestore or PostgreSQL-backed) */
  doc(collection: string, id: string): FirebaseFirestore.DocumentReference {
    if (this.context.mode === 'postgres') {
      return new PgCollectionRef(this.context, collection).doc(
        id,
      ) as unknown as FirebaseFirestore.DocumentReference;
    }
    return new FsCollectionRef(
      this.context,
      this._firestore.collection(collection),
    ).doc(id) as unknown as FirebaseFirestore.DocumentReference;
  }

  /** Helper: generate a new document with auto-ID */
  generateId(collection: string): string {
    if (this.context.mode === 'postgres') {
      return generateAutoId();
    }
    return this._firestore.collection(collection).doc().id;
  }

  /** Helper: run a transaction */
  async runTransaction<T>(
    fn: (transaction: FirebaseFirestore.Transaction) => Promise<T>,
  ): Promise<T> {
    if (this.context.mode === 'postgres') {
      return runPgTransaction(this.context, (tx: PgTransaction) =>
        fn(tx as unknown as FirebaseFirestore.Transaction),
      );
    }
    return runFsTransaction(this.context, (tx: FsTransaction) =>
      fn(tx as unknown as FirebaseFirestore.Transaction),
    );
  }

  /** Helper: batch write */
  batch(): FirebaseFirestore.WriteBatch {
    if (this.context.mode === 'postgres') {
      return new PgBatch(this.context) as unknown as FirebaseFirestore.WriteBatch;
    }
    return new FsBatch(this.context) as unknown as FirebaseFirestore.WriteBatch;
  }

  /** Helper: server timestamp */
  static serverTimestamp(): admin.firestore.FieldValue {
    return admin.firestore.FieldValue.serverTimestamp();
  }

  /** Helper: increment field */
  static increment(n: number): admin.firestore.FieldValue {
    return admin.firestore.FieldValue.increment(n);
  }

  /** Helper: array union */
  static arrayUnion(...elements: any[]): admin.firestore.FieldValue {
    return admin.firestore.FieldValue.arrayUnion(...elements);
  }

  /** Helper: array remove */
  static arrayRemove(...elements: any[]): admin.firestore.FieldValue {
    return admin.firestore.FieldValue.arrayRemove(...elements);
  }

  /** Helper: Timestamp from Date */
  static timestamp(date: Date): admin.firestore.Timestamp {
    return admin.firestore.Timestamp.fromDate(date);
  }

  /** Helper: current Timestamp */
  static now(): admin.firestore.Timestamp {
    return admin.firestore.Timestamp.now();
  }
}
