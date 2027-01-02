import { checkKnxprod } from '../../../shared/core/product-check.js';
import { nodeCodec } from '../../../shared/server/zip-codec.js';

export { translateProductCheck } from '../../../shared/core/product-check.js';

export const checkKnxprodFile = (buffer) => checkKnxprod(buffer, { codec: nodeCodec });
