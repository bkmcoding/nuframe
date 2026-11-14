import { describe, it, expect } from 'vitest';
import { classifyLine, shouldDisplayLine, type LogCategory } from '../src/client/filterEngine';

describe('filterEngine', () => {
  describe('classifyLine', () => {
    it('classifies warnings accurately', () => {
      expect(classifyLine('[Server thread/WARN]: Can\'t keep up! Is the server overloaded?')).toBe('warn');
      expect(classifyLine('[12:00:00 WARN] [Plugin]: Plugin is using a deprecated API')).toBe('warn');
      expect(classifyLine('WARNING: disk space is low')).toBe('warn');
    });

    it('classifies errors and exceptions accurately', () => {
      expect(classifyLine('[Server thread/ERROR]: Encountered an unexpected exception')).toBe('error');
      expect(classifyLine('Exception in thread \"Server thread\" java.lang.NullPointerException')).toBe('error');
      expect(classifyLine('[FATAL] Failed to start server')).toBe('error');
      expect(classifyLine('Error: listen EADDRINUSE 0.0.0.0:25565')).toBe('error');
    });

    it('classifies in-game chat messages accurately', () => {
      expect(classifyLine('[Chat] <Alex> Hello everyone!')).toBe('chat');
      expect(classifyLine('<Steve> Has anyone seen diamonds?')).toBe('chat');
      expect(classifyLine('[Async Chat Thread - #0/INFO]: <Herobrine> I am watching you')).toBe('chat');
      expect(classifyLine('[Server thread/INFO]: [Notch: Set time to 0]')).toBe('chat');
    });

    it('classifies general information lines as all', () => {
      expect(classifyLine('[Server thread/INFO]: Done (3.421s)! For help, type \"help\"')).toBe('all');
      expect(classifyLine('Loading libraries, please wait...')).toBe('all');
      expect(classifyLine('[12:00:00 INFO]: Preparing start region for dimension minecraft:overworld')).toBe('all');
    });
  });

  describe('shouldDisplayLine', () => {
    it('displays all lines when filter is all or All', () => {
      expect(shouldDisplayLine('all', 'all')).toBe(true);
      expect(shouldDisplayLine('chat', 'all')).toBe(true);
      expect(shouldDisplayLine('warn', 'All')).toBe(true);
      expect(shouldDisplayLine('error', 'ALL')).toBe(true);
    });

    it('filters chat lines correctly', () => {
      expect(shouldDisplayLine('chat', 'chat')).toBe(true);
      expect(shouldDisplayLine('chat', 'Chat')).toBe(true);
      expect(shouldDisplayLine('all', 'chat')).toBe(false);
      expect(shouldDisplayLine('warn', 'chat')).toBe(false);
      expect(shouldDisplayLine('error', 'chat')).toBe(false);
    });

    it('filters warning lines correctly', () => {
      expect(shouldDisplayLine('warn', 'warn')).toBe(true);
      expect(shouldDisplayLine('warn', 'Warnings')).toBe(true);
      expect(shouldDisplayLine('all', 'warn')).toBe(false);
      expect(shouldDisplayLine('chat', 'warn')).toBe(false);
      expect(shouldDisplayLine('error', 'Warnings')).toBe(false);
    });

    it('filters error lines correctly', () => {
      expect(shouldDisplayLine('error', 'error')).toBe(true);
      expect(shouldDisplayLine('error', 'Errors')).toBe(true);
      expect(shouldDisplayLine('all', 'error')).toBe(false);
      expect(shouldDisplayLine('chat', 'Errors')).toBe(false);
      expect(shouldDisplayLine('warn', 'error')).toBe(false);
    });
  });
});
