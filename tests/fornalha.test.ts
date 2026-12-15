// Fizzi Fornalha: o pacote (itens, receitas, ícones) e, com um jogo de mentira, o comportamento do script:
// usar o kit, cozinhar mais rápido, combustível proporcional, XP, quebrar, sumir e os indicadores.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8 } from 'fflate';
import { fornalha, KITS, PLACAS } from '../src/mods/fornalha';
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
  const estado: any = { tick: 0, dim: undefined, jogadores: [] as any[] };
  const world = {
    afterEvents: { worldLoad: sinal('worldLoad'), playerBreakBlock: sinal('break') },
    beforeEvents: { playerInteractWithBlock: sinal('interact') },
    getDynamicProperty: (k: string) => props.get(k),
    setDynamicProperty: (k: string, v: unknown) => void (v === undefined ? props.delete(k) : props.set(k, v)),
    getDimension: () => estado.dim,
    getAllPlayers: () => estado.jogadores,
  };
  const system = {
    run: (f: () => void) => f(),
    runInterval: (fn: () => void, ticks: number) => void intervalos.push({ fn, ticks }),
    get currentTick() {
      return estado.tick;
    },
  };
  return { ItemStack, handlers, intervalos, props, world, system, estado };
});

vi.mock('@minecraft/server', () => ({
  world: jogo.world,
  system: jogo.system,
  ItemStack: jogo.ItemStack,
  GameMode: { Creative: 'Creative', Survival: 'Survival' },
  MolangVariableMap: class {
    setColorRGB() {}
  },
}));

const Item = jogo.ItemStack as any;
// caminho montado na hora (como em scripts-carregam.test.ts): o TypeScript não procura tipos para um script .js
const MOD = 'fornalha';
const carregarScript = () => import(`../mods/${MOD}/scripts/main.js`);

/** Inventário com n espaços. */
function container(n: number) {
  const slots: any[] = new Array(n).fill(undefined);
  return {
    size: n,
    slots,
    getItem: (i: number) => slots[i],
    setItem: (i: number, it?: any) => void (slots[i] = it),
    addItem(it: any) {
      const i = slots.findIndex((s) => !s);
      if (i < 0) return it;
      slots[i] = it;
      return undefined;
    },
  };
}

interface Cena {
  fornalha: ReturnType<typeof container>;
  bloco: any;
  dim: any;
  jogador: any;
  mochila: ReturnType<typeof container>;
  soltos: any[];
  particulas: any[];
  barra: string[];
  xp: number[];
}

/** Carrega o script de novo, com um mundo limpo e uma fornalha acesa em (10, 64, 10). */
async function cena(opts: { acesa?: boolean; criativo?: boolean } = {}): Promise<Cena> {
  for (const k of Object.keys(jogo.handlers)) delete jogo.handlers[k];
  jogo.intervalos.length = 0;
  jogo.props.clear();
  jogo.estado.tick = 0;
  const fornalhaInv = container(3);
  const mochila = container(36);
  const soltos: any[] = [];
  const particulas: any[] = [];
  const barra: string[] = [];
  const xp: number[] = [];
  const bloco: any = {
    typeId: opts.acesa === false ? 'minecraft:furnace' : 'minecraft:lit_furnace',
    location: { x: 10, y: 64, z: 10 },
    getComponent: (n: string) => (n === 'minecraft:inventory' ? { container: fornalhaInv } : undefined),
  };
  const dim: any = {
    id: 'minecraft:overworld',
    getBlock: () => bloco,
    spawnItem: (it: any) => void soltos.push(it),
    spawnParticle: (nome: string, pos: any) => void particulas.push({ nome, pos }),
  };
  bloco.dimension = dim;
  const jogador: any = {
    dimension: dim,
    location: { x: 10, y: 64, z: 12 },
    selectedSlotIndex: 0,
    getGameMode: () => (opts.criativo ? 'Creative' : 'Survival'),
    getComponent: (n: string) => (n === 'minecraft:inventory' ? { container: mochila } : undefined),
    onScreenDisplay: { setActionBar: (t: string) => void barra.push(t) },
    playSound: () => {},
    addExperience: (n: number) => void xp.push(n),
    getBlockFromViewDirection: () => ({ block: bloco }),
  };
  jogo.estado.dim = dim;
  jogo.estado.jogadores = [jogador];
  vi.resetModules();
  await carregarScript();
  return { fornalha: fornalhaInv, bloco, dim, jogador, mochila, soltos, particulas, barra, xp };
}

const ciclo = () => jogo.intervalos.find((i) => i.ticks === 20)!.fn;
const indicadores = () => jogo.intervalos.find((i) => i.ticks === 10)!.fn;

