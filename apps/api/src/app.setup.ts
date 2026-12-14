import path from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CONFIG } from './config/config.module.js';
import type { AppConfig } from './config/config.js';
import { repositoryRoot } from './database/config.js';
import {
  ApiExceptionFilter,
  errorFallback,
  notFoundFallback,
} from './http/api-exception.filter.js';
import { appVersionMiddleware } from './http/app-version.js';
import { fileBodyMiddleware } from './http/file-routes.js';
import { jsonOnlyMiddleware } from './http/json-only.js';
import { noStoreMiddleware } from './http/no-store.js';
import { requestIdMiddleware } from './http/request-id.js';
import { requestContextMiddleware } from './http/request-context.js';
import { sameSiteMiddleware } from './http/same-site.js';
import { AssistantCalls } from './modules/access/assistant-calls.js';
import { securityHeadersMiddleware } from './http/security-headers.js';
import { ResponseSchemaInterceptor } from './http/response-schema.interceptor.js';
import { cardHeadersMiddleware } from './http/card-headers.js';
import { webFilesMiddleware } from './http/web-files.js';
import { RequestMetrics } from './monitoring/request-metrics.js';

/** Every route sits under this prefix, so the browser reaches web app and API on one origin. */
export const API_PREFIX = 'api';

/**
 * Settings shared by the running server, the tests and the OpenAPI command.
 * CORS is not turned on: web app and API share one origin, so no other site
 * gets permission to read an answer.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<AppConfig>(CONFIG);
  app.setGlobalPrefix(API_PREFIX);
  // Answers do not name the framework that produced them.
  app.disable('x-powered-by');
  // Behind Render's load balancer (task 0.10) Express reads the first hop's
  // forwarded headers too; our own reading of the origin is `ownOriginOf`.
  app.set('trust proxy', config.trustProxy ? 1 : false);
  // First of all, so that the web app's files carry them too (task 10.3a).
  app.use(securityHeadersMiddleware(config.trustProxy));
  // The student card page and its routes (task 11.64): not listed, no referrer, no cache.
  app.use(cardHeadersMiddleware(API_PREFIX));
  // On a server the web app's files are served first, outside the API prefix,
  // with their own caching headers; nothing below sees those requests. A
  // relative directory counts from the repository root, whatever the working
  // directory (Render starts at the root, `pnpm dev` inside apps/api).
  if (config.webFiles !== undefined) {
    app.use(webFilesMiddleware(path.resolve(repositoryRoot, config.webFiles), API_PREFIX));
  }
  // Before the body parser, so that its refusals carry a request id too.
  app.use(requestIdMiddleware);
  // The request's own context (task 10.10): the guard names the integration key in it, the audit reads it.
  app.use(requestContextMiddleware);
  // Every answer from here on is timed and counted, refusals of the middlewares below too (task 10.2a).
  app.use(app.get(RequestMetrics).middleware());
  app.use(noStoreMiddleware);
  // Before the body parser too: a request from another site is not even read.
  const assistantCalls = app.get(AssistantCalls, { strict: false });
  app.use(
    sameSiteMiddleware(config.trustProxy, (headers) => assistantCalls.carriesOwnMark(headers)),
  );
  // Nor is a body that is not JSON.
  app.use(jsonOnlyMiddleware);
  // Nor is a write from a page too old to know what the API takes (task 8.3a).
  app.use(appVersionMiddleware);
  // The declared file routes read their body here, before the guards.
  app.use(fileBodyMiddleware);
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new ResponseSchemaInterceptor());
}

/**
 * Configures and initialises the application. The two fallbacks must come
 * after every route, so they are added once NestJS has registered its own.
 */
export async function initApp(app: NestExpressApplication): Promise<void> {
  configureApp(app);
  await app.init();
  app.use(notFoundFallback);
  app.use(errorFallback);
}
