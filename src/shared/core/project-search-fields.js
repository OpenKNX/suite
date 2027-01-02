import { N_, createI18n } from './i18n.js';
import { LOADED_FLAGS, COMPLETION_STATUS } from './project-info.js';
import { SPACE_TYPES } from './buildings.js';

const some = (v) => (v === '' || v === undefined || v === null ? undefined : v);
const text = (row, k) => some(row[k]);

const LINE_FIELDS = [
  { key: 'pa', aliases: ['adresse', 'address'], kind: 'pa', levels: 2, label: N_('Adresse'), desc: N_('Adresse der Linie bzw. des Bereichs (1. = Bereich 1, 1.1 = Linie 1.1)') },
  { key: 'name', kind: 'text', label: N_('Name'), desc: N_('Name der Linie bzw. des Bereichs') },
  { key: 'beschreibung', aliases: ['desc', 'description'], kind: 'text', label: N_('Beschreibung'), desc: N_('Beschreibung der Linie bzw. des Bereichs') },
  { key: 'medium', kind: 'text', label: N_('Medium'), desc: N_('Medium (z. B. TP, IP, RF)') },
  { key: 'geraete', aliases: ['devices'], kind: 'num', freetext: false, label: N_('Geräte'), desc: N_('Anzahl der Geräte') },
];
const lineGet = (d, k) => {
  switch (k) {
    case 'pa': return text(d, 'address');
    case 'name': return text(d, 'name');
    case 'beschreibung': return text(d, 'description');
    case 'medium': return text(d, 'medium');
    case 'geraete': return d.devices == null ? undefined : String(d.devices);
    default: return undefined;
  }
};

const GA_FIELDS = [
  { key: 'ga', aliases: ['adresse', 'address', 'gruppenadresse', 'group'], kind: 'ga', label: N_('Adresse'), desc: N_('Gruppenadresse (4/1/2; 4/ = Hauptgruppe, 4/1/ = Mittelgruppe)') },
  { key: 'name', kind: 'text', label: N_('Name'), desc: N_('Name der Gruppenadresse') },
  { key: 'beschreibung', aliases: ['desc', 'description'], kind: 'text', label: N_('Beschreibung'), desc: N_('Beschreibung der Gruppenadresse') },
  { key: 'zentral', aliases: ['central'], kind: 'text', freetext: false, label: N_('Zentral'), desc: N_('Spalte Zentral (Ja oder Nein)') },
  { key: 'dpt', aliases: ['datentyp'], kind: 'text', label: N_('Datentyp'), desc: N_('Datenpunkttyp, wie in der Spalte Datentyp angezeigt') },
  { key: 'laenge', aliases: ['length', 'size'], kind: 'text', label: N_('Länge'), desc: N_('Länge laut Datentyp oder verknüpften Objekten') },
  { key: 'anzahl', aliases: ['count'], kind: 'num', freetext: false, label: N_('Anzahl'), desc: N_('Anzahl der Verknüpfungen') },
  { key: 'wert', aliases: ['value', 'last'], kind: 'text', label: N_('Letzter Wert'), desc: N_('Letzter Wert (Spalte Letzter Wert)') },
  { key: 'funktion', aliases: ['func', 'function'], kind: 'text', label: N_('Gebäudefunktion'), desc: N_('Gebäudefunktionen, die die Gruppenadresse nutzen') },
  { key: 'teil', aliases: ['gebaeudeteil', 'part'], kind: 'text', label: N_('Gebäudeteil'), desc: N_('Gebäudeteile (Orte) der Funktionen, die die Gruppenadresse nutzen') },
];
const gaGetOf = (yesNo) => (d, k) => {
  switch (k) {
    case 'ga': return text(d, 'address');
    case 'name': return text(d, 'name');
    case 'beschreibung': return text(d, 'description');
    case 'zentral': return d.centralOn === undefined ? text(d, 'central') : yesNo(!!d.centralOn);
    case 'dpt': return text(d, 'dpt');
    case 'laenge': return text(d, 'length');
    case 'anzahl': return text(d, 'count');
    case 'wert': return text(d, 'last');
    case 'funktion': return text(d, 'func');
    case 'teil': return text(d, 'part');
    default: return undefined;
  }
};