/** Passa `ticks` ticks, rodando o ciclo de 1 segundo. */
function passar(ticks: number) {
  for (let t = 0; t < ticks; t += 20) {
    jogo.estado.tick += 20;
    ciclo()();
  }
}

/** Usa o kit do nível (1 a 4) que está na mão. */
function usarKit(c: Cena, nivel: number) {
  c.mochila.setItem(0, new Item(`fizzi:kit_fornalha_${nivel}`, 1));
  const ev = { isFirstEvent: true, block: c.bloco, itemStack: c.mochila.getItem(0), player: c.jogador, cancel: false };
  jogo.handlers.interact(ev);
  return ev;
}

function carregarFornalha(c: Cena, entrada: [string, number], combustivel: [string, number]) {
  c.fornalha.setItem(0, new Item(entrada[0], entrada[1]));
  c.fornalha.setItem(1, new Item(combustivel[0], combustivel[1]));
}

// ---------- o pacote ----------

describe('Fizzi Fornalha: pacote', () => {
  const [bp, rp] = fornalha.build!({ ...defaults(fornalha), MOSTRAR_NOME: false }) as PackOut[];
  const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
  const png16 = (d: Uint8Array) => {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    return [dv.getUint32(16), dv.getUint32(20)];
  };

  it('3 placas e 4 kits, cada um com item, ícone 16x16 e nome', () => {
    expect(PLACAS).toHaveLength(3);
    expect(KITS).toHaveLength(4);
    const tex = j(rp.files, 'textures/item_texture.json').texture_data;
    const lang = strFromU8(rp.files['texts/pt_BR.lang']);
    for (const x of [...PLACAS, ...KITS]) {
      const it = j(bp.files, `items/${x.arquivo}.json`)['minecraft:item'];
      expect(it.description.identifier).toBe(x.id);
      expect(tex[it.components['minecraft:icon']]).toBeTruthy();
      expect(png16(rp.files[`textures/items/fizzi_${x.arquivo}.png`])).toEqual([16, 16]);
      expect(lang).toContain(`item.${x.id}=${x.nome}`);
    }
  });

  it('placa = 3 barras na vertical; kit I = 4 placas de cobre; cada kit seguinte leva o anterior', () => {
    const r = (nome: string) => j(bp.files, `recipes/${nome}.json`)['minecraft:recipe_shaped'];
    for (const [i, barra] of ['copper_ingot', 'iron_ingot', 'gold_ingot'].entries()) {
      const placa = r(PLACAS[i].arquivo);
      expect(placa.pattern).toEqual(['M', 'M', 'M']);
      expect(placa.key.M).toEqual({ item: `minecraft:${barra}` });
      expect(placa.result).toEqual({ item: PLACAS[i].id, count: 1 });
    }
    const k1 = r('kit_fornalha_1'), k2 = r('kit_fornalha_2'), k3 = r('kit_fornalha_3'), k4 = r('kit_fornalha_4');
    expect(k1.pattern).toEqual(['PSP', 'SRS', 'PSP']);
    expect(k1.key.P).toEqual({ item: 'fizzi:placa_cobre' });
    expect(k2.pattern).toEqual(['SPS', 'PKP', 'SPS']);
    expect(k2.key.P).toEqual({ item: 'fizzi:placa_ferro' });
    expect(k2.key.K).toEqual({ item: 'fizzi:kit_fornalha_1' });
    expect(k3.pattern).toEqual(['PRP', 'RKR', 'PRP']);
    expect(k3.key.P).toEqual({ item: 'fizzi:placa_ouro' });
    expect(k3.key.K).toEqual({ item: 'fizzi:kit_fornalha_2' });
    expect(k4.pattern).toEqual(['DBD', 'BKB', 'DBD']);
    expect(k4.key.D).toEqual({ item: 'minecraft:diamond' });
    expect(k4.key.B).toEqual({ item: 'minecraft:redstone_block' });
    expect(k4.key.K).toEqual({ item: 'fizzi:kit_fornalha_3' });
    // o último nível é diamante (sem netherite)
    expect(JSON.stringify(k4)).not.toContain('netherite');
  });

  it('manifest liga o pacote de recursos, opções entram no script, versão e Guia a partir da V6', () => {
    const m = j(bp.files, 'manifest.json'), mr = j(rp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ uuid: mr.header.uuid, version: mr.header.version });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const MOSTRAR_NOME = false;');
    expect(js).toContain('const PARTICULAS = true;');
    expect(VERSOES.fornalha).toBeGreaterThanOrEqual(1);
    expect(VERSOES.guia).toBeGreaterThanOrEqual(6);
    expect(MODS.some((x) => x.id === 'fornalha')).toBe(true);
  });

  it('o Guia mostra os 7 crafts e nomeia os ingredientes', () => {
    const e = dadosDoGuia(MODS).find((x) => x.nome === 'Fizzi Fornalha')!;
    expect(e.crafts).toHaveLength(7);
    expect(e.crafts.map((c) => c.resultado)).toContain('Kit de Fornalha IV (Diamante)');
    const k4 = e.crafts.find((c) => c.resultado.startsWith('Kit de Fornalha IV'))!;
    expect(k4.legenda.map(([, n]) => n)).toEqual(expect.arrayContaining(['Diamante', 'Bloco de redstone', 'Kit de Fornalha III (Ouro)']));
  });
});

