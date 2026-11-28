// Shared sidebar for concept mockups (mirrors apps/web/src/components/app-sidebar.tsx).
// Concepts are design previews of screens that do not exist yet. Always label them as such.
const icon = (d) =>
  `<svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  wave: '<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>',
  pen: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 15h.01M11 13v4M14 12v6"/>',
  list: '<path d="M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
};
window.ICONS = I;
window.icon = icon;
window.renderSidebar = (active) => {
  const nav = [
    ["recordings", "Grabaciones", I.file],
    ["tasks", "Tareas y plazos", I.list],
    ["chat", "Chat", I.chat],
    ["search", "Buscar", I.search],
  ];
  const recent = [
    ["Reunión semanal con Acme", "Hoy"],
    ["Llamada con Laura (proveedor)", "Ayer"],
    ["Entrevista candidato backend", "26 nov"],
    ["Clase: contratos mercantiles", "24 nov"],
    ["Revisión trimestral Q4", "21 nov"],
  ];
  return `
  <aside class="flex w-64 shrink-0 flex-col border-r border-line bg-side p-2">
    <div class="flex items-center gap-2 px-2 py-2">
      <span class="flex size-8 items-center justify-center rounded-lg border border-line bg-card">${icon(I.wave)}</span>
      <span class="text-[15px] font-semibold">OpenNotetaker</span>
    </div>
    <div class="mt-1 flex items-center gap-2 rounded-lg border border-line bg-white/[.04] px-2 py-2 text-sm">${icon(I.pen)} Nueva grabación</div>
    <nav class="mt-3 space-y-0.5 text-sm">
      ${nav
        .map(
          ([k, l, d]) =>
            `<div class="flex items-center gap-2 rounded-lg px-2 py-1.5 ${k === active ? "bg-white/[.07] font-medium" : "text-fg/90"}">${icon(d)} ${l}</div>`,
        )
        .join("")}
    </nav>
    <p class="mt-5 px-2 text-xs text-mut">Recientes</p>
    <div class="mt-1 space-y-0.5 text-sm">
      ${recent
        .map(
          ([t], i) =>
            `<div class="truncate rounded-lg px-2 py-1.5 ${i === 0 && active === "recordings" ? "bg-white/[.07]" : "text-fg/80"}">${t}</div>`,
        )
        .join("")}
    </div>
    <div class="mt-auto flex items-center gap-2 rounded-lg px-2 py-2">
      <span class="flex size-8 items-center justify-center rounded-full bg-white/10 text-xs">RG</span>
      <span class="leading-tight"><span class="block text-sm font-medium">Roberto Gabriel</span><span class="block text-xs text-mut">Self-hosted</span></span>
    </div>
  </aside>`;
};
