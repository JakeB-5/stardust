/**
 * @stardust/db - Simple ORM / Active Record
 *
 * Base Model class with:
 * - Static finders (find, findBy, findAll)
 * - CRUD (create, update, delete, save)
 * - Relationships (hasOne, hasMany, belongsTo, belongsToMany)
 * - Eager loading with include()
 * - Soft delete support
 * - Automatic timestamps
 * - Lifecycle hooks
 */

import type { DatabaseAdapter, ModelAttributes, ModelHooks, RelationDefinition } from './types.js';
import { QueryBuilder } from './query-builder.js';

// ---------------------------------------------------------------------------
// Registry for model class lookup by name
// ---------------------------------------------------------------------------

const modelRegistry = new Map<string, typeof Model>();

// ---------------------------------------------------------------------------
// Relation result helpers
// ---------------------------------------------------------------------------

export interface HasOneOptions {
  foreignKey?: string;
  localKey?: string;
}

export interface HasManyOptions {
  foreignKey?: string;
  localKey?: string;
}

export interface BelongsToOptions {
  foreignKey?: string;
  localKey?: string;
}

export interface BelongsToManyOptions {
  through: string;
  foreignKey?: string;
  otherKey?: string;
  localKey?: string;
}

// ---------------------------------------------------------------------------
// Model base class
// ---------------------------------------------------------------------------

export class Model {
  // ----- Static configuration (override in subclasses) -----

  /** The database table this model maps to. */
  static tableName = '';

  /** Primary key column name. */
  static primaryKey = 'id';

  /** Columns to include (empty = all). */
  static columns: string[] = [];

  /** Whether to automatically manage createdAt / updatedAt. */
  static timestamps = true;

  /** Column name for createdAt. */
  static createdAtColumn = 'created_at';

  /** Column name for updatedAt. */
  static updatedAtColumn = 'updated_at';

  /** Whether this model supports soft delete. */
  static softDelete = false;

  /** Column name for deletedAt. */
  static deletedAtColumn = 'deleted_at';

  /** Lifecycle hooks. */
  static hooks: ModelHooks<Model> = {};

  /** Relationship definitions. */
  protected static relations: Record<string, RelationDefinition> = {};

  // ----- Adapter (set via configure) -----

  private static _adapter: DatabaseAdapter | null = null;

  static configure(adapter: DatabaseAdapter): void {
    this._adapter = adapter;
    modelRegistry.set(this.name, this);
  }

  protected static getAdapter(): DatabaseAdapter {
    if (!this._adapter) {
      throw new Error(`Model '${this.name}' has no adapter. Call ${this.name}.configure(adapter).`);
    }
    return this._adapter;
  }

  // ----- Instance state -----

  protected _attributes: ModelAttributes = {};
  protected _original: ModelAttributes = {};
  protected _isNew = true;
  protected _includes: Record<string, Model | Model[] | null> = {};

  constructor(attributes: ModelAttributes = {}) {
    this._attributes = { ...attributes };
    this._original = { ...attributes };
    this._isNew = true;
  }

  // ---------------------------------------------------------------------------
  // Attribute accessors
  // ---------------------------------------------------------------------------

  get<K extends string>(key: K): unknown {
    return this._attributes[key];
  }

  set<K extends string>(key: K, value: unknown): this {
    this._attributes[key] = value;
    return this;
  }

  toJSON(): ModelAttributes {
    return { ...this._attributes };
  }

  isDirty(key?: string): boolean {
    if (key) return this._attributes[key] !== this._original[key];
    return Object.keys(this._attributes).some(k => this._attributes[k] !== this._original[k]);
  }

  getPrimaryKey(): unknown {
    const ctor = this.constructor as typeof Model;
    return this._attributes[ctor.primaryKey];
  }

  // ---------------------------------------------------------------------------
  // Static finders
  // ---------------------------------------------------------------------------

  static async find<T extends Model>(this: ModelStatic<T>, id: unknown): Promise<T | null> {
    const adapter = (this as unknown as typeof Model).getAdapter();
    const table = (this as unknown as typeof Model).tableName;
    const pk = (this as unknown as typeof Model).primaryKey;

    const qb = new QueryBuilder(adapter)
      .select()
      .from(table)
      .where(pk, id);

    applySoftDeleteFilter(this as unknown as typeof Model, qb);

    const result = await qb.execute<ModelAttributes>();
    if (result.rows.length === 0) return null;
    return (this as unknown as typeof Model).fromRow<T>(result.rows[0]);
  }

