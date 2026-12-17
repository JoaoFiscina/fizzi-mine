// Fizzi Quarry: ao quebrar, os módulos viram itens e a configuração fica guardada; a próxima Quarry colocada já nasce com ela.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const jogo = vi.hoisted(() => {
  class ItemStack {
    constructor(public typeId: string, public amount = 1) {}
  }
  const handlers: Record<string, (ev: any) => void> = {};
  const props = new Map<string, unknown>();
  const sinal = (nome: string) => ({ subscribe: (f: (ev: any) => void) => void (handlers[nome] = f) });
  const world = {
    afterEvents: {
      worldLoad: sinal('worldLoad'),
      playerPlaceBlock: sinal('place'),
      playerBreakBlock: sinal('break'),
      blockExplode: sinal('explode'),
    },
    beforeEvents: { playerInteractWithBlock: sinal('interact') },
    getDynamicProperty: (k: string) => props.get(k),
    setDynamicProperty: (k: string, v: unknown) => void (v === undefined ? props.delete(k) : props.set(k, v)),
    getDimension: () => undefined,
  };
  const system = { run: (f: () => void) => f(), runInterval: () => 0, runTimeout: () => 0, waitTicks: () => Promise.resolve(), currentTick: 0 };
  return { ItemStack, handlers, props, world, system };
});

vi.mock('@minecraft/server', () => ({ world: jogo.world, system: jogo.system, ItemStack: jogo.ItemStack }));
vi.mock('@minecraft/server-ui', () => ({ ActionFormData: class {}, ModalFormData: class {}, MessageFormData: class {} }));

const MOD = 'quarry';
const carregarScript = () => import(`../mods/${MOD}/scripts/main.js`);
const BLOCO = 'fizzi:quarry';

function cena(x = 5, y = 64, z = 5) {
  const soltos: { id: string; n: number }[] = [];
  const dim: any = {
    id: 'minecraft:overworld',
    spawnItem: (it: any) => void soltos.push({ id: it.typeId, n: it.amount }),
    spawnParticle: () => {},
    playSound: () => {},
    getBlock: () => undefined,
  };
  const barra: string[] = [];
  const jogador: any = { getViewDirection: () => ({ x: 0, y: 0, z: 1 }), onScreenDisplay: { setActionBar: (t: string) => barra.push(t) } };
  const local = { x, y, z };
  const colocar = () => jogo.handlers.place({ block: { typeId: BLOCO, location: local }, dimension: dim, player: jogador });
  const quebrar = () => jogo.handlers.break({ brokenBlockPermutation: { type: { id: BLOCO } }, dimension: dim, block: { location: local } });
  const explodir = () => jogo.handlers.explode({ explodedBlockPermutation: { type: { id: BLOCO } }, dimension: dim, block: { location: local } });
  const guardada = () => JSON.parse(String(jogo.props.get(`fizzi:q_minecraft:overworld_${x}_${y}_${z}`) ?? 'null'));
  return { soltos, barra, colocar, quebrar, explodir, guardada };
}

beforeEach(async () => {
  jogo.props.clear();
  vi.resetModules();
  await carregarScript();
});

describe('Quarry: quebrar', () => {
  it('solta os módulos instalados como itens, em pilhas de até 16', () => {
    const c = cena();
    c.colocar();
    const q = c.guardada();
    q.vel = 16;
    q.efi = 3;
    q.fort = 1;
    jogo.props.set('fizzi:q_minecraft:overworld_5_64_5', JSON.stringify(q));
    // o script mantém o estado em memória: recarrega para ler o que foi salvo
    return carregarScript().then(() => {
      jogo.handlers.worldLoad({});
      c.quebrar();
      expect(c.soltos).toEqual([
        { id: 'fizzi:modulo_velocidade', n: 16 },
        { id: 'fizzi:modulo_eficiencia', n: 3 },
        { id: 'fizzi:modulo_fortuna', n: 1 },
      ]);
      expect(c.guardada()).toBeNull(); // a Quarry some do mundo
    });
  });

  it('sem módulos não solta nada; explosão também apaga a Quarry', () => {
    const c = cena();
    c.colocar();
    c.explodir();
    expect(c.soltos).toEqual([]);
    expect(c.guardada()).toBeNull();
  });
});

describe('Quarry: última configuração', () => {
  it('a primeira Quarry nasce com o padrão e avisa para configurar', () => {
    const c = cena();
    c.colocar();
    expect(c.barra[0]).toContain('clique para configurar');
    expect(jogo.props.has('fizzi:quarry_ultima')).toBe(false);
  });

  it('ao quebrar guarda modo, área, profundidade e direção; a próxima Quarry colocada já nasce com isso', async () => {
    const velha = cena(5, 64, 5);
    velha.colocar();
    const q = velha.guardada();
    Object.assign(q, { modo: 1, larg: 7, alt: 4, comp: 9, prof: 40, dir: 3, i: 99, feitos: 99, ligada: true, vel: 2, tanque: 5 });
    jogo.props.set('fizzi:q_minecraft:overworld_5_64_5', JSON.stringify(q));
    await carregarScript();
    jogo.handlers.worldLoad({});
    velha.quebrar();

    const nova = cena(20, 70, -3);
    nova.colocar();
    const n = nova.guardada();
    expect(n).toMatchObject({ modo: 1, larg: 7, alt: 4, comp: 9, prof: 40, dir: 3 });
    // sem progresso, desligada e sem módulos: só a configuração vem junto
    expect(n).toMatchObject({ i: 0, feitos: 0, ligada: false, vel: 0, efi: 0, fort: 0, tanque: 0 });
    expect(nova.barra[0]).toContain('última configuração');
  });

  it('valores guardados fora dos limites (ou estragados) não quebram a Quarry nova', () => {
    jogo.props.set('fizzi:quarry_ultima', JSON.stringify({ modo: 5, larg: 500, comp: -3, alt: 'x', prof: 9999, dir: 7 }));
    const c = cena();
    c.colocar();
    expect(c.guardada()).toMatchObject({ modo: 0, larg: 32, comp: 1, alt: 3, prof: 150, dir: 3 });
    jogo.props.set('fizzi:quarry_ultima', '{estragado');
    const d = cena(1, 1, 1);
    d.colocar();
    expect(d.guardada()).toMatchObject({ larg: 16, comp: 16, prof: 64 }); // padrão
  });
});
