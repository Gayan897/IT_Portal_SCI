import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Pool, PoolClient } from 'pg';

export interface PgFilter {
  field: string;
  op: string;
  value: any;
}

export interface PgOrder {
  field: string;
  direction: 'asc' | 'desc';
}

export interface StoredDocument {
  id: string;
  data: any;
}

export type WriteOp =
  | {
      type: 'set';
      collection: string;
      id: string;
      data: any;
      merge?: boolean;
    }
  | { type: 'update'; collection: string; id: string; data: any }
  | { type: 'delete'; collection: string; id: string };

const DELETE_VALUE = Symbol('firestore-delete-value');
const MAX_RETRY_QUEUE = 5000;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_$-]+$/;

function isFirestoreTimestamp(value: any): boolean {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof value.toDate === 'function' &&
      (typeof value.seconds === 'number' || typeof value._seconds === 'number'),
  );
}

export function getTransformMethod(value: any): string | null {
  if (!value || typeof value !== 'object') return null;
  if (value instanceof Date || isFirestoreTimestamp(value)) return null;
  if (
    typeof value.methodName === 'string' &&
    value.methodName.startsWith('FieldValue.')
  ) {
    return value.methodName;
  }
  switch (value.constructor?.name) {
    case 'NumericIncrementTransform':
      return 'FieldValue.increment';
    case 'ArrayUnionTransform':
      return 'FieldValue.arrayUnion';
    case 'ArrayRemoveTransform':
      return 'FieldValue.arrayRemove';
    case 'DeleteTransform':
      return 'FieldValue.delete';
    case 'ServerTimestampTransform':
      return 'FieldValue.serverTimestamp';
    default:
      return null;
  }
}

export function containsTransform(value: any): boolean {
  if (!value || typeof value !== 'object') return false;
  if (isFirestoreTimestamp(value)) return false;
  if (getTransformMethod(value)) return true;
  if (Array.isArray(value)) return value.some((item) => containsTransform(item));
  return Object.values(value).some((item) => containsTransform(item));
}

export function sanitizeValue(value: any): any {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (isFirestoreTimestamp(value)) return value.toDate().toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => {
      const sanitized = sanitizeValue(item);
      return sanitized === undefined ? null : sanitized;
    });
  }
  if (Buffer.isBuffer(value)) {
    return { __type: 'Buffer', base64: value.toString('base64') };
  }
  if (typeof value === 'object') {
    if (getTransformMethod(value)) return null;
    const result: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) {
      const sanitized = sanitizeValue(item);
      if (sanitized !== undefined) result[key] = sanitized;
    }
    return result;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  return value;
}

function isPlainObject(value: any): boolean {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !(value instanceof Date) &&
      !isFirestoreTimestamp(value) &&
      !Buffer.isBuffer(value) &&
      !getTransformMethod(value),
  );
}

function deepEqual(a: any, b: any): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function applyTransform(existingValue: any, patchValue: any): any {
  const method = getTransformMethod(patchValue);
  if (!method) return undefined;
  switch (method) {
    case 'FieldValue.increment':
      return Number(existingValue || 0) + Number(patchValue?.operand || 0);
    case 'FieldValue.arrayUnion': {
      const result: any[] = Array.isArray(existingValue)
        ? [...existingValue]
        : [];
      for (const element of patchValue?.elements || []) {
        const sanitized = sanitizeValue(element);
        if (!result.some((item) => deepEqual(item, sanitized))) {
          result.push(sanitized);
        }
      }
      return result;
    }
    case 'FieldValue.arrayRemove': {
      const elements = (patchValue?.elements || []).map((item: any) =>
        sanitizeValue(item),
      );
      return (Array.isArray(existingValue) ? existingValue : []).filter(
        (item: any) => !elements.some((el: any) => deepEqual(item, el)),
      );
    }
    case 'FieldValue.delete':
      return DELETE_VALUE;
    case 'FieldValue.serverTimestamp':
      return new Date().toISOString();
    default:
      return undefined;
  }
}

