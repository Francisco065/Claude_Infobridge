"use client";

import { useEffect, useRef, useState } from "react";
import { podeAcessar, ehAdminTotal, ehSomenteSac, ehGestorOuAdmin } from "@/lib/api";
import { ehAdminInterno } from "@/lib/propostas";

const VINHO = "var(--c2)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

type Chave = "cadastros" | "empresas" | "usuarios" | "mapa-ao-vivo" | "info-analise" | "performance" | "ranking" | "carbono" | "app-motorista" | "propostas" | "margem" | "crm" | "multas";

type ItemMenu = { chave: Chave; href: string; icone: string; label: string; ver: boolean; secao?: string };
type GrupoMenu = { id: string; label: string; icone: string; itens: ItemMenu[] };

const pill = (ativo: boolean, aberto = false): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13,
  color: ativo ? VINHO : "var(--c24)", background: aberto ? "var(--c101)" : (ativo ? "var(--c50)" : "transparent"),
  fontWeight: ativo ? 600 : 500, padding: "8px 12px", borderRadius: 9,
  textDecoration: "none", border: "none", cursor: "pointer", fontFamily: SANS, whiteSpace: "nowrap",
});

const itemDrop = (atual: boolean): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 9, padding: "10px 10px", borderRadius: 8,
  textDecoration: "none", color: atual ? VINHO : "var(--c18)", background: atual ? "var(--c50)" : "transparent",
  fontSize: 13, fontWeight: atual ? 600 : 500,
});

/**
 * Menu de navegação padrão, igual em todas as telas, em grupos:
 * Mapa ao vivo · Análises (Info Análise, Carbono) · Performance (Performance, Ranking, App do motorista)
 * · Multas (Multas e painel, Consulta avulsa, Serviços por cliente) · Cadastros (Motoristas, Veículos, Usuários) · Comercial (só admin interno: CRM, com as demais telas nas abas,
 * SAC, Empresas, Propostas, Margem, Simulador, Custos e equipamentos).
 *
 * Cada item mantém a MESMA regra de acesso de antes (o menu só esconde; quem barra de verdade é a API e
 * cada tela). Um grupo sem item visível some; com um item só, vira link direto. Os endereços não mudaram.
 */
