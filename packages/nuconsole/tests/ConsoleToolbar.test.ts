import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { ConsoleToolbar } from '../src/client/ConsoleToolbar';

describe('ConsoleToolbar component', () => {
  it('exports ConsoleToolbar function', () => {
    expect(typeof ConsoleToolbar).toBe('function');
  });
});
