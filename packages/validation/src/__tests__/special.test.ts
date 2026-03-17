/**
 * Tests for special schema types: Any, Unknown, Never, Void, Lazy, Custom, InstanceOf
 */

import { describe, it, expect } from 'vitest';
import { s } from '../utils.js';
import { ValidationError } from '../schema.js';
import {
  AnySchema,
  UnknownSchema,
  NeverSchema,
  VoidSchema,
  NullSchema,
  UndefinedSchema,
  LazySchema,
  PipelineSchema,
  CustomSchema,
  InstanceOfSchema,
} from '../special.js';

// ---------------------------------------------------------------------------
// AnySchema
// ---------------------------------------------------------------------------

describe('AnySchema', () => {
  it('accepts any value', () => {
    expect(s.any().parse('string')).toBe('string');
    expect(s.any().parse(42)).toBe(42);
    expect(s.any().parse(null)).toBeNull();
    expect(s.any().parse(undefined)).toBeUndefined();
    expect(s.any().parse({})).toEqual({});
    expect(s.any().parse([])).toEqual([]);
    expect(s.any().parse(true)).toBe(true);
  });

  it('always validates as true', () => {
    expect(s.any().validate('anything')).toBe(true);
    expect(s.any().validate(null)).toBe(true);
    expect(s.any().validate(undefined)).toBe(true);
  });

  it('is an instance of AnySchema', () => {
    expect(s.any()).toBeInstanceOf(AnySchema);
  });
});

// ---------------------------------------------------------------------------
// UnknownSchema
// ---------------------------------------------------------------------------

describe('UnknownSchema', () => {
  it('accepts any value', () => {
    expect(s.unknown().parse(42)).toBe(42);
    expect(s.unknown().parse('hello')).toBe('hello');
    expect(s.unknown().parse(null)).toBeNull();
    expect(s.unknown().parse(undefined)).toBeUndefined();
  });

  it('is an instance of UnknownSchema', () => {
    expect(s.unknown()).toBeInstanceOf(UnknownSchema);
  });
});

// ---------------------------------------------------------------------------
// NeverSchema
// ---------------------------------------------------------------------------

describe('NeverSchema', () => {
  it('always fails', () => {
    expect(() => s.never().parse('anything')).toThrow(ValidationError);
    expect(() => s.never().parse(null)).toThrow(ValidationError);
    expect(() => s.never().parse(undefined)).toThrow(ValidationError);
    expect(() => s.never().parse(42)).toThrow(ValidationError);
  });

  it('safeParse always returns failure', () => {
    const result = s.never().safeParse('hello');
    expect(result.success).toBe(false);
  });

  it('is an instance of NeverSchema', () => {
    expect(s.never()).toBeInstanceOf(NeverSchema);
  });
});

// ---------------------------------------------------------------------------
// VoidSchema
// ---------------------------------------------------------------------------

describe('VoidSchema', () => {
  it('accepts undefined', () => {
    expect(s.void().parse(undefined)).toBeUndefined();
  });

  it('rejects non-undefined values', () => {
    expect(() => s.void().parse(null)).toThrow(ValidationError);
    expect(() => s.void().parse('')).toThrow(ValidationError);
    expect(() => s.void().parse(0)).toThrow(ValidationError);
  });

  it('is an instance of VoidSchema', () => {
    expect(s.void()).toBeInstanceOf(VoidSchema);
  });
});

// ---------------------------------------------------------------------------
// NullSchema
// ---------------------------------------------------------------------------

describe('NullSchema', () => {
  it('accepts null', () => {
    expect(s.null().parse(null)).toBeNull();
  });

  it('rejects non-null values', () => {
    expect(() => s.null().parse(undefined)).toThrow(ValidationError);
    expect(() => s.null().parse('')).toThrow(ValidationError);
    expect(() => s.null().parse(0)).toThrow(ValidationError);
  });

  it('is an instance of NullSchema', () => {
    expect(s.null()).toBeInstanceOf(NullSchema);
  });
});

// ---------------------------------------------------------------------------
// UndefinedSchema
// ---------------------------------------------------------------------------

describe('UndefinedSchema', () => {
  it('accepts undefined', () => {
    expect(s.undefined().parse(undefined)).toBeUndefined();
  });

  it('rejects non-undefined values', () => {
    expect(() => s.undefined().parse(null)).toThrow(ValidationError);
    expect(() => s.undefined().parse('')).toThrow(ValidationError);
    expect(() => s.undefined().parse(0)).toThrow(ValidationError);
  });

  it('is an instance of UndefinedSchema', () => {
    expect(s.undefined()).toBeInstanceOf(UndefinedSchema);
  });
});

// ---------------------------------------------------------------------------
// LazySchema
// ---------------------------------------------------------------------------

