/**
 * Empacota o servidor MCP e o login para o Node (dist-mcp/*.mjs), resolvendo o alias "@/"
 * e reaproveitando as mesmas contas do app. Dependências (supabase, sdk do MCP, zod) ficam
 * de fora e são carregadas de node_modules.
 *
 *   npm run mcp:build
 */
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // O servidor não pode depender de variáveis do Vite (lê o .env sozinho).
  envPrefix: 'NAO_INJETAR_',
  build: {
    ssr: true,
    outDir: 'dist-mcp',
    emptyOutDir: true,
    copyPublicDir: false,
    target: 'node22',
    sourcemap: false,
    rollupOptions: {
      input: { servidor: 'mcp/servidor.ts', login: 'mcp/login.ts' },
      output: { format: 'es', entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs' },
    },
  },
});
