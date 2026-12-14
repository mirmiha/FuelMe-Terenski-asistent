import { fail, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { configured, cookieName, maxAge, newSession, tryPassword } from '$lib/server/auth';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ ready: configured() });

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
    const data = await request.formData();
    const password = data.get('password');
    if (typeof password !== 'string') return fail(400, { message: 'Vnesi geslo.' });
    const result = await tryPassword(password);
    if (result === 'unconfigured') return fail(503, { message: 'Prijava še ni nastavljena.' });
    if (result === 'limited') return fail(429, { message: 'Preveč poskusov. Poskusi čez nekaj minut.' });
    if (result !== 'ok') return fail(401, { message: 'Geslo ni pravilno.' });
    cookies.set(cookieName, newSession(), {
      path: base || '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'strict', maxAge
    });
    redirect(303, base + '/');
  }
};
