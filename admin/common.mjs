export const site = 'https://www.sealion-tech.com';
export const langs = ['zh','en','ru'];
export const root = l => l === 'zh' ? '/' : '/' + l + '/';
export const byteLength = (s) => new TextEncoder().encode(s).length;
export const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch]);
export function requireThat(ok, msg = '请检查填写的内容。', status = 400) {
  if (!ok) throw Object.assign(new Error(msg), { status, expected: true });
}
export function text(value, max = 500, required = true) {
  requireThat(typeof value === 'string' && value.length <= max &&
    (!required || value.trim()) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),
    '请填写有效内容，长度不超过 ' + max + ' 个字符。');
  return value.trim();
}
export function object(value) {
  requireThat(value && typeof value === 'object' && !Array.isArray(value));
  return value;
}
export const guardHeaders = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  'strict-transport-security': 'max-age=2592000',
  'cross-origin-opener-policy':'same-origin',
  'cross-origin-resource-policy':'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=()',
  'x-content-type-options':'nosniff',
  'x-frame-options':'DENY',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
};
export function json(payload, status = 200, more = {}) {
  return Response.json(payload, {status, headers: {...guardHeaders, ...more}});
}
export async function readBytes(request, max) {
  requireThat(request.body && Number(request.headers.get('content-length') || '0') <= max, '文件或内容过大。',413);
  const parts = [], reader = request.body.getReader();
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > max) { await reader.cancel(); requireThat(false, '文件或内容过大。',413); }
    parts.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}
export async function readData(request) {
  requireThat(request.headers.get('content-type')?.split(';')[0] === 'application/json','请求格式有误。',415);
  const bytes = await readBytes(request, 160000);
  let value;
  try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch {}
  return object(value);
}
export function failure(error) {
  if (error.expected) return json({error:error.message},error.status);
  return json({error:'暂时无法完成，请稍后重试或联系负责人。'},500);
}
