/**
 * Tests for core Logger functionality
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Logger } from '../logger.js';
import { MemoryTransport } from '../transports/memory.js';
import { LogLevel } from '../types.js';

function makeLogger(level = 'debug' as const) {
  const transport = new MemoryTransport();
  const logger = new Logger({ name: 'test', level, transports: [transport] });
  return { logger, transport };
}

describe('Logger', () => {
  describe('construction', () => {
    it('creates a logger with default options', () => {
      const logger = new Logger();
      expect(logger.name).toBe('root');
      expect(logger.getLevel()).toBe('info');
    });

    it('creates a logger with custom name', () => {
      const logger = new Logger({ name: 'myapp' });
      expect(logger.name).toBe('myapp');
    });

    it('respects provided level', () => {
      const logger = new Logger({ level: 'warn' });
      expect(logger.getLevel()).toBe('warn');
    });
  });

  describe('log methods', () => {
    it('logs trace messages', () => {
      const { logger, transport } = makeLogger('trace');
      logger.trace('trace msg');
      expect(transport.length).toBe(1);
      expect(transport.getEntries()[0]!.levelName).toBe('trace');
      expect(transport.getEntries()[0]!.message).toBe('trace msg');
    });

    it('logs debug messages', () => {
      const { logger, transport } = makeLogger('debug');
      logger.debug('debug msg');
      expect(transport.length).toBe(1);
      expect(transport.getEntries()[0]!.levelName).toBe('debug');
    });

    it('logs info messages', () => {
      const { logger, transport } = makeLogger('info');
      logger.info('info msg');
      expect(transport.length).toBe(1);
      expect(transport.getEntries()[0]!.levelName).toBe('info');
    });

    it('logs warn messages', () => {
      const { logger, transport } = makeLogger();
      logger.warn('warn msg');
      expect(transport.getEntries()[0]!.levelName).toBe('warn');
    });

    it('logs error messages', () => {
      const { logger, transport } = makeLogger();
      logger.error('error msg');
      expect(transport.getEntries()[0]!.levelName).toBe('error');
    });

    it('logs fatal messages', () => {
      const { logger, transport } = makeLogger();
      logger.fatal('fatal msg');
      expect(transport.getEntries()[0]!.levelName).toBe('fatal');
    });

    it('attaches structured data to entries', () => {
      const { logger, transport } = makeLogger();
      logger.info('with data', { userId: 42, action: 'login' });
      const entry = transport.getEntries()[0]!;
      expect(entry.data).toMatchObject({ userId: 42, action: 'login' });
    });

    it('works without data argument', () => {
      const { logger, transport } = makeLogger();
      logger.info('no data');
      const entry = transport.getEntries()[0]!;
      expect(entry.message).toBe('no data');
    });
  });

  describe('level filtering', () => {
    it('does not log below current level', () => {
      const { logger, transport } = makeLogger('warn');
      logger.debug('filtered');
      logger.info('also filtered');
      expect(transport.length).toBe(0);
    });

    it('logs at exactly the current level', () => {
      const { logger, transport } = makeLogger('warn');
      logger.warn('at level');
      expect(transport.length).toBe(1);
    });

    it('logs above current level', () => {
      const { logger, transport } = makeLogger('warn');
      logger.error('above level');
      logger.fatal('also above');
      expect(transport.length).toBe(2);
    });

    it('isLevelEnabled returns correct boolean', () => {
      const { logger } = makeLogger('info');
      expect(logger.isLevelEnabled('trace')).toBe(false);
      expect(logger.isLevelEnabled('debug')).toBe(false);
      expect(logger.isLevelEnabled('info')).toBe(true);
      expect(logger.isLevelEnabled('warn')).toBe(true);
      expect(logger.isLevelEnabled('error')).toBe(true);
      expect(logger.isLevelEnabled('fatal')).toBe(true);
    });

    it('setLevel changes the log level dynamically', () => {
      const { logger, transport } = makeLogger('info');
      logger.debug('before change'); // filtered
      logger.setLevel('debug');
      logger.debug('after change'); // should log
      expect(transport.length).toBe(1);
      expect(transport.getEntries()[0]!.message).toBe('after change');
    });

    it('silent() disables all output', () => {
      const { logger, transport } = makeLogger('trace');
      logger.silent();
      logger.trace('silenced');
      logger.fatal('also silenced');
      expect(transport.length).toBe(0);
    });

    it('getLevel returns current level name', () => {
      const { logger } = makeLogger('error');
      expect(logger.getLevel()).toBe('error');
      logger.setLevel('trace');
      expect(logger.getLevel()).toBe('trace');
    });
  });

  describe('entry fields', () => {
    it('entry has timestamp in ISO format', () => {
      const { logger, transport } = makeLogger();
      logger.info('ts test');
      const ts = transport.getEntries()[0]!.timestamp;
      expect(() => new Date(ts)).not.toThrow();
      expect(typeof ts).toBe('string');
      expect(ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('entry has pid', () => {
      const { logger, transport } = makeLogger();
      logger.info('pid test');
      expect(transport.getEntries()[0]!.pid).toBe(process.pid);
    });

    it('entry has hostname', () => {
      const { logger, transport } = makeLogger();
      logger.info('host test');
      expect(typeof transport.getEntries()[0]!.hostname).toBe('string');
      expect(transport.getEntries()[0]!.hostname.length).toBeGreaterThan(0);
    });

    it('entry has logger name', () => {
      const { logger, transport } = makeLogger();
      logger.info('name test');
      expect(transport.getEntries()[0]!.name).toBe('test');
    });

    it('entry has numeric level', () => {
      const { logger, transport } = makeLogger();
      logger.info('level num');
      expect(transport.getEntries()[0]!.level).toBe(LogLevel.Info);
    });
  });

  describe('child logger', () => {
    it('inherits parent level', () => {
      const { logger, transport } = makeLogger('warn');
      const child = logger.child({ module: 'auth' });
      child.info('should be filtered');
      expect(transport.length).toBe(0);
    });

    it('shares parent transports', () => {
      const { logger, transport } = makeLogger();
      const child = logger.child({ module: 'auth' });
      child.info('from child');
      expect(transport.length).toBe(1);
    });

    it('attaches bindings to every entry', () => {
      const { logger, transport } = makeLogger();
      const child = logger.child({ module: 'auth', version: 2 });
      child.info('msg');
      const entry = transport.getEntries()[0]!;
      expect(entry.bindings).toMatchObject({ module: 'auth', version: 2 });
    });

    it('merges parent and child bindings', () => {
      const { logger, transport } = makeLogger();
      const child1 = logger.child({ a: 1 });
      const child2 = child1.child({ b: 2 });
      child2.info('nested child');
      const entry = transport.getEntries()[0]!;
      expect(entry.bindings).toMatchObject({ a: 1, b: 2 });
    });

    it('child bindings override parent bindings on conflict', () => {
      const { logger, transport } = makeLogger();
      const child1 = logger.child({ x: 'parent' });
      const child2 = child1.child({ x: 'child' });
      child2.info('override');
      const entry = transport.getEntries()[0]!;
      expect(entry.bindings!['x']).toBe('child');
    });
  });

  describe('transport management', () => {
    it('addTransport adds a transport', () => {
      const logger = new Logger({ name: 'test', level: 'debug' });
      const t = new MemoryTransport();
      logger.addTransport(t);
      logger.info('added');
      expect(t.length).toBe(1);
    });

    it('removeTransport removes a transport', () => {
      const { logger, transport } = makeLogger();
      logger.removeTransport(transport);
      logger.info('removed');
      expect(transport.length).toBe(0);
    });

    it('getTransports returns copy of transport list', () => {
      const { logger, transport } = makeLogger();
      const list = logger.getTransports();
      expect(list).toHaveLength(1);
      expect(list[0]).toBe(transport);
      // Mutating the returned list should not affect the logger
      list.splice(0);
      expect(logger.getTransports()).toHaveLength(1);
    });

    it('does not throw if transport.log throws', () => {
      const transport = new MemoryTransport();
      vi.spyOn(transport, 'log').mockImplementation(() => { throw new Error('boom'); });
      const logger = new Logger({ name: 'test', level: 'debug', transports: [transport] });
      expect(() => logger.info('safe')).not.toThrow();
    });

    it('still logs to subsequent transports if one throws', () => {
      const badTransport = new MemoryTransport();
      const goodTransport = new MemoryTransport();
      vi.spyOn(badTransport, 'log').mockImplementation(() => { throw new Error('bad'); });
      const logger = new Logger({ name: 'test', level: 'debug', transports: [badTransport, goodTransport] });
      logger.info('test');
      expect(goodTransport.length).toBe(1);
    });
  });
});