// ---------- o script ----------

describe('Fizzi Fornalha: script', () => {
  beforeEach(() => {
    jogo.estado.tick = 0;
  });

  it('usar o kit: não abre a janela, gasta o kit, grava a fornalha e avisa o nível', async () => {
    const c = await cena();
    const ev = usarKit(c, 2);
    expect(ev.cancel).toBe(true);
    expect(c.mochila.getItem(0)).toBeUndefined();
    expect(c.barra.at(-1)).toContain('Fornalha de Ferro');
    expect(c.barra.at(-1)).toContain('2x');
    expect(jogo.props.get('fz:fornalhas')).toBe(JSON.stringify(['fz:f:o:10,64,10']));
    expect(JSON.parse(jogo.props.get('fz:f:o:10,64,10') as string).nivel).toBe(1);
  });

  it('nível II (2x): em 200 ticks sai 1 item extra; o combustível gasto é proporcional (1 carvão a cada 8 extras)', async () => {
    const c = await cena();
    usarKit(c, 2);
    carregarFornalha(c, ['minecraft:iron_ore', 40], ['minecraft:coal', 8]);
    passar(200);
    expect(c.fornalha.getItem(2)).toMatchObject({ typeId: 'minecraft:iron_ingot', amount: 1 });
    expect(c.fornalha.getItem(0).amount).toBe(39);
    passar(3000); // 3200 ticks no total: 16 extras = 2 carvões (16 × 200 / 1600)
    expect(c.fornalha.getItem(2).amount).toBe(16);
    expect(c.fornalha.getItem(0).amount).toBe(24);
    expect(c.fornalha.getItem(1).amount).toBe(8 - 2);
  });

  it('nível IV (4x): 24 extras em 1600 ticks, gastando 3 carvões', async () => {
    const c = await cena();
    usarKit(c, 4);
    carregarFornalha(c, ['minecraft:raw_iron', 60], ['minecraft:coal', 8]);
    passar(1600);
    expect(c.fornalha.getItem(2).amount).toBe(24);
    expect(c.fornalha.getItem(1).amount).toBe(5);
  });

  it('nível I (1,5x): 1 extra a cada 400 ticks', async () => {
    const c = await cena();
    usarKit(c, 1);
    carregarFornalha(c, ['minecraft:sand', 30], ['minecraft:coal', 4]);
    passar(400);
    expect(c.fornalha.getItem(2)).toMatchObject({ typeId: 'minecraft:glass', amount: 1 });
  });

  it('não gasta nada se a fornalha está apagada, sem combustível, sem receita ou com a saída ocupada', async () => {
    const apagada = await cena({ acesa: false });
    usarKit(apagada, 3);
    carregarFornalha(apagada, ['minecraft:iron_ore', 10], ['minecraft:coal', 4]);
    passar(600);
    expect(apagada.fornalha.getItem(2)).toBeUndefined();
    expect(apagada.fornalha.getItem(1).amount).toBe(4);

    const seco = await cena();
    usarKit(seco, 3);
    seco.fornalha.setItem(0, new Item('minecraft:iron_ore', 10));
    passar(600);
    expect(seco.fornalha.getItem(2)).toBeUndefined();

    const semReceita = await cena();
    usarKit(semReceita, 3);
    carregarFornalha(semReceita, ['minecraft:dirt', 10], ['minecraft:coal', 4]);
    passar(600);
    expect(semReceita.fornalha.getItem(2)).toBeUndefined();
    expect(semReceita.fornalha.getItem(1).amount).toBe(4);

    const ocupada = await cena();
    usarKit(ocupada, 3);
    carregarFornalha(ocupada, ['minecraft:iron_ore', 10], ['minecraft:coal', 4]);
    ocupada.fornalha.setItem(2, new Item('minecraft:glass', 3));
    passar(600);
    expect(ocupada.fornalha.getItem(2)).toMatchObject({ typeId: 'minecraft:glass', amount: 3 });
    expect(ocupada.fornalha.getItem(1).amount).toBe(4);
  });

  it('sempre deixa 1 item na entrada (a fornalha comum está cozinhando aquele)', async () => {
    const c = await cena();
    usarKit(c, 4);
    carregarFornalha(c, ['minecraft:iron_ore', 3], ['minecraft:coal', 8]);
    passar(2000);
    expect(c.fornalha.getItem(0).amount).toBe(1);
    expect(c.fornalha.getItem(2).amount).toBe(2);
  });

  it('qualquer combustível do jogo paga os extras (ex.: um barco = 6 itens)', async () => {
    const c = await cena();
    usarKit(c, 2);
    carregarFornalha(c, ['minecraft:iron_ore', 40], ['minecraft:oak_boat', 1]);
    passar(2400);
    expect(c.fornalha.getItem(2).amount).toBe(6);
    expect(c.fornalha.getItem(1)).toBeUndefined();
  });

  it('lava gasta o balde e devolve balde vazio; troncos viram carvão vegetal', async () => {
    const c = await cena();
    usarKit(c, 4);
    carregarFornalha(c, ['minecraft:oak_log', 10], ['minecraft:lava_bucket', 1]);
    passar(200);
    expect(c.fornalha.getItem(1)).toMatchObject({ typeId: 'minecraft:bucket' });
    expect(c.fornalha.getItem(2)).toMatchObject({ typeId: 'minecraft:charcoal' });
  });

  it('XP: fica guardado e é entregue ao abrir a fornalha (sem kit na mão)', async () => {
    const c = await cena();
    usarKit(c, 2);
    carregarFornalha(c, ['minecraft:iron_ore', 40], ['minecraft:coal', 8]);
    passar(3200); // 16 extras × 0,7 = 11,2
    const ev = { isFirstEvent: true, block: c.bloco, itemStack: undefined, player: c.jogador, cancel: false };
    jogo.handlers.interact(ev);
    expect(ev.cancel).toBe(false); // abre a janela normal
    expect(c.xp).toEqual([11]);
  });

  it('kit igual ou menor não é gasto; kit maior sobe o nível e devolve o antigo', async () => {
    const c = await cena();
    usarKit(c, 3);
    c.mochila.setItem(0, undefined);
    usarKit(c, 2); // menor
    expect(c.mochila.getItem(0)).toMatchObject({ typeId: 'fizzi:kit_fornalha_2' }); // não foi gasto
    expect(c.barra.at(-1)).toContain('já tem o upgrade de Ouro');
    c.mochila.setItem(0, undefined);
    usarKit(c, 4); // maior
    expect(c.mochila.slots.some((s) => s?.typeId === 'fizzi:kit_fornalha_4')).toBe(false); // o novo foi gasto
    expect(c.mochila.slots.some((s) => s?.typeId === 'fizzi:kit_fornalha_3')).toBe(true); // o antigo voltou
    expect(JSON.parse(jogo.props.get('fz:f:o:10,64,10') as string).nivel).toBe(3);
  });

  it('se o jogador troca de espaço antes do upgrade valer, nada é gasto nem aplicado', async () => {
    const c = await cena();
    c.mochila.setItem(0, new Item('fizzi:kit_fornalha_2', 1));
    c.mochila.setItem(1, new Item('minecraft:apple', 5));
    const ev = { isFirstEvent: true, block: c.bloco, itemStack: c.mochila.getItem(0), player: c.jogador, cancel: false };
    c.jogador.selectedSlotIndex = 1; // trocou de espaço antes do tick seguinte
    jogo.handlers.interact(ev);
    expect(c.mochila.getItem(1).amount).toBe(5);
    expect(jogo.props.has('fz:fornalhas')).toBe(false);
  });

  it('botão segurado com o kit na mão: a janela continua bloqueada, mas o upgrade vale uma vez só', async () => {
    const c = await cena();
    c.mochila.setItem(0, new Item('fizzi:kit_fornalha_1', 2));
    const base = { block: c.bloco, itemStack: c.mochila.getItem(0), player: c.jogador };
    jogo.handlers.interact({ ...base, isFirstEvent: true, cancel: false });
    const seguinte = { ...base, isFirstEvent: false, cancel: false };
    jogo.handlers.interact(seguinte);
    expect(seguinte.cancel).toBe(true);
    expect(c.mochila.getItem(0).amount).toBe(1); // gastou só 1 kit
  });

  it('um registro estragado não apaga os outros ao carregar', async () => {
    await cena();
    jogo.props.set('fz:fornalhas', JSON.stringify(['fz:f:o:1,64,1', 'fz:f:o:2,64,2']));
    jogo.props.set('fz:f:o:1,64,1', '{isso não é json');
    jogo.props.set('fz:f:o:2,64,2', JSON.stringify({ dim: 'minecraft:overworld', x: 2, y: 64, z: 2, nivel: 0, acc: 0, credito: 0, xp: 0 }));
    for (const k of Object.keys(jogo.handlers)) delete jogo.handlers[k];
    jogo.intervalos.length = 0;
    vi.resetModules();
    await carregarScript();
    const c2 = jogo.estado.jogadores[0];
    const apagou = vi.fn();
    jogo.estado.dim.getBlock = () => ({ typeId: 'minecraft:air', location: { x: 2, y: 64, z: 2 }, dimension: jogo.estado.dim });
    jogo.estado.dim.spawnItem = apagou;
    jogo.estado.tick += 20;
    ciclo()(); // a fornalha 2 foi carregada (agora "sumiu" e solta o kit); a 1 estava estragada e foi pulada
    expect(apagou).toHaveBeenCalledTimes(1);
    expect(c2).toBeTruthy();
  });

  it('criativo: usa o kit sem gastar e sem duplicar', async () => {
    const c = await cena({ criativo: true });
    usarKit(c, 2);
    expect(c.mochila.getItem(0)).toMatchObject({ typeId: 'fizzi:kit_fornalha_2' });
    expect(jogo.props.has('fz:f:o:10,64,10')).toBe(true);
  });

  it('quebrar: o kit volta, o XP vai para quem quebrou e a fornalha sai da lista', async () => {
    const c = await cena();
    usarKit(c, 2);
    carregarFornalha(c, ['minecraft:iron_ore', 40], ['minecraft:coal', 8]);
    passar(3200);
    jogo.handlers.break({ brokenBlockPermutation: { type: { id: 'minecraft:lit_furnace' } }, block: c.bloco, dimension: c.dim, player: c.jogador });
    expect(c.soltos).toHaveLength(1);
    expect(c.soltos[0].typeId).toBe('fizzi:kit_fornalha_2');
    expect(c.xp).toEqual([11]);
    expect(jogo.props.has('fz:f:o:10,64,10')).toBe(false);
    expect(jogo.props.get('fz:fornalhas')).toBe('[]');
  });

  it('a fornalha sumiu sem passar por quebra (explosão): o kit é solto no lugar', async () => {
    const c = await cena();
    usarKit(c, 3);
    c.bloco.typeId = 'minecraft:air';
    passar(20);
    expect(c.soltos.map((s) => s.typeId)).toEqual(['fizzi:kit_fornalha_3']);
    expect(jogo.props.has('fz:f:o:10,64,10')).toBe(false);
  });

  it('se o jogo não deixa ler o inventário da fornalha, avisa e não gasta o kit', async () => {
    const c = await cena();
    c.bloco.getComponent = () => undefined;
    usarKit(c, 2);
    expect(c.mochila.getItem(0)).toMatchObject({ typeId: 'fizzi:kit_fornalha_2' });
    expect(c.barra.at(-1)).toContain('Não consegui ler');
    expect(jogo.props.has('fz:fornalhas')).toBe(false);
  });

  it('indicadores: nome e nível ao olhar a fornalha; faíscas na cor do nível (uma a mais por nível)', async () => {
    const c = await cena();
    usarKit(c, 4);
    c.barra.length = 0;
    c.particulas.length = 0;
    indicadores()();
    expect(c.barra.at(-1)).toContain('Fornalha de Diamante');
    expect(c.barra.at(-1)).toContain('4x');
    expect(c.particulas.length).toBe(4);
    expect(c.particulas.every((p) => p.nome === 'minecraft:colored_flame_particle')).toBe(true);
  });

  it('as fornalhas gravadas voltam quando o mundo carrega', async () => {
    const c = await cena();
    usarKit(c, 2);
    const guardado = new Map(jogo.props);
    // "reinicia" o mundo: o script carrega de novo e acha as propriedades
    for (const k of Object.keys(jogo.handlers)) delete jogo.handlers[k];
    jogo.intervalos.length = 0;
    jogo.props.clear();
    for (const [k, v] of guardado) jogo.props.set(k, v);
    vi.resetModules();
    await carregarScript();
    carregarFornalha(c, ['minecraft:iron_ore', 40], ['minecraft:coal', 8]);
    passar(200);
    expect(c.fornalha.getItem(2)).toMatchObject({ typeId: 'minecraft:iron_ingot', amount: 1 });
  });
});
