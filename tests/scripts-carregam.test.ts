// Os scripts dos mods têm que carregar sem chamar o jogo. Na API 2.0 do Bedrock, enquanto o script está carregando
// ("early execution"), o jogo recusa quase tudo (buscar bloco, item, dimensão...) e o script inteiro para — foi o que
// deixou a Tocha sem luz. Aqui cada script é carregado com um jogo de mentira que só aceita o que o 2.0 aceita nessa
// hora: assinar eventos e agendar com system.run.

import { describe, expect, it, vi } from 'vitest';
import { readdirSync, existsSync } from 'fs';

const recusa = (nome: string) => {
  const erro = () => {
    throw new Error(`${nome} chamado enquanto o script carrega (early execution)`);
  };
  // devolve a si mesmo em qualquer propriedade (enums como StructureSaveMode.World), recusa chamar ou criar
  const p: any = new Proxy(function () {}, { get: () => p, apply: erro, construct: erro });
  return p;
};
const sinais = () => new Proxy({}, { get: () => ({ subscribe: () => () => {}, unsubscribe: () => {} }) });

vi.mock('@minecraft/server', () => {
  const nomes = ['BlockPermutation', 'ItemStack', 'ItemTypes', 'Player', 'StructureSaveMode', 'StructureRotation', 'GameMode', 'EquipmentSlot', 'MolangVariableMap', 'InputButton', 'ButtonState'];
  const mod: Record<string, unknown> = Object.fromEntries(nomes.map((n) => [n, recusa(n)]));
  const proibido = recusa('world');
  mod.world = new Proxy({}, { get: (_, k) => (k === 'afterEvents' || k === 'beforeEvents' ? sinais() : proibido) });
  mod.system = { run: () => 0, runInterval: () => 0, runTimeout: () => 0, runJob: () => 0, clearRun: () => {}, currentTick: 0, afterEvents: sinais(), beforeEvents: sinais() };
  return mod;
});
vi.mock('@minecraft/server-ui', () => ({ ActionFormData: recusa('ActionFormData'), ModalFormData: recusa('ModalFormData'), MessageFormData: recusa('MessageFormData') }));

describe('scripts dos mods', () => {
  const mods = readdirSync('mods').filter((d) => existsSync(`mods/${d}/scripts/main.js`));
  it('existem', () => expect(mods.length).toBeGreaterThanOrEqual(12));
  for (const m of mods)
    it(`${m}: carrega sem chamar o jogo antes da hora`, async () => {
      await expect(import(`../mods/${m}/scripts/main.js`)).resolves.toBeTruthy();
    });
});
