import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private app: admin.app.App;
  private _firestore: admin.firestore.Firestore;
  private _auth: admin.auth.Auth;
  private _storage: admin.storage.Storage;
  private _isConfigured = false;

  constructor(private configService: ConfigService) {}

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
        `Firebase credentials missing (${missing}) — falling back to emulator/default credentials. Set these env vars (or FIREBASE_SERVICE_ACCOUNT_JSON) in production.`,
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

    this.logger.log('Firebase initialized successfully');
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

  /** Helper: get a collection reference */
  collection(name: string): admin.firestore.CollectionReference {
    return this._firestore.collection(name);
  }

  /** Helper: get a document reference */
  doc(collection: string, id: string): admin.firestore.DocumentReference {
    return this._firestore.collection(collection).doc(id);
  }

  /** Helper: generate a new document with auto-ID */
  generateId(collection: string): string {
    return this._firestore.collection(collection).doc().id;
  }

  /** Helper: run a transaction */
  async runTransaction<T>(
    fn: (transaction: admin.firestore.Transaction) => Promise<T>,
  ): Promise<T> {
    return this._firestore.runTransaction(fn);
  }

  /** Helper: batch write */
  batch(): admin.firestore.WriteBatch {
    return this._firestore.batch();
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

