import { appUpdateNeeded } from '../../catalog/model/app-update.mjs';
import { normalizeAppId } from '../../../shared/core/openknx-catalog-model.js';

const TEXT = {
  true: 'The application in the ETS project has to be updated and the device programmed afterwards; until it is programmed it does not work on the bus.',
  false: 'No update of the application is needed; the configuration is normally kept. Check configured with devices_device_get after flashing.',
  null: 'It cannot be determined whether the application has to be updated; the device possibly has to be programmed (until then it does not work on the bus). Check configured with devices_device_get after flashing.',
  empty: 'The device had no firmware installed before: it has to be programmed; until then it does not work on the bus.',
};
const short = (version) => /^\s*v?(\d+)\.(\d+)(?!\d)/i.exec(String(version ?? ''))?.slice(1).map(Number).join('.') ?? null;

export function applicationUpdate({ check = null, newVersion = null, appIds = [], project = null, previous = null, empty = false, adopt = null } = {}) {
  const ids = new Set(appIds.map(normalizeAppId).filter(Boolean));
  const sameApp = (number) => ids.has(normalizeAppId(number));
  const needed = appUpdateNeeded({ check, newVersion, sameApp, project, previous });
  const used = [project, previous].find((s) => s?.number && s.version && sameApp(s.number));
  const next = needed === false ? null : [
    ...(adopt ? [`${adopt} (takes the application into the editor)`, 'editor_application_check and editor_application_update (project device)'] : ['update the application in the editor or ETS (no product file for an own file)']),
    'editor_device_program',
  ];
  return {
    needed,
    required_version: check === '*' ? 'any' : short(check) ?? short(newVersion),
    previous_version: used?.version ?? previous?.version ?? null,
    text: empty && needed !== true ? TEXT.empty : TEXT[String(needed)],
    ...(next && { next }),
  };
}
