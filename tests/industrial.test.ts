// Fizzi Fornalha Industrial: o pacote (bloco, itens, receitas, ícones) e, com um jogo de mentira, o comportamento do script:
// esquerda/direita, fundição, combustível proporcional, upgrades, retirar, quebrar e persistir.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8 } from 'fflate';
import { industrial, UPGRADES, BLOCO, CONCENTRADO } from '../src/mods/industrial';
import { dadosDoGuia } from '../src/mods/guia';
import { MODS } from '../src/mods/registry';
import { VERSOES, defaults, type PackOut } from '../src/mods/packs';

// ---------- jogo de mentira ----------

const jogo = vi.hoisted(() => {
  class ItemStack {
    maxAmount = 64;
    constructor(public typeId: string, public amount = 1) {}
  }
  const handlers: Record<string, (ev: any) => void> = {};
  const intervalos: { fn: () => void; ticks: number }[] = [];
  const props = new Map<string, unknown>();
  const sinal = (nome: string) => ({ subscribe: (f: (ev: any) => void) => void (handlers[nome] = f) });
  const estado: any = { tick: 0, dim: undefined };
  const formularios: { corpos: string[]; respostas: number[] } = { corpos: [], respostas: [] };
  const world = {
    afterEvents: { worldLoad: sinal('worldLoad'), playerBreakBlock: sinal('break'), playerPlaceBlock: sinal('place') },
    beforeEvents: { playerInteractWithBlock: sinal('interact') },
    getDynamicProperty: (k: string) => props.get(k),
    setDynamicProperty: (k: string, v: unknown) => void (v === undefined ? props.delete(k) : props.set(k, v)),
    getDimension: () => estado.dim,
  };
  const system = {
    run: (f: () => void) => f(),
    runInterval: (fn: () => void, ticks: number) => void intervalos.push({ fn, ticks }),
    waitTicks: () => Promise.resolve(),
    get currentTick() {
      return estado.tick;
    },
  };
  class ActionFormData {
    corpo = '';
    title() {
      return this;
    }
    body(t: string) {
      this.corpo = t;
      return this;
    }
    button() {
      return this;
    }
    async show() {
      formularios.corpos.push(this.corpo);
      const sel = formularios.respostas.shift();
      return sel === undefined ? { canceled: true } : { canceled: false, selection: sel };
    }
  }
  return { ItemStack, handlers, intervalos, props, world, system, estado, formularios, ActionFormData };
});

vi.mock('@minecraft/server', () => ({
  world: jogo.world,
  system: jogo.system,
  ItemStack: jogo.ItemStack,
  GameMode: { Creative: 'Creative', Survival: 'Survival' },
}));
vi.mock('@minecraft/server-ui', () => ({ ActionFormData: jogo.ActionFormData }));

const Item = jogo.ItemStack as any;
const MOD = 'industrial';
// caminho montado na hora: o TypeScript não procura tipos para um script .js
const carregarScript = () => import(`../mods/${MOD}/scripts/main.js`);

/** Inventário/baú com n espaços; addItem junta pilhas como o jogo. */
function container(n: number) {
  const slots: any[] = new Array(n).fill(undefined);
  return {
    size: n,
    slots,
    getItem: (i: number) => slots[i],
    setItem: (i: number, it?: any) => void (slots[i] = it),
    addItem(it: any) {
      let resto = it.amount;
      for (const s of slots) {
        if (resto > 0 && s && s.typeId === it.typeId && s.amount < s.maxAmount) {
          const p = Math.min(resto, s.maxAmount - s.amount);
          s.amount += p;
          resto -= p;
        }
      }
      for (let i = 0; i < n && resto > 0; i++) {
        if (!slots[i]) {
          const p = Math.min(resto, 64);
          slots[i] = new Item(it.typeId, p);
          resto -= p;
        }
      }
      return resto > 0 ? new Item(it.typeId, resto) : undefined;
    },
    total: (id: string) => slots.reduce((a, s) => a + (s?.typeId === id ? s.amount : 0), 0),
  };
}

interface Cena {
  maquina: any;
  esq: ReturnType<typeof container>;
  dir: ReturnType<typeof container>;
  mochila: ReturnType<typeof container>;
  jogador: any;
  dim: any;
  soltos: any[];
  barra: string[];
  blocos: Map<string, any>;
}

