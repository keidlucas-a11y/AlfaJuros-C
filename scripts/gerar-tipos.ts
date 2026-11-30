/**
 * npm run tipos → aplica as migrations num Postgres local e grava src/lib/banco.tipos.ts.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarBancoLocal } from '../src/test/banco/bancoLocal.ts';
import { gerarTipos } from './tipos-banco.ts';

const ARQUIVO_TIPOS = join(process.cwd(), 'src', 'lib', 'banco.tipos.ts');

const banco = await criarBancoLocal();
writeFileSync(ARQUIVO_TIPOS, await gerarTipos(banco.db), 'utf8');
await banco.db.close();
console.warn(`Tipos gravados em ${ARQUIVO_TIPOS}`);
