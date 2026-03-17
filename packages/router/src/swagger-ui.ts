/**
 * @stardust/router - Swagger UI serving middleware
 *
 * Serves a Swagger UI HTML page that loads and renders the OpenAPI spec.
 * No external CDN dependencies — uses jsDelivr-hosted Swagger UI assets by default,
 * with the option to override the CDN base URL for self-hosted deployments.
 */

import type { Context, Middleware } from './types.js';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface SwaggerUIOptions {
  /** URL path at which to serve the UI (default: /docs) */
  path?: string;
  /** URL of the OpenAPI spec (default: /openapi.json) */
  specUrl?: string;
  /** Page title in the browser tab (default: "API Documentation") */
  title?: string;
  /**
   * Base URL for Swagger UI static assets.
   * Defaults to the official unpkg CDN for swagger-ui-dist.
   */
  cdnBase?: string;
  /** Swagger UI version to load from CDN (default: 5.17.14) */
  swaggerUiVersion?: string;
  /**
   * Additional HTML to inject before </head>.
   * Useful for custom CSS or favicon.
   */
  headExtra?: string;
  /**
   * OAuth2 configuration passed to SwaggerUIBundle.
   * Keys match the Swagger UI OAuth2 config object.
   */
  oauth2?: Record<string, string | boolean>;
  /**
   * Whether to expand operations by default.
   * "none" | "list" | "full" (default: "none")
   */
  defaultModelsExpandDepth?: number;
  defaultModelExpandDepth?: number;
  docExpansion?: 'none' | 'list' | 'full';
  /**
   * Filter/search bar above the operations (default: true)
   */
  filter?: boolean;
  /** Whether to show request duration (default: true) */
  showRequestDuration?: boolean;
  /**
   * Persist auth between page refreshes (default: true)
   */
  persistAuthorization?: boolean;
  /** Deep linking support (default: true) */
  deepLinking?: boolean;
  /**
   * Display operation ID in the UI (default: false)
   */
  displayOperationId?: boolean;
  /**
   * Custom CSS string to inject in the page.
   */
  customCss?: string;
  /**
   * Custom JavaScript to inject before the UI initialization.
   */
  customJs?: string;
}

// ---------------------------------------------------------------------------
// Default values
// ---------------------------------------------------------------------------

const DEFAULT_SWAGGER_VERSION = '5.17.14';
const DEFAULT_CDN_BASE = 'https://unpkg.com/swagger-ui-dist';
const DEFAULT_SPEC_URL = '/openapi.json';
const DEFAULT_UI_PATH = '/docs';
const DEFAULT_TITLE = 'API Documentation';

// ---------------------------------------------------------------------------
// HTML generator
// ---------------------------------------------------------------------------

function buildSwaggerUIHtml(opts: Required<SwaggerUIOptions>): string {
  const cdn = `${opts.cdnBase}@${opts.swaggerUiVersion}`;

  const oauth2Config = opts.oauth2
    ? `\n  ui.initOAuth(${JSON.stringify(opts.oauth2, null, 4).replace(/\n/g, '\n  ')});`
    : '';

  const uiConfig = JSON.stringify(
    {
      url: opts.specUrl,
      dom_id: '#swagger-ui',
      presets: ['SwaggerUIBundle.presets.apis', 'SwaggerUIStandalonePreset'],
      layout: 'StandaloneLayout',
      docExpansion: opts.docExpansion,
      filter: opts.filter,
      deepLinking: opts.deepLinking,
      displayOperationId: opts.displayOperationId,
      defaultModelsExpandDepth: opts.defaultModelsExpandDepth,
      defaultModelExpandDepth: opts.defaultModelExpandDepth,
      showRequestDuration: opts.showRequestDuration,
      persistAuthorization: opts.persistAuthorization,
    },
    null,
    4,
  )
    // Replace quoted string references to SwaggerUIBundle presets with actual references
    .replace(
      '"SwaggerUIBundle.presets.apis"',
      'SwaggerUIBundle.presets.apis',
    )
    .replace('"SwaggerUIStandalonePreset"', 'SwaggerUIStandalonePreset');

  const customCssTag = opts.customCss
    ? `\n  <style>\n${opts.customCss}\n  </style>`
    : '';

  const customJsTag = opts.customJs
    ? `\n  <script>\n${opts.customJs}\n  </script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)}</title>
  <link rel="stylesheet" href="${cdn}/swagger-ui.css" />
  <style>
    html { box-sizing: border-box; overflow: -moz-scrollbars-vertical; overflow-y: scroll; }
    *, *::before, *::after { box-sizing: inherit; }
    body { margin: 0; background: #fafafa; }
    .swagger-ui .topbar { display: none; }
  </style>${customCssTag}${opts.headExtra}
</head>
<body>
  <div id="swagger-ui"></div>

  <script src="${cdn}/swagger-ui-bundle.js" crossorigin></script>
  <script src="${cdn}/swagger-ui-standalone-preset.js" crossorigin></script>${customJsTag}
  <script>
    window.onload = function () {
      var ui = SwaggerUIBundle(${uiConfig});
      window.ui = ui;${oauth2Config}
    };
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Middleware factory
// ---------------------------------------------------------------------------

/**
 * Create a middleware that serves the Swagger UI at the configured path.
 *
 * @example
 * ```ts
 * router.use(swaggerUI({ path: '/docs', specUrl: '/openapi.json', title: 'My API' }));
 * ```
 */
export function swaggerUI(options: SwaggerUIOptions = {}): Middleware {
  const resolved: Required<SwaggerUIOptions> = {
    path: options.path ?? DEFAULT_UI_PATH,
    specUrl: options.specUrl ?? DEFAULT_SPEC_URL,
    title: options.title ?? DEFAULT_TITLE,
    cdnBase: options.cdnBase ?? DEFAULT_CDN_BASE,
    swaggerUiVersion: options.swaggerUiVersion ?? DEFAULT_SWAGGER_VERSION,
    headExtra: options.headExtra ?? '',
    oauth2: options.oauth2 ?? {},
    defaultModelsExpandDepth: options.defaultModelsExpandDepth ?? 1,
    defaultModelExpandDepth: options.defaultModelExpandDepth ?? 1,
    docExpansion: options.docExpansion ?? 'none',
    filter: options.filter ?? true,
    showRequestDuration: options.showRequestDuration ?? true,
    persistAuthorization: options.persistAuthorization ?? true,
    deepLinking: options.deepLinking ?? true,
    displayOperationId: options.displayOperationId ?? false,
    customCss: options.customCss ?? '',
    customJs: options.customJs ?? '',
  };

  const html = buildSwaggerUIHtml(resolved);
  const uiPath = resolved.path;
  // Also serve at /docs/ (trailing slash)
  const uiPathSlash = uiPath.endsWith('/') ? uiPath : uiPath + '/';

  return async (ctx: Context, next: () => Promise<void>) => {
    const urlPath = ctx.req.url.split('?')[0]!;
    if (urlPath === uiPath || urlPath === uiPathSlash) {
      await ctx.html(html, 200);
      return;
    }
    await next();
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
