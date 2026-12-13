// Tela de carregamento do painel. Aparece enquanto a página confere se há
// uma sessão salva neste navegador, para que quem já está logado não veja a
// tela de login piscar ao recarregar ou trocar de página.
// Segue o tema: Dado "padrao" no claro e "sobre-vinho" num círculo vinho no escuro.

const CSS = `
.ib-carregando { flex: 1; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; font-family: 'IBM Plex Sans', system-ui, sans-serif; }
.ib-carregando-anel { position: relative; width: 112px; height: 112px; display: flex; align-items: center; justify-content: center; }
.ib-carregando-anel::before { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 3px solid var(--c15); border-top-color: var(--c2); animation: ib-girar 0.9s linear infinite; }
.ib-carregando-fundo { width: 92px; height: 92px; border-radius: 50%; background: var(--c50); display: flex; align-items: center; justify-content: center; }
[data-tema="escuro"] .ib-carregando-fundo { background: linear-gradient(135deg, #5A1013, #4A0D0D); border: 1px solid rgba(232, 160, 160, 0.22); }
.ib-carregando-fundo img { width: 56px; height: auto; animation: ib-flutuar 1.6s ease-in-out infinite; }
.ib-carregando-texto { font-size: 14px; font-weight: 500; color: var(--c10); display: flex; align-items: center; gap: 2px; }
.ib-carregando-texto span { animation: ib-ponto 1.2s ease-in-out infinite; opacity: 0.2; }
.ib-carregando-texto span:nth-child(2) { animation-delay: 0.2s; }
.ib-carregando-texto span:nth-child(3) { animation-delay: 0.4s; }
@keyframes ib-girar { to { transform: rotate(360deg); } }
@keyframes ib-flutuar { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
@keyframes ib-ponto { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .ib-carregando-anel::before { animation-duration: 2.4s; }
  .ib-carregando-fundo img, .ib-carregando-texto span { animation: none; opacity: 1; }
}
`;

export default function TelaCarregando({ texto = "Carregando o painel" }: { texto?: string }) {
  return (
    <div className="ib-carregando" role="status" aria-live="polite">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="ib-carregando-anel">
        <div className="ib-carregando-fundo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ib-so-claro" src="/mascote/padrao/dado-analisando.svg" alt="" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ib-so-escuro" src="/mascote/sobre-vinho/dado-analisando.svg" alt="" aria-hidden="true" />
        </div>
      </div>
      <div className="ib-carregando-texto">
        {texto}<span>.</span><span>.</span><span>.</span>
      </div>
    </div>
  );
}
