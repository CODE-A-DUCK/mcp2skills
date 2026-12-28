import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwind from '@tailwindcss/vite'
export default { plugins: [svelte(), tailwind()], build: { outDir: 'site' } }
