import adapter from '@sveltejs/adapter-node';
import base from './base-path.cjs';

export default { kit: { paths: { base }, adapter: adapter({ out: 'build-erp' }) } };
