# R01-SEC — hardening de upload

Inclui somente `webapp/functions/api/upload.js` e `webapp/scripts/tests/upload.test.mjs`.

Cloudflare Pages (server-side): `SUPABASE_URL` e `SUPABASE_UPLOAD_API_KEY` (somente chave publicável). Nunca incluir service-role, secret key ou token de R2 no frontend. Publicar por branch/commit seletivo após homologação. Rollback: restaurar o deploy anterior de Pages; a alteração não depende da instrumentação.
