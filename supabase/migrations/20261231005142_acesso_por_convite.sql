alter table public.membros add column nome text check (length(nome) <= 80), add column ativo boolean not null default true;

create table public.convites (
  codigo uuid primary key default gen_random_uuid(),
  empresa_id uuid references public.empresas on delete cascade,
  nome text not null check (nome ~ '[[:alnum:]]' and length(nome) <= 80),
  chave uuid not null default gen_random_uuid(),
  criado_por uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  vale_ate timestamptz not null default now() + interval '7 days',
  usado_em timestamptz,
  usado_por uuid references auth.users on delete set null,
  unique (empresa_id, chave)
);
create index convites_usado_por on public.convites (usado_por);
create index convites_criado_por on public.convites (criado_por);
alter table public.convites enable row level security;
revoke all on public.convites from anon, authenticated;

create or replace function interno.eh_membro(p_empresa uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.membros m where m.empresa_id = p_empresa and m.user_id = (select auth.uid()) and m.ativo) $$;

create or replace function interno.minhas_empresas() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select m.empresa_id from public.membros m where m.user_id = (select auth.uid()) and m.ativo $$;

create or replace function interno.exigir_dono(p_empresa uuid) returns void
language plpgsql stable security definer set search_path = '' as
$$
begin
  if not exists (select 1 from public.membros m where m.empresa_id = p_empresa and m.user_id = auth.uid() and m.papel = 'dono' and m.ativo) then
    raise exception 'Só o dono da confecção pode fazer isso.' using errcode = '42501';
  end if;
end
$$;

create function interno.gastar_convite(p_codigo uuid, p_usuario uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  c public.convites;
begin
  select * into c from public.convites where codigo = p_codigo for update;
  if not found or c.usado_em is not null or c.vale_ate < now() then
    perform interno.recusar('Este convite não vale mais. Peça outro a quem convidou você.');
  end if;
  update public.convites set usado_em = now(), usado_por = p_usuario where codigo = c.codigo;
  if c.empresa_id is not null then
    insert into public.membros (empresa_id, user_id, papel, nome) values (c.empresa_id, p_usuario, 'operador', c.nome)
    on conflict (empresa_id, user_id) do update set ativo = true, nome = excluded.nome;
    perform interno.registrar_evento(c.empresa_id, null, 'convite_usado', jsonb_build_object('nome', c.nome, 'user_id', p_usuario));
  end if;
end
$$;

create function interno.exigir_convite() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare
  v_codigo text := new.raw_user_meta_data ->> 'convite';
begin
  if v_codigo is null or v_codigo !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    perform interno.recusar('Só dá para criar conta com um convite.');
  end if;
  perform interno.gastar_convite(v_codigo::uuid, new.id);
  return new;
end
$$;
create trigger exigir_convite after insert on auth.users for each row execute function interno.exigir_convite();

create function interno.pode_abrir_confeccao() returns boolean
language sql stable security definer set search_path = '' as
$$
  select not exists (select 1 from public.membros m where m.user_id = (select auth.uid()))
    and exists (select 1 from public.convites c where c.usado_por = (select auth.uid()) and c.empresa_id is null)
$$;

create function public.pode_abrir_confeccao() returns boolean
language sql stable security definer set search_path = '' as
$$ select interno.pode_abrir_confeccao() $$;

create or replace function public.criar_empresa(p_nome text) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_usuario uuid := auth.uid();
  v_empresa uuid;
begin
  if v_usuario is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_usuario::text, 0));
  select empresa_id into v_empresa from public.membros where user_id = v_usuario and ativo order by empresa_id limit 1;
  if found then
    return v_empresa;
  end if;
  if not interno.pode_abrir_confeccao() then
    perform interno.recusar('Sua conta não tem acesso para abrir uma confecção. Peça um convite.');
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    perform interno.recusar('Digite o nome da confecção.', 'nome');
  end if;
  if length(btrim(p_nome)) > 80 then
    perform interno.recusar('Use até 80 letras no nome.', 'nome');
  end if;
  insert into public.empresas (nome) values (btrim(p_nome)) returning id into v_empresa;
  insert into public.membros (empresa_id, user_id, papel, nome)
  values (v_empresa, v_usuario, 'dono', (select c.nome from public.convites c where c.usado_por = v_usuario and c.empresa_id is null order by c.usado_em desc limit 1));
  perform interno.registrar_evento(v_empresa, null, 'empresa_criada');
  return v_empresa;
end
$$;

create function public.convidar_dono(p_nome text) returns uuid
language sql security definer set search_path = '' as
$$ insert into public.convites (nome) values (btrim(p_nome)) returning codigo $$;

