import { Logger } from '@nestjs/common';
import * as admin from 'firebase-admin';
import { randomBytes } from 'crypto';
import type { PoolClient } from 'pg';
import {
  DatabaseService,
  PgFilter,
  PgOrder,
  StoredDocument,
  WriteOp,
} from './database.service';

export type StorageMode = 'firebase' | 'postgres';

export interface StorageContext {
  database: DatabaseService;
  firestore: admin.firestore.Firestore;
  mode: StorageMode;
  /** Firestore primary: also copy every write to PostgreSQL. */
  mirrorToPostgres: boolean;
  /** PostgreSQL primary: also copy every write to Firestore (best effort). */
  mirrorToFirebase: boolean;
  logger: Logger;
}

const AUTO_ID_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateAutoId(): string {
  const bytes = randomBytes(20);
  let id = '';
  for (let i = 0; i < 20; i++) {
    id += AUTO_ID_ALPHABET[bytes[i] % AUTO_ID_ALPHABET.length];
  }
  return id;
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

function rawRefMeta(ref: any): { collection: string; id: string } {
  if (ref instanceof PgDocRef || ref instanceof FsDocRef) {
    return { collection: ref.collectionName, id: ref.id };
  }
  const path = String(ref?.path || '');
  const parts = path.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return {
      collection: parts.slice(0, -1).join('/'),
      id: parts[parts.length - 1],
    };
  }
  return {
    collection:
      ref?._collectionPath?.segments?.[0] ||
      (typeof ref?.parent?.id === 'string' ? ref.parent.id : ''),
    id: String(ref?.id || ''),
  };
}

function rawRefOf(ref: any): any {
  if (ref instanceof FsDocRef) return ref.raw;
  return ref;
}

// ===========================================================================
// Firestore-primary adapters (with optional PostgreSQL mirror)
// ===========================================================================

function wrapFsDocSnapshot(ctx: StorageContext, snap: any): any {
  const ref = snap.ref
    ? new FsDocRef(ctx, snap.ref, rawRefMeta(snap.ref).collection)
    : undefined;
  return {
    id: snap.id,
    exists: Boolean(snap.exists),
    ref,
    data: () => snap.data(),
    get: (field?: string) => {
      if (field === undefined) return snap.data();
      if (typeof snap.get === 'function') return snap.get(field);
      return (snap.data() || {})[field];
    },
  };
}

function wrapFsQuerySnapshot(ctx: StorageContext, snap: any): any {
  const docs = snap.docs.map((d: any) => wrapFsDocSnapshot(ctx, d));
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: (cb: (doc: any) => void) => docs.forEach(cb),
  };
}

export class FsDocRef {
  readonly id: string;
  readonly path: string;
  readonly collectionName: string;

  constructor(
    private readonly ctx: StorageContext,
    readonly raw: admin.firestore.DocumentReference,
    collectionName?: string,
  ) {
    this.id = raw.id;
    this.path = raw.path;
    this.collectionName = collectionName || rawRefMeta(raw).collection;
  }

  async get(): Promise<any> {
    return wrapFsDocSnapshot(this.ctx, await this.raw.get());
  }

  collection(name: string): FsCollectionRef {
    return new FsCollectionRef(this.ctx, this.raw.collection(name));
  }

  async set(data: any, options?: admin.firestore.SetOptions): Promise<void> {
    await this.raw.set(data, options as any);
    if (this.ctx.mirrorToPostgres) {
      await this.ctx.database.mirror([
        {
          type: 'set',
          collection: this.collectionName,
          id: this.id,
          data,
          merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
        },
      ]);
    }
  }

  async update(data: any): Promise<void> {
    await this.raw.update(data);
    if (this.ctx.mirrorToPostgres) {
      await this.ctx.database.mirror([
        {
          type: 'update',
          collection: this.collectionName,
          id: this.id,
          data,
        },
      ]);
    }
  }

  async delete(): Promise<void> {
    await this.raw.delete();
    if (this.ctx.mirrorToPostgres) {
      await this.ctx.database.mirror([
        { type: 'delete', collection: this.collectionName, id: this.id },
      ]);
    }
  }
}

export class FsQuery {
  constructor(
    private readonly ctx: StorageContext,
    readonly raw: admin.firestore.Query,
  ) {}

  where(field: string, op: string, value: any): FsQuery {
    return new FsQuery(
      this.ctx,
      (this.raw as any).where(field, op, value) as admin.firestore.Query,
    );
  }

  orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): FsQuery {
    return new FsQuery(
      this.ctx,
      (this.raw as any).orderBy(field, direction) as admin.firestore.Query,
    );
  }

  limit(count: number): FsQuery {
    return new FsQuery(this.ctx, this.raw.limit(count));
  }

  async get(): Promise<any> {
    return wrapFsQuerySnapshot(this.ctx, await this.raw.get());
  }

  count(): { get: () => Promise<{ data: () => { count: number } }> } {
    return {
      get: async () => {
        const snap = await (this.raw as any).count().get();
        const count = Number(snap.data()?.count || 0);
        return { data: () => ({ count }) };
      },
    };
  }
}

export class FsCollectionRef {
  readonly id: string;
  readonly path: string;

  constructor(
    private readonly ctx: StorageContext,
    readonly raw: admin.firestore.CollectionReference,
  ) {
    this.id = raw.id;
    this.path = raw.path;
  }

  doc(id?: string): FsDocRef {
    return new FsDocRef(
      this.ctx,
      id ? this.raw.doc(id) : this.raw.doc(),
      this.path,
    );
  }

  async add(data: any): Promise<FsDocRef> {
    const ref = await this.raw.add(data);
    if (this.ctx.mirrorToPostgres) {
      await this.ctx.database.mirror([
        { type: 'set', collection: this.path, id: ref.id, data },
      ]);
    }
    return new FsDocRef(this.ctx, ref, this.path);
  }

  where(field: string, op: string, value: any): FsQuery {
    return new FsQuery(
      this.ctx,
      (this.raw as any).where(field, op, value) as admin.firestore.Query,
    );
  }

  orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): FsQuery {
    return new FsQuery(
      this.ctx,
      (this.raw as any).orderBy(field, direction) as admin.firestore.Query,
    );
  }

  limit(count: number): FsQuery {
    return new FsQuery(this.ctx, (this.raw as any).limit(count));
  }

  async get(): Promise<any> {
    return wrapFsQuerySnapshot(this.ctx, await this.raw.get());
  }

  count(): { get: () => Promise<{ data: () => { count: number } }> } {
    return {
      get: async () => {
        const snap = await (this.raw as any).count().get();
        const count = Number(snap.data()?.count || 0);
        return { data: () => ({ count }) };
      },
    };
  }
}

export class FsBatch {
  private readonly raw: admin.firestore.WriteBatch;
  readonly ops: WriteOp[] = [];

  constructor(private readonly ctx: StorageContext) {
    this.raw = ctx.firestore.batch();
  }

  set(ref: any, data: any, options?: admin.firestore.SetOptions): this {
    this.raw.set(rawRefOf(ref), data, options as any);
    this.ops.push({
      type: 'set',
      ...rawRefMeta(ref),
      data,
      merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
    });
    return this;
  }

  update(ref: any, data: any): this {
    this.raw.update(rawRefOf(ref), data);
    this.ops.push({ type: 'update', ...rawRefMeta(ref), data });
    return this;
  }

  delete(ref: any): this {
    this.raw.delete(rawRefOf(ref));
    this.ops.push({ type: 'delete', ...rawRefMeta(ref) });
    return this;
  }

  async commit(): Promise<void> {
    await this.raw.commit();
    if (this.ctx.mirrorToPostgres && this.ops.length > 0) {
      await this.ctx.database.mirror(this.ops);
    }
  }
}

export class FsTransaction {
  readonly ops: WriteOp[] = [];

  constructor(
    private readonly ctx: StorageContext,
    private readonly raw: admin.firestore.Transaction,
  ) {}

  async get(ref: any): Promise<any> {
    const snap = await this.raw.get(rawRefOf(ref));
    return wrapFsDocSnapshot(this.ctx, snap);
  }

  set(ref: any, data: any, options?: admin.firestore.SetOptions): this {
    this.raw.set(rawRefOf(ref), data, options as any);
    this.ops.push({
      type: 'set',
      ...rawRefMeta(ref),
      data,
      merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
    });
    return this;
  }

  update(ref: any, data: any): this {
    this.raw.update(rawRefOf(ref), data);
    this.ops.push({ type: 'update', ...rawRefMeta(ref), data });
    return this;
  }

  delete(ref: any): this {
    this.raw.delete(rawRefOf(ref));
    this.ops.push({ type: 'delete', ...rawRefMeta(ref) });
    return this;
  }
}

