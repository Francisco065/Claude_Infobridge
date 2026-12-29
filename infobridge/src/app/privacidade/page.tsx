import type { Metadata } from "next";

// Política de privacidade pública (sem login). Endereço pedido pela Meta na
// análise do app do WhatsApp e do Instagram: https://app.infobridge.com.br/privacidade
// A parte de exclusão de dados tem âncora própria (#exclusao).
export const metadata: Metadata = { title: "Política de privacidade" };

const ATUALIZADA_EM = "29 de dezembro de 2026";
const EMAIL_ENCARREGADO = "francisco.oliveira@infobridge.com.br";

const h2: React.CSSProperties = { fontSize: 18, fontWeight: 700, color: "#6E1414", margin: "28px 0 8px" };
const p: React.CSSProperties = { fontSize: 15, lineHeight: 1.65, color: "#26282D", margin: "0 0 10px" };
const li: React.CSSProperties = { fontSize: 15, lineHeight: 1.6, color: "#26282D", marginBottom: 6 };

export default function Privacidade() {
  return (
    <main style={{ minHeight: "100vh", background: "#F4F4F6", padding: "32px 16px", fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}>
      <article style={{ maxWidth: 760, margin: "0 auto", background: "#fff", borderRadius: 14, padding: "32px 28px", border: "1px solid #E4E4E8" }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, color: "#1F2024", margin: 0 }}>Política de privacidade</h1>
        <p style={{ ...p, color: "#5B5E66", marginTop: 6 }}>Infobridge · atualizada em {ATUALIZADA_EM}</p>

        <h2 style={h2}>Quem somos</h2>
        <p style={p}>
          O sistema Infobridge é operado pela INFOBRIDGE CONSULTORIA AVANCADA EM DADOS LTDA, com sede em Uberlândia, Minas Gerais,
          que é a controladora dos dados pessoais tratados no sistema, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD).
        </p>

        <h2 style={h2}>Quais dados tratamos</h2>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}><b>Clientes do sistema:</b> dados das empresas clientes e de seus usuários (nome, e-mail, perfil de acesso) e os dados de operação da frota que a empresa cliente envia, como veículos, motoristas, viagens e telemetria.</li>
          <li style={li}><b>Contatos comerciais:</b> nome da empresa, CNPJ, endereço, telefone, site e pessoa de contato de empresas com quem conversamos ou que podem ter interesse nos nossos serviços, obtidos de fontes públicas ou informados pela própria empresa.</li>
          <li style={li}><b>Mensagens pelo WhatsApp e pelo Instagram:</b> quando alguém escreve para a Infobridge pelo WhatsApp Business ou pela direct do Instagram, recebemos pela plataforma da Meta o número ou o identificador da conta, o nome do perfil e o conteúdo das mensagens trocadas com a Infobridge.</li>
        </ul>

        <h2 style={h2}>Para que usamos</h2>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Prestar o serviço contratado de gestão de frota e análise de dados.</li>
          <li style={li}>Responder quem fala com a Infobridge e registrar o histórico do atendimento e da negociação.</li>
          <li style={li}>Cumprir obrigações legais e proteger a segurança do sistema.</li>
        </ul>
        <p style={p}>
          As mensagens do WhatsApp e do Instagram são usadas só para atender a conversa e registrar o atendimento. Não enviamos mensagens em massa,
          não vendemos dados e não usamos os dados recebidos pela Meta para publicidade. Pelo sistema, só respondemos quem escreveu para a Infobridge
          primeiro, dentro do prazo que a Meta permite, e quem pede para parar de receber mensagens é marcado para não ser mais contatado.
        </p>

        <h2 style={h2}>Bases legais</h2>
        <p style={p}>
          Execução de contrato com as empresas clientes, legítimo interesse da Infobridge em atender e manter relações comerciais com empresas,
          e cumprimento de obrigação legal, conforme o artigo 7º da LGPD.
        </p>

        <h2 style={h2}>Com quem compartilhamos</h2>
        <p style={p}>
          Com fornecedores que operam o sistema em nosso nome, como serviços de hospedagem em nuvem e a própria Meta (WhatsApp e Instagram),
          que trata as mensagens conforme as políticas dela. Esses fornecedores podem guardar dados em servidores fora do Brasil, com as
          salvaguardas previstas na LGPD. Também podemos compartilhar dados quando a lei ou uma autoridade exigir.
        </p>

        <h2 style={h2}>Por quanto tempo guardamos</h2>
        <p style={p}>
          Enquanto durar a relação com a empresa cliente ou a conversa comercial, e depois pelo prazo exigido por lei ou necessário para
          exercer direitos. Depois disso, os dados são apagados ou anonimizados.
        </p>

        <h2 style={h2}>Segurança</h2>
        <p style={p}>
          O acesso ao sistema é restrito por login e perfil, os dados de cada empresa cliente ficam separados, e chaves e tokens de acesso às
          plataformas da Meta são guardados cifrados.
        </p>

        <h2 style={h2}>Seus direitos</h2>
        <p style={p}>
          Você pode pedir confirmação de que tratamos seus dados, acesso, correção, anonimização, portabilidade, informação sobre compartilhamento,
          revogação de consentimento e exclusão, nos termos do artigo 18 da LGPD.
        </p>

        <h2 id="exclusao" style={h2}>Como pedir a exclusão dos seus dados</h2>
        <p style={p}>
          Escreva para <a href={`mailto:${EMAIL_ENCARREGADO}`} style={{ color: "#6E1414" }}>{EMAIL_ENCARREGADO}</a> com o assunto
          &quot;Exclusão de dados&quot; e informe o número de WhatsApp, o perfil do Instagram ou o e-mail usado no contato com a Infobridge.
          Também vale pedir na própria conversa do WhatsApp ou do Instagram. Confirmamos o pedido e apagamos as mensagens e os dados de contato
          em até 15 dias, exceto o que a lei nos obrigue a guardar.
        </p>

        <h2 style={h2}>Encarregado de dados</h2>
        <p style={p}>
          Francisco Cruz · <a href={`mailto:${EMAIL_ENCARREGADO}`} style={{ color: "#6E1414" }}>{EMAIL_ENCARREGADO}</a>
        </p>

        <h2 style={h2}>Mudanças nesta política</h2>
        <p style={p}>Quando esta política mudar, a data no topo será atualizada.</p>
      </article>
    </main>
  );
}
