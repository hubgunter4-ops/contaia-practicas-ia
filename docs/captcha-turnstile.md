# Cloudflare Turnstile en produccion

- Widget: ContaIA, modo managed, dominios: contaia.site (sin localhost en produccion).
- Sitekey publica: 0x4AAAAAAF7OP3ja-b6cr7PU
- Variables en Vercel (production y preview): CAPTCHA_PROVIDER=turnstile, TURNSTILE_SITEKEY (la sitekey de arriba).
- Supabase Auth (proyecto NoraCFDI, rjdhfajtttejskhuplzq): proteccion CAPTCHA activada, proveedor turnstile, con la secret key del widget guardada en Supabase, nunca en Vercel ni en el frontend.
- El widget carga en inicio de sesion, registro y recuperacion de contrasena; el token se entrega a Supabase Auth y no se persiste.
