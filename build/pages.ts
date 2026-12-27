import { SEO_TOOL_ROUTES, SITE_ORIGIN, type SeoToolRoute } from '../src/services/seoRoutes';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sustituye una única aparición; si la plantilla cambia, la compilación avisa en vez de callar. */
function replaceOnce(html: string, pattern: RegExp, value: string): string {
  const found = html.match(new RegExp(pattern.source, `${pattern.flags}g`))?.length ?? 0;
  if (found !== 1) throw new Error(`index.html: se esperaba una coincidencia de ${pattern} y hay ${found}`);
  return html.replace(pattern, () => value);
}

const meta = (attr: string, name: string) => new RegExp(`<meta\\s+${attr}="${name}"\\s+content="[^"]*"\\s*/>`);

/** HTML propio de una herramienta a partir del index.html ya compilado. */
export function renderToolPage(indexHtml: string, route: SeoToolRoute): string {
  const url = `${SITE_ORIGIN}${route.path}`;
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: `${route.shortLabel} · WICER PDF`,
    url,
    description: route.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Windows, Android, iOS, macOS',
    inLanguage: 'es',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    isPartOf: { '@type': 'WebSite', name: 'WICER PDF', url: `${SITE_ORIGIN}/` },
  };

  let html = replaceOnce(indexHtml, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = replaceOnce(html, meta('name', 'description'), `<meta name="description" content="${description}" />`);
  html = replaceOnce(html, /<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${url}" />`);
  html = replaceOnce(html, meta('property', 'og:url'), `<meta property="og:url" content="${url}" />`);
  html = replaceOnce(html, meta('property', 'og:title'), `<meta property="og:title" content="${title}" />`);
  html = replaceOnce(html, meta('property', 'og:description'), `<meta property="og:description" content="${description}" />`);
  html = replaceOnce(html, meta('name', 'twitter:title'), `<meta name="twitter:title" content="${title}" />`);
  html = replaceOnce(html, meta('name', 'twitter:description'), `<meta name="twitter:description" content="${description}" />`);
  html = replaceOnce(
    html,
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">${JSON.stringify(structured).replace(/</g, '\\u003c')}</script>`
  );
  html = replaceOnce(html, /<h1>[^<]*<\/h1>/, `<h1>${escapeHtml(route.h1)}</h1>`);
  return replaceOnce(html, /<p id="intro">[^<]*<\/p>/, `<p id="intro">${escapeHtml(route.subtitle)}</p>`);
}

export { SEO_TOOL_ROUTES };