export async function runFsTransaction<T>(
  ctx: StorageContext,
  fn: (transaction: FsTransaction) => Promise<T>,
): Promise<T> {
  let lastOps: WriteOp[] = [];
  const result = await ctx.firestore.runTransaction(async (tx) => {
    const wrapped = new FsTransaction(ctx, tx);
    const value = await fn(wrapped);
    lastOps = wrapped.ops;
    return value;
  });
  if (ctx.mirrorToPostgres && lastOps.length > 0) {
    await ctx.database.mirror(lastOps);
  }
  return result;
}

// ===========================================================================
// PostgreSQL-primary adapters (with optional best-effort Firestore mirror)
// ===========================================================================

async function applyOpsToFirestore(
  ctx: StorageContext,
  ops: WriteOp[],
): Promise<void> {
  if (!ctx.mirrorToFirebase || ops.length === 0) return;
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = ctx.firestore.batch();
      for (const op of chunk) {
        const ref = ctx.firestore.collection(op.collection).doc(op.id);
        if (op.type === 'set') {
          if (op.merge) batch.set(ref, op.data, { merge: true });
          else batch.set(ref, op.data);
        } else if (op.type === 'update') {
          batch.update(ref, op.data);
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }
  } catch (err: any) {
    ctx.logger.warn(`Firebase mirror write failed: ${err?.message || err}`);
  }
}

function makePgSnapshot(ctx: StorageContext, ref: PgDocRef, doc: StoredDocument | null): any {
  const data = doc ? cloneJson(doc.data) : undefined;
  return {
    id: ref.id,
    exists: Boolean(doc),
    ref,
    data: () => (data === undefined ? undefined : cloneJson(data)),
    get: (field?: string) => {
      if (data === undefined) return undefined;
      if (field === undefined) return cloneJson(data);
      return data[field];
    },
  };
}

function makePgQuerySnapshot(
  ctx: StorageContext,
  collectionName: string,
  docs: StoredDocument[],
): any {
  const mapped = docs.map((doc) => {
    const ref = new PgDocRef(ctx, collectionName, doc.id);
    return makePgSnapshot(ctx, ref, doc);
  });
  return {
    docs: mapped,
    empty: mapped.length === 0,
    size: mapped.length,
    forEach: (cb: (doc: any) => void) => mapped.forEach(cb),
  };
}

export class PgDocRef {
  readonly id: string;
  readonly path: string;

  constructor(
    private readonly ctx: StorageContext,
    readonly collectionName: string,
    id?: string,
  ) {
    this.id = id || generateAutoId();
    this.path = `${collectionName}/${this.id}`;
  }

  async get(): Promise<any> {
    const doc = await this.ctx.database.getDocument(this.collectionName, this.id);
    return makePgSnapshot(this.ctx, this, doc);
  }

  collection(name: string): PgCollectionRef {
    return new PgCollectionRef(
      this.ctx,
      `${this.collectionName}/${this.id}/${name}`,
    );
  }

  async set(data: any, options?: { merge?: boolean }): Promise<void> {
    await this.ctx.database.setDocument(
      this.collectionName,
      this.id,
      data,
      Boolean(options?.merge),
    );
    if (this.ctx.mirrorToFirebase) {
      void applyOpsToFirestore(this.ctx, [
        {
          type: 'set',
          collection: this.collectionName,
          id: this.id,
          data,
          merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
        },
      ]);
    }
  }

  async update(data: any): Promise<void> {
    await this.ctx.database.updateDocument(
      this.collectionName,
      this.id,
      data,
    );
    if (this.ctx.mirrorToFirebase) {
      void applyOpsToFirestore(this.ctx, [
        {
          type: 'update',
          collection: this.collectionName,
          id: this.id,
          data,
        },
      ]);
    }
  }

  async delete(): Promise<void> {
    await this.ctx.database.deleteDocument(this.collectionName, this.id);
    if (this.ctx.mirrorToFirebase) {
      void applyOpsToFirestore(this.ctx, [
        { type: 'delete', collection: this.collectionName, id: this.id },
      ]);
    }
  }
}

export class PgAggregateQuery {
  constructor(
    private readonly ctx: StorageContext,
    private readonly collectionName: string,
    private readonly filters: PgFilter[],
  ) {}

  async get(): Promise<{ data: () => { count: number } }> {
    const count = await this.ctx.database.countDocuments(
      this.collectionName,
      this.filters,
    );
    return { data: () => ({ count }) };
  }
}

export class PgQuery {
  constructor(
    private readonly ctx: StorageContext,
    private readonly collectionName: string,
    private readonly filters: PgFilter[] = [],
    private readonly orders: PgOrder[] = [],
    private readonly limitCount: number | null = null,
  ) {}