  static async findOrFail<T extends Model>(this: ModelStatic<T>, id: unknown): Promise<T> {
    const instance = await (this as unknown as typeof Model).find<T>(id as Parameters<typeof Model.find>[0]);
    if (!instance) {
      const table = (this as unknown as typeof Model).tableName;
      throw new Error(`${table} with id '${String(id)}' not found`);
    }
    return instance;
  }

  static async findBy<T extends Model>(
    this: ModelStatic<T>,
    conditions: Record<string, unknown>,
  ): Promise<T | null> {
    const adapter = (this as unknown as typeof Model).getAdapter();
    const table = (this as unknown as typeof Model).tableName;

    const qb = new QueryBuilder(adapter).select().from(table);
    for (const [col, val] of Object.entries(conditions)) {
      qb.where(col, val);
    }

    applySoftDeleteFilter(this as unknown as typeof Model, qb);
    qb.limit(1);

    const result = await qb.execute<ModelAttributes>();
    if (result.rows.length === 0) return null;
    return (this as unknown as typeof Model).fromRow<T>(result.rows[0]);
  }

  static async findAll<T extends Model>(
    this: ModelStatic<T>,
    conditions: Record<string, unknown> = {},
    options: FindOptions = {},
  ): Promise<T[]> {
    const adapter = (this as unknown as typeof Model).getAdapter();
    const table = (this as unknown as typeof Model).tableName;

    const qb = new QueryBuilder(adapter).select().from(table);
    for (const [col, val] of Object.entries(conditions)) {
      qb.where(col, val);
    }

    applySoftDeleteFilter(this as unknown as typeof Model, qb);

    if (options.orderBy) qb.orderBy(options.orderBy, options.orderDirection ?? 'ASC');
    if (options.limit !== undefined) qb.limit(options.limit);
    if (options.offset !== undefined) qb.offset(options.offset);

    const result = await qb.execute<ModelAttributes>();
    const instances = result.rows.map(row => (this as unknown as typeof Model).fromRow<T>(row));

    if (options.include && options.include.length > 0) {
      await (this as unknown as typeof Model).loadRelations(instances as Model[], options.include);
    }

    return instances;
  }

  static async count(conditions: Record<string, unknown> = {}): Promise<number> {
    const adapter = this.getAdapter();
    const qb = new QueryBuilder(adapter).select('COUNT(*) AS cnt').from(this.tableName);
    for (const [col, val] of Object.entries(conditions)) qb.where(col, val);
    applySoftDeleteFilter(this, qb);
    const result = await qb.execute<{ cnt: number }>();
    return Number(result.rows[0]?.cnt ?? 0);
  }

  static async exists(conditions: Record<string, unknown>): Promise<boolean> {
    return (await this.count(conditions)) > 0;
  }

  // ---------------------------------------------------------------------------
  // Static create
  // ---------------------------------------------------------------------------

  static async create<T extends Model>(
    this: ModelStatic<T>,
    data: ModelAttributes,
  ): Promise<T> {
    const ctor = this as unknown as typeof Model;
    const adapter = ctor.getAdapter();
    const table = ctor.tableName;

    let attrs = { ...data };

    // Apply beforeCreate hook
    if (ctor.hooks.beforeCreate) {
      attrs = (await ctor.hooks.beforeCreate(attrs)) as ModelAttributes;
    }

    // Add timestamps
    if (ctor.timestamps) {
      const now = new Date().toISOString();
      if (!attrs[ctor.createdAtColumn]) attrs[ctor.createdAtColumn] = now;
      if (!attrs[ctor.updatedAtColumn]) attrs[ctor.updatedAtColumn] = now;
    }

    const columns = Object.keys(attrs);
    const values = Object.values(attrs);
    const placeholders = columns.map(() => '?').join(', ');
    const colList = columns.map(c => `"${c}"`).join(', ');

    const result = await adapter.execute(
      `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`,
      values,
    );

    // Fetch the created row
    const pk = ctor.primaryKey;
    const pkValue = attrs[pk] ?? result.lastInsertId;
    const created = await ctor.find<T>(pkValue as Parameters<typeof Model.find>[0]);

    if (!created) {
      throw new Error(`Failed to retrieve created ${table} record`);
    }

    created._isNew = false;

    // Apply afterCreate hook
    if (ctor.hooks.afterCreate) {
      await ctor.hooks.afterCreate(created);
    }

    return created;
  }

  // ---------------------------------------------------------------------------
  // Instance update
  // ---------------------------------------------------------------------------