function applyValue(existingValue: any, patchValue: any): any {
  if (getTransformMethod(patchValue)) {
    return applyTransform(existingValue, patchValue);
  }

  if (isPlainObject(patchValue) && containsTransform(patchValue)) {
    const result: Record<string, any> = isPlainObject(existingValue)
      ? { ...existingValue }
      : {};
    for (const [key, item] of Object.entries(patchValue)) {
      if (item === undefined) continue;
      const applied = applyValue(result[key], item);
      if (applied === DELETE_VALUE || applied === undefined) {
        delete result[key];
      } else {
        result[key] = applied;
      }
    }
    return result;
  }

  return sanitizeValue(patchValue);
}

/** Compute the full document resulting from a Firestore set(). */
export function resolveSetData(
  existing: any,
  patch: any,
  merge: boolean,
): Record<string, any> {
  const base = isPlainObject(existing) ? existing : {};
  const result: Record<string, any> = merge ? { ...base } : {};
  for (const [key, item] of Object.entries(patch || {})) {
    if (item === undefined) continue;
    if (getTransformMethod(item) === 'FieldValue.delete') {
      delete result[key];
      continue;
    }
    const applied = applyValue(base[key], item);
    if (applied === DELETE_VALUE || applied === undefined) {
      delete result[key];
    } else {
      result[key] = applied;
    }
  }
  return result;
}