describe('LazySchema', () => {
  it('resolves the schema lazily', () => {
    const schema = s.lazy(() => s.string());
    expect(schema.parse('hello')).toBe('hello');
    expect(() => schema.parse(42)).toThrow(ValidationError);
  });

  it('supports recursive types', () => {
    type TreeNode = {
      value: number;
      children: TreeNode[];
    };

    const treeSchema: LazySchema<TreeNode> = s.lazy(() =>
      s.object({
        value: s.number(),
        children: s.array(treeSchema),
      })
    );

    const tree = {
      value: 1,
      children: [
        { value: 2, children: [] },
        { value: 3, children: [{ value: 4, children: [] }] },
      ],
    };

    expect(treeSchema.parse(tree)).toEqual(tree);
  });

  it('validates nested recursive structure', () => {
    type TreeNode = { value: number; children: TreeNode[] };
    const treeSchema: LazySchema<TreeNode> = s.lazy(() =>
      s.object({ value: s.number(), children: s.array(treeSchema) })
    );

    const badTree = {
      value: 'notanumber',
      children: [],
    };

    const result = treeSchema.safeParse(badTree);
    expect(result.success).toBe(false);
  });

  it('is an instance of LazySchema', () => {
    expect(s.lazy(() => s.string())).toBeInstanceOf(LazySchema);
  });
});

// ---------------------------------------------------------------------------
// PipelineSchema
// ---------------------------------------------------------------------------

describe('PipelineSchema', () => {
  it('creates a pipeline from a schema', () => {
    const pipeline = s.pipeline(s.string());
    expect(pipeline.parse('hello')).toBe('hello');
  });

  it('chains additional stages', () => {
    const pipeline = s.pipeline(s.string()).pipe(s.string().min(3));
    expect(pipeline.parse('hello')).toBe('hello');
    expect(() => pipeline.parse('ab')).toThrow(ValidationError);
  });

  it('passes value through all stages', () => {
    const pipeline = s
      .pipeline(s.string())
      .pipe(s.string().trim() as unknown as import('../schema.js').Schema<string>)
      .pipe(s.string().min(1));
    expect(pipeline.parse('  hi  ')).toBe('hi');
  });

  it('is an instance of PipelineSchema', () => {
    expect(s.pipeline(s.string())).toBeInstanceOf(PipelineSchema);
  });
});

// ---------------------------------------------------------------------------
// CustomSchema
// ---------------------------------------------------------------------------

describe('CustomSchema', () => {
  it('accepts values that pass the validator', () => {
    const isEvenNumber = s.custom<number>(
      (val) => typeof val === 'number' && val % 2 === 0
    );
    expect(isEvenNumber.parse(4)).toBe(4);
    expect(isEvenNumber.parse(0)).toBe(0);
  });

  it('rejects values that fail the validator (returns false)', () => {
    const isEvenNumber = s.custom<number>(
      (val) => typeof val === 'number' && val % 2 === 0
    );
    expect(() => isEvenNumber.parse(3)).toThrow(ValidationError);
    expect(() => isEvenNumber.parse('four')).toThrow(ValidationError);
  });

  it('allows validator to add issues directly via ctx', () => {
    const schema = s.custom<string>((val, ctx) => {
      if (typeof val !== 'string') {
        ctx.addIssue({ code: 'invalid_type', message: 'Must be a string' });
      } else if (val.length < 3) {
        ctx.addIssue({ code: 'too_small', message: 'Too short' });
      }
    });
    expect(schema.parse('hello')).toBe('hello');
    const r1 = schema.safeParse(42);
    expect(r1.success).toBe(false);
    if (!r1.success) expect(r1.error.issues[0]?.message).toBe('Must be a string');
    const r2 = schema.safeParse('ab');
    expect(r2.success).toBe(false);
    if (!r2.success) expect(r2.error.issues[0]?.message).toBe('Too short');
  });

  it('is an instance of CustomSchema', () => {
    expect(s.custom(() => true)).toBeInstanceOf(CustomSchema);
  });
});

// ---------------------------------------------------------------------------
// InstanceOfSchema
// ---------------------------------------------------------------------------

describe('InstanceOfSchema', () => {
  class Animal {
    constructor(public name: string) {}
  }
  class Dog extends Animal {
    bark() { return 'woof'; }
  }

  it('accepts instances of the class', () => {
    const schema = s.instanceOf(Animal);
    const dog = new Dog('Rex');
    expect(schema.parse(dog)).toBe(dog);
  });

  it('accepts instances of subclass', () => {
    const schema = s.instanceOf(Animal);
    const dog = new Dog('Rex');
    expect(schema.parse(dog)).toBe(dog);
  });

  it('rejects non-instances', () => {
    const schema = s.instanceOf(Animal);
    expect(() => schema.parse({ name: 'Rex' })).toThrow(ValidationError);
    expect(() => schema.parse('Rex')).toThrow(ValidationError);
    expect(() => schema.parse(null)).toThrow(ValidationError);
  });

  it('rejects instances of unrelated class', () => {
    class Cat {}
    const schema = s.instanceOf(Dog);
    expect(() => schema.parse(new Cat())).toThrow(ValidationError);
  });

  it('is an instance of InstanceOfSchema', () => {
    expect(s.instanceOf(Date)).toBeInstanceOf(InstanceOfSchema);
  });

  it('works with built-in classes like Date and RegExp', () => {
    const dateSchema = s.instanceOf(Date);
    const d = new Date();
    expect(dateSchema.parse(d)).toBe(d);
    expect(() => dateSchema.parse('2024-01-01')).toThrow(ValidationError);

    const regexSchema = s.instanceOf(RegExp);
    const r = /hello/;
    expect(regexSchema.parse(r)).toBe(r);
  });
});
