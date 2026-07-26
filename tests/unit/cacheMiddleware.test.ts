import { EventEmitter } from 'node:events';

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  apiCache,
  cacheMiddleware,
  requestDeduplication,
} from '../../server/cache';

interface FakeResponse extends Response {
  body?: unknown;
}

function requestFor(
  path: string,
  headers: Record<string, string> = {},
): Request {
  return {
    method: 'GET',
    path,
    originalUrl: path,
    url: path,
    query: {},
    headers,
  } as unknown as Request;
}

function responseFor(): FakeResponse {
  const headers = new Map<string, string | string[]>();
  const response = {
    statusCode: 200,
    body: undefined as unknown,
    set(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return response;
    },
    setHeader(name: string, value: string | string[]) {
      headers.set(name.toLowerCase(), value);
      return response;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    json: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    }),
  };

  return response as unknown as FakeResponse;
}

function serve(
  request: Request,
  response: FakeResponse,
  body: unknown,
  configure?: (response: FakeResponse) => void,
) {
  const next = vi.fn(() => {
    configure?.(response);
    response.json(body);
  }) as unknown as NextFunction;

  cacheMiddleware(request, response, next);
  return next;
}

describe('API cache safety policy', () => {
  beforeEach(() => {
    apiCache.clear();
  });

  it('does not replay CSRF token responses', () => {
    const firstResponse = responseFor();
    serve(
      requestFor('/api/csrf-token'),
      firstResponse,
      { csrfToken: 'first' },
      response => response.set('Cache-Control', 'no-store, private'),
    );

    const secondResponse = responseFor();
    const secondNext = serve(
      requestFor('/api/csrf-token'),
      secondResponse,
      { csrfToken: 'second' },
      response => response.set('Cache-Control', 'no-store, private'),
    );

    expect(secondNext).toHaveBeenCalledOnce();
    expect(secondResponse.body).toEqual({ csrfToken: 'second' });
  });

  it.each([
    ['authorization', { authorization: 'Bearer session-one' }],
    ['cookie', { cookie: 'session=one' }],
  ])('does not cache requests carrying %s credentials', (_name, headers) => {
    serve(requestFor('/api/user-specific', headers), responseFor(), { owner: 'first' });

    const secondResponse = responseFor();
    const secondNext = serve(
      requestFor('/api/user-specific', headers),
      secondResponse,
      { owner: 'second' },
    );

    expect(secondNext).toHaveBeenCalledOnce();
    expect(secondResponse.body).toEqual({ owner: 'second' });
  });

  it('honors response-level no-store directives', () => {
    serve(
      requestFor('/api/sensitive'),
      responseFor(),
      { value: 'first' },
      response => response.set('Cache-Control', 'no-store'),
    );

    const secondResponse = responseFor();
    const secondNext = serve(
      requestFor('/api/sensitive'),
      secondResponse,
      { value: 'second' },
    );

    expect(secondNext).toHaveBeenCalledOnce();
    expect(secondResponse.body).toEqual({ value: 'second' });
  });

  it('still caches public cacheable GET responses', () => {
    serve(requestFor('/api/public-reference'), responseFor(), { value: 'first' });

    const secondResponse = responseFor();
    const secondNext = serve(
      requestFor('/api/public-reference'),
      secondResponse,
      { value: 'second' },
    );

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.body).toEqual({ value: 'first' });
  });
});

describe('requestDeduplication streaming safety', () => {
  it('never strands a later static asset request behind an unfinished response', () => {
    const request = requestFor('/assets/arrow-left.js');
    const firstResponse = Object.assign(new EventEmitter(), {
      json: vi.fn(),
      send: vi.fn(),
      set: vi.fn(),
    }) as unknown as Response;
    const secondResponse = Object.assign(new EventEmitter(), {
      json: vi.fn(),
      send: vi.fn(),
      set: vi.fn(),
    }) as unknown as Response;
    const firstNext = vi.fn();
    const secondNext = vi.fn();

    requestDeduplication(request, firstResponse, firstNext);
    requestDeduplication(request, secondResponse, secondNext);

    expect(firstNext).toHaveBeenCalledOnce();
    expect(secondNext).toHaveBeenCalledOnce();
  });
});
