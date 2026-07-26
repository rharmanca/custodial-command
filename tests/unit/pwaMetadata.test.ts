import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { createInstanceConfig } from '../../src/config/instanceConfig';
import {
  applyPwaMetadataToHtml,
  createPwaManifest,
  createPwaMetadata,
} from '../../src/config/pwaMetadata';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('PWA metadata', () => {
  it('derives neutral defaults from the browser-safe instance config', () => {
    const metadata = createPwaMetadata(createInstanceConfig({}));

    expect(metadata).toEqual({
      name: 'Custodial Command',
      shortName: 'Custodial',
      description:
        'Custodial Command helps facilities teams manage inspections, issues, and reports.',
    });
    expect(Object.isFrozen(metadata)).toBe(true);
  });

  it('derives organization-aware metadata from private deployment values', () => {
    const metadata = createPwaMetadata(
      createInstanceConfig({
        VITE_APP_NAME: 'Northstar',
        VITE_ORGANIZATION_NAME: 'Example Facilities Network',
      }),
    );

    expect(metadata).toEqual({
      name: 'Northstar',
      shortName: 'Northstar',
      description:
        'Northstar for Example Facilities Network helps facilities teams manage inspections, issues, and reports.',
    });
  });

  it('overrides only configurable manifest fields', () => {
    const metadata = createPwaMetadata(createInstanceConfig({ VITE_APP_NAME: 'Operations Hub' }));
    const manifest = createPwaManifest(
      {
        name: 'Old Name',
        short_name: 'Old',
        description: 'Old description',
        start_url: '/',
        icons: [{ src: '/icon.svg' }],
      },
      metadata,
    );

    expect(manifest).toMatchObject({
      name: 'Operations Hub',
      short_name: 'Operations',
      description:
        'Operations Hub helps facilities teams manage inspections, issues, and reports.',
      start_url: '/',
      icons: [{ src: '/icon.svg' }],
    });
  });

  it('escapes deployment values before inserting them into HTML', () => {
    const html = [
      '<title>Old title</title>',
      '<meta name="apple-mobile-web-app-title" content="Old title" />',
      '<meta name="description" content="Old description" />',
    ].join('\n');
    const output = applyPwaMetadataToHtml(html, {
      name: 'Facilities <Command>',
      shortName: 'Facilities',
      description: 'Safe & useful "operations"',
    });

    expect(output).toContain('<title>Facilities &lt;Command&gt;</title>');
    expect(output).toContain('content="Facilities &lt;Command&gt;"');
    expect(output).toContain('content="Safe &amp; useful &quot;operations&quot;"');
    expect(output).not.toContain('Facilities <Command>');
  });

  it('wires browser-safe instance values into build-time HTML and manifest output', () => {
    const viteSource = readFileSync(resolve(repoRoot, 'vite.config.ts'), 'utf8');
    const indexSource = readFileSync(resolve(repoRoot, 'index.html'), 'utf8');

    expect(viteSource).toContain('loadEnv');
    expect(viteSource).toContain('createInstanceConfig');
    expect(viteSource).toContain('createPwaMetadata');
    expect(viteSource).toContain('applyPwaMetadataToHtml');
    expect(viteSource).toContain('createPwaManifest');
    expect(indexSource).toContain(
      'Custodial Command helps facilities teams manage inspections, issues, and reports.',
    );
  });
});
