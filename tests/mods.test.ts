import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { lenhador } from '../src/mods/lenhador';
import { replantio } from '../src/mods/replantio';
import { arrumar } from '../src/mods/arrumar';
import { MODS } from '../src/mods/registry';
import { mochila } from '../src/mods/mochila';
import { quarry } from '../src/mods/quarry';
import { chunkloader } from '../src/mods/chunkloader';
import { carregador } from '../src/mods/carregador';
import { carrinho } from '../src/mods/carrinho';
import { tocha } from '../src/mods/tocha';
import { teleportador } from '../src/mods/teleportador';
import { anjo, texturaAnjo, UV } from '../src/mods/anjo';
import { dadosDoGuia } from '../src/mods/guia';
import { VERSOES, defaults, packVersion, setConst, zipAddon, zipPack, type PackOut } from '../src/mods/packs';
const build = (v: Parameters<NonNullable<typeof lenhador.build>>[0]) => lenhador.build!(v) as PackOut[];

describe('mods', () => {
  it('Lenhador: manifest com os UUIDs do pacote antigo, versão nova e scripts na raiz', () => {
    const [p] = build(defaults(lenhador));
    const files = unzipSync(zipPack(p));
    expect(Object.keys(files).sort()).toEqual(['manifest.json', 'scripts/comum.js', 'scripts/main.js', 'scripts/minerador.js']);
    const m = JSON.parse(strFromU8(files['manifest.json']));
    expect(m.header.uuid).toBe('919d6264-d809-4169-81b5-b4fbf168ff0c');
    expect(m.header.version[0]).toBe(10 + VERSOES.lenhador); // maior que as versões antigas do Realm
    expect(m.dependencies[0]).toEqual({ module_name: '@minecraft/server', version: '2.0.0' });
  });

  it('opções do site entram no script', () => {
    const [p] = build({ ...defaults(lenhador), MAX_TRONCOS: 50, AGACHAR_DESATIVA: true, MINERADOR_ATIVO: false });
    const main = strFromU8(p.files['scripts/main.js']);
    expect(main).toContain('const MAX_TRONCOS = 50;');
    expect(main).toContain('const AGACHAR_DESATIVA = true;');
    expect(strFromU8(p.files['scripts/minerador.js'])).toContain('const MINERADOR_ATIVO = false;');
  });

  it('.mcaddon traz os .mcpack dentro; nome com V1, V2...; versão interna sempre sobe', () => {
    const packs = build(defaults(lenhador));
    expect(Object.keys(unzipSync(zipAddon(packs)))).toEqual([`FizziLenhador_V${VERSOES.lenhador}.mcpack`]);
    expect(JSON.parse(strFromU8(packs[0].files['manifest.json'])).header.name).toBe(`Fizzi Lenhador V${VERSOES.lenhador}`);
    const maior = (x: number[], y: number[]) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    const a = packVersion(1, new Date('2026-11-27T10:00:00Z'));
    const b = packVersion(1, new Date('2026-11-27T10:01:00Z'));
    const c = packVersion(2, new Date('2026-11-27T09:00:00Z'));
    expect(maior(b, a)).toBeGreaterThan(0); // baixar de novo (mesmo V) ainda substitui
    expect(maior(c, b)).toBeGreaterThan(0); // V2 é maior que qualquer download do V1
    // acima das versões antigas por data, que estão no Realm ([2, dia, minuto] no Lenhador)
    expect(maior(packVersion(1, new Date('2026-12-01T00:00:00Z')), [2, 9999, 1439])).toBeGreaterThan(0);
    // o Minecraft só lê versões com cada número até 65535 (senão: "Nome de pacote desconhecido")
    for (const d of [new Date('2026-12-02T23:59:00'), new Date('2030-06-01T12:00:00')])
      for (const n of packVersion(9, d)) expect(n).toBeLessThanOrEqual(65535);
    expect(maior(packVersion(1, new Date('2026-12-03T00:00:00')), packVersion(1, new Date('2026-12-02T23:59:00')))).toBeGreaterThan(0);
    expect(maior(packVersion(1, new Date('2027-01-01T00:00:00')), packVersion(1, new Date('2026-12-31T23:59:00')))).toBeGreaterThan(0);
    expect(Object.keys(VERSOES).sort()).toEqual(MODS.map((m) => m.id).sort());
    expect(() => setConst('const X = 1;', 'Y', 2)).toThrow();
  });

  it('Replantio e Arrumar: pacote com um script, opções aplicadas, UUIDs diferentes de todos', () => {
    for (const mod of [replantio, arrumar]) {
      const [p] = mod.build!(defaults(mod)) as PackOut[];
      const files = unzipSync(zipPack(p));
      expect(Object.keys(files).sort()).toEqual(['manifest.json', 'scripts/main.js']);
      const m = JSON.parse(strFromU8(files['manifest.json']));
      expect(m.modules[0].entry).toBe('scripts/main.js');
      expect(p.name).toMatch(/^Fizzi(Replantio|Arrumar)_V\d+\.mcpack$/);
    }
    const [r] = replantio.build!({ ...defaults(replantio), COLHER_COM_CLIQUE: false, EXIGIR_SEMENTE: false }) as PackOut[];
    const js = strFromU8(r.files['scripts/main.js']);
    expect(js).toContain('const COLHER_COM_CLIQUE = false;');
    expect(js).toContain('const EXIGIR_SEMENTE = false;');
    const uuids = MODS.flatMap((mod) => (mod.id === 'holograma' ? [] : (mod.build!(defaults(mod)) as PackOut[]).map((p) => JSON.parse(strFromU8(p.files['manifest.json'])).header.uuid)));
    expect(new Set(uuids).size).toBe(uuids.length);
  });

  it('Mochila: receitas em cadeia, espaços nas bolsas, opções no script, recursos com ícones', () => {
    const [bp, rp] = mochila.build!({ ...defaults(mochila), ESPACOS_DIAMANTE: 15, LENTIDAO_NIVEL: 2 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const couro = j(bp.files, 'recipes/mochila_couro.json')['minecraft:recipe_shaped'];
    expect(couro.pattern).toEqual(['MMM', 'MCM', 'MMM']);
    expect(couro.key).toEqual({ M: { item: 'minecraft:leather' }, C: { item: 'minecraft:chest' } });
    const dia = j(bp.files, 'recipes/mochila_diamante.json')['minecraft:recipe_shaped'];
    expect(dia.key).toEqual({ M: { item: 'minecraft:diamond' }, C: { item: 'fizzi:mochila_ouro' } });
    const size = (k: string) => j(bp.files, `entities/bolsa_${k}.json`)['minecraft:entity'].components['minecraft:inventory'].inventory_size;
    // janela de baú (27); os espaços que a mochila não tem ganham cadeado no jogo
    expect([size('couro'), size('ferro'), size('ouro'), size('diamante')]).toEqual([27, 27, 27, 27]);
    expect(j(bp.files, 'items/espaco_bloqueado.json')['minecraft:item'].description.menu_category.category).toBe('none');
    expect(rp.files['textures/items/fizzi_espaco_bloqueado.png']).toBeDefined();
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const LENTIDAO_NIVEL = 2;');
    expect(js).toContain('const ESPACOS_DIAMANTE = 15;');
    expect(j(bp.files, 'manifest.json').dependencies).toContainEqual({ uuid: j(rp.files, 'manifest.json').header.uuid, version: j(rp.files, 'manifest.json').header.version });
    expect([...rp.files['textures/items/fizzi_mochila_couro.png'].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(Object.keys(rp.files)).toEqual(expect.arrayContaining(['entity/fizzi_bolsa_ouro.entity.json', 'models/entity/fizzi_bolsa.geo.json', 'textures/item_texture.json']));
  });

  it('Quarry: bloco com geometria, módulos com netherite no meio, opções no script, recursos', () => {
    const [bp, rp] = quarry.build!({ ...defaults(quarry), BLOCOS_POR_CARVAO: 8, MAX_MODULOS: 4, TAMPAR_LIQUIDOS: false }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const bloco = j(bp.files, 'blocks/quarry.json')['minecraft:block'];
    expect(bloco.components['minecraft:geometry']).toBe('minecraft:geometry.full_block');
    const receita = j(bp.files, 'recipes/quarry.json')['minecraft:recipe_shaped'];
    expect(receita.key.P).toEqual({ item: 'minecraft:diamond_pickaxe' });
    const carc = j(bp.files, 'recipes/carcaca_modulo.json')['minecraft:recipe_shaped'];
    expect(carc.key.N).toEqual({ item: 'minecraft:netherite_ingot' });
    expect(carc.result).toEqual({ item: 'fizzi:carcaca_modulo', count: 4 });
    for (const k of ['velocidade', 'eficiencia', 'fortuna']) {
      const r = j(bp.files, `recipes/modulo_${k}.json`)['minecraft:recipe_shaped'];
      expect(r.pattern[1][1]).toBe('C');
      expect(r.key.C).toEqual({ item: 'fizzi:carcaca_modulo' });
      expect([...rp.files[`textures/items/fizzi_modulo_${k}.png`].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    }
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const BLOCOS_POR_CARVAO = 8;');
    expect(js).toContain('const MAX_MODULOS = 4;');
    expect(js).toContain('const TAMPAR_LIQUIDOS = false;');
    expect(js).toContain('const AREA_MAX = 32;');
    expect(js).toContain('const PROFUNDIDADE_MAX = 150;');
    const m = j(bp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ module_name: '@minecraft/server-ui', version: '2.0.0' });
    expect(m.dependencies).toContainEqual({ uuid: j(rp.files, 'manifest.json').header.uuid, version: j(rp.files, 'manifest.json').header.version });
    expect(Object.keys(j(rp.files, 'textures/terrain_texture.json').texture_data)).toEqual(['fizzi_quarry_lado', 'fizzi_quarry_topo', 'fizzi_quarry_baixo']);
    expect(quarry.addon).toBe(true);
    expect(js).toContain('"fizzi:chunk_loader",'); // a Quarry não cava o chunk loader
  });

  it('Chunk Loader: bloco, receita com diamantes e olho do Ender, opções no script, recursos', () => {
    const [bp, rp] = chunkloader.build!({ ...defaults(chunkloader), MAX_CARREGADORES: 2 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const bloco = j(bp.files, 'blocks/chunk_loader.json')['minecraft:block'];
    expect(bloco.description.identifier).toBe('fizzi:chunk_loader');
    expect(bloco.components['minecraft:geometry']).toBe('minecraft:geometry.full_block');
    const r = j(bp.files, 'recipes/chunk_loader.json')['minecraft:recipe_shaped'];
    expect(r.pattern).toEqual(['ODO', 'DED', 'ODO']);
    expect(r.key).toEqual({ O: { item: 'minecraft:obsidian' }, D: { item: 'minecraft:diamond' }, E: { item: 'minecraft:ender_eye' } });
    expect(r.result).toEqual({ item: 'fizzi:chunk_loader' });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const MAX_CARREGADORES = 2;');
    expect(js).toContain('tickingarea add');
    expect(js).toContain('const RAIO = 1;');
    expect(js).not.toContain('carvão');
    const m = j(bp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ module_name: '@minecraft/server-ui', version: '2.0.0' });
    expect(m.dependencies).toContainEqual({ uuid: j(rp.files, 'manifest.json').header.uuid, version: j(rp.files, 'manifest.json').header.version });
    for (const t of ['lado', 'topo']) expect([...rp.files[`textures/blocks/fizzi_chunk_loader_${t}.png`].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(chunkloader.addon).toBe(true);
  });

  it('Carregador de baú: itens com durabilidade, receita, opções no script, ícones', () => {
    const [bp, rp] = carregador.build!({ ...defaults(carregador), USOS: 10, LENTIDAO_NIVEL: 2 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    for (const k of ['carregador_bau', 'carregador_bau_cheio']) {
      const c = j(bp.files, `items/${k}.json`)['minecraft:item'].components;
      expect(c['minecraft:durability']).toEqual({ max_durability: 10 });
      expect(c['minecraft:max_stack_size']).toBe(1); // propriedade dinâmica só em item que não empilha
      expect([...rp.files[`textures/items/fizzi_${k}.png`].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    }
    expect(j(bp.files, 'items/carregador_bau_cheio.json')['minecraft:item'].description.menu_category.category).toBe('none');
    const r = j(bp.files, 'recipes/carregador_bau.json')['minecraft:recipe_shaped'];
    expect(r.key).toEqual({ L: { item: 'minecraft:leather' }, I: { item: 'minecraft:iron_ingot' }, C: { item: 'minecraft:chest' } });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const LENTIDAO_NIVEL = 2;');
    expect(js).toContain('Você já está carregando um baú');
    expect(defaults(carregador).LENTIDAO_NIVEL).toBe(3);
    expect(js).toContain('const AGACHAR_PARA_PEGAR = true;');
    expect(js).toContain('structureManager.createFromWorld');
    expect(carregador.addon).toBe(true);
  });

  it('Carrinho a vapor: entidade de trilho com 4 velocidades, receitas, opções no script, visual', () => {
    const [bp, rp] = carrinho.build!({ ...defaults(carrinho), BLOCOS_POR_CARVAO: 200 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const ent = j(bp.files, 'entities/vagoneta_vapor.json')['minecraft:entity'];
    expect(ent.description.runtime_identifier).toBe('minecraft:minecart');
    expect(Object.values(ent.component_groups).map((g: any) => g['minecraft:rail_movement'].max_speed)).toEqual([0.6, 0.8, 1.0, 1.2]);
    expect(ent.events['fizzi:nivel_2'].add.component_groups).toEqual(['fizzi:nivel_2']);
    expect(ent.events['fizzi:nivel_2'].remove.component_groups).toEqual(['fizzi:nivel_0', 'fizzi:nivel_1', 'fizzi:nivel_3']);
    expect(ent.components['minecraft:rideable'].family_types).toEqual(['player']);
    const cal = j(bp.files, 'recipes/caldeira.json')['minecraft:recipe_shaped'];
    expect(cal.key).toEqual({ I: { item: 'minecraft:iron_ingot' }, G: { item: 'minecraft:gold_ingot' }, C: { item: 'minecraft:coal' } });
    expect(j(bp.files, 'recipes/carrinho_vapor.json')['minecraft:recipe_shaped'].key.M).toEqual({ item: 'minecraft:minecart' });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const BLOCOS_POR_CARVAO = 200;');
    expect(js).toContain('const REDUCAO_POR_CALDEIRA = 10;');
    expect(js).toContain('const MAX_CALDEIRAS = 3;');
    expect(js).toContain('const VELOCIDADE = [0.6, 0.8, 1.0, 1.2];'); // igual às velocidades da entidade
    expect(j(rp.files, 'entity/vagoneta_vapor.entity.json')['minecraft:client_entity'].description.identifier).toBe('fizzi:vagoneta_vapor');
    const cli = j(rp.files, 'entity/vagoneta_vapor.entity.json')['minecraft:client_entity'].description;
    expect(cli.animations.move).toBe('animation.minecart.move.v1.0'); // desce o modelo até o trilho
    expect(cli.geometry.default).toBe(j(rp.files, 'models/entity/fizzi_vagoneta_vapor.geo.json')['minecraft:geometry'][0].description.identifier);
    for (const k of ['items/fizzi_carrinho_vapor', 'items/fizzi_caldeira', 'entity/fizzi_vagoneta_vapor']) expect([...rp.files[`textures/${k}.png`].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(carrinho.addon).toBe(true);
  });

  it('Guia: fala de todos os outros mods, crafts com nomes de verdade, livro + bancada', () => {
    const guia = MODS.find((m) => m.id === 'guia')!;
    const [bp, rp] = guia.build!({ ...defaults(guia), DAR_AO_ENTRAR: false }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const DAR_AO_ENTRAR = false;');
    expect(js).not.toContain('const GUIA = [];');
    const dados = dadosDoGuia(MODS.filter((m) => m.id !== 'guia'));
    expect(dados.map((e) => e.nome)).toEqual(MODS.filter((m) => m.id !== 'guia').map((m) => m.name));
    const quarry = dados.find((e) => e.nome === 'Fizzi Quarry')!;
    expect(quarry.crafts[0]).toEqual({
      resultado: 'Quarry',
      quantidade: 1,
      grade: ['IRI', 'FPF', 'IRI'],
      legenda: [['I', 'Bloco de ferro'], ['R', 'Bloco de redstone'], ['F', 'Fornalha'], ['P', 'Picareta de diamante']],
    });
    expect(quarry.crafts.find((c) => c.resultado === 'Carcaça de módulo')?.quantidade).toBe(4);
    expect(quarry.usar.some((l) => /^craft/i.test(l))).toBe(false); // o craft vai desenhado na grade
    // nenhum item ficou com o id cru no lugar do nome
    for (const e of dados) for (const c of e.crafts) for (const [, nome] of c.legenda) expect(nome).not.toMatch(/[:_]/);
    expect(dados.find((e) => e.nome === 'Fizzi Holograma')!.crafts).toHaveLength(1);
    const r = j(bp.files, 'recipes/guia.json')['minecraft:recipe_shapeless'];
    expect(r.ingredients).toEqual([{ item: 'minecraft:book' }, { item: 'minecraft:crafting_table' }]);
    expect([...rp.files['textures/items/fizzi_guia.png'].subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(guia.addon).toBe(true);
  });


  it('Revisão: Arrumar não mexe no inventário por padrão; baú cheio não entra na mochila nem em outro baú', () => {
    expect(defaults(arrumar).DEPOSITAR_IGUAIS).toBe(false);
    const [a] = arrumar.build!(defaults(arrumar)) as PackOut[];
    expect(strFromU8(a.files['scripts/main.js'])).toContain('const DEPOSITAR_IGUAIS = false;');
    const [mb] = mochila.build!(defaults(mochila)) as PackOut[];
    expect(strFromU8(mb.files['scripts/main.js'])).toContain('"fizzi:carregador_bau_cheio"');
    const [cb] = carregador.build!(defaults(carregador)) as PackOut[];
    expect(strFromU8(cb.files['scripts/main.js'])).toContain('temBauDentro');
  });

  it('todo manifest tem versões que o Minecraft consegue ler (cada número até 65535)', async () => {
    const nums: number[] = [];
    for (const m of MODS.filter((x) => x.ready && x.build)) {
      for (const p of await m.build!(defaults(m))) {
        const man = JSON.parse(strFromU8(p.files['manifest.json']));
        const vs = [man.header.version, man.header.min_engine_version, ...man.modules.map((x: { version: unknown }) => x.version), ...(man.dependencies ?? []).map((x: { version: unknown }) => x.version)];
        for (const v of vs) if (Array.isArray(v)) nums.push(...v);
      }
    }
    expect(nums.length).toBeGreaterThan(50);
    for (const n of nums) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(65535);
    }
  });

  const png16 = (d: Uint8Array) => {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    return [dv.getUint32(16), dv.getUint32(20)];
  };

  it('Tocha: bloco no chão ou na parede, item com ícone que coloca o bloco, receita que dá 2, luzes no script', () => {
    const [bp, rp] = tocha.build!({ ...defaults(tocha), ALCANCE: 52 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const bloco = j(bp.files, 'blocks/tocha.json')['minecraft:block'];
    expect(bloco.description.identifier).toBe('fizzi:tocha');
    expect(bloco.description.traits['minecraft:placement_position'].enabled_states).toEqual(['minecraft:block_face']);
    expect(bloco.components['minecraft:light_emission']).toBe(15);
    expect(bloco.components['fizzi:tocha_luz']).toEqual({});
    expect(strFromU8(bp.files['scripts/main.js'])).toContain('registerCustomComponent("fizzi:tocha_luz"');
    expect(defaults(tocha).ALCANCE).toBe(50);
    expect(bloco.components['minecraft:placement_filter'].conditions[0].allowed_faces).toEqual(['up', 'side']);
    const geos = j(rp.files, 'models/blocks/fizzi_tocha.geo.json')['minecraft:geometry'].map((g: { description: { identifier: string } }) => g.description.identifier);
    expect(geos).toEqual(['geometry.fizzi_tocha', 'geometry.fizzi_tocha_parede']);
    expect(bloco.components['minecraft:geometry']).toBe(geos[0]);
    expect(bloco.permutations[0].components['minecraft:geometry']).toBe(geos[1]);
    const item = j(bp.files, 'items/tocha.json')['minecraft:item'];
    expect(item.components['minecraft:block_placer']).toEqual({ block: 'fizzi:tocha', replace_block_item: true });
    expect(j(rp.files, 'textures/item_texture.json').texture_data[item.components['minecraft:icon']]).toBeTruthy();
    const r = j(bp.files, 'recipes/tocha.json')['minecraft:recipe_shaped'];
    expect(r.pattern).toEqual(['G', 'T', 'C']);
    expect(r.result).toEqual({ item: 'fizzi:tocha', count: 2 });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const ALCANCE = 52;');
    expect(js).toContain('minecraft:light_block_15');
    for (const f of ['textures/blocks/fizzi_tocha.png', 'textures/items/fizzi_tocha.png']) expect(png16(rp.files[f])).toEqual([16, 16]);
  });

  it('Teleportador: bloco, receita com pérola e olho do Ender, fuel por pérola no script, menu e animação', () => {
    const [bp, rp] = teleportador.build!({ ...defaults(teleportador), ENDER_FUEL_POR_PEROLA: 300 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    expect(j(bp.files, 'blocks/teleportador.json')['minecraft:block'].description.identifier).toBe('fizzi:teleportador');
    const r = j(bp.files, 'recipes/teleportador.json')['minecraft:recipe_shaped'];
    expect(r.pattern).toEqual(['OPO', 'IEI', 'OOO']);
    expect(r.key.P).toEqual({ item: 'minecraft:ender_pearl' });
    expect(r.key.E).toEqual({ item: 'minecraft:ender_eye' });
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).toContain('const ENDER_FUEL_POR_PEROLA = 300;');
    expect(js).toContain('const ESPERA_SEGUNDOS = 3;');
    expect(js).not.toContain('20 * 60'); // ligar não tem prazo
    expect(js).toContain('fizzi:tp_ligando');
    expect(js).toContain('const tanque = ');
    expect(js).toContain('ActionFormData');
    expect(defaults(teleportador).ENDER_FUEL_POR_PEROLA).toBe(250);
    const m = j(bp.files, 'manifest.json');
    expect(m.dependencies).toContainEqual({ uuid: j(rp.files, 'manifest.json').header.uuid, version: j(rp.files, 'manifest.json').header.version });
    for (const t of ['lado', 'topo']) expect(png16(rp.files[`textures/blocks/fizzi_teleportador_${t}.png`])).toEqual([16, 16]);
    // a Quarry não cava o teleportador (perderia o fuel)
    const [qb] = quarry.build!(defaults(quarry)) as PackOut[];
    expect(strFromU8(qb.files['scripts/main.js'])).toContain('"fizzi:teleportador"');
  });

  it('Anjo de Pedra: não morre, trava e solta por evento, caça só jogadores (dono também), poses e grito, altar', () => {
    const [bp, rp] = anjo.build!({ ...defaults(anjo), DISTANCIA: 60, MAX_ALTARES: 3 }) as PackOut[];
    const j = (f: Record<string, Uint8Array>, k: string) => JSON.parse(strFromU8(f[k]));
    const ent = j(bp.files, 'entities/anjo_pedra.json')['minecraft:entity'];
    expect(ent.description.identifier).toBe('fizzi:anjo_pedra');
    expect(ent.components['minecraft:damage_sensor'].triggers[0]).toEqual({ cause: 'all', deals_damage: 'no' });
    expect(ent.components['minecraft:home'].restriction_radius).toBe(60);
    expect(ent.events['fizzi:congelar'].add.component_groups).toEqual(['fizzi:congelado']);
    expect(ent.events['fizzi:soltar'].add.component_groups).toEqual(['fizzi:solto']);
    expect(ent.component_groups['fizzi:congelado']['minecraft:movement'].value).toBe(0);
    // só jogadores, sem exceção para o dono
    const alvos = ent.component_groups['fizzi:solto']['minecraft:behavior.nearest_attackable_target'].entity_types;
    expect(alvos).toEqual([{ filters: { test: 'is_family', subject: 'other', value: 'player' }, max_dist: 40 }]);
    expect(JSON.stringify(ent)).not.toContain('monster');
    expect(JSON.stringify(ent)).not.toContain('dono');
    const js = strFromU8(bp.files['scripts/main.js']);
    expect(js).not.toContain('POUPA_DONO');
    for (const medo of ['camera.fade', 'mob.warden.heartbeat', 'darkness', 'dig.stone', 'ambient.cave']) expect(js).toContain(medo);
    // rosto de grito na pose de ataque
    const rc = j(rp.files, 'render_controllers/fizzi_anjo.render_controllers.json').render_controllers['controller.render.fizzi_anjo'];
    expect(rc.textures[0]).toContain("q.property('fizzi:pose') == 2");
    expect(png16(rp.files['textures/entity/fizzi_anjo_grito.png'])).toEqual([64, 64]);
    expect(js).toContain('const DISTANCIA = 60;');
    expect(js).toContain('const MAX_ALTARES = 3;');
    expect(js).toContain('getBlockFromRay');
    const r = j(bp.files, 'recipes/altar_anjo.json')['minecraft:recipe_shaped'];
    expect(r.pattern).toEqual(['SCS', 'SDS', 'SSS']);
    expect(r.key.C).toEqual({ item: 'minecraft:crying_obsidian' });
    // visual: geometria, poses que existem nos ossos do modelo, propriedades que o cliente lê
    const geo = j(rp.files, 'models/entity/fizzi_anjo.geo.json')['minecraft:geometry'][0];
    const ossos = new Set(geo.bones.map((b: { name: string }) => b.name));
    const anims = j(rp.files, 'animations/fizzi_anjo.animation.json').animations;
    for (const a of Object.values(anims) as { bones: Record<string, unknown> }[]) for (const b of Object.keys(a.bones)) expect(ossos.has(b)).toBe(true);
    const cli = j(rp.files, 'entity/fizzi_anjo.entity.json')['minecraft:client_entity'].description;
    expect(cli.geometry.default).toBe(geo.description.identifier);
    expect(cli.render_controllers).toEqual(['controller.render.fizzi_anjo']);
    for (const nome of Object.values(cli.animations) as string[]) expect(anims[nome]).toBeTruthy();
    expect(Object.keys(ent.description.properties)).toEqual(['fizzi:pose', 'fizzi:nasceu']);
    // nenhuma região de UV passa da textura 64×64
    for (const { uv, tam } of Object.values(UV)) {
      const [w, h, d] = tam;
      expect(uv[0] + 2 * d + 2 * w).toBeLessThanOrEqual(64);
      expect(uv[1] + d + h).toBeLessThanOrEqual(64);
    }
    expect(png16(rp.files['textures/entity/fizzi_anjo.png'])).toEqual([64, 64]);
    expect(texturaAnjo().length).toBeGreaterThan(100);
    for (const t of ['lado', 'topo']) expect(png16(rp.files[`textures/blocks/fizzi_altar_anjo_${t}.png`])).toEqual([16, 16]);
    const [qb] = quarry.build!(defaults(quarry)) as PackOut[];
    expect(strFromU8(qb.files['scripts/main.js'])).toContain('"fizzi:altar_anjo"');
  });
});
