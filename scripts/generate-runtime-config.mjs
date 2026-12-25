import { writeFile } from 'node:fs/promises';

const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
if (!anonKey) {
  throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is required for the CRM build.');
}
const ownerUid = process.env.NEXT_PUBLIC_CRM_OWNER_UID || '';
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerUid)) {
  throw new Error('NEXT_PUBLIC_CRM_OWNER_UID must be the invited CRM owner UUID.');
}
const config = '// Generated during the Vercel build; do not edit manually.\n'
  + 'window.SUPABASE_ANON = ' + JSON.stringify(anonKey) + ';\n'
  + 'window.CRM_OWNER_UID = ' + JSON.stringify(ownerUid) + ';\n';
await writeFile(new URL('../public/runtime-config.js', import.meta.url), config);
console.log('Generated Supabase runtime config.');
