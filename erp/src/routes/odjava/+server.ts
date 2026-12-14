import { base } from '$app/paths';
import { error, redirect } from '@sveltejs/kit';
import { cookieName } from '$lib/server/auth';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = ({ cookies, request, url }) => {
  if (request.headers.get('origin') !== url.origin) error(403);
  cookies.delete(cookieName, { path: base || '/' });
  redirect(303, base + '/prijava');
};
