import type { NextFunction, Request, Response } from 'express';

/** The web app's card page: `/card/<key>` (task 11.64). */
export const isCardPagePath = (requestPath: string): boolean =>
  requestPath.toLowerCase().startsWith('/card/');

/** The API's card routes: `/api/student-cards/<key>` and its photo. */
export const isCardRoutePath = (requestPath: string): boolean =>
  requestPath.toLowerCase().startsWith('/api/student-cards/');

/**
 * The student card page and its routes (`04`, The card page: "Search engines are told not to
 * list it, and it is never kept in a cache"; task 11.64): every answer, refusals included, says
 * not to list or follow it, sends no referrer (the key is in the address), and is never stored.
 */
export function cardHeadersMiddleware(apiPrefix: string) {
  const routes = `/${apiPrefix}/student-cards/`;
  return (request: Request, response: Response, next: NextFunction): void => {
    const lower = request.path.toLowerCase();
    if (lower.startsWith('/card/') || lower.startsWith(routes)) {
      response.setHeader('X-Robots-Tag', 'noindex, nofollow');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Cache-Control', 'no-store');
    }
    next();
  };
}
