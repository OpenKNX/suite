import { createConnectionSelect } from '../../shared/ui/connection-select.js';
import { errorText } from './labels.js';
import { changeInterfaceAddress } from '../../shared/ui/interface-address-dialog.js';
import { createLiveTopics } from '../../shared/ui/live-topics.js';

const CHANNEL = () => ({ topic: 'connections', key: 'select' });

export function createConnectionLive(store) {
  const topics = createLiveTopics({ put: () => {} });
  store.on((ev) => {
    if (ev.kind === 'hello') topics.hello('devices');
    else if (ev.kind === 'connections') topics.changed('connections');
    else if ((ev.kind === 'connection' && store.state.connection !== 'open') || ev.kind === 'error') topics.lost();
  });
  return { topics, channel: CHANNEL };
}

export function wireConnectionSelect({ host, api, showNote, onActive = () => {}, onManage = null, live = null }) {
  const toError = (e) => { throw new Error(errorText(e)); };
  return createConnectionSelect(host, {
    api: { state: () => api.knxState().then((s) => { onActive(s?.active ?? null, { keyMissing: Array.isArray(s?.routingKeyMissing) && s.routingKeyMissing.includes(s?.active), keyLocked: s?.routingKeyLocked === true }); return s; }, toError), setActive: (key) => api.setKnxActive(key).catch(toError) },
    live,
    onManage,
    onAddress: api.diagnostics?.interfaceAddress ? (entry) => changeInterfaceAddress({ api: api.diagnostics.interfaceAddress, ...entry, app: 'devices', report: showNote }) : null,
    onError: showNote,
  });
}
