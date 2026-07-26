import type { InstanceConfig } from './instanceConfig';

export type PwaMetadata = Readonly<{
  name: string;
  shortName: string;
  description: string;
}>;

function createShortName(appName: string): string {
  if (appName.length <= 12) {
    return appName;
  }

  return appName.split(/\s+/, 1)[0].slice(0, 12);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createPwaMetadata(config: InstanceConfig): PwaMetadata {
  const organizationContext = config.organizationName
    ? ` for ${config.organizationName}`
    : '';

  return Object.freeze({
    name: config.appName,
    shortName: createShortName(config.appName),
    description: `${config.appName}${organizationContext} helps facilities teams manage inspections, issues, and reports.`,
  });
}

export function createPwaManifest(
  baseManifest: Readonly<Record<string, unknown>>,
  metadata: PwaMetadata,
): Record<string, unknown> {
  return {
    ...baseManifest,
    name: metadata.name,
    short_name: metadata.shortName,
    description: metadata.description,
  };
}

export function applyPwaMetadataToHtml(html: string, metadata: PwaMetadata): string {
  const name = escapeHtml(metadata.name);
  const description = escapeHtml(metadata.description);

  return html
    .replace(/<title>.*?<\/title>/s, `<title>${name}</title>`)
    .replace(
      /(<meta\s+name=["']apple-mobile-web-app-title["']\s+content=)["'][^"']*["']/i,
      `$1"${name}"`,
    )
    .replace(
      /(<meta\s+name=["']description["']\s+content=)["'][^"']*["']/i,
      `$1"${description}"`,
    );
}
