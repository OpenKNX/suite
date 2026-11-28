import { ConvertError } from './errors.js';
import { parseXml, child } from './xml.js';
import { schemaOfXml, SCHEMA_MIN_PRODUCT, SCHEMA_MIN_PROJECT, ETS5_SCHEMA, ETS6_SCHEMA } from './schema.js';
import { step11to12 } from './steps/step11to12.js';
import { step12to13 } from './steps/step12to13.js';
import { step13to14 } from './steps/step13to14.js';
import { step14to20 } from './steps/step14to20.js';
import { step20to21 } from './steps/step20to21.js';
import { bump21to22 } from './steps/bump21to22.js';
import { bump22to23 } from './steps/bump22to23.js';

export const STEPS = [
  {
    id: 'step11to12', from: 11, to: 12, scopes: ['product'],
    description: 'ETS4 → ETS 5.0: nur Herstellerdaten; ParameterBlockRename heißt Rename, VisibleDescription an Kommunikationsobjekten, Baggage@InstallOnImport u. a. entfallen',
    run: (kind) => step11to12[kind],
  },
  {
    id: 'step12to13', from: 12, to: 13, scopes: ['project', 'product'],
    description: 'ETS 5.0 → ETS 5.5: Herstellerdaten nur Namensraum und Kopf (neue Angaben sind optional); Projekt: Puid an BinaryData/ParameterInstanceRef/ComObjectInstanceRef entfällt, GroupAddress@DatapointType nur der erste Wert',
    run: (kind) => step12to13[kind],
  },
  {
    id: 'step13to14', from: 13, to: 14, scopes: ['project', 'product'],
    description: 'ETS 5.5 → ETS 5.6: Hersteller: TunnelingAddressIndices und ParameterSeparator@HorizontalRuler entfallen, leeres Baggages entfällt; Projekt: Buildings/BuildingPart heißen Locations/Space, Loaded-Klartextkennwörter und Busschnittstellen (ohne RefId) entfallen',
    run: (kind) => step13to14[kind],
  },
  {
    id: 'step14to20', from: 14, to: 20, scopes: ['project', 'product'],
    description: 'ETS 5.6 → Schema der ETS5: Connectors werden Links/Acknowledges, Hardware bekommt RF-Angaben; Kopf und Namensraum; Ids, Hash und Signatur bleiben aus dem alten Stand',
    run: (kind) => step14to20[kind],
  },
  {
    id: 'step20to21', from: 20, to: 21, scopes: ['project', 'product'],
    description: 'ETS5 → ETS6-Schema: je Linie ein Segment, Medium/Domain ans Segment, ProjectPassword/AutoCopy/Edi entfallen; ETS6-Kopf; Hersteller: RF-Attribute an Hardware2Program, MaxSecurityProxy entfällt',
    run: (kind) => step20to21[kind],
  },
  { id: 'bump21to22', from: 21, to: 22, scopes: ['project', 'product'], description: 'nur Namensraum; Hersteller: RFTxCapabilities=ReadyFast entfällt (nicht abbildbar, gemeldet)', run: () => bump21to22 },
  { id: 'bump22to23', from: 22, to: 23, scopes: ['project', 'product'], description: 'nur Namensraum', run: () => bump22to23 },
];

export const listSteps = () => STEPS.map(({ id, from, to, scopes, description }) => ({ id, from, to, scopes: [...scopes], description }));

export const stepsWith = (extra) => (extra?.length ? [...STEPS, ...extra] : STEPS);
export const maxTarget = (steps = STEPS) => Math.max(ETS6_SCHEMA, ...steps.map((s) => s.to));

export function checkTarget(to, steps = STEPS) {
  const max = maxTarget(steps);
  const ok = Number.isInteger(to) && to <= max && (to >= ETS5_SCHEMA || steps.some((s) => s.to === to));
  if (!ok) throw new ConvertError('targetUnsupported', `Zielschema ${to} wird nicht unterstützt (${SCHEMA_MIN_PROJECT} … ${max}).`, { to });
}

export function checkSchema(name, text, { from = null, to, steps = STEPS, kind = 'project', minProduct = SCHEMA_MIN_PRODUCT }) {
  if (typeof text !== 'string') throw new ConvertError('inputInvalid', `Datei ${name}: Text erwartet.`, { file: name });
  const schema = schemaOfXml(text);
  if (schema === null) throw new ConvertError('schemaUnknown', `Datei ${name}: kein KNX-Namensraum (…/project/<n>) erkennbar.`, { file: name });
  const min = kind === 'product' ? minProduct : SCHEMA_MIN_PROJECT;
  if (schema < min) throw new ConvertError('schemaTooOld', `Datei ${name}: Schema ${schema} wird nicht unterstützt (frühestens ${min}).`, { file: name, schema, min, kind });
  if (schema < ETS5_SCHEMA && !steps.some((s) => s.from === schema)) throw new ConvertError('schemaUnknown', `Datei ${name}: Schema ${schema} ist nicht bekannt.`, { file: name, schema });
  if (schema > maxTarget(steps) || schema > to) throw new ConvertError('schemaTooNew', `Datei ${name}: Schema ${schema} liegt über dem Zielschema ${to}.`, { file: name, schema, to });
  const root = parseXml(text);
  if (!child(root, 'KNX') || root.open) throw new ConvertError('xmlInvalid', `Datei ${name}: kein wohlgeformtes KNX-XML (Elemente nicht geschlossen).`, { file: name });
  if (from !== null && from !== undefined && schema !== from) throw new ConvertError('fromMismatch', `Datei ${name}: Schema ${schema}, erwartet ${from}.`, { file: name, schema, from });
  return schema;
}

export const chainOf = (schema, to, steps = STEPS, kind = null) => steps.filter((s) => s.from >= schema && s.to <= to && (!kind || s.scopes.includes(kind)));

export function runChain(name, text, { schema, to, kind, ctx, steps: all = STEPS }) {
  const steps = chainOf(schema, to, all, kind);
  const report = { dropped: [], moved: [], added: [], notes: [] };
  let cur = text;
  const ran = [];
  try {
    for (const s of steps) {
      const r = s.run(kind)(cur, { ...ctx, kind });
      cur = r.text;
      if (r.changed) ran.push(s.id);
      for (const k of Object.keys(report)) report[k].push(...r.report[k]);
    }
  } catch (e) {
    if (e instanceof ConvertError) throw e;
    throw new ConvertError('xmlInvalid', `Datei ${name}: nicht lesbar (${e.message}).`, { file: name });
  }
  return { text: cur, changed: ran.length > 0, steps: ran, report };
}
