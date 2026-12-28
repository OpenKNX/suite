export function attachPassword(ses, origin, password) {
  if (typeof password !== 'string' || password === '') return;
  ses.webRequest.onBeforeSendHeaders({ urls: [`${origin}/*`, `${origin.replace(/^http/, 'ws')}/*`] }, (details, callback) => {
    callback({ requestHeaders: { ...details.requestHeaders, Authorization: `Bearer ${encodeURIComponent(password)}` } });
  });
}
