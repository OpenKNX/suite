import { compareMakers } from './meta.js';

const SEP = '/';

const pathKey = (path, root = 'all', first = SEP) => root + first + path.join(SEP);

const keyPart = (key, root = 'all', first = SEP) => (key.startsWith(root + first) ? key.slice(root.length + first.length) : '');

const pathUnder = (path, prefix) => !prefix || (path.join(SEP) + SEP).startsWith(prefix + SEP);

function buildCatalogTree(paths, keyOf = (p) => pathKey(p)) {
  const root = { count: 0, kids: new Map() };
  for (const path of paths) {
    if (!path?.length) continue;
    root.count++;
    let node = root;
    path.forEach((part, i) => {
      if (!node.kids.has(part)) node.kids.set(part, { key: keyOf(path.slice(0, i + 1)), title: part, path: path.slice(0, i + 1), count: 0, kids: new Map() });
      node = node.kids.get(part);
      node.count++;
    });
  }
  const finish = (node, depth) => ({
    ...node,
    kids: [...node.kids.values()]
      .sort((a, b) => (depth === 0 ? compareMakers(a.title, b.title) : a.title.localeCompare(b.title, 'de')))
      .map((k) => finish(k, depth + 1)),
  });
  const done = finish(root, 0);
  delete done.key;
  return done;
}

function hasTreePath(tree, prefix) {
  if (!prefix) return true;
  const walk = (kids) => kids.some((k) => k.path.join(SEP) === prefix || (k.kids.length && prefix.startsWith(k.path.join(SEP) + SEP) && walk(k.kids)));
  return walk(tree.kids);
}

export { SEP, pathKey, keyPart, pathUnder, buildCatalogTree, hasTreePath };
