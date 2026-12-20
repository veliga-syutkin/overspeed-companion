#!/usr/bin/env python3
"""Build the add-on's packages, one per browser, from the files git tracks
under addon/:

  dist/overspeed-companion-<version>-firefox.zip  (addons.mozilla.org)
  dist/overspeed-companion-<version>-chrome.zip   (Chrome Web Store, Edge,
                                                   Brave, Opera, manual install)

addon/manifest.json keeps both browsers' keys, so the folder loads as it is
in either for development. Each package keeps only its browser's:
  Firefox: background.scripts (no service_worker), browser_specific_settings;
  Chrome:  background.service_worker (no scripts), no browser_specific_settings,
           no _locales/eo (Chrome and Edge do not accept Esperanto).

Usage: python3 tools/package.py
"""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ADDON = ROOT / 'addon'
DIST = ROOT / 'dist'
# Locales Chrome and Edge refuse (not in their list of store languages):
# Esperanto stays in the add-on's own panel translations, Firefox only here.
CHROME_SKIP = ('_locales/eo/',)


def manifest_for(base, browser):
    m = json.loads(json.dumps(base))
    bg = m.get('background', {})
    if browser == 'firefox':
        bg.pop('service_worker', None)
    else:
        bg.pop('scripts', None)
        m.pop('browser_specific_settings', None)
    return m


def main():
    files = subprocess.run(['git', 'ls-files', '.'], cwd=ADDON, check=True,
                           capture_output=True, text=True).stdout.split()
    base = json.loads((ADDON / 'manifest.json').read_text(encoding='utf-8'))
    version = base['version']
    DIST.mkdir(exist_ok=True)
    for browser in ('firefox', 'chrome'):
        out = DIST / f'overspeed-companion-{version}-{browser}.zip'
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
            for name in files:
                if browser == 'chrome' and name.startswith(CHROME_SKIP):
                    continue
                if name == 'manifest.json':
                    text = json.dumps(manifest_for(base, browser), indent=2, ensure_ascii=False) + '\n'
                    z.writestr(name, text)
                else:
                    z.write(ADDON / name, name)
        print(f'{out.relative_to(ROOT)}  ({len(files)} files, {out.stat().st_size // 1024} KB)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
