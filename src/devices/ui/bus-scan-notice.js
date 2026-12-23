import { t, tn } from '../../shared/ui/i18n.js';
import { busHits } from './devices-found.js';

export const scanResultText = (scan, openknx) => `${tn(scan.answered, '{n} Gerät hat geantwortet', '{n} Geräte haben geantwortet')}, ${tn(openknx, '{n} davon ist ein OpenKNX-Gerät.', '{n} davon sind OpenKNX-Geräte.')}`;

export function createBusScanNotice({ store, onNote, onError }) {
  let watching = false;
  const mine = (scan) => Boolean(store.windowId) && scan?.owner === store.windowId;
  const finish = (scan) => {
    const openknx = busHits(scan, store.state.catalogModel).filter((d) => d.line === scan.line && d.at >= scan.startedAt).length;
    const result = scanResultText(scan, openknx);
    const line = scan.line;
    if (scan.error) onError(new Error(t('Bus-Scan {line} fehlgeschlagen: {reason}. Bis dahin: {result}', { line, reason: t(scan.error.text, scan.error.params ?? undefined), result })));
    else onNote(scan.aborted ? t('Bus-Scan {line} abgebrochen. Bis dahin: {result}', { line, result }) : t('Bus-Scan {line}: {result}', { line, result }));
  };
  const look = () => {
    const scan = store.state.busScan;
    if (!scan || !mine(scan)) { watching = false; return; }
    if (scan.running) { watching = true; return; }
    if (watching) { watching = false; finish(scan); }
  };
  look();
  const off = store.on((ev) => { if (ev.kind === 'busscan' || ev.kind === 'loaded') look(); });
  return { destroy: off };
}
