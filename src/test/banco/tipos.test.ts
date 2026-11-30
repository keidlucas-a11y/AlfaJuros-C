// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gerarTipos } from '../../../scripts/tipos-banco';
import { criarBancoLocal } from './bancoLocal';

it('src/lib/banco.tipos.ts está em dia com as migrations (rode `npm run tipos`)', async () => {
  const banco = await criarBancoLocal();
  const gerado = await gerarTipos(banco.db);
  const atual = readFileSync(join(process.cwd(), 'src', 'lib', 'banco.tipos.ts'), 'utf8').replace(/\r\n/g, '\n');
  expect(atual).toBe(gerado);
}, 60_000);
