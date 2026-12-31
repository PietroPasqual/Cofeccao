-- A administração só vale para quem entrou com a senha e o código do celular.
create or replace function interno.eh_administrador() returns boolean
language sql stable security definer set search_path = '' as
$$
  select coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
    and exists (select 1 from public.administradores where user_id = (select auth.uid()))
$$;

-- Devolve -1 quando a conta é da administração e ainda falta o código.
create or replace function public.administracao() returns bigint
language sql stable security definer set search_path = '' as
$$
  select case
    when interno.eh_administrador() then (select count(*) from public.pedidos where convite is null) + (select count(*) from public.exclusoes)
    when exists (select 1 from public.administradores where user_id = (select auth.uid())) then -1
  end
$$;