const POS = { x: 10, y: 64, z: 10 };
const pk = (p: { x: number; y: number; z: number }) => `${p.x},${p.y},${p.z}`;

/** Carrega o script de novo, com um mundo limpo: a máquina em (10,64,10), a frente apontando para `frente`, baús nos dois lados. */
async function cena(frente = 'south', opts: { criativo?: boolean; semBaus?: boolean } = {}): Promise<Cena> {
  for (const k of Object.keys(jogo.handlers)) delete jogo.handlers[k];
  jogo.intervalos.length = 0;
  jogo.props.clear();
  jogo.estado.tick = 0;
  jogo.formularios.corpos.length = 0;
  jogo.formularios.respostas.length = 0;
  const esq = container(27), dir = container(27), mochila = container(36);
  const soltos: any[] = [];
  const barra: string[] = [];
  const blocos = new Map<string, any>();
  const dim: any = {
    id: 'minecraft:overworld',
    getBlock: (p: any) => blocos.get(pk(p)) ?? { typeId: 'minecraft:air', ...p, location: p },
    spawnItem: (it: any) => void soltos.push(it),
  };
  const bloco = (tipo: string, p: any, extra: any = {}) => {
    const b: any = { typeId: tipo, ...p, location: { ...p }, dimension: dim, getComponent: () => undefined, ...extra };
    blocos.set(pk(p), b);
    return b;
  };
  const maquina = bloco(BLOCO, POS, { permutation: { getState: (n: string) => (n === 'minecraft:cardinal_direction' ? frente : undefined) } });
  const lados: Record<string, [number, number][]> = {
    south: [[-1, 0], [1, 0]], north: [[1, 0], [-1, 0]], east: [[0, 1], [0, -1]], west: [[0, -1], [0, 1]],
  };
  const [e, d] = lados[frente];
  if (!opts.semBaus) {
    bloco('minecraft:chest', { x: POS.x + e[0], y: POS.y, z: POS.z + e[1] }, { getComponent: (n: string) => (n === 'minecraft:inventory' ? { container: esq } : undefined) });
    bloco('minecraft:chest', { x: POS.x + d[0], y: POS.y, z: POS.z + d[1] }, { getComponent: (n: string) => (n === 'minecraft:inventory' ? { container: dir } : undefined) });
  }
  const jogador: any = {
    dimension: dim,
    location: { x: 10, y: 64, z: 14 },
    selectedSlotIndex: 0,
    isSneaking: false,
    getGameMode: () => (opts.criativo ? 'Creative' : 'Survival'),
    getComponent: (n: string) => (n === 'minecraft:inventory' ? { container: mochila } : undefined),
    onScreenDisplay: { setActionBar: (t: string) => void barra.push(t) },
  };
  jogo.estado.dim = dim;
  vi.resetModules();
  await carregarScript();
  return { maquina, esq, dir, mochila, jogador, dim, soltos, barra, blocos };
}

const ciclo = () => jogo.intervalos.find((i) => i.ticks === 20)!.fn;
const esperar = () => new Promise((r) => setTimeout(r, 0));

function passar(ticks: number) {
  for (let t = 0; t < ticks; t += 20) {
    jogo.estado.tick += 20;
    ciclo()();
  }
}

/** Clica na máquina e responde ao menu com os botões dados (0 converter, 1 retirar, 2 upgrade, 3 fechar). */
async function menu(c: Cena, ...botoes: number[]) {
  jogo.formularios.corpos.length = 0;
  jogo.formularios.respostas.push(...botoes, 3);
  const ev = { isFirstEvent: true, block: c.maquina, player: c.jogador, cancel: false };
  jogo.handlers.interact(ev);
  await esperar();
  return { ev, corpos: [...jogo.formularios.corpos] };
}

/** Põe um item na mão (espaço 0) e abre o menu para converter. */
async function abastecer(c: Cena, id: string, qtd: number) {
  c.mochila.setItem(0, new Item(id, qtd));
  return menu(c, 0);
}

const registroDe = () => JSON.parse((jogo.props.get('fi:o:10,64,10') as string | undefined) ?? 'null');

// ---------- o pacote ----------