  where(field: string, op: string, value: any): PgQuery {
    return new PgQuery(
      this.ctx,
      this.collectionName,
      [...this.filters, { field, op, value }],
      this.orders,
      this.limitCount,
    );
  }

  orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): PgQuery {
    return new PgQuery(
      this.ctx,
      this.collectionName,
      this.filters,
      [...this.orders, { field, direction }],
      this.limitCount,
    );
  }

  limit(count: number): PgQuery {
    return new PgQuery(
      this.ctx,
      this.collectionName,
      this.filters,
      this.orders,
      count,
    );
  }

  async get(): Promise<any> {
    const docs = await this.ctx.database.queryDocuments(
      this.collectionName,
      this.filters,
      this.orders,
      this.limitCount,
    );
    return makePgQuerySnapshot(this.ctx, this.collectionName, docs);
  }

  count(): PgAggregateQuery {
    return new PgAggregateQuery(
      this.ctx,
      this.collectionName,
      this.filters,
    );
  }
}

export class PgCollectionRef {
  readonly id: string;

  constructor(
    private readonly ctx: StorageContext,
    readonly collectionName: string,
  ) {
    this.id = collectionName;
  }

  get path(): string {
    return this.collectionName;
  }

  doc(id?: string): PgDocRef {
    return new PgDocRef(this.ctx, this.collectionName, id);
  }

  async add(data: any): Promise<PgDocRef> {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }

  where(field: string, op: string, value: any): PgQuery {
    return new PgQuery(this.ctx, this.collectionName).where(field, op, value);
  }

  orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): PgQuery {
    return new PgQuery(this.ctx, this.collectionName).orderBy(field, direction);
  }

  limit(count: number): PgQuery {
    return new PgQuery(this.ctx, this.collectionName).limit(count);
  }

  async get(): Promise<any> {
    return new PgQuery(this.ctx, this.collectionName).get();
  }

  count(): PgAggregateQuery {
    return new PgQuery(this.ctx, this.collectionName).count();
  }
}

export class PgBatch {
  private readonly ops: WriteOp[] = [];

  constructor(private readonly ctx: StorageContext) {}

  set(ref: any, data: any, options?: { merge?: boolean }): this {
    this.ops.push({
      type: 'set',
      ...rawRefMeta(ref),
      data,
      merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
    });
    return this;
  }

  update(ref: any, data: any): this {
    this.ops.push({ type: 'update', ...rawRefMeta(ref), data });
    return this;
  }

  delete(ref: any): this {
    this.ops.push({ type: 'delete', ...rawRefMeta(ref) });
    return this;
  }

  async commit(): Promise<void> {
    if (this.ops.length === 0) return;
    await this.ctx.database.applyOperations(this.ops);
    if (this.ctx.mirrorToFirebase) {
      void applyOpsToFirestore(this.ctx, this.ops);
    }
  }
}

export class PgTransaction {
  readonly ops: WriteOp[] = [];

  constructor(
    private readonly ctx: StorageContext,
    private readonly client: PoolClient,
  ) {}

  async get(ref: any): Promise<any> {
    const meta = rawRefMeta(ref);
    const doc = await this.ctx.database.getDocument(
      meta.collection,
      meta.id,
      this.client,
      true,
    );
    const docRef = new PgDocRef(this.ctx, meta.collection, meta.id);
    return makePgSnapshot(this.ctx, docRef, doc);
  }

  set(ref: any, data: any, options?: { merge?: boolean }): this {
    this.ops.push({
      type: 'set',
      ...rawRefMeta(ref),
      data,
      merge: Boolean((options as any)?.merge || (options as any)?.mergeFields),
    });
    return this;
  }

  update(ref: any, data: any): this {
    this.ops.push({ type: 'update', ...rawRefMeta(ref), data });
    return this;
  }

  delete(ref: any): this {
    this.ops.push({ type: 'delete', ...rawRefMeta(ref) });
    return this;
  }
}

export async function runPgTransaction<T>(
  ctx: StorageContext,
  fn: (transaction: PgTransaction) => Promise<T>,
): Promise<T> {
  const client = await ctx.database.begin();
  try {
    const tx = new PgTransaction(ctx, client);
    const result = await fn(tx);
    await ctx.database.applyOperations(tx.ops, client);
    await ctx.database.commit(client);
    if (ctx.mirrorToFirebase) {
      void applyOpsToFirestore(ctx, tx.ops);
    }
    return result;
  } catch (err) {
    await ctx.database.rollback(client);
    throw err;
  }
}
