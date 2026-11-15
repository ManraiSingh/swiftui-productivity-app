# Workdoro website

A single-page 3D town built with three.js. Open `index.html` through any static server.

## Before going live

The site lives at https://workdoro.vercel.app/. If you add your own domain, replace that address (keep the trailing slash) in:

- `index.html` (6 places: canonical, og:url, og:image, twitter:image, and 2 in the structured data)
- `robots.txt` (the Sitemap line)
- `sitemap.xml` (the loc line)

```bash
grep -rl "workdoro.vercel.app" . | xargs sed -i '' 's#https://workdoro.vercel.app/#https://your-real-domain/#g'
```

## After going live

1. Add the site to Google Search Console and submit `sitemap.xml`.
2. Add it to Bing Webmaster Tools and submit `sitemap.xml` (ChatGPT search leans on Bing).
3. Check the structured data at https://search.google.com/test/rich-results.
4. Put the site address in App Store Connect as the Marketing URL.
5. When the content changes, bump `?v=` on `style.css` and `main.js` in `index.html` and update `lastmod` in `sitemap.xml`.