export default function MenuNavegacao({ atual }: { atual: Chave }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const botoes = useRef<Record<string, HTMLButtonElement | null>>({});

  // Fecha com Esc (devolvendo o foco ao grupo), ao rolar a página ou ao redimensionar.
  useEffect(() => {
    if (!aberto) return;
    const id = aberto;
    const fechar = () => setAberto(null);
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(null); botoes.current[id]?.focus(); } };
    window.addEventListener("keydown", tecla);
    window.addEventListener("resize", fechar);
    window.addEventListener("scroll", fechar, true);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("resize", fechar);
      window.removeEventListener("scroll", fechar, true);
    };
  }, [aberto]);

  const interno = ehAdminInterno();
  const soSac = !interno && ehSomenteSac();
  const verCadastros = podeAcessar("cadastros");
  const verAnalise = podeAcessar("info-analise");
  const verMultas = !soSac && (interno || ehGestorOuAdmin());

  const grupos: GrupoMenu[] = [
    { id: "mapa", label: "Mapa ao vivo", icone: "ti-map-2", itens: [
      { chave: "mapa-ao-vivo", href: "/mapa-ao-vivo", icone: "ti-map-2", label: "Mapa ao vivo", ver: podeAcessar("mapa-ao-vivo") },
    ] },
    { id: "analises", label: "Análises", icone: "ti-chart-dots", itens: [
      { chave: "info-analise", href: "/info-analise", icone: "ti-chart-dots", label: "Info Análise", ver: verAnalise },
      // Carbono (CO₂ a partir do diesel consumido): mesma permissão da Info Análise
      { chave: "carbono", href: "/carbono", icone: "ti-leaf", label: "Carbono", ver: verAnalise },
    ] },
    { id: "performance", label: "Performance", icone: "ti-users-group", itens: [
      { chave: "performance", href: "/performance", icone: "ti-report-analytics", label: "Performance", ver: podeAcessar("performance") },
      { chave: "ranking", href: "/ranking", icone: "ti-trophy", label: "Ranking", ver: podeAcessar("ranking") },
      { chave: "app-motorista", href: "/app-motorista", icone: "ti-device-mobile", label: "App do motorista", ver: podeAcessar("app-motorista") },
    ] },
    // Multas da frota (Direct Data). Clientes veem as próprias; serviços por cliente só a administração interna.
    { id: "multas", label: "Multas", icone: "ti-receipt-2", itens: [
      { chave: "multas", href: "/multas", icone: "ti-receipt-2", label: "Multas e painel", ver: verMultas },
      { chave: "multas", href: "/multas/consulta-avulsa", icone: "ti-user-search", label: "Consulta avulsa", ver: verMultas },
      { chave: "multas", href: "/multas/servicos", icone: "ti-adjustments-dollar", label: "Serviços por cliente", ver: interno },
      { chave: "multas", href: "/multas/cobrancas", icone: "ti-copy-off", label: "Cobranças duplicadas", ver: interno },
    ] },
    { id: "cadastros", label: "Cadastros", icone: "ti-folder", itens: [
      { chave: "cadastros", href: "/cadastros", icone: "ti-id-badge-2", label: "Motoristas", ver: verCadastros },
      { chave: "cadastros", href: "/cadastros?tela=vei", icone: "ti-truck", label: "Veículos", ver: verCadastros },
      { chave: "usuarios", href: "/usuarios", icone: "ti-users", label: "Usuários", ver: podeAcessar("usuarios") },
      // Admin com acesso total ligado a uma empresa cliente vê Empresas como antes, aqui em Cadastros.
      { chave: "empresas", href: "/empresas", icone: "ti-building-warehouse", label: "Empresas", ver: ehAdminTotal() && !interno },
    ] },
    // Dados internos da Infobridge: só admin sem empresa vinculada.
    { id: "comercial", label: "Comercial", icone: "ti-briefcase", itens: [
      // CRM: um item só, que abre o painel; funil, prospecção, agenda, pós-venda e custos ficam nas abas da tela.
      { chave: "crm", href: "/crm", icone: "ti-layout-dashboard", label: "CRM", ver: interno, secao: "Vendas e atendimento" },
      // SAC: caixa de mensagens (WhatsApp e direct do Instagram), aba do CRM com item próprio no menu.
      { chave: "crm", href: "/crm?aba=whatsapp", icone: "ti-headset", label: "SAC", ver: interno || soSac },
      { chave: "empresas", href: "/empresas", icone: "ti-building-warehouse", label: "Empresas", ver: interno && ehAdminTotal(), secao: "Clientes e contratos" },
      { chave: "propostas", href: "/propostas", icone: "ti-file-invoice", label: "Propostas", ver: interno },
      { chave: "margem", href: "/margem", icone: "ti-building-store", label: "Margem por cliente", ver: interno },
      { chave: "margem", href: "/margem/simulador", icone: "ti-calculator", label: "Simulador de retorno", ver: interno },
      { chave: "margem", href: "/margem/custos", icone: "ti-coin", label: "Custos e equipamentos", ver: interno },
    ] },
  ];

  // Item da tela atual: a chave diz o grupo; o endereço separa telas com a mesma chave (Motoristas x Veículos, Margem).
  const ehAtual = (it: ItemMenu, irmaos: ItemMenu[]) => {
    if (it.chave !== atual) return false;
    const local = typeof window === "undefined" ? "" : window.location.pathname + window.location.search;
    const mesmos = irmaos.filter((x) => x.chave === atual);
    if (mesmos.length < 2) return true;
    if (local && mesmos.some((x) => x.href === local)) return it.href === local;
    return it === mesmos[0];
  };

  const abrir = (id: string) => {
    if (aberto === id) { setAberto(null); return; }
    const b = botoes.current[id];
    if (b) {
      const r = b.getBoundingClientRect();
      const width = Math.min(250, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      setPos({ top: r.bottom + 6, left, width });
    }
    setAberto(id);
  };

  return (
    <nav aria-label="Menu principal" style={{ display: "flex", alignItems: "center", gap: 4, rowGap: 2, flexWrap: "wrap" }}>
      {grupos.map((g) => {
        const visiveis = g.itens.filter((i) => i.ver);
        if (visiveis.length === 0) return null;
        const grupoAtual = visiveis.some((i) => i.chave === atual);

        // Um item só: link direto, com o nome da própria tela.
        if (visiveis.length === 1) {
          const it = visiveis[0];
          return it.chave === atual ? (
            <span key={g.id} aria-current="page" style={pill(true)}><i className={`ti ${it.icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{it.label}</span>
          ) : (
            <a key={g.id} href={it.href} style={pill(false)}><i className={`ti ${it.icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{it.label}</a>
          );
        }

        const estaAberto = aberto === g.id;
        return (
          <div key={g.id} style={{ position: "relative" }}>
            <button
              ref={(el) => { botoes.current[g.id] = el; }}
              onClick={() => abrir(g.id)}
              aria-haspopup="menu" aria-expanded={estaAberto}
              style={pill(grupoAtual, estaAberto)}
            >
              <i className={`ti ${g.icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{g.label}
              <i className={`ti ${estaAberto ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden="true" style={{ fontSize: 14, opacity: 0.7 }} />
            </button>
            {estaAberto && pos && (
              <>
                <div onClick={() => setAberto(null)} style={{ position: "fixed", inset: 0, zIndex: 25, background: "transparent" }} />
                <div role="menu" aria-label={g.label} style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width, zIndex: 40, background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, boxShadow: "0 14px 38px var(--c88)", padding: 6, maxHeight: `calc(100vh - ${pos.top + 12}px)`, overflowY: "auto" }}>
                  {visiveis.map((it, i) => {
                    const at = ehAtual(it, visiveis);
                    return (
                      <div key={it.href}>
                        {it.secao && (
                          <div role="presentation" style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--c10)", padding: i === 0 ? "6px 10px 4px" : "12px 10px 4px", borderTop: i === 0 ? "none" : "1px solid var(--c35)", marginTop: i === 0 ? 0 : 4 }}>
                            {it.secao}
                          </div>
                        )}
                        <a href={it.href} role="menuitem" aria-current={at ? "page" : undefined} style={itemDrop(at)}>
                          <i className={`ti ${it.icone}`} aria-hidden="true" style={{ fontSize: 16, color: VINHO }} />{it.label}
                        </a>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        );
      })}
    </nav>
  );
}
