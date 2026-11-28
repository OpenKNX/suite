import { rewriteProduct, walk, dropAttr, unchanged } from './legacy.js';

const FROM = 11;
const TO = 12;

function product(text, ctx = {}) {
  return rewriteProduct(text, ctx, {
    from: FROM, to: TO,
    edit(knx, rep) {
      dropAttr(knx, rep, 'ComObject', 'VisibleDescription');
      dropAttr(knx, rep, 'ComObjectRef', 'VisibleDescription');
      dropAttr(knx, rep, 'CatalogItem', 'MediumTypes');
      dropAttr(knx, rep, 'Baggage', 'InstallOnImport');
      dropAttr(knx, rep, 'Baggage', 'GroupAddresses16BitEnabled');
      walk(knx, (e) => {
        if (e.name === 'Baggage') {
          const n = e.children.length;
          e.children = e.children.filter((c) => c.name !== 'Data');
          if (e.children.length !== n) rep.drop('Baggage/Data', '', n - e.children.length);
        }
        if (e.name === 'ParameterBlockRename') { e.name = 'Rename'; rep.renamed('ParameterBlockRename', 'Rename'); }
      });
    },
  });
}

const project = (text) => unchanged(text);

export const step11to12 = { id: 'step11to12', from: FROM, to: TO, project, product };
