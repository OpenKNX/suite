
import { late } from './ctx.js';

export function createReadWrite(ctx) {
  const { readXmlProject, saveXmlProject } = late(ctx, 'readXmlProject', 'saveXmlProject');

  const readProject = (prj) => readXmlProject(prj);
  const readProjectShared = (prj) => readXmlProject(prj, { shared: true });
  const saveProject = (p, { touch = true, t } = {}) => saveXmlProject(p, { touch, t });

  return { readProject, readProjectShared, saveProject };
}
