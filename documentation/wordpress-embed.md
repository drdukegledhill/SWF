# Embedding the public view in WordPress

The public table (`embed.html`) is shown inside the organisers' existing Bands Waiting page on saddleworthwhitfriday.co.uk using an iframe. The data flows straight from Firebase to the visitor's browser; WordPress never handles it.

## The WordPress block

Add a **Custom HTML** block to the Bands Waiting page. Replace the address with wherever `embed.html` is served: the subdomain if a CNAME is set up, or otherwise the GitHub Pages address, which for this repo is `https://drduke.uk/SWF/embed.html`.

```html
<iframe id="wf-live"
  src="https://live.saddleworthwhitfriday.co.uk/embed.html"
  title="Bands waiting" loading="lazy"
  style="width:100%;border:0;min-height:600px"></iframe>
<script>
window.addEventListener('message', e => {
  if (e.origin !== 'https://live.saddleworthwhitfriday.co.uk') return;
  if (e.data && e.data.wfHeight)
    document.getElementById('wf-live').style.height = e.data.wfHeight + 'px';
});
</script>
```

The origin check must match the address in `src` exactly, including `https://` and with no trailing slash.

## In embed.html

`embed.html` reports its height to the parent page whenever its content changes, so the iframe fits the table without a second scrollbar on phones.

```js
new ResizeObserver(() =>
  parent.postMessage({ wfHeight: document.body.scrollHeight }, '*')
).observe(document.body);
```

Posting to `'*'` is acceptable here because the message carries only a height. Never post any other data this way.

## Notes

- **Permissions:** only WordPress users with the `unfiltered_html` capability (normally administrators) can save iframes and scripts. An editor-level account will see the block stripped.
- **Caching:** the current page needs a "click here to refresh" link because WordPress caches it. With the iframe that problem disappears: WordPress can cache the page freely, since the live data loads afterwards in the browser.
- **Firebase:** the public view reads only `public/*` and needs no login, so no Firebase configuration is needed for the WordPress domain. Only the domain serving `steward.html` and `admin.html` must be added to Firebase Authentication's authorised domains.
- **Styling:** `embed.html` should look at home inside the organisers' site (sans-serif, plain, readable at phone width). It uses the site's purple text on the same cream background as the page around it (D29), so the iframe has no visible edge; if the organisers change their page background, change `--bg` in `embed.html` to match and must not depend on the WordPress theme's CSS, which cannot reach inside the iframe anyway.
- **Alternative considered:** a script that loads Firebase directly into the WordPress page would blend in better, but the theme's CSS and plugins can interfere and it is harder to update. The iframe keeps the two cleanly separated.
