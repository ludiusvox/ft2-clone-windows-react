// UpdateAlert — corner popup that detects a newer GitHub release than the
// running app and offers a one-click jump to it.
//
// Checks on startup and every 30 minutes while the app is open. The running
// version comes from the Rust backend (compile-time Cargo version); the latest
// release comes from the GitHub API (CORS-open, no auth needed for public
// repos). Dismissing the popup stores the tag in localStorage, so it stays
// away for that version but returns for the next one.

import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { Rocket, X } from 'lucide-react';

const RELEASES_API = 'https://api.github.com/repos/ludiusvox/ft2-clone-windows-react/releases/latest';
const CHECK_INTERVAL_MS = 30 * 60 * 1000; // re-check while running (long tracker sessions)
const DISMISSED_KEY = 'update...ised';

interface LatestRelease {
  tag: string;
  name: string;
  url: string;
}

// Semver-ish compare: returns > 0 when `a` is newer than `b`. The leading "v"
// is ignored; non-numeric segments parse as 0, which is fine for this repo's
// vX.Y.Z tag scheme.
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((s) => parseInt(s, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((s) => parseInt(s, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

export function UpdateAlert() {
  const [release, setRelease] = useState<LatestRelease | null>(null);

  useEffect(() => {
    let disposed = false;

    const check = async () => {
      try {
        const [current, res] = await Promise.all([
          invoke<string>('get_app_version'),
          fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } }).then((r) =>
            r.ok ? r.json() : null,
          ),
        ]);
        if (disposed || !res?.tag_name) return;
        const tag: string = res.tag_name;
        const dismissed = localStorage.getItem(DISMISSED_KEY);
        if (compareVersions(tag, current) > 0 && dismissed !== tag) {
          setRelease({ tag, name: res.name || tag, url: res.html_url });
        }
      } catch {
        // offline / no releases yet / API hiccup: stay quiet
      }
    };

    check();
    const id = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      disposed = true;
      clearInterval(id);
    };
  }, []);

  if (!release) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, release.tag);
    } catch {
      // private mode etc.: popup just comes back next launch
    }
    setRelease(null);
  };

  const openRelease = () => {
    invoke('open_url', { url: release.url }).catch(() => {
      window.open(release.url, '_blank', 'noopener');
    });
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-80 rounded-lg border border-accent bg-panel shadow-2xl">
      <div className="flex items-start gap-3 p-4">
        <Rocket size={20} className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-text">New release available</div>
          <div className="mt-0.5 truncate text-sm text-textDim" title={release.name}>
            {release.tag} — {release.name}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={openRelease}
              className="rounded bg-accent px-3 py-1 text-sm font-semibold text-white hover:bg-accentHover"
            >
              View release
            </button>
            <button
              onClick={dismiss}
              className="rounded border border-border bg-bg px-3 py-1 text-sm text-textDim hover:text-text"
            >
              Dismiss
            </button>
          </div>
        </div>
        <button
          onClick={dismiss}
          aria-label="Dismiss update alert"
          className="shrink-0 text-textDim hover:text-text"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}