  async update(data: ModelAttributes): Promise<this> {
    const ctor = this.constructor as typeof Model;
    const adapter = ctor.getAdapter();
    const table = ctor.tableName;
    const pk = ctor.primaryKey;

    let attrs = { ...data };

    // Apply beforeUpdate hook
    if (ctor.hooks.beforeUpdate) {
      attrs = (await ctor.hooks.beforeUpdate(attrs)) as ModelAttributes;
    }

    // Update timestamps
    if (ctor.timestamps) {
      attrs[ctor.updatedAtColumn] = new Date().toISOString();
    }

    const setEntries = Object.entries(attrs);
    const setClauses = setEntries.map(([col]) => `"${col}" = ?`).join(', ');
    const values = [...setEntries.map(([, v]) => v), this.getPrimaryKey()];

    await adapter.execute(
      `UPDATE "${table}" SET ${setClauses} WHERE "${pk}" = ?`,
      values,
    );

    // Merge attrs into local state
    Object.assign(this._attributes, attrs);
    this._original = { ...this._attributes };

    // Apply afterUpdate hook
    if (ctor.hooks.afterUpdate) {
      await ctor.hooks.afterUpdate(this);
    }

    return this;
  }

  // ---------------------------------------------------------------------------
  // Instance delete
  // ---------------------------------------------------------------------------

  async delete(): Promise<void> {
    const ctor = this.constructor as typeof Model;
    const adapter = ctor.getAdapter();
    const table = ctor.tableName;
    const pk = ctor.primaryKey;

    // Apply beforeDelete hook
    if (ctor.hooks.beforeDelete) {
      await ctor.hooks.beforeDelete(this);
    }

    if (ctor.softDelete) {
      const now = new Date().toISOString();
      await adapter.execute(
        `UPDATE "${table}" SET "${ctor.deletedAtColumn}" = ? WHERE "${pk}" = ?`,
        [now, this.getPrimaryKey()],
      );
      this._attributes[ctor.deletedAtColumn] = now;
    } else {
      await adapter.execute(
        `DELETE FROM "${table}" WHERE "${pk}" = ?`,
        [this.getPrimaryKey()],
      );
    }

    // Apply afterDelete hook
    if (ctor.hooks.afterDelete) {
      await ctor.hooks.afterDelete(this);
    }
  }

  /** Hard delete even if softDelete is enabled. */
  async forceDelete(): Promise<void> {
    const ctor = this.constructor as typeof Model;
    const adapter = ctor.getAdapter();
    const table = ctor.tableName;
    const pk = ctor.primaryKey;

    await adapter.execute(
      `DELETE FROM "${table}" WHERE "${pk}" = ?`,
      [this.getPrimaryKey()],
    );
  }

