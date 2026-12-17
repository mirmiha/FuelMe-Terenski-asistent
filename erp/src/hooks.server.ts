import type { Handle } from '@sveltejs/kit';
import { base } from '$app/paths';
import { redirect } from '@sveltejs/kit';
import { cookieName, validSession } from '$lib/server/auth';

export const handle: Handle = async ({ event, resolve }) => {
  const mobile = event.route.id?.startsWith('/api/mobile/');
  const signedIn = validSession(event.cookies.get(cookieName));
  const login = event.route.id === '/prijava';
  if (event.route.id && !mobile && !login && !signedIn) redirect(303, `${base}/prijava`);
  if (login && signedIn && event.request.method === 'GET') redirect(303, base + '/');
  const response = await resolve(event);
  if (event.route.id) {
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-robots-tag', 'noindex, nofollow');
    // Native form posts need the same-origin Origin header for SvelteKit's CSRF check.
    response.headers.set('referrer-policy', 'same-origin');
    response.headers.set('x-content-type-options', 'nosniff');
    response.headers.set('x-frame-options', 'DENY');
  }
  return response;
};
