import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
	resolve: {
		alias: {
			$lib: path.resolve('./src/lib')
		}
	},
	plugins: [
		sveltekit({
			alias: {
				$lib: 'src/lib'
			},
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Adapter Node.js para deploy em VPS (Hostinger + PM2 + Nginx + Cloudflare)
			adapter: adapter({
				out: 'build',
				precompress: true
			})
		})
	]
});
