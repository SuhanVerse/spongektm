# GitHub Pages, custom domain and HTTPS

SpongeKTM is published as a static site from a curated public repository on GitHub Pages.

## Repository and deployment

- Repository: `SuhanVerse/spongektm`, default branch `main`.
- Source: the allowlisted `dist/` output, built in GitHub Actions.
- Pages URL: `https://suhanverse.github.io/spongektm/`.
- Root-relative assets are avoided; pages use relative URLs so the same build works at the custom domain root and the `/spongektm/` project path.

The workflow runs `npm test`, `npm run build`, uploads `dist/` as the Pages artifact and deploys it. `dist/` is generated, not committed. A `CNAME` file contains `spongektm.suhankhadka.com.np`.

## Custom domain

1. In the repository: **Settings → Pages → Custom domain**, enter `spongektm.suhankhadka.com.np`, save.
2. In the Cloudflare DNS zone for `suhankhadka.com.np`, add one record:
   - Type: `CNAME`
   - Name: `spongektm`
   - Target: `suhanverse.github.io`
   - Proxy: DNS only initially
   - TTL: Auto
3. Do not change the apex, `www`, email/MX, verification or any other existing record. Do not add a wildcard.
4. Wait for DNS propagation, then enable **Enforce HTTPS** once GitHub has issued the certificate (usually within minutes to a few hours).

The CNAME target is the account’s Pages host, `suhanverse.github.io`, not the repository name. Cloudflare’s proxy can be enabled after HTTPS works, but DNS-only is simpler to verify; if proxied, use Full (strict) TLS.

## Verification

- `https://suhanverse.github.io/spongektm/` serves Home; `/planner/` and `/plans/` load directly.
- `https://spongektm.suhankhadka.com.np/` serves the same build with a valid certificate.
- `https://spongektm.suhankhadka.com.np/planner/` and `/plans/` can be opened and refreshed directly.
- HTTP redirects to HTTPS once enforcement is on.
- `dig +short CNAME spongektm.suhankhadka.com.np` returns `suhanverse.github.io.` when DNS-only.

## Rollback

Revert the deployment commit on `main` and let Actions deploy the previous build. To take the custom domain down without touching other DNS, remove the single `spongektm` CNAME and clear the custom domain in Pages settings. Keep the domain record only while the site is published.

## Limitations

GitHub Pages serves static files only. SpongeKTM has no server component, accounts or database, so no backend is required. Repository visibility, Pages availability and the certificate depend on GitHub and the DNS zone owner.
