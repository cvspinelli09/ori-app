import { PrivacyPreferencesLink } from '../components/AnalyticsPrivacy';
import '../styles/politica-privacidade.css'

export default function PoliticaPrivacidade() {
  return (
    <main className="privacy-page">
      <div className="privacy-container">
        <a href="/" className="privacy-back">
          ← Voltar ao início
        </a>
        <h1>Política de Privacidade</h1>

        <p className="privacy-updated">
          Última atualização: 4 de dezembro de 2026
        </p>

        <p>
          A <strong>ORI Indústria de Auto Peças Ltda.</strong> valoriza a
          privacidade e a proteção dos dados pessoais de seus clientes,
          representantes, parceiros e demais usuários de seus canais digitais.
        </p>

        <p>
          Esta Política de Privacidade descreve como os dados pessoais podem
          ser coletados, utilizados, armazenados e protegidos durante a
          utilização do catálogo e dos serviços digitais disponibilizados
          pela ORI.
        </p>

        <h2>1. Dados que podem ser coletados</h2>

        <p>
          Durante a utilização da plataforma, poderão ser coletados dados
          fornecidos diretamente pelo usuário, como nome, endereço de e-mail,
          telefone, empresa, CNPJ, cargo, cidade e unidade federativa (UF),
          além de informações inseridas em formulários de contato ou cadastro.
        </p>

        <p>
          Quando o usuário optar por acessar a plataforma utilizando sua conta
          Google, poderão ser recebidas informações básicas necessárias para
          autenticação, como nome, endereço de e-mail e identificação da conta,
          conforme as permissões concedidas pelo próprio usuário.
        </p>

        <p>
          A plataforma também poderá armazenar informações técnicas necessárias
          ao seu funcionamento, como dados relacionados à sessão de autenticação
          e segurança do acesso.
        </p>

        <h2>2. Finalidade do tratamento</h2>

        <p>Os dados poderão ser utilizados para:</p>

        <ul>
          <li>permitir o cadastro, autenticação e acesso às funcionalidades da plataforma;</li>
          <li>identificar e manter a sessão do usuário;</li>
          <li>responder solicitações enviadas pelos formulários de contato;</li>
          <li>possibilitar o relacionamento comercial entre a ORI e seus clientes, representantes e interessados;</li>
          <li>disponibilizar recursos e conteúdos relacionados aos produtos e serviços da ORI;</li>
          <li>analisar a utilização da plataforma e gerar indicadores gerenciais, observados o consentimento quando exigido e as demais bases legais aplicáveis;</li>
          <li>manter a segurança, estabilidade e funcionamento da plataforma;</li>
          <li>cumprir obrigações legais ou regulatórias aplicáveis.</li>
        </ul>

        <p>
          Os dados pessoais não serão utilizados para finalidades incompatíveis
          com aquelas descritas nesta Política sem que exista fundamento
          adequado para isso.
        </p>

        <h2>3. Login com Google</h2>

        <p>
          A plataforma permite que o usuário utilize sua conta Google como
          forma de autenticação.
        </p>

        <p>
          Nesse processo, a ORI recebe somente as informações necessárias
          disponibilizadas pelo serviço de autenticação e autorizadas pelo
          usuário.
        </p>

        <p>
          O uso da conta Google também está sujeito aos termos e políticas de
          privacidade aplicáveis aos serviços do Google.
        </p>

        <h2>4. Armazenamento e autenticação</h2>

        <p>
          A plataforma utiliza infraestrutura tecnológica de terceiros para
          determinadas funcionalidades, incluindo serviços de autenticação,
          banco de dados e armazenamento.
        </p>

        <p>
          Informações técnicas necessárias à manutenção da sessão autenticada
          poderão ser armazenadas no navegador do usuário, inclusive por meio
          de tecnologias de armazenamento local.
        </p>

        <p>
          Essas informações são utilizadas para possibilitar o funcionamento
          adequado da plataforma e manter o usuário autenticado durante sua
          utilização.
        </p>

        <h2>5. Cookies e tecnologias de análise</h2>

        <p>
          O site usa armazenamento essencial no navegador para manter sua sessão
          e fazer o site e o catálogo funcionarem. Os cookies e tecnologias de
          análise são opcionais. Recusá-los não prejudica o acesso à conta, ao
          catálogo ou às demais funcionalidades essenciais.
        </p>

        <p>
          Com sua autorização, o Google Analytics 4 mede visitas e interações para
          melhorar o site e o catálogo. A ORI limita os dados enviados a informações
          como página sem parâmetros, tipo de interação, contagens e códigos de
          produtos do catálogo. Buscas são medidas sem enviar o texto digitado.
          Nomes, e-mails, telefones, CNPJ e identificadores internos da conta
          ficam fora dos eventos enviados pela ORI.
        </p>

        <p>
          Com sua autorização, o Microsoft Clarity analisa interações, como
          cliques e rolagem, em visitas sem login à página inicial e ao catálogo
          público, quando a página atende aos critérios de privacidade da coleta.
          O Clarity pode produzir gravações de navegação e mapas de calor.
          A configuração aplica mascaramento a elementos como o formulário de
          contato, os controles de conta, os campos de busca e as imagens do
          catálogo. O catálogo com sessão iniciada, o login, a área da conta,
          o PDF e os painéis de representantes e administração ficam fora dessa
          coleta. A ORI não associa gravações a identificadores de contas.
        </p>

        <p>
          Google e Microsoft podem usar cookies ou identificadores de navegador e
          tratar dados técnicos, como dispositivo, navegador e informações de
          conexão, para fornecer essas análises. A configuração da ORI desativa
          as opções publicitárias dessas ferramentas. Sua escolha fica registrada
          neste navegador. Use <PrivacyPreferencesLink /> para
          mudar a escolha ou revogar sua autorização. A revogação impede novas
          coletas por essas ferramentas neste navegador. A eliminação dos dados
          coletados anteriormente pode ser solicitada à ORI, nas condições da
          legislação aplicável.
        </p>

        <h2>6. Serviços de terceiros</h2>

        <p>
          A plataforma poderá utilizar serviços fornecidos por terceiros
          necessários ao seu funcionamento, incluindo serviços de autenticação,
          infraestrutura tecnológica e mapas.
        </p>

        <p>
          Entre esses serviços estão o Google, para autenticação e mapas, e o
          Supabase, para autenticação, banco de dados e armazenamento. A
          Cloudflare presta serviços de infraestrutura, segurança, distribuição
          de conteúdo e estatísticas técnicas de tráfego. Esse processamento
          técnico faz parte da operação do site. A medição opcional com Google
          Analytics 4 e Microsoft Clarity depende da sua autorização.
        </p>

        <p>
          Esses fornecedores poderão realizar o tratamento de determinados
          dados técnicos de acordo com suas próprias políticas, termos e
          medidas de segurança. Conforme a infraestrutura utilizada, dados
          poderão ser processados fora do Brasil, sujeitos aos mecanismos e
          salvaguardas aplicáveis às transferências internacionais.
        </p>

        <h2>7. Compartilhamento de dados</h2>

        <p>
          A ORI não comercializa dados pessoais dos usuários.
        </p>

        <p>
          Os dados poderão ser compartilhados com fornecedores de tecnologia
          somente quando necessário para disponibilizar e operar os serviços
          da plataforma, bem como quando houver obrigação legal, regulatória
          ou determinação de autoridade competente.
        </p>

        <h2>8. Segurança das informações</h2>

        <p>
          A ORI adota medidas técnicas e administrativas destinadas a proteger
          os dados pessoais contra acessos não autorizados e situações
          acidentais ou ilícitas de destruição, perda, alteração, comunicação
          ou tratamento inadequado.
        </p>

        <p>
          Nenhum sistema conectado à internet pode garantir segurança absoluta,
          mas são adotadas medidas compatíveis com as funcionalidades e
          características da plataforma.
        </p>

        <h2>9. Retenção dos dados</h2>

        <p>
          O período de retenção depende do tipo de dado e da finalidade de uso.
          A ORI considera por quanto tempo o dado é necessário para operar o
          serviço, cumprir obrigações legais ou regulatórias e exercer direitos
          em processos administrativos, judiciais ou arbitrais, conforme o caso.
          Nos serviços de terceiros, a disponibilidade dos dados também depende
          do tipo de registro, das regras do fornecedor e das configurações
          aplicáveis ao serviço contratado.
        </p>

        <p>
          Quando os dados deixarem de ser necessários, poderão ser eliminados
          ou anonimizados, observadas as hipóteses legais que permitam sua
          conservação.
        </p>

        <h2>10. Direitos do titular</h2>

        <p>
          Nos termos da legislação aplicável, especialmente da Lei nº
          13.709/2018 — Lei Geral de Proteção de Dados Pessoais (LGPD), o
          titular pode solicitar confirmação da existência de tratamento,
          acesso, correção e informações sobre as entidades públicas e privadas
          com as quais houve compartilhamento. Também pode solicitar, quando
          aplicável, anonimização, bloqueio, eliminação ou portabilidade dos
          dados, além de revogar o consentimento.
        </p>

        <p>
          As solicitações poderão ser encaminhadas à ORI pelos canais de
          contato disponibilizados nesta Política.
        </p>

        <h2>11. Links e conteúdos externos</h2>

        <p>
          A plataforma poderá conter links ou conteúdos fornecidos por serviços
          externos, incluindo Google Maps.
        </p>

        <p>
          Ao acessar serviços externos, o usuário estará sujeito também às
          políticas e condições estabelecidas pelos respectivos fornecedores.
        </p>

        <h2>12. Alterações desta Política</h2>

        <p>
          Esta Política de Privacidade poderá ser atualizada para refletir
          alterações na plataforma, na utilização de tecnologias, nos processos
          internos da ORI ou na legislação aplicável.
        </p>

        <p>
          A versão atualizada será disponibilizada nesta mesma página,
          acompanhada da respectiva data de atualização.
        </p>

        <h2>13. Contato</h2>

        <p>
          Para dúvidas, solicitações ou informações relacionadas à privacidade
          e ao tratamento de dados pessoais, inclusive para o exercício dos
          direitos previstos na LGPD, o usuário poderá entrar em contato com:
        </p>

        <address className="privacy-contact">
          <strong>ORI Indústria de Auto Peças Ltda.</strong>
          <br />
          Rua Reverendo Isaac Silvério, 365/369
          <br />
          Ermelino Matarazzo — São Paulo/SP
          <br />
          CEP 03810-030
          <br />
          E-mail:{' '}
          <a href="mailto:vendas2@ori.com.br">
            vendas2@ori.com.br
          </a>
        </address>
      </div>
    </main>
  )
}
