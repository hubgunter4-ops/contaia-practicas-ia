// Fragmento oficial de Vercel Analytics (cola de eventos). Antes vivía como
// <script> inline en public/index.html; se movió a este archivo (Bloque 44)
// para que la Content-Security-Policy no necesite 'unsafe-inline' en
// script-src. Se carga con defer antes del script de Insights y en ese
// orden se ejecutan, así que la cola sigue funcionando igual.
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
