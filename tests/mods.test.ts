import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { lenhador } from '../src/mods/lenhador';
import { replantio } from '../src/mods/replantio';
import { arrumar } from '../src/mods/arrumar';
import { MODS } from '../src/mods/registry';
import { defaults, packVersion, setConst, zipAddon, zipPack, type PackOut } from '../src/mods/packs';
const build = (v: Parameters<NonNullable<typeof lenhador.build>>[0]) => lenhador.build!(v) as PackOut[];

describe('mods', () => {
  it('Lenhador: manifest com os UUIDs do pacote antigo, versão nova e scripts na raiz', () => {
    const [p] = build(defaults(lenhador));
    const files = unzipSync(zipPack(p));
    expect(Object.keys(files).sort()).toEqual(['manifest.json', 'scripts/comum.js', 'scripts/main.js', 'scripts/minerador.js']);
    const m = JSON.parse(strFromU8(files['manifest.json']));
    expect(m.header.uuid).toBe('919d6264-d809-4169-81b5-b4fbf168ff0c');
    expect(m.header.version[0]).toBe(2); // maior que o 1.1.0 que já está no Realm
    expect(m.dependencies[0]).toEqual({ module_name: '@minecraft/server', version: '2.0.0' });
  });

  it('opções do site entram no script', () => {
    const [p] = build({ ...defaults(lenhador), MAX_TRONCOS: 50, AGACHAR_DESATIVA: true, MINERADOR_ATIVO: false });
    const main = strFromU8(p.files['scripts/main.js']);
    expect(main).toContain('const MAX_TRONCOS = 50;');
    expect(main).toContain('const AGACHAR_DESATIVA = true;');
    expect(strFromU8(p.files['scripts/minerador.js'])).toContain('const MINERADOR_ATIVO = false;');
  });

  it('.mcaddon traz os .mcpack dentro; versão sempre sobe', () => {
    const packs = build(defaults(lenhador));
    expect(Object.keys(unzipSync(zipAddon(packs)))).toEqual([expect.stringMatching(/^FizziLenhador_\d\d-\d\d_\d\dh\d\d\.mcpack$/)]);
    const a = packVersion(2, new Date('2026-11-27T10:00:00Z'));
    const b = packVersion(2, new Date('2026-11-27T10:01:00Z'));
    const c = packVersion(2, new Date('2026-11-28T00:00:00Z'));
    expect(b[2]).toBeGreaterThan(a[2]);
    expect(c[1]).toBeGreaterThan(a[1]);
    expect(() => setConst('const X = 1;', 'Y', 2)).toThrow();
  });

  it('Replantio e Arrumar: pacote com um script, opções aplicadas, UUIDs diferentes de todos', () => {
    for (const mod of [replantio, arrumar]) {
      const [p] = mod.build!(defaults(mod)) as PackOut[];
      const files = unzipSync(zipPack(p));
      expect(Object.keys(files).sort()).toEqual(['manifest.json', 'scripts/main.js']);
      const m = JSON.parse(strFromU8(files['manifest.json']));
      expect(m.modules[0].entry).toBe('scripts/main.js');
      expect(p.name).toMatch(/^Fizzi(Replantio|Arrumar)_\d\d-\d\d_\d\dh\d\d\.mcpack$/);
    }
    const [r] = replantio.build!({ ...defaults(replantio), COLHER_COM_CLIQUE: false, EXIGIR_SEMENTE: false }) as PackOut[];
    const js = strFromU8(r.files['scripts/main.js']);
    expect(js).toContain('const COLHER_COM_CLIQUE = false;');
    expect(js).toContain('const EXIGIR_SEMENTE = false;');
    const uuids = MODS.flatMap((mod) => (mod.id === 'holograma' ? [] : (mod.build!(defaults(mod)) as PackOut[]).map((p) => JSON.parse(strFromU8(p.files['manifest.json'])).header.uuid)));
    expect(new Set(uuids).size).toBe(uuids.length);
  });
});