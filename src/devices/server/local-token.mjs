import { TOKEN_HEADER, newToken, isApiRequest, tokenMatches } from '../../shared/server/access/local-token.js';

export { TOKEN_HEADER, newToken, isApiRequest };

export const tokenOk = (req, token) => tokenMatches(req.headers[TOKEN_HEADER.toLowerCase()], token);
