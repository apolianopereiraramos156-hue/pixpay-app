const crypto = require('node:crypto');
function verifySignature(headers, query, secret) {
  if (!secret) return false;
  const parts = Object.fromEntries(String(headers['x-signature'] || '').split(',').map(x => x.trim().split('=')));
  const requestId = headers['x-request-id'];
  const dataId = String(query['data.id'] || '').toLowerCase();
  if (!parts.ts || !parts.v1 || !requestId || !dataId || !/^[0-9a-f]{64}$/i.test(parts.v1)) return false;
  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest();
  const actual = Buffer.from(parts.v1, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(expected, actual);
}
function publicStatus(status, expiration) {
  if (status === 'approved') return 'aprovado';
  if (['cancelled', 'rejected', 'refunded', 'charged_back'].includes(status)) return 'cancelado';
  if (expiration && Date.parse(expiration) <= Date.now() && ['pending','in_process'].includes(status)) return 'expirado';
  return 'pendente';
}
module.exports = {verifySignature, publicStatus};
