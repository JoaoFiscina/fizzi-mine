// Fizzi Elevador: o pacote (bloco, itens, receitas encadeadas, texturas) e, com um jogo de mentira, a viagem:
// pular sobe até o próximo elevador, agachar desce, destino tampado é pulado, cooldown, só no chão.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8 } from 'fflate';
import { elevador, BLOCO, BOBINA, VERGALHAO, receitas } from '../src/mods/elevador';
import { dadosDoGuia } from '../src/mods/guia';
import { MODS } from '../src/mods/registry';
import { VERSOES, defaults, type PackOut } from '../src/mods/packs';

// ---------- jogo de mentira ----------

const jogo = vi.hoisted(() => {
  const handlers: Record<string, (ev: any) => void> = {};
  const opcoes: Record<string, any> = {};
  const estado = { tick: 0 };
  const sinal = (nome: string) => ({
    subscribe: (f: (ev: any) => void, o?: any) => {
      handlers[nome] = f;
      opcoes[nome] = o;
    },
  });
  const world = { afterEvents: { playerButtonInput: sinal('botao'), playerLeave: sinal('saiu') } };
  const system = {
    get currentTick() {
      return estado.tick;
    },
  };
  return { handlers, opcoes, estado, world, system };
});

vi.mock('@minecraft/server', () => ({
  world: jogo.world,
  system: jogo.system,
  InputButton: { Jump: 'Jump', Sneak: 'Sneak' },
  ButtonState: { Pressed: 'Pressed', Released: 'Released' },
}));

const MOD = 'elevador';
// caminho montado na hora: o TypeScript não procura tipos para um script .js
const carregarScript = () => import(`../mods/${MOD}/scripts/main.js`);

/** Coluna de blocos: mapa y -> typeId; o resto é ar. */
function cena(blocos: Record<number, string>, noChao = true, y = 11, voando = false) {
  const sons: any[] = [];
  const particulas: any[] = [];
  const dim: any = {
    heightRange: { min: -64, max: 320 },
    getBlock: ({ x, y, z }: any) => {
      if (x !== 0 || z !== 0) return { typeId: 'minecraft:air', isAir: true };
      const typeId = blocos[y] ?? 'minecraft:air';
      return { typeId, isAir: typeId === 'minecraft:air' };
    },
    playSound: (...a: any[]) => sons.push(a),
    spawnParticle: (...a: any[]) => particulas.push(a),
  };
  const teleportes: any[] = [];
  const jogador: any = {
    id: 'j1',
    isOnGround: noChao,
    isFlying: voando,
    location: { x: 0.4, y, z: 0.6 }, // em pé em cima do bloco y=10 (y=11)
    dimension: dim,
    teleport: (...a: any[]) => teleportes.push(a),
  };
  return { dim, jogador, teleportes, sons, particulas };
}

const apertar = (jogador: any, button: 'Jump' | 'Sneak') => jogo.handlers.botao({ player: jogador, button, newButtonState: 'Pressed' });

beforeEach(async () => {
  jogo.estado.tick = 1000;
  vi.resetModules();
  await carregarScript();
});

