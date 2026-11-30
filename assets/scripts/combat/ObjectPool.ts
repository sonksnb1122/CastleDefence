/**
 * Reuse of battle objects (enemies, projectiles, texts, effect sprites): a finished object keeps its (hidden) node
 * and goes back to its pool; the next one is taken from the pool instead of making a new node. Making and
 * destroying nodes during a wave costs much more than hiding and showing them.
 */
export class ObjectPool<T> {
    private free: T[] = [];

    /** `create` makes a new object when the pool is empty. */
    constructor(private create: () => T) {}

    /** An object of the pool, or a new one. */
    take(): T { return this.free.length > 0 ? this.free.pop()! : this.create(); }

    /** Gives a finished object back (its node hidden by the caller). */
    release(o: T) { this.free.push(o); }

    /** The objects waiting in the pool. */
    get idle(): readonly T[] { return this.free; }

    /** Empties the pool and returns what it held (the caller destroys their nodes). */
    drain(): T[] { const a = this.free; this.free = []; return a; }
}
