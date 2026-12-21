-- Mobi — avisos de lembrete com o app fechado (opcional).
-- Rode UMA vez no Supabase: SQL Editor → New query → cole tudo → troque os dois valores marcados → Run.
-- Antes, crie os segredos da função: VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTATO e CRON_SEGREDO (veja o README).

-- 1) Onde ficam as inscrições. Só a função (service role) mexe aqui; o app nunca acessa direto.
--    Guarda só horários e ids dos lembretes, nunca o texto.
create table if not exists public.mobi_inscricoes (
  id            bigint generated always as identity primary key,
  endpoint      text not null unique check (char_length(endpoint) <= 600),
  inscricao     jsonb not null,
  fuso          text not null default 'America/Cuiaba' check (char_length(fuso) <= 60),
  agenda        jsonb not null default '[]'::jsonb check (jsonb_typeof(agenda) = 'array' and jsonb_array_length(agenda) <= 60),
  hoje          date,
  feitos        jsonb not null default '[]'::jsonb check (jsonb_typeof(feitos) = 'array'),
  adiados       jsonb not null default '{}'::jsonb check (jsonb_typeof(adiados) = 'object'),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- RLS ligado e nenhuma política: ninguém com a chave pública (anon) lê ou escreve.
alter table public.mobi_inscricoes enable row level security;
revoke all on table public.mobi_inscricoes from anon, authenticated;

-- 2) Endereço da função e o segredo do agendador, guardados no Vault (não ficam no texto do agendamento).
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

select vault.create_secret(
  'https://SEU-PROJETO.supabase.co/functions/v1/mobi-sessao',   -- << troque pelo endereço da sua função
  'mobi_funcao_url'
);
select vault.create_secret(
  'COLE-AQUI-O-MESMO-CRON_SEGREDO-DA-FUNCAO',                  -- << troque pelo valor do segredo CRON_SEGREDO
  'mobi_cron_segredo'
);

-- 3) A cada minuto, chama a função para mandar os avisos da hora.
select cron.schedule(
  'mobi-avisos',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'mobi_funcao_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-mobi-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'mobi_cron_segredo')
    ),
    body := '{"acao":"disparar"}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- Para desligar depois: select cron.unschedule('mobi-avisos');
-- Para conferir as últimas execuções: select * from cron.job_run_details order by start_time desc limit 10;
