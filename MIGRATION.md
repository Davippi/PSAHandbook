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
- Destination branch: psa-quartz-migration; content folder: content; publication property: `quartz_publish`. Keep “All notes publishable by default”, preselection, auto-publish and automatic orphaned media cleanup off. Keep Obsidian Publish’s `publish` property separate.
- Pilot first: make one new note with harmless public text and the checkbox `quartz_publish: true`. In the Publication Center, select only the test note and verify zero removals before publishing. Verify on staging, edit and retest, then unpublish just that test note. Never select all published notes for removal.
- One-time migration: from a separate checkout of this branch run `python3 tools/mark-vault-published.py "/path/to/PSA Docs"` (Python 3.9+). This checks paths against the original list, not whether local edits are public. Back up the vault, review changes and exclusions, and only then repeat with `--apply` to flag eligible notes. Do not rerun after intentional removals. The script leaves Obsidian Publish's key alone, stops for conflicting flags and only handles listed paths. It does not publish.
- Use the ribbon button to review and publish selected changes. Review the actual diff and attachments, especially on the first sync: imported links and media paths were normalized and local edits could contain private information. A public repository exposes raw Markdown and Git history. Unpublishing removes the current repository copy, not the local note or Git history.
- Keep Welcome.md in the vault. The build copies it as index.md for the homepage; no vault rename is needed.

## Legacy redirects on the production library

The Cloudflare account rule **PSA Library legacy links** uses the list
`psa_library_legacy`. The headerless CSV in `migration/psa_library_legacy.csv`
is the import snapshot. These are exact 301s for docs.primesystemsacademy.com
with query strings preserved. No other subdomains or subpaths are matched.

The migration checked 1,983 original URL spellings. Cloudflare accepted 1,931
entries after combining equivalent punctuation. Live requests confirmed that
1,927 original paths redirected directly at the edge. The remaining 56
encoded spellings in `migration/pages-fallbacks.json` must stay on Pages,
including four which were accepted in the list but did not match in live tests.
The build keeps new legacy paths in Pages by default. Ordinary new articles
do not need redirect entries. Staging retains the full old rule set.

To update an existing destination, update the live list and its CSV snapshot
together. Review list entries when retiring a note. Check every original URL,
including plus signs, %20 and encoded punctuation, and verify its 301 target
and the target's 200 response. A saved list entry alone does not prove a match.

For rollback set `PSA_RESTORE_PAGES_REDIRECTS=1` in the production Pages build
environment and redeploy. Verify the full rule set fits the Pages limit and the
deployment succeeded before disabling the account rule. Keep the list for recovery.
