alter table public.produtos
  add column if not exists lancamento boolean not null default false;