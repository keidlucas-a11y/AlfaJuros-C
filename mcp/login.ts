/**
 * Login do MCP do AlfaJuros (rodar uma vez, no SEU terminal):
 *
 *   npm --prefix E:/AlfaJuros run mcp:login
 *
 * Pede e-mail e senha aqui no terminal (a senha não aparece nem fica salva) e grava
 * só a sessão em ~/.alfajuros/mcp-sessao.json. Para sair: npm run mcp:login -- --sair
 */
/* eslint-disable no-console -- programa de terminal: as mensagens são a interface */
import { createInterface } from 'node:readline';
import { ARQUIVO_SESSAO, criarClienteSupabase } from './sessao';

function perguntar(texto: string, oculto = false): Promise<string> {
  return new Promise((resolver) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // Não ecoa o que é digitado (só um * por caractere).
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.startsWith(texto)) process.stdout.write(texto);
        else if (s.includes('\n') || s.includes('\r')) process.stdout.write('\n');
        else process.stdout.write('*'.repeat(s.length));
      };
    }
    rl.question(texto, (resposta) => {
      rl.close();
      resolver(resposta.trim());
    });
  });
}

async function main() {
  const sb = criarClienteSupabase();
  if (process.argv.includes('--sair')) {
    await sb.auth.signOut();
    console.log('Sessão do MCP encerrada neste computador.');
    return;
  }
  const atual = await sb.auth.getSession();
  if (atual.data.session) {
    console.log(`Já conectado como ${atual.data.session.user.email}. Para trocar de conta: npm run mcp:login -- --sair`);
    return;
  }
  console.log('AlfaJuros — conectar o Claude à sua conta\n');
  const email = await perguntar('E-mail: ');
  const senha = await perguntar('Senha: ', true);
  const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error || !data.session) {
    console.error(`\nNão foi possível entrar: ${error?.message ?? 'sem sessão'}.`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nConectado como ${data.user.email}. Sessão salva em ${ARQUIVO_SESSAO} (a senha não foi guardada).`);
  console.log('Agora reinicie o Claude para ele carregar o MCP do AlfaJuros.');
}

void main();