create function public.convidar_pessoa(p_empresa_id uuid, p_nome text, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_nome text := btrim(p_nome);
  v_codigo uuid;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  perform interno.exigir_dono(p_empresa_id);
  perform interno.travar_empresa(p_empresa_id);
  select codigo into v_codigo from public.convites where empresa_id = p_empresa_id and chave = p_chave;
  if found then
    return v_codigo;
  end if;
  if v_nome is null or v_nome !~ '[[:alnum:]]' then
    perform interno.recusar('Digite o nome da pessoa.', 'nome');
  end if;
  if length(v_nome) > 80 then
    perform interno.recusar('Use até 80 letras no nome.', 'nome');
  end if;
  if (select count(*) from public.membros where empresa_id = p_empresa_id) + (select count(*) from public.convites where empresa_id = p_empresa_id and usado_em is null) >= 100 then
    perform interno.recusar('Sua equipe chegou ao limite de 100 pessoas. Fale com o suporte.');
  end if;
  insert into public.convites (empresa_id, nome, chave, criado_por) values (p_empresa_id, v_nome, p_chave, auth.uid()) returning codigo into v_codigo;
  perform interno.registrar_evento(p_empresa_id, null, 'convite_criado', jsonb_build_object('nome', v_nome));
  return v_codigo;
end
$$;

create function public.cancelar_convite(p_codigo uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  c public.convites;
begin
  select * into c from public.convites where codigo = p_codigo and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Convite não encontrado.');
  end if;
  perform interno.exigir_dono(c.empresa_id);
  if c.usado_em is not null then
    perform interno.recusar('Este convite já foi usado.');
  end if;
  delete from public.convites where codigo = c.codigo;
  perform interno.registrar_evento(c.empresa_id, null, 'convite_cancelado', jsonb_build_object('nome', c.nome));
end
$$;

create function public.ver_convite(p_codigo uuid) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('nome', c.nome, 'confeccao', (select e.nome from public.empresas e where e.id = c.empresa_id))
  from public.convites c where c.codigo = p_codigo and c.usado_em is null and c.vale_ate >= now()
$$;

create function public.usar_convite(p_codigo uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_usuario uuid := auth.uid();
begin
  if v_usuario is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_usuario::text, 0));
  if exists (select 1 from public.membros where user_id = v_usuario and ativo) then
    perform interno.recusar('Você já faz parte de uma confecção.');
  end if;
  perform interno.gastar_convite(p_codigo, v_usuario);
end
$$;

create function public.equipe(p_empresa_id uuid) returns table (id uuid, nome text, email text, papel text, ativo boolean, convite uuid, vale_ate timestamptz)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_dono(p_empresa_id);
  return query
    select t.* from (
      select m.user_id, m.nome, u.email::text, m.papel, m.ativo, null::uuid, null::timestamptz
      from public.membros m join auth.users u on u.id = m.user_id where m.empresa_id = p_empresa_id
      union all
      select null, c.nome, null, 'operador', true, c.codigo, c.vale_ate
      from public.convites c where c.empresa_id = p_empresa_id and c.usado_em is null
    ) t (id, nome, email, papel, ativo, convite, vale_ate)
    order by t.papel, t.convite is not null, lower(t.nome), t.id;
end
$$;

create function public.mudar_acesso(p_empresa_id uuid, p_user_id uuid, p_ativo boolean) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  m public.membros;
begin
  perform interno.exigir_dono(p_empresa_id);
  select * into m from public.membros where empresa_id = p_empresa_id and user_id = p_user_id for update;
  if not found then
    perform interno.recusar('Pessoa não encontrada.');
  end if;
  if m.papel = 'dono' then
    perform interno.recusar('O acesso do dono não pode ser tirado.');
  end if;
  if p_ativo is null or p_ativo = m.ativo then
    return;
  end if;
  update public.membros set ativo = p_ativo where empresa_id = p_empresa_id and user_id = p_user_id;
  perform interno.registrar_evento(p_empresa_id, null, case when p_ativo then 'acesso_devolvido' else 'acesso_tirado' end, jsonb_build_object('user_id', p_user_id, 'nome', m.nome));
end
$$;

revoke execute on function interno.gastar_convite(uuid, uuid), interno.exigir_convite(), interno.pode_abrir_confeccao() from public;
revoke execute on function
  public.pode_abrir_confeccao(), public.convidar_dono(text), public.convidar_pessoa(uuid, text, uuid), public.cancelar_convite(uuid),
  public.ver_convite(uuid), public.usar_convite(uuid), public.equipe(uuid), public.mudar_acesso(uuid, uuid, boolean)
from public, anon, authenticated;
grant execute on function
  public.pode_abrir_confeccao(), public.convidar_pessoa(uuid, text, uuid), public.cancelar_convite(uuid),
  public.ver_convite(uuid), public.usar_convite(uuid), public.equipe(uuid), public.mudar_acesso(uuid, uuid, boolean)
to authenticated;
grant execute on function public.ver_convite(uuid) to anon;
grant execute on function public.convidar_dono(text) to service_role;
