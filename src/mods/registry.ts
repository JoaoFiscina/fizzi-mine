// Lista de mods do FIZZI MINE (pacotes de comportamento para o Bedrock, funcionam no Realm).

import { lenhador } from './lenhador';
import { holograma } from './holograma';
import { replantio } from './replantio';
import { arrumar } from './arrumar';
import { mochila } from './mochila';
import { quarry } from './quarry';
import { chunkloader } from './chunkloader';
import type { ModDef } from './packs';

export const MODS: ModDef[] = [lenhador, replantio, arrumar, mochila, quarry, chunkloader, holograma];