const ASSOC_FIELDS = [
  { key: 'nr', aliases: ['nummer', 'number'], kind: 'num', label: N_('Objektnummer'), desc: N_('Nummer des Kommunikationsobjekts') },
  { key: 'objekt', aliases: ['object', 'ko'], kind: 'text', label: N_('Objekt'), desc: N_('Spalte Objekt (Nummer, Name und Funktion des Kommunikationsobjekts)') },
  { key: 'geraet', aliases: ['device', 'name'], kind: 'text', label: N_('Gerät'), desc: N_('Name des Geräts (ohne Adresse)') },
  { key: 'pa', aliases: ['phys', 'ia'], kind: 'pa', label: N_('Physikalische Adresse'), desc: N_('Physikalische Adresse des Geräts (1.1.5; 1.1. = Linie)') },
  { key: 'ga', aliases: ['gruppenadresse', 'group'], kind: 'ga', label: N_('Gruppenadresse'), desc: N_('Alle mit dem Objekt verknüpften Gruppenadressen (4/1/2; 4/ = Hauptgruppe)') },
  { key: 'dpt', aliases: ['datentyp'], kind: 'text', label: N_('Datentyp'), desc: N_('Datenpunkttyp, wie in der Spalte Datentyp angezeigt') },
  { key: 'flags', kind: 'text', label: N_('Flags'), desc: N_('Gesetzte Flags des Objekts (K L S Ü A)') },
  { key: 'senden', aliases: ['send', 'sendend'], kind: 'text', freetext: false, label: N_('Senden'), desc: N_('Spalte Senden (S = sendende Verknüpfung)') },
  { key: 'laenge', aliases: ['length', 'size'], kind: 'text', label: N_('Länge'), desc: N_('Länge des Objekts') },
  { key: 'prio', aliases: ['prioritaet', 'priority'], kind: 'text', label: N_('Priorität'), desc: N_('Priorität des Objekts') },
  { key: 'produkt', aliases: ['product'], kind: 'text', label: N_('Produkt'), desc: N_('Produkt des Geräts') },
  { key: 'applikation', aliases: ['app', 'application'], kind: 'text', label: N_('Applikation'), desc: N_('Applikation des Geräts') },
  { key: 'beschreibung', aliases: ['desc', 'description'], kind: 'text', label: N_('Beschreibung'), desc: N_('Beschreibung des Geräts') },
];
const assocGet = (d, k) => {
  switch (k) {
    case 'nr': return d.number == null ? undefined : String(d.number);
    case 'objekt': return text(d, 'object');
    case 'geraet': return some(d.devName ?? d.device);
    case 'pa': return text(d, 'address');
    case 'ga': { const l = String(d.gas ?? '').split(', ').filter(Boolean); return l.length ? l : undefined; }
    case 'dpt': return text(d, 'dpt');
    case 'flags': { const f = [d.c, d.r, d.w, d.t, d.u].filter((x) => x && x !== '-').join(' '); return some(f); }
    case 'senden': return text(d, 'send');
    case 'laenge': return text(d, 'size');
    case 'prio': return text(d, 'priority');
    case 'produkt': return text(d, 'product');
    case 'applikation': return text(d, 'app');
    case 'beschreibung': return text(d, 'description');
    default: return undefined;
  }
};

const DEVICE_FIELDS = [
  { key: 'pa', aliases: ['phys', 'ia', 'adresse', 'address'], kind: 'pa', label: N_('Adresse'), desc: N_('Physikalische Adresse des Geräts (1.1.5; 1.1. = Linie, 1. = Bereich)') },
  { key: 'name', kind: 'text', label: N_('Name'), desc: N_('Name des Geräts') },
  { key: 'beschreibung', aliases: ['desc', 'description'], kind: 'text', label: N_('Beschreibung'), desc: N_('Beschreibung des Geräts') },
  { key: 'produkt', aliases: ['product'], kind: 'text', label: N_('Produkt'), desc: N_('Produktname') },
  { key: 'bestellnr', aliases: ['bestellnummer', 'order'], kind: 'text', label: N_('Bestellnummer'), desc: N_('Bestellnummer des Produkts') },
  { key: 'hersteller', aliases: ['manufacturer'], kind: 'text', label: N_('Hersteller'), desc: N_('Hersteller des Produkts') },
  { key: 'applikation', aliases: ['app', 'application'], kind: 'text', label: N_('Applikationsprogramm'), desc: N_('Applikationsprogramm mit Version') },
  { key: 'teil', aliases: ['raum', 'ort', 'room', 'part'], kind: 'text', label: N_('Raum'), desc: N_('Raum bzw. Gebäudeteil, dem das Gerät zugeordnet ist') },
  { key: 'teiltyp', aliases: ['raumtyp', 'spacetype'], kind: 'text', freetext: false, label: N_('Typ des Gebäudeteils'), desc: N_('Typ des Gebäudeteils, in dem das Gerät liegt (z. B. Schaltschrank)') },
  { key: 'seriennr', aliases: ['serial', 'seriennummer'], kind: 'text', label: N_('Seriennummer'), desc: N_('Seriennummer (XXXX:XXXXXXXX)') },
  { key: 'status', kind: 'text', freetext: false, label: N_('Status'), desc: N_('Programmierstatus: geladene Teile als Adr, Prg, Par, Grp, Cfg') },
  { key: 'busstrom', aliases: ['current'], kind: 'num', freetext: false, label: N_('Busstrom'), desc: N_('Busstrom in mA laut Produktdaten') },
  { key: 'linie', aliases: ['line', 'linienadresse'], kind: 'pa', levels: 2, freetext: false, label: N_('Linie'), desc: N_('Linie des Geräts (1.1 = Linie 1.1, 1. = Bereich 1)') },
  { key: 'linienname', aliases: ['linename'], kind: 'text', freetext: false, label: N_('Linienname'), desc: N_('Name der Linie des Geräts') },
  { key: 'gewerk', aliases: ['trade'], kind: 'text', label: N_('Gewerk'), desc: N_('Gewerk, dem das Gerät zugeordnet ist') },
  { key: 'fertig', aliases: ['fertigstellung', 'completion'], kind: 'text', freetext: false, label: N_('Fertigstellungsstatus'), desc: N_('Fertigstellungsstatus des Geräts, wie angezeigt') },
  { key: 'adr', aliases: ['adressegeladen', 'addressloaded'], kind: 'text', freetext: false, label: N_('Physikalische Adresse geladen'), desc: N_('Physikalische Adresse im Gerät geladen (Ja oder Nein)') },
  { key: 'prg', aliases: ['programmgeladen', 'programloaded'], kind: 'text', freetext: false, label: N_('Applikationsprogramm geladen'), desc: N_('Applikationsprogramm im Gerät geladen (Ja oder Nein)') },
  { key: 'par', aliases: ['parametergeladen', 'parametersloaded'], kind: 'text', freetext: false, label: N_('Parameter geladen'), desc: N_('Parameter im Gerät geladen (Ja oder Nein)') },
  { key: 'grp', aliases: ['kommgeladen', 'commloaded'], kind: 'text', freetext: false, label: N_('Kommunikationsteil geladen'), desc: N_('Kommunikationsteil (Gruppenadressen) im Gerät geladen (Ja oder Nein)') },
  { key: 'cfg', aliases: ['mediumgeladen', 'mediumloaded'], kind: 'text', freetext: false, label: N_('Mediumkonfiguration geladen'), desc: N_('Mediumkonfiguration im Gerät geladen (Ja oder Nein)') },
  { key: 'programmiert', aliases: ['download', 'programmed'], kind: 'text', freetext: false, label: N_('Letzte Programmierung'), desc: N_('Zeitpunkt der letzten Programmierung (JJJJ-MM-TT hh:mm)') },
  { key: 'geaendert', aliases: ['modified', 'changed'], kind: 'text', freetext: false, label: N_('Zuletzt geändert'), desc: N_('Zeitpunkt der letzten Änderung (JJJJ-MM-TT hh:mm)') },
  { key: 'verknuepft', aliases: ['linked'], kind: 'text', freetext: false, label: N_('Verknüpft'), desc: N_('Gerät hat verknüpfte Kommunikationsobjekte (Ja oder Nein)') },
];
const LOADED_KEY = Object.fromEntries(LOADED_FLAGS.map((f) => [f.short.toLowerCase(), f.key]));
const etsSpaceType = (key) => (key === 'cabinet' ? 'DistributionBoard' : key[0].toUpperCase() + key.slice(1));

