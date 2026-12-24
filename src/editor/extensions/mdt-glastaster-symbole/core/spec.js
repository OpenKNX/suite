import { N_ } from '../../../../shared/core/i18n.js';
import { SYMBOL_DEVICES } from '../../../core/symbol-devices.js';
import { usedTab as glassTab } from './used.js';
import * as taster from './used-taster.js';

export const seriesOf = (applicationId) => (/_A-018[0-9A-F]/i.test(String(applicationId ?? '')) ? '02' : '01');

const DEVICE = SYMBOL_DEVICES['mdt-glastaster-symbole'];

const usedTab = Object.freeze({
  ...glassTab,
  available: (applicationId) => glassTab.available(applicationId) || taster.available(applicationId),
  readModel: (params, onStep, applicationId) => (taster.available(applicationId) ? taster : glassTab).readModel(params, onStep),
  writeSymbol: (params, cell, slot, label) => (cell.ref ? taster.writeSymbol(params, cell.ref, slot, label) : glassTab.writeSymbol(params, cell.name, slot, label)),
});

export const SPEC = Object.freeze({
  id: 'glastaster',
  addinId: DEVICE.addinId,
  count: DEVICE.count,
  locked: 0,
  special: 2,
  functional: [N_('Sondersymbol'), N_('Sondersymbol'), N_('Mode: Automatik'), N_('Mode: Komfort'), N_('Mode: Standby'), N_('Mode: Nacht'), N_('Frostschutz'), N_('Hitzeschutz'), N_('Temperatur')],
  paramPrefix: 'SymbolDCA',
  generations: [1, 2],
  defaultGeneration: (applicationId) => (seriesOf(applicationId) === '02' ? 2 : 1),
  library: {
    load: async () => (await import('../../shared/symbols/library/glastaster.js')).GLASTASTER_SYMBOLS,
    key: (applicationId, generation) => `${seriesOf(applicationId)}-${generation}`,
  },
  usedTab,
});
