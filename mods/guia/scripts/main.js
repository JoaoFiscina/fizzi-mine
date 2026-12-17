// Fizzi Guia — livro que explica os mods do FIZZI MINE: o que cada um faz, como usar e os crafts desenhados na
// grade da bancada (Bedrock, só API estável; funciona no Realm).
//
// Clique com o Guia na mão para abrir. Cada mod mostra se está instalado neste mundo. Quem entra no mundo pela
// primeira vez ganha um Guia (opção do site). Craft: livro + bancada de trabalho.
//
// O site troca a lista GUIA pelos mods de verdade (nomes, textos e receitas tirados dos próprios pacotes), então o
// guia está sempre igual aos mods.

import { world, system, ItemStack, ItemTypes } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

// ---------------------------------------------------------------------
// CONFIGURAÇÃO (o site troca estes valores)
// ---------------------------------------------------------------------

/** Quem entra no mundo pela primeira vez ganha um Guia. */
const DAR_AO_ENTRAR = true;

const ITEM = "fizzi:guia";

/**
 * @typedef {import("@minecraft/server").Player} Player
 * @typedef {{ resultado: string, quantidade: number, grade?: string[], legenda: [string, string][] }} Craft
 * grade: as 3 linhas da bancada (letras; espaço = vazio). Sem grade = sem forma (junte os itens em qualquer posição).
 * legenda: [letra, nome do item] (no craft sem forma, a letra é a quantidade).
 * @typedef {{ nome: string, icone: string, descricao: string, usar: string[], crafts: Craft[], itens: string[], versao: number }} Entrada
 * itens: ids dos itens do mod, para saber se ele está instalado neste mundo.
 */

/** @type {Entrada[]} */
const GUIA = [];

const CORES = ["§6", "§b", "§a", "§d", "§e", "§c", "§9", "§3", "§5"];

// ---------------------------------------------------------------------
// MENUS
// ---------------------------------------------------------------------

/** @param {Entrada} e */
function instalado(e) {
  if (!e.itens.length) return undefined; // mod só de script: não dá para saber
  return e.itens.every((id) => {
    try {
      return !!ItemTypes.get(id);
    } catch {
      return false;
    }
  });
}

/** @param {Player} p */
async function inicio(p) {
  const f = new ActionFormData()
    .title("📖 Guia Fizzi")
    .body(
      [
        "Os mods do §lFIZZI MINE§r explicados: o que cada um faz, como usar e como craftar.",
        "",
        "§a✔ instalado§r = o mod está neste mundo.",
        "§8não instalado§r = o mod não está neste mundo (dá para ler mesmo assim).",
      ].join("\n"),
    );
  for (const e of GUIA) {
    const ok = instalado(e);
    const estado = ok === undefined ? "§8sem itens próprios" : ok ? "§2✔ instalado" : "§8não instalado";
    f.button(`${e.nome} §8V${e.versao}\n${estado}`, e.icone || undefined);
  }
  f.button("Fechar");
  const r = await f.show(p);
  if (r.canceled || r.selection === undefined || r.selection >= GUIA.length) return;
  await pagina(p, GUIA[r.selection]);
}

/** @param {Player} p @param {Entrada} e */
async function pagina(p, e) {
  const linhas = [e.descricao, "", "§l📘 Como usar§r", ...e.usar.map((l) => `§7•§r ${l}`)];
  if (!e.crafts.length) linhas.push("", "§7Este mod não tem craft: é só instalar.");
  const f = new ActionFormData().title(e.nome).body(linhas.join("\n"));
  for (const c of e.crafts) f.button(`🛠 Craft: ${c.resultado}${c.quantidade > 1 ? ` (×${c.quantidade})` : ""}`);
  f.button("⬅ Voltar");
  const r = await f.show(p);
  if (r.canceled || r.selection === undefined) return;
  if (r.selection < e.crafts.length) await craft(p, e, e.crafts[r.selection]);
  else await inicio(p);
}

/** @param {Player} p @param {Entrada} e @param {Craft} c */
async function craft(p, e, c) {
  const linhas = [`§lResultado:§r ${c.quantidade > 1 ? `${c.quantidade}× ` : ""}${c.resultado}`, ""];
  if (c.grade) {
    const cor = Object.fromEntries(c.legenda.map(([l], i) => [l, CORES[i % CORES.length]]));
    linhas.push("§lNa bancada de trabalho, nesta posição:§r", "");
    // receita de uma linha só (ex.: 3 ferros em linha): mostra no meio da grade
    const linhasGrade = c.grade.length === 1 ? ["", c.grade[0], ""] : c.grade;
    for (const linha of linhasGrade) {
      const celulas = [...linha.padEnd(3, " ")].map((l) => (l === " " ? "§8[ · ]" : `§8[ ${cor[l] ?? "§f"}§l${l}§r§8 ]`));
      linhas.push(`      ${celulas.join(" ")}§r`);
    }
    linhas.push("", "§lCada letra é:§r");
    for (const [l, nome] of c.legenda) linhas.push(`  ${cor[l]}§l${l}§r = ${nome}`);
  } else {
    linhas.push("§lNa bancada de trabalho, em qualquer posição:§r", "");
    for (const [n, nome] of c.legenda) linhas.push(`  §e${n}×§r ${nome}`);
  }
  const outros = c.legenda.filter(([, nome]) => GUIA.some((g) => g.crafts.some((k) => k.resultado === nome)));
  if (outros.length) linhas.push("", `§7Dica: ${outros.map(([, n]) => n).join(", ")} também se faz na bancada (veja os outros crafts).`);
  const f = new ActionFormData().title(`🛠 ${c.resultado}`).body(linhas.join("\n"));
  f.button(`⬅ Voltar para ${e.nome}`);
  f.button("📖 Início do guia");
  const r = await f.show(p);
  if (r.canceled || r.selection === undefined) return;
  if (r.selection === 0) await pagina(p, e);
  else await inicio(p);
}

// ---------------------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------------------

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack.typeId !== ITEM) return;
  const p = ev.source;
  system.run(() => inicio(p));
});

// primeira vez no mundo: ganha um Guia
world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!DAR_AO_ENTRAR || !ev.initialSpawn) return;
  const p = ev.player;
  if (p.getDynamicProperty("fizzi:ganhou_guia")) return;
  system.runTimeout(() => {
    if (!p.isValid) return;
    const sobra = p.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(ITEM, 1));
    if (sobra) p.dimension.spawnItem(sobra, p.location);
    p.setDynamicProperty("fizzi:ganhou_guia", true);
    p.sendMessage("§e📖 Você ganhou o Guia Fizzi: segure e clique para ver os mods, como usar e os crafts.");
  }, 40);
});
