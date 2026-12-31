# PSA Quartz migration (staging branch)
The custom theme is Quartz v4.5.1. This branch replaces only the public library; the source Obsidian vault remains the master. No DNS change is performed by this repository.

## Cloudflare Pages
- Repository: Davippi/PSAHandbook; branch: psa-quartz-migration
- Build command: `bash tools/build-psa.sh`
- Build output: `dist`
- Node.js 22 or newer; Python 3 for validation. The default build is **staging/noindex**.
- Wait for the one-time asset migration workflow to finish (600 exact public assets); verify production-format `PSA_BUILD_MODE=production bash tools/build-psa.sh` locally.
- Do not enable production mode or change DNS until the migration is tested on pages.dev.
- Production environment: `PSA_BUILD_MODE=production`. The build config hardcodes docs.primesystemsacademy.com, produces canonical sitemap and legacy 301 rules.
- After initial cutover, set `PSA_REQUIRE_ALL_LEGACY=0` so intentional unpublishing does not block future builds. Removed notes are omitted from sitemap/redirects and should return 404, not soft-404 redirects to the home page.
- Keep Obsidian Publish active until live HTTP, sitemap, canonicals, redirects and representative content checks pass.

## Selective Obsidian publishing (Quartz Syncer)
- Install Quartz Syncer from Obsidian Community plugins. Publishing notes and media is compatible with v4; do not use its v5-only framework/configuration upgrade features.
- Use a fine-grained GitHub token restricted to Davippi/PSAHandbook with repository Contents read/write. Store it only in the plugin, never in Git or chat.
- Destination branch: psa-quartz-migration; content folder: content; publication property: publish.
- Run `python3 tools/mark-vault-published.py "/path/to/PSA vault"` first to verify the exact 734 publication paths; back up the vault, then run with `--apply` only if correct. The script only marks listed notes, never private/unlisted files.
- Open the plugin publication center with its ribbon icon; review new, changed, and published notes. Select specific notes and click Publish Selected Changes. Unpublishing removes the repository copy, not the local vault note. Keep auto-publish disabled.
- First run: use a single pilot note and its attachments; check build and staging results before bulk changes. The imported notes were normalized to resolve wikilinks, so the initial diff may be large.
- Keep Welcome.md in the vault. The build copies it as index.md for the homepage; no vault rename is needed.