  /** Restore a soft-deleted record. */
  async restore(): Promise<this> {
    const ctor = this.constructor as typeof Model;
    const adapter = ctor.getAdapter();
    const table = ctor.tableName;
    const pk = ctor.primaryKey;

    if (!ctor.softDelete) throw new Error(`${table} does not support soft delete`);

    await adapter.execute(
      `UPDATE "${table}" SET "${ctor.deletedAtColumn}" = NULL WHERE "${pk}" = ?`,
      [this.getPrimaryKey()],
    );
    this._attributes[ctor.deletedAtColumn] = null;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Save (insert or update)
  // ---------------------------------------------------------------------------

  async save(): Promise<this> {
    if (this._isNew) {
      const created = await (this.constructor as typeof Model).create(this._attributes);
      this._attributes = created._attributes;
      this._original = { ...this._attributes };
      this._isNew = false;
    } else {
      const dirty: ModelAttributes = {};
      for (const key of Object.keys(this._attributes)) {
        if (this._attributes[key] !== this._original[key]) {
          dirty[key] = this._attributes[key];
        }
      }
      if (Object.keys(dirty).length > 0) {
        await this.update(dirty);
      }
    }
    return this;
  }

  // ---------------------------------------------------------------------------
  // Relationships
  // ---------------------------------------------------------------------------

  static hasOne(target: string, foreignKey?: string, localKey?: string): RelationDefinition {
    return { type: 'hasOne', model: target, foreignKey: foreignKey ?? 'id', localKey: localKey ?? this.primaryKey };
  }

  static hasMany(target: string, foreignKey?: string, localKey?: string): RelationDefinition {
    return { type: 'hasMany', model: target, foreignKey: foreignKey ?? 'id', localKey: localKey ?? this.primaryKey };
  }

  static belongsTo(target: string, foreignKey?: string, localKey?: string): RelationDefinition {
    return { type: 'belongsTo', model: target, foreignKey: foreignKey ?? `${target.toLowerCase()}_id`, localKey: localKey ?? 'id' };
  }

  static belongsToMany(
    target: string,
    through: string,
    foreignKey?: string,
    otherKey?: string,
  ): RelationDefinition {
    return {
      type: 'belongsToMany',
      model: target,
      foreignKey: foreignKey ?? `${this.name.toLowerCase()}_id`,
      localKey: this.primaryKey,
      through,
      throughForeignKey: otherKey ?? `${target.toLowerCase()}_id`,
    };
  }

  // ---------------------------------------------------------------------------
  // Eager loading
  // ---------------------------------------------------------------------------

  static async loadRelations(instances: Model[], relationNames: string[]): Promise<void> {
    for (const relName of relationNames) {
      const def = this.relations[relName];
      if (!def) continue;

      const targetCtor = modelRegistry.get(def.model);
      if (!targetCtor) continue;

      const adapter = this.getAdapter();

      if (def.type === 'hasMany') {
        const localKey = def.localKey ?? this.primaryKey;
        const foreignKey = def.foreignKey;
        const ids = instances.map(i => i._attributes[localKey]);
        if (ids.length === 0) continue;

        const placeholders = ids.map(() => '?').join(', ');
        const result = await adapter.query<ModelAttributes>(
          `SELECT * FROM "${targetCtor.tableName}" WHERE "${foreignKey}" IN (${placeholders})`,
          ids,
        );

        const grouped = new Map<unknown, ModelAttributes[]>();
        for (const row of result.rows) {
          const key = row[foreignKey];
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key)!.push(row);
        }

        for (const inst of instances) {
          const rows = grouped.get(inst._attributes[localKey]) ?? [];
          inst._includes[relName] = rows.map(r => targetCtor.fromRow(r));
        }
      } else if (def.type === 'hasOne') {
        const localKey = def.localKey ?? this.primaryKey;
        const foreignKey = def.foreignKey;
        const ids = instances.map(i => i._attributes[localKey]);
        if (ids.length === 0) continue;

        const placeholders = ids.map(() => '?').join(', ');
        const result = await adapter.query<ModelAttributes>(
          `SELECT * FROM "${targetCtor.tableName}" WHERE "${foreignKey}" IN (${placeholders})`,
          ids,
        );

        const byKey = new Map<unknown, ModelAttributes>();
        for (const row of result.rows) {
          byKey.set(row[foreignKey], row);
        }

        for (const inst of instances) {
          const row = byKey.get(inst._attributes[localKey]);
          inst._includes[relName] = row ? targetCtor.fromRow(row) : null;
        }
      } else if (def.type === 'belongsTo') {
        const foreignKey = def.foreignKey;
        const localKey = def.localKey ?? 'id';
        const ids = instances.map(i => i._attributes[foreignKey]).filter(v => v != null);
        if (ids.length === 0) continue;

        const placeholders = ids.map(() => '?').join(', ');
        const result = await adapter.query<ModelAttributes>(
          `SELECT * FROM "${targetCtor.tableName}" WHERE "${localKey}" IN (${placeholders})`,
          ids,
        );

        const byKey = new Map<unknown, ModelAttributes>();
        for (const row of result.rows) {
          byKey.set(row[localKey], row);
        }

        for (const inst of instances) {
          const row = byKey.get(inst._attributes[foreignKey]);
          inst._includes[relName] = row ? targetCtor.fromRow(row) : null;
        }
      } else if (def.type === 'belongsToMany') {
        const through = def.through!;
        const foreignKey = def.foreignKey;
        const otherKey = def.throughForeignKey!;
        const localKey = def.localKey ?? this.primaryKey;
        const ids = instances.map(i => i._attributes[localKey]);
        if (ids.length === 0) continue;

        const placeholders = ids.map(() => '?').join(', ');
        const pivotResult = await adapter.query<Record<string, unknown>>(
          `SELECT * FROM "${through}" WHERE "${foreignKey}" IN (${placeholders})`,
          ids,
        );

        const targetIds = pivotResult.rows.map(r => r[otherKey]);
        if (targetIds.length === 0) {
          for (const inst of instances) inst._includes[relName] = [];
          continue;
        }

        const tPlaceholders = targetIds.map(() => '?').join(', ');
        const targetResult = await adapter.query<ModelAttributes>(
          `SELECT * FROM "${targetCtor.tableName}" WHERE "${targetCtor.primaryKey}" IN (${tPlaceholders})`,
          targetIds,
        );

        const targetMap = new Map(targetResult.rows.map(r => [r[targetCtor.primaryKey], r]));

        const grouped = new Map<unknown, Model[]>();
        for (const pivot of pivotResult.rows) {
          const localId = pivot[foreignKey];
          const targetRow = targetMap.get(pivot[otherKey]);
          if (!targetRow) continue;
          if (!grouped.has(localId)) grouped.set(localId, []);
          grouped.get(localId)!.push(targetCtor.fromRow(targetRow));
        }

        for (const inst of instances) {
          inst._includes[relName] = grouped.get(inst._attributes[localKey]) ?? [];
        }
      }
    }
  }

