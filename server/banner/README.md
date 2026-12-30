# README banner server

Hands out `design/brand/banner.svg`, the picture at the top of the main README, and asks
browsers not to keep it. Without that, Zen, Firefox and Safari show only its last frame after a
refresh. It runs on Cloudflare Workers, on the free plan.

After changing the banner with `python3 design/brand/build-banner.py`, run
`npx wrangler deploy` from this folder. A push does not publish it.
