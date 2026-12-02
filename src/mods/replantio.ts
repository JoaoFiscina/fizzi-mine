// Mod "Fizzi Replantio": colher com o botão direito (mão ou enxada) ou quebrando, e a plantação volta sozinha.
// O código do jogo fica em mods/replantio/scripts/main.js.

import mainJs from '../../mods/replantio/scripts/main.js?raw';
import { VERSOES, scriptPack, type ModDef, type ModValues } from './packs';

const CONSTS = ['COLHER_COM_CLIQUE', 'EXIGIR_SEMENTE', 'PROTEGER_VERDES', 'AGACHAR_DESATIVA'];

export const replantio: ModDef = {
  id: 'replantio',
  icon: '🌾',
  name: 'Fizzi Replantio',
  description: 'Colha a plantação madura e ela é replantada sozinha.',
  features: [
    'Botão direito na plantação madura: colhe e replanta. Com a mão é de graça; com a enxada gasta durabilidade (e a Fortuna dela conta).',
    'Quebrar a plantação madura também replanta.',
    'Trigo, cenoura, batata, beterraba e fungo do Nether.',
    'Gasta 1 semente do que caiu (ou do inventário). Plantação verde não quebra sem querer.',
  ],
  ready: true,
  options: [
    { key: 'COLHER_COM_CLIQUE', label: 'Colher com o botão direito', type: 'boolean', default: true },
    { key: 'EXIGIR_SEMENTE', label: 'Replantar gasta 1 semente', type: 'boolean', default: true, help: 'Desligado = replanta de graça.' },
    { key: 'PROTEGER_VERDES', label: 'Não quebrar plantação verde', type: 'boolean', default: true, help: 'Agachado quebra mesmo assim.' },
    { key: 'AGACHAR_DESATIVA', label: 'Agachado quebra sem replantar', type: 'boolean', default: true, help: 'Para tirar a plantação de vez.' },
  ],
  build: (values: ModValues) =>
    scriptPack({
      versao: VERSOES.replantio,
      file: 'FizziReplantio',
      name: 'Fizzi Replantio',
      description: 'Colha com o botão direito ou quebrando: a plantação madura é replantada sozinha.',
      headerUuid: '20ed6426-8f4c-4764-bb7f-43d3fe770403',
      scriptUuid: '2b8d6c76-8327-48ae-a88c-2924b1e5f2a6',
      script: mainJs,
      consts: CONSTS,
      values,
    }),
};
