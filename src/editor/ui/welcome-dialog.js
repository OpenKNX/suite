import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { createDialogFrame } from '../../shared/ui/dialog-frame.js';

const paragraphs = () => [
  t('Der OpenKNX Editor ist eine Alternative zur ETS. Bestehende KNX-Projekte lassen sich importieren, ebenso Produktdaten für den Katalog. Der Editor zeigt die Parameter der Geräte in der gewohnten Ansicht. Parameter lassen sich bearbeiten, Kommunikationsobjekte mit Gruppenadressen verknüpfen, und die Geräte können anschließend über den KNX-Bus programmiert werden. Dazu kommen Diagnosefunktionen, Geräteinformationen und sogar eine Funktion zur Rekonstruktion.'),
  t('Die Software wurde mit viel Liebe zum Detail gebaut. Es wird versucht, den Funktionsumfang der ETS so gut wie möglich abzubilden. Trotzdem wird das nie zu 100 % möglich sein, da sich bestimmte Funktionen nicht abbilden lassen. So sind z. B. DCAs oder Plugins native Programmteile und können ohne Nachbau nicht einfach integriert werden.'),
  t('Auch Support für Powernet oder IoT steht aktuell nicht auf der Todo-Liste. Außerdem hat die ETS verschiedene Hacks integriert, die man vermutlich rechtlich gar nicht 1:1 abbilden darf. Daher richtet sich dieses Tool vorwiegend an Privatnutzer und nicht an Installationsbetriebe, auch wenn die Nutzung nicht verboten ist.'),
  t('Eine weitere Zielsetzung ist die Kompatibilität. So speichert dieses Tool das Projekt nicht in einem eigenen Format, sondern als normales KNX-Projekt. Das hat den großen Vorteil, dass der Weg zurück zur ETS weiterhin gegeben ist, was super wichtig ist. Es bedarf allerdings eines Tools (liegt nicht bei), das das KNX-Projekt mit einer gültigen ETS-Lizenz neu signiert.'),
  t('Die Entwicklung der Software geschieht mit Hilfe von KI. Dieser Editor ist kein Software-Klon der ETS. Auch wenn die UI an die ETS angelehnt ist, verwendet er teilweise unterschiedliche Konzepte.'),
  t('Um Funktionalität und Stabilität sicherzustellen, wurde zuerst die Rekonstruktion gebaut. Mit ihr lässt sich prüfen, ob bereits geschriebene Parameter korrekt gelesen werden und damit später auch korrekt geschrieben werden können. Als zweiter Schritt entstand ein komplettes virtuelles KNX-Netz aus IP-, TP- und RF-Teilnehmern bis hinunter zu den Kopplern, inklusive Secure. Mithilfe der ETS konnte das nach Spezifikation gebaute Testsetup vollständig parametriert werden. Auf Basis dieser Testumgebung werden alle Funktionen dieses Editors unabhängig voneinander getestet.'),
  t('Die Software wurde komplett in JavaScript bzw. TypeScript entwickelt, sodass der Quellcode einsehbar ist. Sie wird auch immer frei bleiben, wie alles bei OpenKNX. Das Entwicklungsrepository wird vorerst nicht veröffentlicht, da es viele private Testdaten enthält, die privat bleiben sollen. Langfristig ist es aber das Ziel, so weit wie möglich alles zu veröffentlichen.'),
  t('Trotz dieser großen Sorgfalt erfolgt die Nutzung auf eigene Verantwortung!'),
];

export function createWelcomeDialog(host, { settings, onError } = {}) {
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  const box = el('input', 'form-check', { type: 'checkbox', id: 'welcome-show' });
  box.checked = true;
  const confirm = async () => {
    if (closed) return;
    closed = true;
    frame.close();
    const show = box.checked;
    let ok = true;
    if (!show) { try { ok = (await settings?.save?.({ showWelcome: false })) !== false; } catch { ok = false; } }
    if (!ok) onError?.(settings?.failText ? t(settings.failText) : t('Einstellung konnte nicht auf dem Server gespeichert werden.'));
    resolve({ show, saved: ok });
  };
  const frame = createDialogFrame({ kind: 'info', size: 'l', title: t('Willkommen beim OpenKNX Editor'), icon: 'information-outline', text: true, className: 'welcome-dialog', onCancel: () => { confirm(); } });
  const paras = paragraphs();
  frame.body.append(...paras.map((text, i) => (i === paras.length - 1
    ? el('p', 'msg-para welcome-para', {}, el('strong', '', { text }))
    : el('p', 'msg-para welcome-para', { text }))));
  frame.setStatus(el('label', 'welcome-check', { for: 'welcome-show' }, box, el('span', '', { text: t('Bei Start anzeigen') })));
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('Bestätigen') });
  ok.addEventListener('click', confirm);
  frame.setButtons([ok]);
  frame.open(host);
  frame.focusDefault();
  return { result, element: frame.dialog, destroy: confirm };
}
