import { build } from 'esbuild';
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const url = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://zgbzjeiprratbyjnsbge.supabase.co'
).replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url))
  throw Error('Expected a Supabase project URL');
if (!key.startsWith('sb_publishable_')) {
  const payload = JSON.parse(
    Buffer.from(key.split('.')[1] || '', 'base64url').toString() || '{}',
  );
  if (
    payload.role !== 'anon' ||
    payload.ref !== new URL(url).hostname.split('.')[0]
  )
    throw Error('Expected the matching public Supabase key');
}
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  minify: true,
  platform: 'browser',
  target: 'es2022',
  outfile: 'public/assets/workspace.js',
  define: {
    SUPABASE_KEY: JSON.stringify(key),
    SUPABASE_URL: JSON.stringify(url),
  },
});
