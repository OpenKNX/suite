import { convertProducts, schemaOfXml, ETS5_SCHEMA, ETS6_SCHEMA } from '../knx-convert/src/index.js';
import { N_ } from './i18n.js';

export const MANUFACTURER_XML = /^M-[0-9A-Fa-f]{4}\/[^/]+\.xml$/;
const HASH_NOTE_CODES = new Set(['productHashComputed', 'hardware2ProgramHashComputed', 'hardware2ProgramHashSkipped']);

export function liftProductText(name, text, target = {}) {
  if (!MANUFACTURER_XML.test(name) || schemaOfXml(text) === null) return null;
  const r = convertProducts({ files: { [name]: text }, to: target.ets6Schema ?? ETS6_SCHEMA, extraSteps: target.extraSteps ?? null, options: { applicationHash: false, ...((target.ets6Schema ?? ETS6_SCHEMA) <= ETS5_SCHEMA && { head: null }) } });
  if (Array.isArray(target.report)) {
    target.report.push(...r.report.notes);
    if (r.changed.length && !r.report.notes.some((n) => HASH_NOTE_CODES.has(n.code))) {
      target.report.push({ code: 'productHashStale', file: name, params: null });
    }
  }
  return r.changed.length ? r.files[name] : null;
}

export function liftNoteWarnings(notes = [], target = {}) {
  const sum = new Map();
  for (const n of notes) {
    const key = `${n.code}|${n.params?.attribute ?? ''}`;
    const cur = sum.get(key) ?? { code: n.code, attribute: n.params?.attribute, count: 0, entries: 0 };
    cur.count += n.params?.count ?? 1;
    cur.entries += n.params?.entries ?? 0;
    sum.set(key, cur);
  }
  const isEts5 = (target.ets6Schema ?? ETS6_SCHEMA) <= ETS5_SCHEMA;
  const out = [];
  for (const { code, attribute, count, entries } of sum.values()) {
    if (code === 'productIdsKept') out.push({ code, text: N_('Ids und Hash-Teile der Applikationen ({count}×) stammen aus dem alten Schema und weichen von denen ab, die die ETS beim Umwandeln selbst bildet.'), params: { count } });
    else if (code === 'baggageRefUnmapped') out.push({ code, text: N_('Der Verweis {attribute} am Applikationsprogramm ({count}×) ist im neuen Schema nicht belegt abbildbar und bleibt unverändert.'), params: { attribute, count } });
    else if (code === 'hardwareAttrUnmapped') out.push({ code, text: N_('Die Angabe {attribute} an der Hardware ({count}×) ist im neuen Schema nicht belegt abbildbar und bleibt unverändert.'), params: { attribute, count } });
    else if (code === 'comInstanceTextRemoved') out.push({ code, text: N_('{count} mitgeführte KO-Namen und Funktionstexte der ETS5 entfernt (sie werden aus der Applikation gebildet), dazu {entries} dadurch leere Einträge.'), params: { count, entries } });
    else if (code === 'productHashComputed') out.push({ code, text: N_('Product@Hash ({count}×) wurde aus den Hardware- und Produktattributen neu berechnet.'), params: { count } });
    else if (code === 'hardware2ProgramHashComputed') out.push({ code, text: N_('Hardware2Program@Hash ({count}×) wurde neu berechnet.'), params: { count } });
    else if (code === 'hardware2ProgramHashSkipped') out.push({ code, text: N_('Hardware2Program@Hash ({count}×) blieb unverändert, weil die referenzierte Applikation beim Export nicht im selben Vorgang vorlag (kein Raten).'), params: { count } });
    else if (code === 'productHashStale') out.push(isEts5
      ? { code, text: N_('Product-/Hardware2Program-Hash und RegistrationSignature konnten bei {count} Herstellerdatei(en) nicht neu berechnet werden (kein vorhandenes Hash-Attribut) und stammen aus dem alten Schema (ungeprüft in der ETS5).'), params: { count } }
      : { code, text: N_('Product-/Hardware2Program-Hash und RegistrationSignature konnten bei {count} Herstellerdatei(en) nicht neu berechnet werden (kein vorhandenes Hash-Attribut) und stammen aus dem alten Schema; die ETS6 nimmt sie beim Import an.'), params: { count } });
  }
  return out;
}

export function productLiftWarnings(count, target = {}) {
  if (!count) return [];
  const schemas = { from: target.from ?? ETS5_SCHEMA, to: target.ets6Schema ?? ETS6_SCHEMA };
  if (schemas.to <= ETS5_SCHEMA) return [
    { code: 'productRewritten', text: N_('Beim Export wurden {count} Herstellerdateien der Produktdaten von Schema {from} nach Schema {to} umgeschrieben (Namensraum, RF-Angaben ergänzt, leere Angaben entfernt); der Projektkatalog des Editors bleibt unverändert.'), params: { count, ...schemas } },
    { code: 'productSignature', text: N_('Die Herstellersignatur (M-XXXX.signature) entfällt, weil die Herstellerdateien umgeschrieben wurden; die Datei muss extern signiert werden.'), params: null },
  ];
  return [
    { code: 'productRewritten', text: N_('Beim Export wurden {count} Herstellerdateien der Produktdaten von Schema {from} nach Schema {to} umgeschrieben (Namensraum, Werkzeugkopf, in Schema {to} nicht vorgesehene Attribute entfernt); der Projektkatalog des Editors bleibt unverändert.'), params: { count, ...schemas } },
    { code: 'productSignature', text: N_('Die Herstellersignatur (M-XXXX.signature) entfällt, weil die Herstellerdateien umgeschrieben wurden; die Datei muss extern signiert werden.'), params: null },
  ];
}