  /** Get an eagerly loaded relation result. */
  getRelation(name: string): Model | Model[] | null {
    return this._includes[name] ?? null;
  }

  // ---------------------------------------------------------------------------
  // Row factory (internal)
  // ---------------------------------------------------------------------------

  protected static fromRow<T extends Model>(row: ModelAttributes): T {
    const instance = new this(row) as T;
    instance._isNew = false;
    instance._original = { ...row };
    return instance;
  }

  // ---------------------------------------------------------------------------
  // Include helper (chainable finder)
  // ---------------------------------------------------------------------------

  static async include<T extends Model>(
    this: ModelStatic<T>,
    relationNames: string[],
    conditions: Record<string, unknown> = {},
  ): Promise<T[]> {
    return (this as unknown as typeof Model).findAll<T>(conditions, { include: relationNames });
  }

  // ---------------------------------------------------------------------------
  // withTrashed – find including soft-deleted
  // ---------------------------------------------------------------------------

  static async withTrashed<T extends Model>(
    this: ModelStatic<T>,
    conditions: Record<string, unknown> = {},
  ): Promise<T[]> {
    const ctor = this as unknown as typeof Model;
    const adapter = ctor.getAdapter();
    const qb = new QueryBuilder(adapter).select().from(ctor.tableName);
    for (const [col, val] of Object.entries(conditions)) qb.where(col, val);
    const result = await qb.execute<ModelAttributes>();
    return result.rows.map(row => ctor.fromRow<T>(row));
  }

  // ---------------------------------------------------------------------------
  // onlyTrashed – find only soft-deleted
  // ---------------------------------------------------------------------------

  static async onlyTrashed<T extends Model>(
    this: ModelStatic<T>,
    conditions: Record<string, unknown> = {},
  ): Promise<T[]> {
    const ctor = this as unknown as typeof Model;
    const adapter = ctor.getAdapter();
    const qb = new QueryBuilder(adapter)
      .select()
      .from(ctor.tableName)
      .whereNotNull(ctor.deletedAtColumn);
    for (const [col, val] of Object.entries(conditions)) qb.where(col, val);
    const result = await qb.execute<ModelAttributes>();
    return result.rows.map(row => ctor.fromRow<T>(row));
  }
}

// ---------------------------------------------------------------------------
// Type helpers
// ---------------------------------------------------------------------------

export type ModelStatic<T extends Model> = {
  new(attributes?: ModelAttributes): T;
  tableName: string;
  primaryKey: string;
  timestamps: boolean;
  createdAtColumn: string;
  updatedAtColumn: string;
  softDelete: boolean;
  deletedAtColumn: string;
  hooks: ModelHooks<T>;
  relations: Record<string, RelationDefinition>;
  configure(adapter: DatabaseAdapter): void;
  getAdapter(): DatabaseAdapter;
  find<U extends Model>(id: unknown): Promise<U | null>;
  findBy<U extends Model>(conditions: Record<string, unknown>): Promise<U | null>;
  findAll<U extends Model>(conditions?: Record<string, unknown>, options?: FindOptions): Promise<U[]>;
  create<U extends Model>(data: ModelAttributes): Promise<U>;
  count(conditions?: Record<string, unknown>): Promise<number>;
  exists(conditions: Record<string, unknown>): Promise<boolean>;
  fromRow<U extends Model>(row: ModelAttributes): U;
  loadRelations(instances: Model[], names: string[]): Promise<void>;
  [key: string]: unknown;
};

export interface FindOptions {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'ASC' | 'DESC';
  include?: string[];
}

// ---------------------------------------------------------------------------
// Soft delete filter helper
// ---------------------------------------------------------------------------

function applySoftDeleteFilter(ctor: typeof Model, qb: QueryBuilder): void {
  if (ctor.softDelete) {
    qb.whereNull(ctor.deletedAtColumn);
  }
}
