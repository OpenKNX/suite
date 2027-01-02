import { createHash } from 'node:crypto';
import { mergeFound, enrichPorts, enrichDiscovered, busHits, matchManaged, foundFields, firmwareInfo, isPresent, firmwareOfProject, appVersionOfProject, updateFor, successorFor, isBootPort, isBootDrive } from '../../core/found-merge.mjs';
import { addressChoice } from '../../core/address-choice.mjs';
import { fwOf, ipOf } from '../../core/reach.mjs';
import { displayName, reportedName, normalizeKnxSerial } from '../../core/identity.mjs';
import { answeredIdOf, deviceIdOf, reportedChipsOf, chipModelOf } from '../../catalog/model/flash-choice.mjs';

const byId = (list, key = 'id') => new Map((list ?? []).map((x) => [x[key], x]));
const hash = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 12);
const places = (project) => (project?.locations ?? []).map((levels) => (levels ?? []).map((l) => l?.name).filter(Boolean).join(' › ')).filter(Boolean);

export function buildDeviceList(src, { catalog = null } = {}) {
  const discovered = byId(src.discovered);
  const netInfo = byId(src.netInfo, 'device');
  const drives = byId(src.drives);
  const ports = byId(src.ports);
  const serialInfo = byId(src.serialInfo, 'path');
  const managed = byId(src.managed);
  const sel = src.selection ?? null;
  const projectHidden = Boolean(sel?.encrypted);
  const project = sel && !projectHidden ? (sel.devices ?? []).map((d) => ({ ...d, id: `project:${sel.id}:${d.id}`, projectName: sel.name })) : [];
  const reachability = new Map((src.reachability ?? []).map((e) => [`${e.kind}:${e.target}`, e]));
  const state = { discovered, drives, serialPorts: ports, serialInfo, managed, reachability };

  const found = mergeFound({ discovered: enrichDiscovered(discovered, netInfo), drives, ports: enrichPorts(ports, serialInfo), bus: busHits(src.busScan, catalog), project });
  const match = matchManaged([...managed.values()], found);
  const claimed = new Set([...match.values()].filter(Boolean));

  const refs = new Map();
  const entry = (f, m) => {
    const node = m ? { kind: 'device', managed: m, live: f } : { kind: 'device', found: f };
    const { firmware, version } = fwOf(node, state);
    const projectFw = firmware ?? firmwareOfProject(f?.project);
    const live = m ? fwOf({ ...node, managed: { ...m, firmware: null } }, state).firmware : firmware;
    const firmwareSource = live ? 'device' : firmware ? 'saved' : projectFw ? 'project' : null;
    const app = projectFw && catalog ? catalog.appOf(projectFw) : null;
    const now = f ? foundFields(f) : null;
    const serial = normalizeKnxSerial(now?.serial) ?? normalizeKnxSerial(m?.serial) ?? normalizeKnxSerial(f?.serial);
    const firmwareName = (f ? firmwareInfo(f, 'firmwareName') ?? f.drive?.firmwareName : null) ?? app?.app.label ?? app?.app.key ?? null;
    const reported = (f ? reportedName(firmwareInfo(f, 'deviceName') ?? f.mdns?.instance ?? null) : null) ?? m?.reported ?? null;
    const name = displayName({ manual: m?.name, project: f?.project?.name, reported }) || f?.project?.product || firmwareName || null;
    const ip = ipOf(node);
    const choice = addressChoice(node);
    const knxPing = choice.address ? reachability.get(`knx:${choice.address}`) : null;
    const ipPing = ip ? reachability.get(`ip:${ip}`) : null;
    const update = updateFor(catalog, firmware, version);
    const next = successorFor(catalog, projectFw);
    const usb = Boolean(f?.port || f?.drive);
    const key = m ? `man:${m.id}` : f.mergeable ? `sn:${f.serial}` : `dev:${hash(f.id)}`;
    const chip = serial ? (src.chipInfo ?? []).find((e) => e.serial === serial || e.reportedSerial === serial) ?? null : null;
    const chipModel = chipModelOf(f?.mdns?.chip) ?? chipModelOf(chip?.info?.chip) ?? chipModelOf(m?.chipInfo?.chip);
    const reportedChips = [...new Set([...reportedChipsOf({ ...node, chip }), ...(chipModel ? ['esp'] : [])])];
    const answered = answeredIdOf(node);
    const hardwareId = deviceIdOf(node);
    const project = f?.project ? { firmware: firmwareOfProject(f.project), appVersion: appVersionOfProject(f.project) } : null;
    refs.set(key, { port: f?.port ?? null, drive: f?.drive ?? null, netId: f?.mdns?.id ?? null, loader: Boolean(f?.mdns?.loader), answered: Boolean(answered), managedId: m?.id ?? null, managedIp: m?.ip ?? null, reportedChips, hardwareId, chipModel, project });
    return {
      key,
      name,
      serial: serial ?? null,
      address: choice.address,
      address_source: choice.source,
      ip,
      firmware: projectFw,
      firmware_source: firmwareSource,
      firmware_name: firmwareName,
      version,
      chip: f?.port?.chip ?? f?.drive?.chip ?? m?.chip ?? null,
      sources: [...(f?.mdns ? ['network'] : []), ...(usb ? ['usb'] : []), ...(f?.bus ? ['bus'] : []), ...(f?.project ? ['project'] : []), ...(m ? ['saved'] : [])],
      saved: Boolean(m),
      project_device: f?.project ? { name: f.project.name ?? null, address: f.project.address ?? null, application: f.project.app ?? null, product: f.project.product ?? null } : null,
      present: Boolean(f) && isPresent(f),
      in_loader: f?.mdns ? Boolean(f.mdns.loader) : null,
      configured: typeof f?.mdns?.configured === 'boolean' ? f.mdns.configured : null,
      bootloader: Boolean(isBootPort(f?.port) || isBootDrive(f?.drive) || f?.mdns?.loader),
      reachable: { network: ipPing?.reachable ?? (f?.mdns ? true : null), bus: knxPing?.reachable ?? null, usb },
      update_available: update ? { version: update.version, tag: update.tag, prerelease: update.prerelease } : null,
      superseded_by: next ? next.name : null,
      locations: places(f?.project),
      note: m?.note ?? null,
    };
  };

  const devices = [
    ...found.filter((f) => !claimed.has(f)).map((f) => entry(f, null)),
    ...[...managed.values()].map((m) => entry(match.get(m.id), m)),
  ];
  devices.sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'en', { numeric: true }) || a.key.localeCompare(b.key));
  return { devices, projectHidden, refs };
}
