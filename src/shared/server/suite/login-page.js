import crypto from 'node:crypto';
import { createI18n, N_ } from '../../core/i18n.js';
import { LOGO } from './error-page.js';

const CSS = `body { margin: 0; }
.login { position: fixed; inset: 0; box-sizing: border-box; padding: 16px; display: flex; flex-direction: column; align-items: center; overflow: auto;
  background: #449841; color: #fff; font-family: "Segoe UI", Selawik, "Segoe UI Symbol", Tahoma, Arial, sans-serif; font-size: 12px; }
.login-brand { margin-top: auto; display: flex; flex-direction: column; align-items: center; flex: none; }
.login-logo { display: flex; align-items: center; justify-content: center; width: 84px; height: 84px; margin-bottom: 16px; border-radius: 10px; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
.login-logo svg { width: 64px; height: 64px; }
.login-name { margin-bottom: 24px; font-size: 22px; }
.login-card { margin-bottom: auto; display: flex; flex-direction: column; flex: none; box-sizing: border-box; width: min(400px, calc(100vw - 32px)); padding: 32px; border-radius: 12px; background: #fff; color: #333; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
.login-title { margin: 0; font-size: 20px; font-weight: 600; line-height: 28px; }
.login-sub { margin: 4px 0 24px; color: #808080; line-height: 16px; }
.login-label { margin-bottom: 6px; font-size: 13px; font-weight: 600; line-height: 18px; color: #2d2c2f; }
.login-input { box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px; border: 1px solid #b8b8b8; border-radius: 6px; background: #fff; color: #333; font: inherit; font-size: 14px; }
.login-input:focus { outline: none; border-color: #006ab1; box-shadow: inset 0 0 0 1px #006ab1; }
.login-input[aria-invalid="true"] { border-color: #c75150; box-shadow: inset 0 0 0 1px #c75150; }
.login-remember { display: flex; align-items: center; align-self: flex-start; gap: 8px; margin-top: 12px; font-size: 13px; line-height: 18px; cursor: pointer; }
.login-remember input { appearance: none; -webkit-appearance: none; flex: none; align-self: flex-start; box-sizing: border-box; width: 13px; height: 13px; margin: 3px 0 0; padding: 0; border: 1px solid #767676; border-radius: 2px; background: #fff; cursor: pointer; }
.login-remember input:checked { border-color: #006ab1; background: #006ab1 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='13'%3E%3Cpath d='M2.6 6.5l2.6 2.6 5.2-6.5' fill='none' stroke='%23ffffff' stroke-width='2.1'/%3E%3C/svg%3E") 0 0 / 13px 13px no-repeat border-box; }
.login-remember input:focus-visible { outline: 2px solid #006ab1; outline-offset: 2px; }
.login-submit { box-sizing: border-box; width: 100%; height: 40px; margin-top: 12px; padding: 0 16px; border: 0; border-radius: 6px; background: #449841; color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.login-submit:hover { background: #3a8337; }
.login-submit:focus-visible { outline: 2px solid #006ab1; outline-offset: 2px; }
.login-error { margin: 8px 0 0; color: #c75150; line-height: 16px; }
/* dunkel: ohne Skript, daher nach dem Betriebssystem (nicht nach der Wahl in den Einstellungen); Werte aus tokens-dark.css wie der Anmeldebildschirm der Werkzeuge */
@media (prefers-color-scheme: dark) {
  :root { color-scheme: dark; }
  .login { background: #2a5a29; }
  .login-logo { background: #3f7d3c; box-shadow: 0 2px 8px rgba(0,0,0,.5); }
  .login-logo svg { filter: brightness(0) invert(1); }
  .login-card { background: #313537; color: #e2e5e6; box-shadow: 0 2px 8px rgba(0,0,0,.6); }
  .login-sub { color: #c0c5c7; }
  .login-label { color: #e4e7e8; }
  .login-input { border-color: #70787b; background: #2a2e30; color: #e2e5e6; }
  .login-input:focus { border-color: #79c0f0; box-shadow: inset 0 0 0 1px #79c0f0; }
  .login-input[aria-invalid="true"] { border-color: #f79d9b; box-shadow: inset 0 0 0 1px #f79d9b; }
  .login-remember input { border-color: #858585; background: #3b3b3b; }
  .login-remember input:checked { border-color: #79c0f0; background: #79c0f0 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='13'%3E%3Cpath d='M2.6 6.5l2.6 2.6 5.2-6.5' fill='none' stroke='%233b3b3b' stroke-width='2.1'/%3E%3C/svg%3E") 0 0 / 13px 13px no-repeat border-box; }
  .login-remember input:focus-visible { outline-color: #79c0f0; }
  .login-submit { background: #62b45c; color: #0e1a22; }
  .login-submit:hover { background: #7cc576; }
  .login-submit:focus-visible { outline-color: #79c0f0; }
  .login-error { color: #f79d9b; }
}
`;

export const LOGIN_CSP = `default-src 'none'; img-src 'self' data:; style-src 'sha256-${crypto.createHash('sha256').update(CSS).digest('base64')}'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;

const TITLE = N_('Anmeldung');
const SUB = N_('Bitte Passwort eingeben, um die OpenKNX Suite zu öffnen.');
const LABEL = N_('Passwort');
const SUBMIT = N_('Anmelden');
const REMEMBER = N_('Angemeldet bleiben');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function loginPage({ lang = 'de', next = '', error = '', params = {}, remember = null, home = './' } = {}) {
  const { t, lang: code } = createI18n(lang);
  const err = error ? t(error, params) : '';
  return `<!doctype html>
<html lang="${code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenKNX Suite</title>
<link rel="icon" type="image/svg+xml" href="${esc(home)}_start/favicon.svg">
<style>${CSS}</style>
</head>
<body>
<div class="login">
<div class="login-brand"><div class="login-logo">${LOGO}</div><div class="login-name"><strong>OpenKNX</strong> Suite</div></div>
<form class="login-card" method="post" action="">
<h1 class="login-title">${esc(t(TITLE))}</h1>
<p class="login-sub">${esc(t(SUB))}</p>
<label class="login-label" for="login-password">${esc(t(LABEL))}</label>
<input class="login-input" id="login-password" name="password" type="password" autocomplete="current-password" spellcheck="false" autofocus required${err ? ' aria-invalid="true" aria-describedby="login-error"' : ''}>
<input type="hidden" name="next" value="${esc(next)}">
${remember === null ? '' : `<label class="login-remember"><input type="checkbox" name="remember" value="1"${remember ? ' checked' : ''}><span>${esc(t(REMEMBER))}</span></label>\n`}<button class="login-submit" type="submit">${esc(t(SUBMIT))}</button>
${err ? `<p class="login-error" id="login-error" role="alert">${esc(err)}</p>\n` : ''}</form>
</div>
</body>
</html>
`;
}
