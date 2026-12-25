// Lapisan pengaman kedua saat aplikasi dibuka lewat Cloudflare Tunnel + Cloudflare Access.
// Setiap permintaan yang datang lewat Cloudflare (selalu membawa header cf-ray) wajib membawa token
// Access yang sah. Jadi kalau aturan Access di dasbor terhapus atau salah alamat, aplikasi tetap menolak.
// Akses langsung dari komputer server (http://localhost:3777) tidak lewat Cloudflare dan tetap boleh.
import crypto from 'node:crypto';

const rapikan = (v) => String(v || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
const TIM = rapikan(process.env.CF_ACCESS_TEAM_DOMAIN); // contoh: namaanda.cloudflareaccess.com
const AUD = String(process.env.CF_ACCESS_AUD || '').trim(); // "Application Audience (AUD) Tag"
export const accessAktif = !!(TIM && AUD);

let simpanan = { waktu: 0, kunci: new Map() };
async function kunciCloudflare(kid) {
  const segar = Date.now() - simpanan.waktu < 3600 * 1000;
  if (segar && simpanan.kunci.has(kid)) return simpanan.kunci.get(kid);
  if (Date.now() - simpanan.waktu < 30 * 1000) return simpanan.kunci.get(kid); // jangan membanjiri Cloudflare
  const r = await fetch(`https://${TIM}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Kunci Cloudflare Access tidak bisa diambil (${r.status}).`);
  const { keys } = await r.json();
  simpanan = { waktu: Date.now(), kunci: new Map(keys.map((k) => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])) };
  return simpanan.kunci.get(kid);
}

const b64 = (s) => Buffer.from(s, 'base64url');

/** Memeriksa token JWT dari Cloudflare Access: tanda tangan RS256, penerbit, audience, dan masa berlaku. */
export async function periksaToken(token, { tim = TIM, aud = AUD, kunciUntuk = kunciCloudflare } = {}) {
  const [h, p, t] = String(token || '').split('.');
  if (!h || !p || !t) return false;
  let kepala; let isi;
  try { kepala = JSON.parse(b64(h)); isi = JSON.parse(b64(p)); } catch { return false; }
  if (kepala.alg !== 'RS256' || !kepala.kid) return false;
  const kunci = await kunciUntuk(kepala.kid);
  if (!kunci || !crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), kunci, b64(t))) return false;
  const kini = Date.now() / 1000;
  const daftarAud = Array.isArray(isi.aud) ? isi.aud : [isi.aud];
  return daftarAud.includes(aud) && isi.iss === `https://${rapikan(tim)}`
    && typeof isi.exp === 'number' && isi.exp > kini && !(isi.nbf > kini + 60);
}

export async function lolosAccess(req) {
  if (!accessAktif || !req.headers['cf-ray']) return true;
  try { return await periksaToken(req.headers['cf-access-jwt-assertion']); } catch (e) {
    console.error('[cloudflare]', e.message);
    return false;
  }
}
