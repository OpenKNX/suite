import { parseAddress } from '../../shared/core/line-scan.js';
import { reportedFields } from './found-merge.mjs';

export const UNPROGRAMMED = 0xFFFF;
const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function addressChoice(node) {
  if (!node || node.kind !== 'device') return { address: null, source: null, reported: null, set: null, conflict: false };
  const reported = clean((node.live ? reportedFields(node.live).address : null) ?? (node.found ? reportedFields(node.found).address : null));
  if (node.reportedOnly) return { address: reported, source: reported ? 'reported' : null, reported, set: null, project: null, conflict: false };
  const set = clean(node.managed?.pa);
  const seen = clean(node.managed?.address);
  const scan = clean(node.live?.bus?.address ?? node.found?.bus?.address);
  const project = clean(node.live?.project?.address ?? node.found?.project?.address);
  const source = reported ? 'reported' : set ? 'set' : scan ? 'scan' : project ? 'project' : seen ? 'seen' : null;
  const same = (a, b) => parseAddress(a) !== null && parseAddress(a) === parseAddress(b);
  return { address: reported ?? set ?? scan ?? project ?? seen ?? null, source, reported, set, project, conflict: Boolean(reported && set && !same(reported, set)) };
}

export const addressOf = (node) => addressChoice(node).address;

export function addressProblem(address) {
  if (!address) return 'none';
  const ia = parseAddress(address);
  if (ia === null || ia === 0) return 'invalid';
  if (ia === UNPROGRAMMED) return 'unprogrammed';
  return null;
}
