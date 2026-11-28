import { el } from './dom.js';
import { t } from './i18n.js';
import { maskInfo } from '../core/line-scan.js';
import { deviceLabel } from '../core/device-label.js';

const ICON = { warning: 'alert-outline', error: 'alert-circle-outline' };

export function createNotes() {
  const element = el('div', 'diag-notes', { hidden: true });
  return {
    element,
    set(list = []) {
      element.replaceChildren(...list.map((n) => el('div', `diag-note is-${n.level}`, { role: 'alert', ...(n.id && { 'data-note': n.id }) },
        el('span', `mdi mdi-${ICON[n.level] ?? ICON.warning}`, { 'aria-hidden': 'true' }), el('span', 'diag-note-text', { text: n.text }))));
      element.hidden = list.length === 0;
    },
  };
}

export function conflictText(address, conflict) {
  if (!conflict) return '';
  const masks = (conflict.masks ?? []).map((m) => maskInfo(m).text).join(', ');
  const serials = (conflict.serials ?? []).join(', ');
  const only = (conflict.kinds ?? []).every((k) => k === 'identity');
  if (only) return t('Adresskonflikt bei {address}: Beim letzten Scan antwortete unter dieser Adresse ein anderes Gerät – Maskenversionen {masks}, Seriennummern {serials}.', { address, masks, serials });
  if (masks && serials) return t('Adresskonflikt bei {address}: Mehrere Geräte antworten unter dieser Adresse – Maskenversionen {masks}, Seriennummern {serials}.', { address, masks, serials });
  if (masks) return t('Adresskonflikt bei {address}: Mehrere Geräte antworten unter dieser Adresse – Maskenversionen {masks}.', { address, masks });
  return t('Adresskonflikt bei {address}: Mehrere Geräte antworten unter dieser Adresse.', { address });
}

export const conflictNotes = (rows = []) => rows.filter((r) => r.conflict).map((r) => ({ level: 'error', id: `conflict:${r.address}`, text: conflictText(r.address, r.conflict) }));

export function tunnelNotes(check) {
  const out = [];
  for (const d of check?.projectDevices ?? []) {
    const name = d.label || deviceLabel(d);
    out.push({ level: 'warning', id: `tunnel:${d.address}`, text: d.assigned
      ? t('Die Tunnel-Adresse {address} der Schnittstelle ist im Projekt das Gerät „{name}“ – der Scan lässt die eigene Adresse aus und findet dieses Gerät nicht.', { address: d.address, name })
      : t('Die Tunnel-Adresse {address} der Schnittstelle gehört im Projekt zum Gerät „{name}“.', { address: d.address, name }) });
  }
  for (const d of check?.duplicates ?? []) {
    const all = d.total > 0 && d.count >= d.total;
    const args = { router: d.router, address: d.address, count: d.count };
    let text;
    if (d.router) {
      text = all ? t('Der Router {router} meldet für alle {count} Tunnel dieselbe Adresse {address}. Sind mehrere Programme gleichzeitig verbunden, kommen Antworten durcheinander – Tunnel-Adressen in der ETS vergeben und den Router programmieren.', args)
        : t('Der Router {router} meldet für {count} Tunnel dieselbe Adresse {address}. Sind mehrere Programme gleichzeitig verbunden, kommen Antworten durcheinander – Tunnel-Adressen in der ETS vergeben und den Router programmieren.', args);
    } else {
      text = all ? t('Die Schnittstelle meldet für alle {count} Tunnel dieselbe Adresse {address}. Sind mehrere Programme gleichzeitig verbunden, kommen Antworten durcheinander – Tunnel-Adressen in der ETS vergeben und die Schnittstelle programmieren.', args)
        : t('Die Schnittstelle meldet für {count} Tunnel dieselbe Adresse {address}. Sind mehrere Programme gleichzeitig verbunden, kommen Antworten durcheinander – Tunnel-Adressen in der ETS vergeben und die Schnittstelle programmieren.', args);
    }
    out.push({ level: 'warning', id: `tunnel-dup:${d.address}`, text });
  }
  return out;
}

export const progModeNotes = (addresses = []) => (new Set(addresses).size > 1
  ? [{ level: 'warning', id: 'progmode', text: t('Mehrere Geräte sind im Programmiermodus: {addresses}.', { addresses: [...new Set(addresses)].join(', ') }) }] : []);
