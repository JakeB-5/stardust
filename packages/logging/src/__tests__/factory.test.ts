/**
 * Tests for LoggerFactory
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { LoggerFactory, setDefaultFactory, getLogger, createLogger } from '../factory.js';
import { MemoryTransport } from '../transports/memory.js';
import { Logger } from '../logger.js';

describe('LoggerFactory', () => {
  let factory: LoggerFactory;
  let transport: MemoryTransport;

  beforeEach(() => {
    transport = new MemoryTransport();
    factory = new LoggerFactory({
      defaultLevel: 'debug',
      transports: [transport],
    });
  });

  it('createLogger returns a Logger instance', () => {
    const logger = factory.createLogger('myapp');
    expect(logger).toBeInstanceOf(Logger);
  });

  it('created logger has specified name', () => {
    const logger = factory.createLogger('service-a');
    expect(logger.name).toBe('service-a');
  });

  it('created logger uses default level', () => {
    const logger = factory.createLogger('test');
    expect(logger.getLevel()).toBe('debug');
  });

  it('created logger uses global transports', () => {
    const logger = factory.createLogger('test');
    logger.info('hello');
    expect(transport.length).toBe(1);
  });

  it('createLogger respects per-logger level override', () => {
    const logger = factory.createLogger('test', { level: 'error' });
    logger.debug('filtered');
    expect(transport.length).toBe(0);
    logger.error('logged');
    expect(transport.length).toBe(1);
  });

  it('getLogger returns existing logger', () => {
    const l1 = factory.createLogger('shared');
    const l2 = factory.getLogger('shared');
    expect(l1).toBe(l2);
  });

  it('getLogger creates new logger if not found', () => {
    const logger = factory.getLogger('new-logger');
    expect(logger).toBeInstanceOf(Logger);
    expect(logger.name).toBe('new-logger');
  });

  it('getLoggerNames lists all registered loggers', () => {
    factory.createLogger('a');
    factory.createLogger('b');
    const names = factory.getLoggerNames();
    expect(names).toContain('a');
    expect(names).toContain('b');
  });

  it('has() returns true for registered loggers', () => {
    factory.createLogger('exists');
    expect(factory.has('exists')).toBe(true);
    expect(factory.has('does-not-exist')).toBe(false);
  });

  it('addGlobalTransport adds transport to all existing loggers', () => {
    const logger = factory.createLogger('test');
    const extra = new MemoryTransport();
    factory.addGlobalTransport(extra);
    logger.info('both transports');
    expect(transport.length).toBe(1);
    expect(extra.length).toBe(1);
  });

  it('removeGlobalTransport removes from all loggers', () => {
    const logger = factory.createLogger('test');
    factory.removeGlobalTransport(transport);
    logger.info('no transport');
    expect(transport.length).toBe(0);
  });

  it('setDefaultLevel changes level for new loggers', () => {
    factory.setDefaultLevel('warn');
    const logger = factory.createLogger('new');
    expect(logger.getLevel()).toBe('warn');
  });

  it('getDefaultLevel returns current default', () => {
    expect(factory.getDefaultLevel()).toBe('debug');
    factory.setDefaultLevel('error');
    expect(factory.getDefaultLevel()).toBe('error');
  });

  it('close flushes and clears loggers', async () => {
    factory.createLogger('a');
    factory.createLogger('b');
    await factory.close();
    expect(factory.getLoggerNames()).toHaveLength(0);
  });

  describe('module-level helpers', () => {
    beforeEach(() => {
      const t = new MemoryTransport();
      setDefaultFactory(new LoggerFactory({ transports: [t] }));
    });

    it('createLogger uses default factory', () => {
      const l = createLogger('module-test');
      expect(l).toBeInstanceOf(Logger);
      expect(l.name).toBe('module-test');
    });

    it('getLogger uses default factory', () => {
      const l1 = createLogger('shared');
      const l2 = getLogger('shared');
      expect(l1).toBe(l2);
    });
  });
});