/** Compute the full document resulting from a Firestore update(). */
export function resolveUpdateData(
  existing: any,
  patch: any,
): Record<string, any> {
  return resolveSetData(existing, patch, true);
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool | null = null;
  private enabled = false;
  private schemaReady = false;
  private schemaPromise: Promise<void> | null = null;
  private retryQueue: WriteOp[] = [];
  private retryTimer: NodeJS.Timeout | null = null;
  private retryFlushing = false;
  private readonly table = 'pg_documents';

  onModuleInit() {
    const connectionString =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRESQL_URL;
    const host = process.env.PGHOST || process.env.POSTGRES_HOST;
    const hasConfig = Boolean(connectionString || host);

    if (!hasConfig) {
      this.logger.log(
        'PostgreSQL disabled (set DATABASE_URL or PGHOST/PGUSER/PGPASSWORD/PGDATABASE to enable).',
      );
      return;
    }

    const useSsl =
      ['1', 'true', 'require'].includes(
        String(process.env.DATABASE_SSL || process.env.PGSSL || '').toLowerCase(),
      ) ||
      /sslmode=(require|verify-ca|verify-full)/i.test(connectionString || '');

    this.pool = new Pool({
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
      max: parseInt(process.env.PG_POOL_MAX || '10', 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: 'sci-itsm-backend',
    });
    this.pool.on('error', (err) => {
      this.logger.warn(`PostgreSQL idle client error: ${err.message}`);
    });
    this.enabled = true;
    this.logger.log('PostgreSQL storage enabled');

    void this.ensureSchema().catch((err) => {
      this.logger.warn(
        `PostgreSQL schema initialization failed: ${err?.message || err}`,
      );
    });

    this.retryTimer = setInterval(() => {
      void this.flushRetryQueue();
    }, 30_000);
  }

  async onModuleDestroy() {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
    await this.flushRetryQueue().catch(() => {});
    if (this.pool) {
      await this.pool.end().catch(() => {});
      this.pool = null;
    }
    this.enabled = false;
  }

  get isConfigured(): boolean {
    return this.enabled;
  }

  async checkHealth(): Promise<boolean> {
    if (!this.enabled || !this.pool) return false;
    try {
      await this.ensureSchema();
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  private ensurePool(): Pool {
    if (!this.enabled || !this.pool) {
      throw new Error('PostgreSQL is not configured');
    }
    return this.pool;
  }

  private async ensureSchema(): Promise<void> {
    if (!this.enabled || !this.pool) return;
    if (this.schemaReady) return;
    if (this.schemaPromise) return this.schemaPromise;
    this.schemaPromise = (async () => {
      await this.pool!.query(`
        CREATE TABLE IF NOT EXISTS ${this.table} (
          collection text NOT NULL,
          id text NOT NULL,
          data jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (collection, id)
        )
      `);
      await this.pool!.query(
        `CREATE INDEX IF NOT EXISTS idx_${this.table}_collection ON ${this.table} (collection)`,
      );
      await this.pool!.query(
        `CREATE INDEX IF NOT EXISTS idx_${this.table}_updated_at ON ${this.table} (updated_at)`,
      );
      await this.pool!.query(
        `CREATE INDEX IF NOT EXISTS idx_${this.table}_data_gin ON ${this.table} USING gin (data jsonb_path_ops)`,
      );
      this.schemaReady = true;
    })().finally(() => {
      this.schemaPromise = null;
    });
    return this.schemaPromise;
  }

  // ---------------------------------------------------------------------------
  // Transactions / connection helpers
  // ---------------------------------------------------------------------------

  async begin(): Promise<PoolClient> {
    await this.ensureSchema();
    const client = await this.ensurePool().connect();
    try {
      await client.query('BEGIN');
      return client;
    } catch (err) {
      client.release();
      throw err;
    }
  }

  async commit(client: PoolClient): Promise<void> {
    try {
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  }

  async rollback(client: PoolClient): Promise<void> {
    try {
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      client.release();
    }
  }

  async runInTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.begin();
    try {
      const result = await fn(client);
      await this.commit(client);
      return result;
    } catch (err) {
      await this.rollback(client);
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Document operations
  // ---------------------------------------------------------------------------

  async getDocument(
    collection: string,
    id: string,
    client?: PoolClient,
    forUpdate = false,
  ): Promise<StoredDocument | null> {
    await this.ensureSchema();
    const executor = client || this.ensurePool();
    const sql = `SELECT data FROM ${this.table} WHERE collection = $1 AND id = $2${
      forUpdate ? ' FOR UPDATE' : ''
    }`;
    const res = await executor.query(sql, [collection, id]);
    if (res.rows.length === 0) return null;
    return { id, data: res.rows[0].data };
  }

  private async upsertDocument(
    client: PoolClient,
    collection: string,
    id: string,
    data: any,
  ): Promise<void> {
    await client.query(
      `INSERT INTO ${this.table} (collection, id, data, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (collection, id)
       DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [collection, id, JSON.stringify(sanitizeValue(data) || {})],
    );
  }

  async setDocument(
    collection: string,
    id: string,
    data: any,
    merge = false,
    client?: PoolClient,
  ): Promise<void> {
    const run = async (c: PoolClient) => {
      const existing = await this.getDocument(collection, id, c, true);
      const finalData = resolveSetData(existing?.data || null, data, merge);
      await this.upsertDocument(c, collection, id, finalData);
    };
    if (client) {
      await run(client);
    } else {
      await this.runInTransaction(run);
    }
  }

  async updateDocument(
    collection: string,
    id: string,
    data: any,
    client?: PoolClient,
  ): Promise<void> {
    const run = async (c: PoolClient) => {
      const existing = await this.getDocument(collection, id, c, true);
      if (!existing) {
        const err: any = new Error(
          `Document ${collection}/${id} does not exist for update`,
        );
        err.code = 'not-found';
        throw err;
      }
      const finalData = resolveUpdateData(existing.data, data);
      await this.upsertDocument(c, collection, id, finalData);
    };
    if (client) {
      await run(client);
    } else {
      await this.runInTransaction(run);
    }
  }

  async deleteDocument(
    collection: string,
    id: string,
    client?: PoolClient,
  ): Promise<void> {
    const sql = `DELETE FROM ${this.table} WHERE collection = $1 AND id = $2`;
    if (client) {
      await client.query(sql, [collection, id]);
    } else {
      await this.ensureSchema();
      await this.ensurePool().query(sql, [collection, id]);
    }
  }

  async applyOperations(
    operations: WriteOp[],
    client?: PoolClient,
  ): Promise<void> {
    if (operations.length === 0) return;
    const run = async (c: PoolClient) => {
      for (const op of operations) {
        if (op.type === 'delete') {
          await this.deleteDocument(op.collection, op.id, c);
        } else if (op.type === 'update') {
          await this.updateDocument(op.collection, op.id, op.data, c);
        } else {
          await this.setDocument(
            op.collection,
            op.id,
            op.data,
            Boolean(op.merge),
            c,
          );
        }
      }
    };
    if (client) {
      await run(client);
    } else {
      await this.runInTransaction(run);
    }
  }

  // ---------------------------------------------------------------------------
  // Query operations
  // ---------------------------------------------------------------------------

  private addParam(params: any[], value: any): string {
    params.push(value);
    return `$${params.length}`;
  }

  private fieldPath(
    field: string,
    params: any[],
    root = 'data',
  ): string {
    const parts = String(field)
      .split('.')
      .filter(Boolean);
    if (parts.length === 0) return root;
    let expr = root;
    for (const part of parts) {
      if (!IDENTIFIER_PATTERN.test(part)) {
        throw new Error(`Invalid field name in query: ${field}`);
      }
      const placeholder = this.addParam(params, part);
      expr = `(${expr} -> ${placeholder})`;
    }
    return expr;
  }

  private serializeFilterValue(value: any): string {
    if (value instanceof Date) return JSON.stringify(value.toISOString());
    if (isFirestoreTimestamp(value)) {
      return JSON.stringify(value.toDate().toISOString());
    }
    if (value === undefined) return 'null';
    return JSON.stringify(sanitizeValue(value));
  }

  private buildFilterSql(
    filter: PgFilter,
    params: any[],
    conditions: string[],
  ): void {
    const op = filter.op;

    // Short-circuit empty array operators before registering field parameters.
    if (
      (op === 'in' ||
        op === 'not-in' ||
        op === 'array-contains-any') &&
      (!Array.isArray(filter.value) || filter.value.length === 0)
    ) {
      conditions.push('FALSE');
      return;
    }

    const path = this.fieldPath(filter.field, params);
    const pushJson = (value: any) =>
      `${this.addParam(params, this.serializeFilterValue(value))}::jsonb`;

    switch (op) {
      case '==': {
        conditions.push(`(${path}) = ${pushJson(filter.value)}`);
        return;
      }
      case '!=': {
        conditions.push(
          `(${path}) IS NOT NULL AND (${path}) IS DISTINCT FROM ${pushJson(
            filter.value,
          )}`,
        );
        return;
      }
      case 'in':
      case 'not-in': {
        const items = Array.isArray(filter.value) ? filter.value : [];
        if (items.length === 0) {
          conditions.push(op === 'in' ? 'FALSE' : 'FALSE');
          return;
        }
        const placeholders = items.map((item) => pushJson(item));
        if (op === 'in') {
          conditions.push(`(${path}) IN (${placeholders.join(', ')})`);
        } else {
          conditions.push(
            `(${path}) IS NOT NULL AND (${path}) NOT IN (${placeholders.join(
              ', ',
            )})`,
          );
        }
        return;
      }
      case 'array-contains': {
        conditions.push(
          `jsonb_typeof(${path}) = 'array' AND (${path}) @> ${pushJson(
            filter.value,
          )}`,
        );
        return;
      }
      case 'array-contains-any': {
        const items = Array.isArray(filter.value) ? filter.value : [];
        if (items.length === 0) {
          conditions.push('FALSE');
          return;
        }
        const parts = items.map(
          (item) =>
            `jsonb_typeof(${path}) = 'array' AND (${path}) @> ${pushJson(item)}`,
        );
        conditions.push(`(${parts.join(' OR ')})`);
        return;
      }
      case '<':
      case '<=':
      case '>':
      case '>=': {
        const sqlOp =
          op === '<' ? '<' : op === '<=' ? '<=' : op === '>' ? '>' : '>=';
        const serialized = this.serializeFilterValue(filter.value);
        if (typeof filter.value === 'number') {
          const placeholder = this.addParam(params, filter.value);
          conditions.push(
            `jsonb_typeof(${path}) = 'number' AND (${path} #>> '{}')::numeric ${sqlOp} ${placeholder}::numeric`,
          );
        } else if (typeof filter.value === 'string') {
          const placeholder = this.addParam(params, filter.value);
          conditions.push(
            `jsonb_typeof(${path}) = 'string' AND (${path} #>> '{}') ${sqlOp} ${placeholder}::text`,
          );
        } else if (typeof filter.value === 'boolean') {
          conditions.push(
            `jsonb_typeof(${path}) = 'boolean' AND (${path}) ${sqlOp} ${this.addParam(
              params,
              serialized,
            )}::jsonb`,
          );
        } else {
          conditions.push('FALSE');
        }
        return;
      }
      default:
        throw new Error(`Unsupported Firestore where operator: ${op}`);
    }
  }

  async queryDocuments(
    collection: string,
    filters: PgFilter[] = [],
    orders: PgOrder[] = [],
    limitCount: number | null = null,
  ): Promise<StoredDocument[]> {
    await this.ensureSchema();
    const params: any[] = [];
    const conditions: string[] = [];
    const collectionPlaceholder = this.addParam(params, collection);
    conditions.push(`collection = ${collectionPlaceholder}`);

    for (const filter of filters) {
      this.buildFilterSql(filter, params, conditions);
    }

    const orderClauses: string[] = [];
    for (const order of orders) {
      const path = this.fieldPath(order.field, params);
      conditions.push(`(${path}) IS NOT NULL`);
      orderClauses.push(
        `(${path}) ${order.direction === 'desc' ? 'DESC' : 'ASC'}`,
      );
    }
    if (orderClauses.length === 0) {
      orderClauses.push('id ASC');
    }

    let sql = `SELECT id, data FROM ${this.table} WHERE ${conditions.join(
      ' AND ',
    )} ORDER BY ${orderClauses.join(', ')}`;
    if (limitCount !== null && limitCount !== undefined) {
      sql += ` LIMIT ${this.addParam(params, Math.max(0, Math.floor(limitCount)))}`;
    }

    const res = await this.ensurePool().query(sql, params);
    return res.rows.map((row) => ({ id: row.id, data: row.data }));
  }

  async countDocuments(
    collection: string,
    filters: PgFilter[] = [],
  ): Promise<number> {
    await this.ensureSchema();
    const params: any[] = [];
    const conditions: string[] = [];
    conditions.push(`collection = ${this.addParam(params, collection)}`);
    for (const filter of filters) {
      this.buildFilterSql(filter, params, conditions);
    }
    const sql = `SELECT COUNT(*)::int AS count FROM ${this.table} WHERE ${conditions.join(
      ' AND ',
    )}`;
    const res = await this.ensurePool().query(sql, params);
    return Number(res.rows[0]?.count || 0);
  }

  // ---------------------------------------------------------------------------
  // Mirror mode (Firestore primary -> PostgreSQL mirror)
  // ---------------------------------------------------------------------------

  /** Mirror one or more operations to PostgreSQL. Never throws. */
  async mirror(operations: WriteOp[]): Promise<void> {
    if (!this.enabled || operations.length === 0) return;
    try {
      await this.ensureSchema();
      await this.applyOperations(operations);
    } catch (err: any) {
      this.logger.warn(`PostgreSQL mirror write failed: ${err?.message || err}`);
      for (const op of operations) {
        if (this.retryQueue.length < MAX_RETRY_QUEUE) this.retryQueue.push(op);
      }
    }
  }

  async flushRetryQueue(): Promise<void> {
    if (!this.enabled || this.retryFlushing || this.retryQueue.length === 0) {
      return;
    }
    this.retryFlushing = true;
    const batch = this.retryQueue.splice(0, this.retryQueue.length);
    try {
      await this.ensureSchema();
      await this.applyOperations(batch);
      this.logger.log(
        `Flushed ${batch.length} queued PostgreSQL mirror operation(s)`,
      );
    } catch (err: any) {
      this.logger.warn(`PostgreSQL mirror retry failed: ${err?.message || err}`);
      this.retryQueue = [...batch, ...this.retryQueue].slice(-MAX_RETRY_QUEUE);
    } finally {
      this.retryFlushing = false;
    }
  }
}
