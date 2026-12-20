# PixPay App — protótipo

PWA responsivo com catálogo, checkout PIX pelo backend Express, pedidos vinculados à sessão do dispositivo e suporte configurável. Não é um sistema pronto para produção. O acesso aos produtos digitais não é liberado automaticamente.

## Requisitos

Node.js 20 ou superior, npm, e ambiente para compilar módulos nativos do SQLite caso necessário.

## Executar

1. Execute `npm install` na pasta do projeto.
2. Copie `.env.example` para `.env` e preencha as variáveis **localmente no servidor**. Nunca coloque credenciais no app, repositório ou pacote Android. Use credenciais e webhook secrets diferentes para teste e produção.
3. Execute `npm start` e acesse `http://localhost:3000`.
4. Sem `MP_ACCESS_TOKEN`, as telas funcionam, mas não é criada cobrança: o servidor exibirá erro de configuração. Não há PIX simulado.

## Mercado Pago e webhook

- Configure `MP_ACCESS_TOKEN` no servidor. A conta e as credenciais precisam permitir o pagamento PIX conforme a documentação do Mercado Pago.
- Configure `MP_WEBHOOK_SECRET` com a chave secreta de webhook da aplicação e `PUBLIC_BASE_URL` com a URL HTTPS pública do servidor. Cadastre `/webhook/mercadopago` no painel de desenvolvedor e habilite notificações de pagamentos. O servidor exige assinatura válida e consulta o pagamento no Mercado Pago antes de atualizar o banco.
- Valide o fluxo de ponta a ponta com usuários e credenciais de teste segundo a documentação oficial; nem a integração em tempo real nem as notificações podem ser verificadas sem conta e infraestrutura configuradas. Configure URLs/credenciais específicas por ambiente e não misture teste e produção.
- O servidor define catálogo e preço; a quantidade é limitada a dez. O QR Code é gerado no servidor a partir do código devolvido pelo provedor. A tela consulta o status a cada oito segundos; pagamentos rejeitados/cancelados são mostrados separadamente de pendentes e expirados.
- `POST /pix` recebe `item_id`, `quantity`, `email` e `idempotency_key` (UUID do cliente). Retorna `id`, `status`, `qr_code`, `ticket_url` e dados do pedido. `GET /pix/:id` consulta o provedor. `GET /orders` traz somente os pedidos da sessão. `GET /pix/:id/qr` gera o QR Code.

## PWA e Android

O PWA exige HTTPS (exceto localhost); a disponibilidade da instalação e suporte a ícones varia conforme o navegador. Para Android, hospede primeiro o backend e o PWA em HTTPS e altere `server.url` em `capacitor.config.json` para o seu domínio. Em seguida, instale Android Studio e SDK, execute `npm run android:init` uma vez e `npm run android:sync`, e abra o projeto Android para compilar. A aplicação Android carrega o site HTTPS configurado; requer conexão e não é um APK pré-compilado. A URL de exemplo é inválida até ser substituída.

## Limitações e segurança

- Não há login, recuperação de conta nem sincronização entre dispositivos. O histórico pertence a um token aleatório armazenado em cookie HttpOnly; limpar cookies ou mudar de dispositivo pode perder o acesso. Não use esta abordagem como autenticação definitiva de produção.
- O SQLite é local; faça backups, proteja acesso e dados pessoais e defina retenção e adequação à LGPD. Credenciais e dados reais não devem entrar em logs, controle de versão ou arquivos de entrega.
- Para instalar somente dependências do servidor, use `npm ci --omit=dev`. Em auditoria, as dependências de desenvolvimento do Capacitor apresentaram uma vulnerabilidade de alta severidade em `tar`; até haver atualização compatível, não processe arquivos de origem não confiável na ferramenta Android. A auditoria das dependências de produção não apontou vulnerabilidades no momento da criação.
- Produção requer revisão de segurança, HTTPS, política de proxy correta, prevenção de abuso, controle de acesso robusto, recuperação de pedidos, testes de concorrência e resiliência, monitoramento, backups, e gestão de segredos. `trust proxy` deve ser ajustado à infraestrutura.
- A indicação visual de expiração é estimada pela data fornecida para pagamentos ainda pendentes; o status efetivo é o retornado pelo provedor. Consulte novamente em caso de dúvida.
- O cache do service worker é apenas para a interface; não armazena respostas de pagamentos ou pedidos. A experiência offline é limitada.
- Configure `SUPPORT_URL` com um endereço HTTPS de atendimento; sem ele o canal fica indisponível.