describe('Fizzi Fornalha Industrial: pacote', () => {
  const [bp, rp] = industrial.build!(defaults(industrial)) as PackOut[];
  const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
  const png16 = (d: Uint8Array) => {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    return [dv.getUint32(16), dv.getUint32(20)];
  };

  it('o bloco guarda a direção, gira a textura e tem frente, lado, topo e baixo', () => {
    const b = j(bp.files, 'blocks/fornalha_industrial.json')['minecraft:block'];
    expect(b.description.identifier).toBe(BLOCO);
    expect(b.description.traits['minecraft:placement_direction']).toEqual({ enabled_states: ['minecraft:cardinal_direction'], y_rotation_offset: 180 });
    expect(b.permutations).toHaveLength(4);
    expect(b.permutations.map((p: any) => p.components['minecraft:transformation'].rotation[1]).sort((a: number, b: number) => a - b)).toEqual([0, 90, 180, 270]);
    const tex = j(rp.files, 'textures/terrain_texture.json').texture_data;
    for (const m of Object.values(b.components['minecraft:material_instances']) as any[]) expect(tex[m.texture]).toBeTruthy();
    for (const n of ['lado', 'frente', 'topo', 'baixo']) expect(png16(rp.files[`textures/blocks/fizzi_industrial_${n}.png`])).toEqual([16, 16]);
    expect(strFromU8(rp.files['texts/pt_BR.lang'])).toContain(`tile.${BLOCO}.name=Fornalha Industrial`);
  });

  it('3 upgrades e o combustível concentrado têm item, ícone 16x16 e nome; o concentrado não tem craft', () => {
    const tex = j(rp.files, 'textures/item_texture.json').texture_data;
    const lang = strFromU8(rp.files['texts/pt_BR.lang']);
    const itens = [...UPGRADES.map((u) => [u.id, u.arquivo, u.nome]), [CONCENTRADO, 'combustivel_concentrado', 'Combustível Concentrado']];
    for (const [id, arq, nome] of itens) {
      const it = j(bp.files, `items/${arq}.json`)['minecraft:item'];
      expect(it.description.identifier).toBe(id);
      expect(tex[it.components['minecraft:icon']]).toBeTruthy();
      expect(png16(rp.files[`textures/items/fizzi_${arq}.png`])).toEqual([16, 16]);
      expect(lang).toContain(`item.${id}=${nome}`);
    }
    expect(Object.keys(bp.files).filter((f) => f.startsWith('recipes/'))).toHaveLength(4);
    expect(Object.keys(bp.files).some((f) => f.includes('concentrado') && f.startsWith('recipes/'))).toBe(false);
  });

  it('crafts: máquina com 1 bloco de ferro, 5 barras, 2 funis e fornalha; cada upgrade leva o anterior', () => {
    const r = (nome: string) => j(bp.files, `recipes/${nome}.json`)['minecraft:recipe_shaped'];
    const m = r('fornalha_industrial');
    expect(m.pattern).toEqual(['IBI', 'HFH', 'III']);
    expect(m.key).toEqual({ I: { item: 'minecraft:iron_ingot' }, B: { item: 'minecraft:iron_block' }, H: { item: 'minecraft:hopper' }, F: { item: 'minecraft:furnace' } });
    expect(m.result).toEqual({ item: BLOCO, count: 1 });
    expect(r('industrial_upgrade_1').pattern).toEqual(['OIO', 'IBI', 'OIO']);
    expect(r('industrial_upgrade_1').key.O).toEqual({ item: 'minecraft:obsidian' });
    expect(r('industrial_upgrade_2').key).toMatchObject({ G: { item: 'minecraft:gold_ingot' }, Z: { item: 'minecraft:blaze_rod' }, K: { item: UPGRADES[0].id } });
    expect(r('industrial_upgrade_3').key).toMatchObject({ D: { item: 'minecraft:diamond' }, R: { item: 'minecraft:redstone_block' }, K: { item: UPGRADES[1].id } });
  });

  it('manifest liga o pacote de recursos e o server-ui; Guia a partir da V7; registrado e no Guia', () => {
    const m = j(bp.files, 'manifest.json'), mr = j(rp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ uuid: mr.header.uuid, version: mr.header.version });
    expect(m.dependencies).toContainEqual({ module_name: '@minecraft/server-ui', version: '2.0.0' });
    expect(VERSOES.industrial).toBeGreaterThanOrEqual(1);
    expect(VERSOES.guia).toBeGreaterThanOrEqual(7);
    expect(MODS.some((x) => x.id === 'industrial')).toBe(true);
    const e = dadosDoGuia(MODS).find((x) => x.nome === 'Fizzi Fornalha Industrial')!;
    expect(e.crafts).toHaveLength(4);
  });
});

