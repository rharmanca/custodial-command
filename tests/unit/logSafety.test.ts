import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

import { logger } from '../../server/logger';
import { sanitizeForLog } from '../../server/logSafety';
import databaseSource from '../../server/db.ts?raw';
import inspectionControllerSource from '../../server/controllers/inspectionController.ts?raw';
import indexSource from '../../server/index.ts?raw';
import monitoringSource from '../../server/monitoring.ts?raw';
import routesSource from '../../server/routes.ts?raw';

describe('sanitizeForLog', () => {
  it('redacts credentials, tokens, cookies, and nested secrets', () => {
    expect(
      sanitizeForLog({
        username: 'operator',
        password: 'do-not-log',
        sessionToken: 'session-value',
        headers: { authorization: 'Bearer value', cookie: 'sid=value' },
        nested: { csrfToken: 'csrf-value', secretAnswer: 'secret-value' },
      }),
    ).toEqual({
      username: 'operator',
      password: '[redacted]',
      sessionToken: '[redacted]',
      headers: { authorization: '[redacted]', cookie: '[redacted]' },
      nested: { csrfToken: '[redacted]', secretAnswer: '[redacted]' },
    });
  });

  it('summarizes image arrays and redacts file-location values', () => {
    expect(
      sanitizeForLog({
        images: ['data:image/png;base64,abc', 'data:image/jpeg;base64,def'],
        thumbnail: 'data:image/webp;base64,ghi',
        nested: {
          images: ['/objects/private-photo.jpg'],
          filename: 'private-photo.jpg',
          photoUrl: '/objects/private-photo.jpg',
        },
      }),
    ).toEqual({
      images: { count: 2 },
      thumbnail: '[redacted image data]',
      nested: {
        images: { count: 1 },
        filename: '[redacted]',
        photoUrl: '[redacted]',
      },
    });
  });

  it('redacts malformed bare image strings before route validation', () => {
    const sanitized = sanitizeForLog({ images: 'YWJjZA==' });

    expect(sanitized).toEqual({ images: '[redacted image data]' });
    expect(JSON.stringify(sanitized)).not.toContain('YWJjZA==');
  });

  it('sanitizes every structured logger context before serialization', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    try {
      logger.info('safety probe', {
        headers: {
          authorization: 'Bearer live-token',
          cookie: 'sid=live-cookie',
        },
        body: {
          password: 'live-password',
          images: ['/objects/private-photo.jpg'],
        },
        filename: 'private-photo.jpg',
        photoUrl: '/objects/private-photo.jpg',
      });

      const output = String(consoleSpy.mock.calls.at(-1)?.[0] ?? '');
      expect(output).not.toContain('live-token');
      expect(output).not.toContain('live-cookie');
      expect(output).not.toContain('live-password');
      expect(output).not.toContain('private-photo.jpg');
      expect(output).toContain('[redacted]');
      expect(output).toContain('"count":1');
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('does not serialize sensitive details from unknown logger contexts', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    try {
      logger.error('unknown error probe', new Error('database password leaked'));
      logger.warn('unknown string probe', 'private connection detail');

      const output = consoleSpy.mock.calls.map(call => String(call[0] ?? '')).join('\n');
      expect(output).not.toContain('database password leaked');
      expect(output).not.toContain('private connection detail');
      expect(output).toContain('"errorName":"Error"');
      expect(output).toContain('"contextType":"string"');
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('keeps connection URLs out of direct database logs', () => {
    expect(databaseSource).not.toMatch(/databaseUrl\s*:/i);
    expect(databaseSource).not.toMatch(/DATABASE_URL\?\.substring/);
  });

  it('keeps raw request headers and bodies out of unhandled-error logs', () => {
    expect(monitoringSource).not.toMatch(/headers\s*:\s*req\.headers/);
    expect(monitoringSource).not.toMatch(/body\s*:\s*req\.body/);
  });

  it('keeps request and response business payloads out of server access logs', () => {
    expect(indexSource).not.toMatch(/sanitizeForLog\(req\.body/);
    expect(indexSource).not.toContain('capturedJsonResponse');
    expect(indexSource).not.toMatch(/sanitizeForLog\(capturedJsonResponse\)/);
  });

  it('keeps raw request bodies and whole inspection objects out of controller logs', () => {
    expect(inspectionControllerSource).not.toMatch(/body\s*:\s*req\.body/);
    expect(inspectionControllerSource).not.toMatch(
      /logger\.(?:info|warn|error|debug)\([^;]*\{\s*inspectionData\s*\}/s,
    );
  });

  it('keeps raw request data and whole business objects out of route logs', () => {
    const sourceFile = ts.createSourceFile(
      'server/routes.ts',
      routesSource,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const forbiddenReferences = new Set([
      'filename',
      'originalname',
      'originalName',
      'requestedPath',
      'photoUrl',
      'thumbnailFilename',
      'thumbnailUrl',
      'pdfUrl',
    ]);
    const forbiddenWholeObjects = new Set([
      'inspectionData',
      'custodialNote',
      'validatedData',
      'responsePayload',
      'errorPayload',
      'metadata',
    ]);
    const forbiddenPayloadKeys = new Set([
      'body',
      'headers',
      'inspectionData',
      'custodialNote',
      'validatedData',
      'metadata',
      'location',
      'locationDescription',
      'notes',
      'received',
      'inspectorName',
    ]);
    const violations: string[] = [];

    const addViolation = (label: string, node: ts.Node): void => {
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      violations.push(`${label}@${line + 1}`);
    };

    const isSelectiveAccess = (node: ts.Node): boolean =>
      (ts.isPropertyAccessExpression(node.parent) ||
        ts.isElementAccessExpression(node.parent)) &&
      node.parent.expression === node;

    const inspectLoggerArgument = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && forbiddenReferences.has(node.text)) {
        addViolation(node.text, node);
      }

      if (
        ts.isIdentifier(node) &&
        forbiddenWholeObjects.has(node.text) &&
        !isSelectiveAccess(node) &&
        !(
          ts.isPropertyAccessExpression(node.parent) &&
          node.parent.name === node
        )
      ) {
        addViolation(`whole:${node.text}`, node);
      }

      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'req' &&
        (node.name.text === 'body' || node.name.text === 'headers') &&
        !isSelectiveAccess(node)
      ) {
        addViolation(`raw:req.${node.name.text}`, node);
      }

      if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
        const propertyName = node.name.getText(sourceFile).replace(/["']/g, '');
        if (forbiddenPayloadKeys.has(propertyName)) {
          addViolation(`payload:${propertyName}`, node);
        }
      }

      ts.forEachChild(node, inspectLoggerArgument);
    };

    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'logger'
      ) {
        node.arguments.forEach(inspectLoggerArgument);
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);

    expect([...new Set(violations)]).toEqual([]);
  });
});
