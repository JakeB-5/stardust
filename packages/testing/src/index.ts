// @stardust/testing - Testing utilities, fixtures, and mocking helpers

export { assert, setUpdateSnapshots, AssertionError } from './assertions.js';
export { benchmark, benchmarkSuite, formatBenchmarkTable, BenchmarkRunner } from './benchmark.js';
export { TestDatabase, createTestDatabase, insertRow } from './database.js';
export { FixtureManager, fake, fixtures } from './fixtures.js';
export { RequestBuilder, TestResponseWrapper, TestClient, createTestClient, withTestClient } from './http.js';
export { TestSuite, skipIf, onlyIf, withRetry, withTimeout } from './lifecycle.js';
export { mock, createMockFn, deepEqual } from './mock.js';
export { SnapshotManager, snapshots } from './snapshot.js';
export type {
  MockCall,
  MockFunction,
  FixtureFactory,
  FixtureDefinition,
  AssertionOptions,
  EventuallyOptions,
  SnapshotOptions,
  BenchmarkOptions,
  BenchmarkResult,
  TestRequestOptions,
  HttpMethod,
  TestDatabaseOptions,
  FakeTimer,
  LifecycleHookFn,
  TestSuiteOptions,
  RunResult,
  SuiteResult,
} from './types.js';
