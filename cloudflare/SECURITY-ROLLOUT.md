# Gift creation safety rollout

- Existing gifts and links are not modified.
- Apply the additive index in cloudflare/security-index.sql to the actual production D1 database **before deployment**. Check the database identity in Cloudflare first. This index prevents the global rolling-hour query scanning old gifts. No new data table is required.
- Run node --test tests/gift-security.test.mjs and the existing Miniflare gifts tests before publishing using cloudflare/deploy.sh.
- Owner limit remains 30/hour; global successful creation cap is 300/hour (a coarse cost backstop, not an IP rate limiter). At peak demand this may reject genuine gifts. Adjust deliberately after observing use.
- Configure Cloudflare edge rate limiting for the gift creation endpoint separately. SQL caps cannot stop incoming request or database read costs.
- Existing history, receipt recovery and one-time-open semantics are unchanged. Rollback by redeploying the previous version; the additive index may remain.