// ---------- o script ----------

describe('Fizzi Fornalha Industrial: script', () => {
  beforeEach(() => {
    jogo.estado.tick = 0;
  });

  it.each([
    ['south', 'oeste', 'leste'],
    ['north', 'leste', 'oeste'],
    ['east', 'sul', 'norte'],
    ['west', 'norte', 'sul'],
  ])('frente para %s: entrada a %s e saída a %s (de frente para a máquina)', async (frente, esq, dir) => {
    const c = await cena(frente);
    jogo.handlers.place({ block: c.maquina, dimension: c.dim, player: c.jogador });
    expect(c.barra.at(-1)).toContain(`baú de entrada a ${esq}`);
    expect(c.barra.at(-1)).toContain(`baú de saída a ${dir}`);
    // o baú da esquerda é de fato o de entrada: o item sai de lá e chega no outro
    await abastecer(c, 'minecraft:coal', 1);
    c.esq.setItem(0, new Item('minecraft:iron_ore', 4));
    passar(200); // 3x: 3 itens
    expect(c.dir.total('minecraft:iron_ingot')).toBe(3);
    expect(c.esq.total('minecraft:iron_ore')).toBe(1);
  });

  it('clicar abre o menu (sem agachar) e agachado deixa o clique normal', async () => {
    const c = await cena();
    const { ev, corpos } = await menu(c);
    expect(ev.cancel).toBe(true);
    expect(corpos[0]).toContain('baú encontrado');
    c.jogador.isSneaking = true;
    const ev2 = { isFirstEvent: true, block: c.maquina, player: c.jogador, cancel: false };
    jogo.handlers.interact(ev2);
    expect(ev2.cancel).toBe(false);
  });

  it('converter combustível da mão: carvão vale 8, lava devolve o balde, não-combustível é recusado, tanque tem limite', async () => {
    const c = await cena();
    let r = await abastecer(c, 'minecraft:coal', 3);
    expect(c.mochila.getItem(0)).toBeUndefined();
    expect(registroDe().fuel).toBe(3 * 1600);
    r = await abastecer(c, 'minecraft:lava_bucket', 1);
    expect(c.mochila.getItem(0)).toMatchObject({ typeId: 'minecraft:bucket' });
    expect(registroDe().fuel).toBe(3 * 1600 + 20000);
    r = await abastecer(c, 'minecraft:dirt', 5);
    expect(c.mochila.getItem(0).amount).toBe(5);
    expect(r.corpos.at(-1)).toContain('Esse item não queima');
    // concentrado vale 16
    c.mochila.setItem(0, undefined);
    r = await abastecer(c, CONCENTRADO, 2);
    expect(registroDe().fuel).toBe(3 * 1600 + 20000 + 2 * 3200);
    // tanque cheio
    r = await abastecer(c, 'minecraft:coal_block', 64);
    r = await abastecer(c, 'minecraft:coal_block', 64);
    expect(registroDe().fuel).toBeLessThanOrEqual(10000 * 200);
    for (let i = 0; i < 3; i++) await abastecer(c, 'minecraft:coal_block', 64);
    expect(registroDe().fuel).toBeLessThanOrEqual(10000 * 200);
  });

  it('aceita todos os combustíveis do jogo (valores em ticks, como na fornalha comum)', async () => {
    const casos: [string, number][] = [
      ['minecraft:coal', 1600], ['minecraft:charcoal', 1600], ['minecraft:coal_block', 16000], ['minecraft:lava_bucket', 20000],
      ['minecraft:blaze_rod', 2400], ['minecraft:dried_kelp_block', 4000], ['minecraft:stick', 100], ['minecraft:bamboo', 50],
      ['minecraft:scaffolding', 50], ['minecraft:bowl', 100], ['minecraft:ladder', 300], ['minecraft:oak_planks', 300],
      ['minecraft:crimson_planks', 0], ['minecraft:warped_stem', 0], ['minecraft:stripped_birch_log', 300], ['minecraft:cherry_wood', 300],
      ['minecraft:poplar_planks', 300], ['minecraft:oak_slab', 150], ['minecraft:oak_stairs', 300], ['minecraft:oak_fence', 300],
      ['minecraft:fence_gate', 300], ['minecraft:wooden_door', 200], ['minecraft:spruce_door', 200], ['minecraft:oak_sign', 200],
      ['minecraft:oak_boat', 1200], ['minecraft:oak_chest_boat', 1200], ['minecraft:bamboo_raft', 1200], ['minecraft:acacia_sapling', 100],
      ['minecraft:wooden_button', 100], ['minecraft:oak_button', 100], ['minecraft:wooden_pressure_plate', 300], ['minecraft:trapdoor', 300],
      ['minecraft:chest', 300], ['minecraft:barrel', 300], ['minecraft:crafting_table', 300], ['minecraft:bookshelf', 300],
      ['minecraft:noteblock', 300], ['minecraft:jukebox', 300], ['minecraft:bow', 300], ['minecraft:fishing_rod', 300],
      ['minecraft:wooden_sword', 200], ['minecraft:bamboo_block', 300], ['minecraft:bamboo_mosaic_slab', 150],
      ['minecraft:iron_ingot', 0], ['minecraft:stone_sword', 0], ['minecraft:oak_leaves', 0],
    ];
    const c = await cena();
    for (const [id, ticks] of casos) {
      const antes: number = registroDe()?.fuel ?? 0;
      c.mochila.setItem(0, undefined);
      await abastecer(c, id, 1);
      expect(registroDe().fuel - antes, id).toBe(ticks);
    }
  });

  it('sem upgrade já funde 3x mais rápido que a fornalha comum, e cada 1 de combustível funde 1 item', async () => {
    const c = await cena();
    await abastecer(c, 'minecraft:coal', 1); // 8 de combustível
    c.esq.setItem(0, new Item('minecraft:iron_ore', 20));
    passar(200); // 200 ticks × 3 = 3 itens
    expect(c.dir.total('minecraft:iron_ingot')).toBe(3);
    passar(340); // 540 ticks no total: os 8 itens do combustível; ele acaba
    expect(c.dir.total('minecraft:iron_ingot')).toBe(8);
    expect(c.esq.total('minecraft:iron_ore')).toBe(12);
    passar(1000);
    expect(c.dir.total('minecraft:iron_ingot')).toBe(8); // sem combustível, parou
    expect(registroDe().fuel).toBe(0);
  });

  it.each([
    [1, 4.5],
    [2, 8],
    [3, 12],
  ])('upgrade %i: %fx mais rápido, gastando o mesmo combustível por item', async (nivel, mult) => {
    const c = await cena();
    c.mochila.setItem(5, new Item(UPGRADES[nivel - 1].id, 1));
    await menu(c, 2);
    expect(registroDe().nivel).toBe(nivel);
    await abastecer(c, 'minecraft:coal', 1); // 8 de combustível
    c.esq.setItem(0, new Item('minecraft:iron_ore', 64));
    passar(1600 / mult + 20);
    expect(c.dir.total('minecraft:iron_ingot')).toBe(8);
    expect(registroDe().fuel).toBe(0);
  });

  it('agachado com o upgrade na mão: instala direto, gasta 1, devolve o antigo e não abre o menu', async () => {
    const c = await cena();
    c.jogador.isSneaking = true;
    const clicar = (item: any) => {
      const ev = { isFirstEvent: true, block: c.maquina, player: c.jogador, itemStack: item, cancel: false };
      jogo.handlers.interact(ev);
      return ev;
    };
    c.mochila.setItem(0, new Item(UPGRADES[0].id, 2));
    let ev = clicar(c.mochila.getItem(0));
    expect(ev.cancel).toBe(true);
    expect(registroDe().nivel).toBe(1);
    expect(c.mochila.getItem(0).amount).toBe(1); // gastou só 1
    expect(c.barra.at(-1)).toContain('Upgrade instalado');
    expect(jogo.formularios.corpos).toHaveLength(0); // não abriu o menu
    // um igual não é gasto
    ev = clicar(c.mochila.getItem(0));
    expect(ev.cancel).toBe(true);
    expect(c.mochila.getItem(0).amount).toBe(1);
    expect(c.barra.at(-1)).toContain('não é melhor');
    // um melhor sobe e devolve o antigo
    c.mochila.setItem(1, new Item(UPGRADES[2].id, 1));
    c.jogador.selectedSlotIndex = 1;
    clicar(c.mochila.getItem(1));
    expect(registroDe().nivel).toBe(3);
    expect(c.mochila.getItem(1)).toBeUndefined();
    expect(c.mochila.total(UPGRADES[0].id)).toBe(2); // o antigo voltou (1 que sobrou + 1 devolvido)
    // agachado com outra coisa na mão: o clique é normal
    c.mochila.setItem(2, new Item('minecraft:dirt', 1));
    expect(clicar(c.mochila.getItem(2)).cancel).toBe(false);
    expect(clicar(undefined).cancel).toBe(false);
    // em pé com o upgrade na mão: abre o menu, não instala sozinho
    c.jogador.isSneaking = false;
    c.jogador.selectedSlotIndex = 0;
    jogo.formularios.respostas.push(3);
    const em = clicar(c.mochila.getItem(0));
    await esperar();
    expect(em.cancel).toBe(true);
    expect(jogo.formularios.corpos).toHaveLength(1);
    expect(registroDe().nivel).toBe(3);
  });

  it('agachado com combustível na mão: converte direto (pilha toda), sem abrir o menu; item que não queima segue normal', async () => {
    const c = await cena();
    c.jogador.isSneaking = true;
    const clicar = (item: any) => {
      const ev = { isFirstEvent: true, block: c.maquina, player: c.jogador, itemStack: item, cancel: false };
      jogo.handlers.interact(ev);
      return ev;
    };
    c.mochila.setItem(0, new Item('minecraft:coal', 3));
    let ev = clicar(c.mochila.getItem(0));
    expect(ev.cancel).toBe(true);
    expect(c.mochila.getItem(0)).toBeUndefined();
    expect(registroDe().fuel).toBe(3 * 1600);
    expect(c.barra.at(-1)).toContain('+24');
    expect(jogo.formularios.corpos).toHaveLength(0);
    // lava devolve o balde, uma vez só
    c.mochila.setItem(0, new Item('minecraft:lava_bucket', 1));
    clicar(c.mochila.getItem(0));
    expect(c.mochila.getItem(0)).toMatchObject({ typeId: 'minecraft:bucket', amount: 1 });
    expect(c.soltos).toHaveLength(0);
    expect(registroDe().fuel).toBe(3 * 1600 + 20000);
    // concentrado também vale
    c.mochila.setItem(0, new Item(CONCENTRADO, 2));
    clicar(c.mochila.getItem(0));
    expect(registroDe().fuel).toBe(3 * 1600 + 20000 + 2 * 3200);
    // o que não queima: clique normal
    c.mochila.setItem(0, new Item('minecraft:dirt', 5));
    ev = clicar(c.mochila.getItem(0));
    expect(ev.cancel).toBe(false);
    expect(c.mochila.getItem(0).amount).toBe(5);
  });

  it('se o jogo não tirar o item da mão, o combustível e o upgrade NÃO valem (nunca duplica)', async () => {
    const c = await cena();
    c.mochila.setItem(0, new Item('minecraft:coal', 4));
    const setItem = c.mochila.setItem;
    c.mochila.setItem = () => {}; // o jogo ignora a troca
    let r = await menu(c, 0);
    expect(registroDe().fuel).toBe(0);
    expect(r.corpos.at(-1)).toContain('Nada foi convertido');
    c.mochila.setItem = () => {
      throw new Error('falhou');
    };
    r = await menu(c, 0);
    expect(registroDe().fuel).toBe(0);
    c.mochila.setItem = setItem;
    c.mochila.setItem(0, new Item(UPGRADES[0].id, 1));
    c.mochila.setItem = () => {};
    r = await menu(c, 2);
    expect(registroDe().nivel).toBe(0);
    expect(r.corpos.at(-1)).toContain('Nada foi instalado');
  });

  it('tirar e pôr combustível nunca cria nem some combustível (300 jogadas aleatórias)', async () => {
    const c = await cena();
    let semente = 12345;
    const rnd = (n: number) => {
      semente = (semente * 1103515245 + 12345) & 0x7fffffff;
      return semente % n;
    };
    const combustiveis: [string, number][] = [
      ['minecraft:coal', 1600], ['minecraft:oak_planks', 300], ['minecraft:lava_bucket', 20000], ['minecraft:stick', 100],
      ['minecraft:blaze_rod', 2400], [CONCENTRADO, 3200], ['minecraft:coal_block', 16000],
    ];
    let esperado = 0;
    for (let i = 0; i < 300; i++) {
      if (rnd(3) === 0) {
        const antes = c.mochila.total(CONCENTRADO) + c.soltos.filter((s) => s.typeId === CONCENTRADO).reduce((a, s) => a + s.amount, 0);
        await menu(c, 1);
        const depois = c.mochila.total(CONCENTRADO) + c.soltos.filter((s) => s.typeId === CONCENTRADO).reduce((a, s) => a + s.amount, 0);
        esperado -= (depois - antes) * 3200;
      } else {
        const [id, v] = combustiveis[rnd(combustiveis.length)];
        c.mochila.setItem(0, new Item(id, id === 'minecraft:lava_bucket' ? 1 : 1 + rnd(6)));
        const antes = c.mochila.total(id);
        await menu(c, 0);
        esperado += (antes - c.mochila.total(id)) * v;
      }
      expect(registroDe().fuel, `jogada ${i}`).toBe(esperado);
    }
  }, 60000);

  it('não gasta nada sem baú, sem receita ou com a saída cheia', async () => {
    const semBaus = await cena('south', { semBaus: true });
    await abastecer(semBaus, 'minecraft:coal', 1);
    passar(600);
    expect(registroDe().fuel).toBe(1600);

    const semReceita = await cena();
    await abastecer(semReceita, 'minecraft:coal', 1);
    semReceita.esq.setItem(0, new Item('minecraft:dirt', 10));
    passar(600);
    expect(registroDe().fuel).toBe(1600);
    expect(semReceita.esq.total('minecraft:dirt')).toBe(10);

    const cheia = await cena();
    await abastecer(cheia, 'minecraft:coal', 1);
    cheia.esq.setItem(0, new Item('minecraft:iron_ore', 10));
    for (let i = 0; i < 27; i++) cheia.dir.setItem(i, new Item('minecraft:iron_ingot', 64));
    passar(600);
    expect(registroDe().fuel).toBe(1600);
    expect(cheia.esq.total('minecraft:iron_ore')).toBe(10);
    // abriu espaço: volta a trabalhar
    cheia.dir.setItem(0, undefined);
    passar(20); // o tempo que ficou parado fica guardado (no máximo 1 item)
    expect(cheia.esq.total('minecraft:iron_ore')).toBe(9);
  });

  it('funde troncos em carvão vegetal e vários tipos de item no mesmo baú', async () => {
    const c = await cena();
    await abastecer(c, 'minecraft:coal', 1);
    c.esq.setItem(0, new Item('minecraft:oak_log', 2));
    c.esq.setItem(1, new Item('minecraft:sand', 2));
    passar(800);
    expect(c.dir.total('minecraft:charcoal')).toBe(2);
    expect(c.dir.total('minecraft:glass')).toBe(2);
  });

  it('retirar: devolve Concentrado (16 cada) e o resto fica; com pouco combustível avisa', async () => {
    const c = await cena();
    let r = await menu(c, 1);
    expect(r.corpos.at(-1)).toContain('Precisa de pelo menos 16');
    await abastecer(c, 'minecraft:coal', 3); // 24
    r = await menu(c, 1);
    expect(c.mochila.total(CONCENTRADO)).toBe(1);
    expect(registroDe().fuel).toBe(8 * 200);
    expect(r.corpos.at(-1)).toContain('Retirou 1 Combustível Concentrado');
    // o concentrado volta pelo menu e vale 16
    await abastecer(c, CONCENTRADO, 1);
    expect(registroDe().fuel).toBe(8 * 200 + 3200);
  });

  it('retirar NÃO solta nada no chão quando cabe no inventário (bug da duplicação); só o que não cabe cai', async () => {
    const c = await cena();
    await abastecer(c, 'minecraft:coal_block', 3); // 240 de combustível = 15 concentrados
    await menu(c, 1);
    expect(c.mochila.total(CONCENTRADO)).toBe(15);
    expect(c.soltos).toHaveLength(0);
    // inventário cheio: tudo cai no chão, uma vez só
    await abastecer(c, 'minecraft:coal_block', 3); // mais 15 concentrados de combustível
    for (let i = 0; i < 36; i++) c.mochila.setItem(i, new Item('minecraft:dirt', 64));
    await menu(c, 1);
    expect(c.mochila.total(CONCENTRADO)).toBe(0);
    expect(c.soltos.reduce((a, s) => a + (s.typeId === CONCENTRADO ? s.amount : 0), 0)).toBe(15);
  });

  it('instalar upgrade: usa o melhor do inventário, devolve o antigo e recusa um pior', async () => {
    const c = await cena();
    let r = await menu(c, 2);
    expect(r.corpos.at(-1)).toContain('não tem no inventário um upgrade melhor');
    c.mochila.setItem(1, new Item(UPGRADES[0].id, 1));
    c.mochila.setItem(2, new Item(UPGRADES[1].id, 1));
    await menu(c, 2);
    expect(registroDe().nivel).toBe(2); // pegou o melhor
    expect(c.mochila.total(UPGRADES[1].id)).toBe(0);
    expect(c.mochila.total(UPGRADES[0].id)).toBe(1); // o menor ficou com o jogador
    r = await menu(c, 2); // só tem o pior: recusa
    expect(registroDe().nivel).toBe(2);
    c.mochila.setItem(3, new Item(UPGRADES[2].id, 1));
    await menu(c, 2);
    expect(registroDe().nivel).toBe(3);
    expect(c.mochila.total(UPGRADES[1].id)).toBe(1); // o upgrade antigo voltou
  });

  it('quebrar: o upgrade e o combustível (em Concentrado) voltam; no criativo não sobra nada; some da lista', async () => {
    const c = await cena();
    c.mochila.setItem(1, new Item(UPGRADES[1].id, 1));
    await menu(c, 2);
    await abastecer(c, 'minecraft:coal', 5); // 40 de combustível = 2 concentrados + 8
    jogo.handlers.break({ brokenBlockPermutation: { type: { id: BLOCO } }, block: c.maquina, dimension: c.dim, player: c.jogador });
    expect(c.soltos.map((s) => `${s.typeId}x${s.amount}`).sort()).toEqual([`${CONCENTRADO}x2`, `${UPGRADES[1].id}x1`].sort());
    expect(jogo.props.has('fi:o:10,64,10')).toBe(false);
    expect(jogo.props.get('fi:lista')).toBe('[]');

    const cr = await cena('south', { criativo: true });
    await abastecer(cr, 'minecraft:coal', 5);
    jogo.handlers.break({ brokenBlockPermutation: { type: { id: BLOCO } }, block: cr.maquina, dimension: cr.dim, player: cr.jogador });
    expect(cr.soltos).toHaveLength(0);
  });

  it('a máquina sumiu sem passar por quebra (explosão): o que estava dentro cai no lugar', async () => {
    const c = await cena();
    await abastecer(c, 'minecraft:coal', 2); // 16 = 1 concentrado
    c.blocos.set(pk(POS), { typeId: 'minecraft:air', ...POS, location: POS });
    passar(20);
    expect(c.soltos).toHaveLength(0); // 1ª leitura: ainda confere
    passar(20);
    expect(c.soltos.map((s) => s.typeId)).toEqual([CONCENTRADO]);
    expect(jogo.props.has('fi:o:10,64,10')).toBe(false);
  });

  it('chunk descarregado: espera sem gastar nem apagar', async () => {
    const c = await cena();
    await abastecer(c, 'minecraft:coal', 1);
    c.esq.setItem(0, new Item('minecraft:iron_ore', 5));
    const getBlock = c.dim.getBlock;
    c.dim.getBlock = () => undefined;
    passar(600);
    expect(registroDe().fuel).toBe(1600);
    c.dim.getBlock = getBlock;
    passar(200);
    expect(c.dir.total('minecraft:iron_ingot')).toBeGreaterThanOrEqual(1);
  });

  it('o estado e o combustível voltam quando o mundo carrega; um registro estragado não apaga os outros', async () => {
    const c = await cena();
    c.mochila.setItem(1, new Item(UPGRADES[0].id, 1));
    await menu(c, 2);
    await abastecer(c, 'minecraft:coal', 1);
    const guardado = new Map(jogo.props);
    guardado.set('fi:lista', JSON.stringify(['fi:o:1,64,1', 'fi:o:10,64,10']));
    guardado.set('fi:o:1,64,1', '{isso não é json');
    for (const k of Object.keys(jogo.handlers)) delete jogo.handlers[k];
    jogo.intervalos.length = 0;
    jogo.props.clear();
    for (const [k, v] of guardado) jogo.props.set(k, v);
    vi.resetModules();
    await carregarScript();
    c.esq.setItem(0, new Item('minecraft:iron_ore', 30));
    passar(1600 / 4.5 + 20);
    expect(c.dir.total('minecraft:iron_ingot')).toBe(8); // 4,5x, com o combustível guardado
  });
});