describe('Elevador (pacote)', () => {
  it('registrado, com versão, e o Guia sobe junto', () => {
    expect(MODS.some((m) => m.id === 'elevador')).toBe(true);
    expect(VERSOES.elevador).toBe(3);
    expect(elevador.addon).toBe(true);
  });

  it('bloco cubo inteiro com 3 texturas, itens novos e opções no script', () => {
    const [bp, rp] = elevador.build!({ ...defaults(elevador), ALCANCE: 32, COOLDOWN: 20 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const bloco = j(bp.files, 'blocks/elevador.json')['minecraft:block'];
    expect(bloco.description.identifier).toBe(BLOCO);
    expect(bloco.components['minecraft:geometry']).toBe('minecraft:geometry.full_block');
    expect(Object.keys(bloco.components['minecraft:material_instances'])).toEqual(['*', 'up', 'down']);
    expect(j(bp.files, 'items/bobina_ender.json')['minecraft:item'].description.identifier).toBe(BOBINA);
    expect(j(bp.files, 'items/vergalhao.json')['minecraft:item'].description.identifier).toBe(VERGALHAO);
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const ALCANCE = 32;');
    expect(js).toContain('const COOLDOWN = 20;');
    expect(js).toContain('playerButtonInput');
    const m = j(bp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ module_name: '@minecraft/server', version: '2.0.0' });
    expect(m.dependencies).toContainEqual({ uuid: j(rp.files, 'manifest.json').header.uuid, version: j(rp.files, 'manifest.json').header.version });
    for (const k of ['blocks/fizzi_elevador_lado', 'blocks/fizzi_elevador_topo', 'blocks/fizzi_elevador_baixo', 'items/fizzi_bobina_ender', 'items/fizzi_vergalhao'])
      expect([...rp.files[`textures/${k}.png`].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(Object.keys(j(rp.files, 'textures/terrain_texture.json').texture_data)).toEqual(['fizzi_elevador_lado', 'fizzi_elevador_topo', 'fizzi_elevador_baixo']);
  });

  it('crafts encadeados: Bobina (8 ouros + pérola), Vergalhão (3 ferros), Elevador rende 2', () => {
    const [bp] = elevador.build!(defaults(elevador)) as PackOut[];
    const r = (k: string) => JSON.parse(strFromU8(bp.files[`recipes/${k}.json`]))['minecraft:recipe_shaped'];
    expect(r('bobina_ender').pattern).toEqual(['OOO', 'OPO', 'OOO']);
    expect(r('bobina_ender').key).toEqual({ O: { item: 'minecraft:gold_ingot' }, P: { item: 'minecraft:ender_pearl' } });
    expect(r('vergalhao').pattern).toEqual(['III']);
    expect(r('vergalhao').key).toEqual({ I: { item: 'minecraft:iron_ingot' } });
    const e = r('elevador');
    expect(e.pattern).toEqual(['LVL', 'VBV', 'LVL']);
    expect(e.key).toEqual({ L: { tag: 'minecraft:wool' }, V: { item: VERGALHAO }, B: { item: BOBINA } });
    expect(e.result).toEqual({ item: BLOCO, count: 2 });
    // custo por craft de 2 elevadores: 4 vergalhões + 1 bobina + 4 lãs = 12 ferros, 8 ouros, 1 pérola
    const conta = (p: string[], l: string) => p.join('').split(l).length - 1;
    expect(conta(e.pattern, 'V') * 3).toBe(12);
    expect(conta(e.pattern, 'B')).toBe(1);
    expect(conta(e.pattern, 'L')).toBe(4);
    expect(receitas().map((x) => x.id)).toEqual([BOBINA, VERGALHAO, BLOCO]);
  });

  it('Guia: mostra o craft do elevador com a lã em qualquer cor e os nomes dos intermediários', () => {
    const dados = dadosDoGuia(MODS.filter((m) => m.id !== 'guia'));
    const e = dados.find((d) => d.nome === 'Fizzi Elevador')!;
    expect(e.crafts.map((c) => c.resultado)).toEqual(['Bobina de Ender', 'Vergalhão', 'Elevador']);
    const craft = e.crafts[2];
    expect(craft.quantidade).toBe(2);
    expect(craft.legenda).toContainEqual(['L', 'Lã (qualquer cor)']);
    expect(craft.legenda).toContainEqual(['V', 'Vergalhão']);
    expect(craft.legenda).toContainEqual(['B', 'Bobina de Ender']);
    expect(e.crafts[0].legenda).toContainEqual(['O', 'Barra de ouro']);
  });

  it('a Quarry não cava o elevador', () => {
    const quarry = MODS.find((m) => m.id === 'quarry')!;
    const [bp] = quarry.build!(defaults(quarry)) as PackOut[];
    expect(strFromU8(bp.files['scripts/main.js'])).toContain('"fizzi:elevador",');
  });
});

describe('Elevador (viagem)', () => {
  it('assina só pular e agachar apertados, sem laço', () => {
    expect(jogo.opcoes.botao).toEqual({ buttons: ['Jump', 'Sneak'], state: 'Pressed' });
  });

  it('pular sobe até o próximo elevador e fica em cima dele, sem velocidade', () => {
    const c = cena({ 10: BLOCO, 20: BLOCO });
    apertar(c.jogador, 'Jump');
    expect(c.teleportes).toEqual([[{ x: 0.4, y: 21, z: 0.6 }, { keepVelocity: false }]]);
    // som seco: estalo + toque abafado de lã, sem partículas
    expect(c.sons.map((s) => s[0])).toEqual(['random.click', 'dig.cloth']);
    expect(c.sons[0][2].pitch).toBeGreaterThan(1); // sobe: mais agudo
    expect(c.particulas).toHaveLength(0);
  });

  it('agachar desce até o elevador de baixo', () => {
    const c = cena({ 10: BLOCO, 3: BLOCO });
    apertar(c.jogador, 'Sneak');
    expect(c.teleportes[0][0]).toEqual({ x: 0.4, y: 4, z: 0.6 });
  });

  it('pega o elevador mais próximo quando há vários empilhados', () => {
    const c = cena({ 10: BLOCO, 14: BLOCO, 30: BLOCO });
    apertar(c.jogador, 'Jump');
    expect(c.teleportes[0][0].y).toBe(15);
  });

  it('destino tampado (menos de 2 blocos livres em cima) é pulado e vai para o seguinte', () => {
    const c = cena({ 10: BLOCO, 14: BLOCO, 16: 'minecraft:stone', 30: BLOCO });
    apertar(c.jogador, 'Jump');
    expect(c.teleportes[0][0].y).toBe(31);
  });

  it('tocha em cima do destino não atrapalha', () => {
    const c = cena({ 10: BLOCO, 14: BLOCO, 15: 'minecraft:torch' });
    apertar(c.jogador, 'Jump');
    expect(c.teleportes[0][0].y).toBe(15);
  });

  it('não vai se não houver elevador no alcance nem na direção pedida', () => {
    const c = cena({ 10: BLOCO });
    apertar(c.jogador, 'Jump');
    apertar(c.jogador, 'Sneak');
    expect(c.teleportes).toHaveLength(0);
    const longe = cena({ 10: BLOCO, 90: BLOCO }); // 80 blocos: além do alcance de 64
    apertar(longe.jogador, 'Jump');
    expect(longe.teleportes).toHaveLength(0);
  });

  it('só funciona em pé em cima de um elevador, e no chão', () => {
    const fora = cena({ 5: BLOCO, 20: BLOCO }); // pisando no ar/outro bloco: nada embaixo dos pés
    apertar(fora.jogador, 'Jump');
    expect(fora.teleportes).toHaveLength(0);
    const caindo = cena({ 10: BLOCO, 3: BLOCO }, false); // agachar no ar não vale
    apertar(caindo.jogador, 'Sneak');
    expect(caindo.teleportes).toHaveLength(0);
    const voando = cena({ 10: BLOCO, 20: BLOCO }, false, 11, true); // voando no criativo não vale
    apertar(voando.jogador, 'Jump');
    expect(voando.teleportes).toHaveLength(0);
  });

  it('pular sobe mesmo com o jogador já fora do chão quando o evento chega (o caso real do jogo)', () => {
    const logoAposPular = cena({ 10: BLOCO, 20: BLOCO }, false, 11.42);
    apertar(logoAposPular.jogador, 'Jump');
    expect(logoAposPular.teleportes[0][0].y).toBe(21);
    const noAlto = cena({ 10: BLOCO, 20: BLOCO }, false, 12.2); // já no alto do pulo: não é mais "em cima do elevador"
    apertar(noAlto.jogador, 'Jump');
    expect(noAlto.teleportes).toHaveLength(0);
  });

  it('cooldown: a segunda viagem logo depois é ignorada; depois do tempo, vale; outro jogador não é afetado', () => {
    const c = cena({ 10: BLOCO, 20: BLOCO });
    apertar(c.jogador, 'Jump');
    apertar(c.jogador, 'Jump');
    expect(c.teleportes).toHaveLength(1);
    const outro = { ...c.jogador, id: 'j2' };
    apertar(outro, 'Jump');
    expect(c.teleportes).toHaveLength(2);
    jogo.estado.tick += 10;
    apertar(c.jogador, 'Jump');
    expect(c.teleportes).toHaveLength(3);
  });

  it('não procura fora do mundo nem em chunk não carregado', async () => {
    const { acharDestino } = await carregarScript();
    const dim: any = { heightRange: { min: -64, max: 320 }, getBlock: () => undefined };
    expect(acharDestino(dim, { x: 0, y: 10, z: 0 }, true)).toBeUndefined();
    const c = cena({ 318: BLOCO });
    expect(acharDestino(c.dim, { x: 0, y: 318, z: 0 }, true)).toBeUndefined();
  });

  it('quem sai do jogo libera o cooldown dele', () => {
    const c = cena({ 10: BLOCO, 20: BLOCO });
    apertar(c.jogador, 'Jump');
    jogo.handlers.saiu({ playerId: 'j1' });
    apertar(c.jogador, 'Jump');
    expect(c.teleportes).toHaveLength(2);
  });
});
