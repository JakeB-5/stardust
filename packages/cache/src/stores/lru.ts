/**
 * @stardust/cache - LRU Cache
 *
 * O(1) Least-Recently-Used cache backed by a doubly-linked list + Map.
 * Used internally by MemoryStore.
 */

// ---------------------------------------------------------------------------
// Node
// ---------------------------------------------------------------------------

interface LRUNode<K, V> {
  key: K;
  value: V;
  prev: LRUNode<K, V> | null;
  next: LRUNode<K, V> | null;
}

function makeNode<K, V>(key: K, value: V): LRUNode<K, V> {
  return { key, value, prev: null, next: null };
}

// ---------------------------------------------------------------------------
// LRUCache
// ---------------------------------------------------------------------------

export type EvictionCallback<K, V> = (key: K, value: V) => void;

export interface LRUCacheOptions<K, V> {
  /** Maximum number of entries. Must be >= 1. */
  maxSize: number;
  /** Called when an entry is evicted (either by capacity or explicit delete). */
  onEvict?: EvictionCallback<K, V>;
}

/**
 * Doubly-linked list + Map LRU cache with O(1) get, set, delete.
 *
 * The head sentinel's `next` points to the most-recently-used entry.
 * The tail sentinel's `prev` points to the least-recently-used entry.
 */
export class LRUCache<K, V> {
  private readonly map: Map<K, LRUNode<K, V>>;
  private maxSize: number;
  private readonly onEvict: EvictionCallback<K, V> | undefined;

  // Sentinel nodes — never hold real data
  private readonly head: LRUNode<K, V>; // MRU side
  private readonly tail: LRUNode<K, V>; // LRU side

  constructor(options: LRUCacheOptions<K, V>) {
    if (options.maxSize < 1) {
      throw new RangeError(`LRUCache maxSize must be >= 1, got ${options.maxSize}`);
    }
    this.maxSize = options.maxSize;
    this.onEvict = options.onEvict;
    this.map = new Map();

    // Use type assertion for sentinels — key/value are never accessed
    this.head = { key: null as unknown as K, value: null as unknown as V, prev: null, next: null };
    this.tail = { key: null as unknown as K, value: null as unknown as V, prev: null, next: null };
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Number of entries currently stored. */
  get size(): number {
    return this.map.size;
  }

  /**
   * Retrieve a value and mark it as most-recently-used.
   * Returns undefined if the key is not present.
   */
  get(key: K): V | undefined {
    const node = this.map.get(key);
    if (!node) return undefined;
    this.moveToFront(node);
    return node.value;
  }

  /**
   * Retrieve a value WITHOUT updating recency order.
   */
  peek(key: K): V | undefined {
    return this.map.get(key)?.value;
  }

  /**
   * Store a key-value pair. If the cache is full the LRU entry is evicted.
   * Updating an existing key moves it to the MRU position.
   */
  set(key: K, value: V): void {
    const existing = this.map.get(key);
    if (existing) {
      existing.value = value;
      this.moveToFront(existing);
      return;
    }

    // Evict LRU if at capacity
    if (this.map.size >= this.maxSize) {
      this.evictLru();
    }

    const node = makeNode(key, value);
    this.map.set(key, node);
    this.insertAtFront(node);
  }

  /**
   * Returns true if the key exists.
   */
  has(key: K): boolean {
    return this.map.has(key);
  }

  /**
   * Remove a key from the cache.
   * Returns true if the key existed.
   */
  delete(key: K): boolean {
    const node = this.map.get(key);
    if (!node) return false;
    this.removeNode(node);
    this.map.delete(key);
    this.onEvict?.(node.key, node.value);
    return true;
  }

  /**
   * Remove all entries.
   */
  clear(): void {
    if (this.onEvict) {
      for (const node of this.map.values()) {
        this.onEvict(node.key, node.value);
      }
    }
    this.map.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  /**
   * Iterate over entries from MRU to LRU.
   */
  forEach(fn: (value: V, key: K, cache: this) => void): void {
    let node = this.head.next!;
    while (node !== this.tail) {
      const next = node.next!;
      fn(node.value, node.key, this);
      node = next;
    }
  }

  /**
   * Return all keys from MRU to LRU order.
   */
  keys(): K[] {
    const result: K[] = [];
    let node = this.head.next!;
    while (node !== this.tail) {
      result.push(node.key);
      node = node.next!;
    }
    return result;
  }

  /**
   * Return all values from MRU to LRU order.
   */
  values(): V[] {
    const result: V[] = [];
    let node = this.head.next!;
    while (node !== this.tail) {
      result.push(node.value);
      node = node.next!;
    }
    return result;
  }

  /**
   * Return all [key, value] pairs from MRU to LRU order.
   */
  entries(): [K, V][] {
    const result: [K, V][] = [];
    let node = this.head.next!;
    while (node !== this.tail) {
      result.push([node.key, node.value]);
      node = node.next!;
    }
    return result;
  }

  /**
   * Change the maximum capacity.
   * If newMax < current size, the excess LRU entries are evicted.
   */
  resize(newMax: number): void {
    if (newMax < 1) {
      throw new RangeError(`LRUCache maxSize must be >= 1, got ${newMax}`);
    }
    this.maxSize = newMax;
    while (this.map.size > this.maxSize) {
      this.evictLru();
    }
  }

  /**
   * Return the current max capacity.
   */
  get capacity(): number {
    return this.maxSize;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private insertAtFront(node: LRUNode<K, V>): void {
    node.prev = this.head;
    node.next = this.head.next;
    this.head.next!.prev = node;
    this.head.next = node;
  }

  private removeNode(node: LRUNode<K, V>): void {
    node.prev!.next = node.next;
    node.next!.prev = node.prev;
  }

  private moveToFront(node: LRUNode<K, V>): void {
    this.removeNode(node);
    this.insertAtFront(node);
  }

  private evictLru(): void {
    const lru = this.tail.prev;
    if (!lru || lru === this.head) return; // empty
    this.removeNode(lru);
    this.map.delete(lru.key);
    this.onEvict?.(lru.key, lru.value);
  }
}
