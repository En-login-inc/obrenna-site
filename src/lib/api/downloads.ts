import { latestManifest } from '../releases';

export type DesktopOs = 'Windows' | 'macOS' | 'Linux';

export interface DesktopRelease {
  version: string;
  releasedOn: string;
  osDetails: Record<DesktopOs, string>;
  downloadUrlByOs: Partial<Record<DesktopOs, string>>;
  checksumsByOs: Partial<Record<DesktopOs, string>>;
  available: boolean;
}

const OS_KEY_MAP: Record<DesktopOs, string> = { Windows: 'windows', macOS: 'macos', Linux: 'linux' };

function osDetailFor(os: string): string {
  switch (os) {
    case 'windows': return 'Windows 11 · x64';
    case 'macos': return 'macOS 14+ · x64 (Intel)';
    case 'linux': return 'Ubuntu 22.04+ · x64';
    default: return os;
  }
}

/**
 * Live release lookup from the public releases repo manifest. Resolved
 * directly server-side via an absolute GitHub fetch — a relative self-fetch
 * (`/api/...`) fails inside the Cloudflare Worker runtime and would always
 * render "no release". Assets without a published checksum are reported as
 * unavailable rather than shown as downloadable.
 */
export async function getLatestDesktopRelease(): Promise<DesktopRelease> {
  const empty: DesktopRelease = {
    version: 'Unavailable',
    releasedOn: '',
    osDetails: { Windows: 'Not published', macOS: 'Not published', Linux: 'Not published' },
    downloadUrlByOs: {},
    checksumsByOs: {},
    available: false,
  };
  try {
    const body = await latestManifest<{
      version: string;
      published_at: string;
      assets: Array<{ os: string; url: string; checksum_sha256: string }>;
    }>('desktop-latest.json');
    if (!body || typeof body.version !== 'string' || !Array.isArray(body.assets)) return empty;
    const assets = body.assets;
    const published = assets.filter(
      (asset: { url?: unknown; checksum_sha256?: unknown }) =>
        typeof asset.url === 'string' && asset.url.length > 0
        && typeof asset.checksum_sha256 === 'string' && asset.checksum_sha256.length > 0,
    );
    const downloadUrlByOs: Partial<Record<DesktopOs, string>> = {};
    const checksumsByOs: Partial<Record<DesktopOs, string>> = {};
    const osDetails: Record<DesktopOs, string> = { Windows: 'Not published', macOS: 'Not published', Linux: 'Not published' };
    for (const asset of published) {
      const key = Object.entries(OS_KEY_MAP).find(([, value]) => value === asset.os)?.[0] as DesktopOs | undefined;
      if (!key) continue;
      downloadUrlByOs[key] = String(asset.url);
      checksumsByOs[key] = String(asset.checksum_sha256);
      osDetails[key] = osDetailFor(String(asset.os));
    }
    return {
      version: body.version,
      releasedOn: typeof body.published_at === 'string' ? body.published_at.slice(0, 10) : '',
      osDetails,
      downloadUrlByOs,
      checksumsByOs,
      available: Object.keys(downloadUrlByOs).length > 0,
    };
  } catch {
    return empty;
  }
}

export interface ServerInstallCommands {
  unix: string;
  windows: string;
}

/**
 * One-line installers for Obrenna-Server. The bootstrap scripts and the
 * server bundle are served by this site under /install (see
 * scripts/build-server-bundle.mjs), so the commands point at the site origin.
 */
export function getServerInstallCommands(origin: string): ServerInstallCommands {
  const site = origin.replace(/\/+$/, '');
  return {
    unix: `curl -fsSL ${site}/install/server.sh | bash -s -- --site ${site}`,
    windows: `$env:OBRENNA_SITE_URL='${site}'; irm ${site}/install/server.ps1 | iex`,
  };
}