export function projectSearchSpecs(t) {
  const EN = createI18n('en');
  const both = (shown, de) => [...new Set([shown, de, EN.t(de)])];
  const yesNo = (on) => (on ? both(t('Ja'), 'Ja') : both(t('Nein'), 'Nein'));
  const completionValues = (d) => {
    const o = COMPLETION_STATUS.find((x) => x.value === d.completionKey);
    return some([...new Set([d.completion, ...(o ? [...both(t(o.label), o.label), o.value] : [])].filter(Boolean))]);
  };
  const spaceTypeValues = (d) => {
    const st = SPACE_TYPES.find((x) => x.key === d.spaceType);
    return st ? some([...new Set([...both(t(st.label), st.label), st.key, etsSpaceType(st.key)].filter(Boolean))]) : undefined;
  };
  const deviceGet = (d, k) => {
    switch (k) {
      case 'pa': return text(d, 'address');
      case 'name': return text(d, 'name');
      case 'beschreibung': return text(d, 'description');
      case 'produkt': return text(d, 'product');
      case 'bestellnr': return text(d, 'order');
      case 'hersteller': return text(d, 'manufacturer');
      case 'applikation': return text(d, 'app');
      case 'teil': return text(d, 'room');
      case 'teiltyp': return spaceTypeValues(d);
      case 'seriennr': return text(d, 'serial');
      case 'status': return some(LOADED_FLAGS.filter((f) => d.loaded?.[f.key]).map((f) => f.short).join(' '));
      case 'busstrom': return d.busCurrent == null ? undefined : String(d.busCurrent);
      case 'linie': return text(d, 'line');
      case 'linienname': return text(d, 'lineName');
      case 'gewerk': return text(d, 'trade');
      case 'fertig': return completionValues(d);
      case 'adr': case 'prg': case 'par': case 'grp': case 'cfg': return yesNo(!!d.loaded?.[LOADED_KEY[k]]);
      case 'programmiert': return text(d, 'programmed');
      case 'geaendert': return text(d, 'changed');
      case 'verknuepft': return d.linked === undefined ? undefined : yesNo(!!d.linked);
      default: return undefined;
    }
  };
  return {
    lines: { fields: LINE_FIELDS, get: lineGet, feldsuche: true },
    gas: { fields: GA_FIELDS, get: gaGetOf(yesNo), feldsuche: true },
    assocs: { fields: ASSOC_FIELDS, get: assocGet, feldsuche: true },
    devices: { fields: DEVICE_FIELDS, get: deviceGet, feldsuche: true },
  };
}
