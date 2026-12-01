/**
 * Servidor MCP do AlfaJuros (stdio). O Claude o inicia sozinho a partir do .mcp.json.
 * Antes, faça o login uma vez: npm --prefix E:/AlfaJuros run mcp:login
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { criarFerramentas, INSTRUCOES, rodar } from './ferramentas';
import { criarClienteSupabase } from './sessao';

async function main() {
  const sb = criarClienteSupabase();
  const servidor = new McpServer({ name: 'alfajuros', version: '1.0.0' }, { instructions: INSTRUCOES });

  for (const f of criarFerramentas(sb as never)) {
    servidor.registerTool(
      f.nome,
      {
        title: f.titulo,
        description: f.descricao,
        inputSchema: f.entrada,
        annotations: { readOnlyHint: f.somenteLeitura, destructiveHint: f.nome === 'confirmar_operacao', openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        const sessao = await sb.auth.getSession();
        if (!sessao.data.session) {
          return {
            content: [{ type: 'text' as const, text: 'O MCP do AlfaJuros não está conectado. Peça ao usuário para rodar no terminal: npm --prefix E:/AlfaJuros run mcp:login' }],
            isError: true,
          };
        }
        const r = await rodar(f, args ?? {});
        return { content: [{ type: 'text' as const, text: r.texto }], isError: r.erro };
      },
    );
  }

  await servidor.connect(new StdioServerTransport());
}

main().catch((e: unknown) => {
  console.error('[alfajuros-mcp]', e);
  process.exit(1);
});
