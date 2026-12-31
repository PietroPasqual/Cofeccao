create table public.exclusoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas on delete cascade,
  user_id uuid not null unique references auth.users on delete cascade,
  pedido_por uuid references auth.users on delete set null,
  criado_em timestamptz not null default now()
);
create index exclusoes_empresa on public.exclusoes (empresa_id);
create index exclusoes_pedido_por on public.exclusoes (pedido_por);
alter table public.exclusoes enable row level security;
revoke all on public.exclusoes from anon, authenticated;

create or replace function interno.exigir_administrador() returns void
language plpgsql stable security definer set search_path = '' as
$$
begin
  if not interno.eh_administrador() then
    raise exception 'Só a administração do LineM pode fazer isso.' using errcode = '42501';
  end if;
end
$$;

-- A administração exclui contas mesmo com a confecção vencida.
create or replace function interno.exigir_em_dia() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if auth.uid() is not null and not interno.eh_administrador() and exists (
    select 1 from public.empresas where id = coalesce(new.empresa_id, old.empresa_id) and acesso_ate < interno.hoje()
  ) then
    perform interno.recusar('O acesso da sua confecção venceu. Dá para consultar tudo, mas não lançar nada novo.');
  end if;
  return coalesce(new, old);
end
$$;

create function interno.ultimo_acesso(p_usuario uuid) returns timestamptz
language sql stable security definer set search_path = '' as
$$ select greatest(u.last_sign_in_at, (select max(s.updated_at) from auth.sessions s where s.user_id = u.id)) from auth.users u where u.id = p_usuario $$;

create function public.pedir_exclusao(p_empresa_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  m public.membros;
begin
  perform interno.exigir_dono(p_empresa_id);
  select * into m from public.membros where empresa_id = p_empresa_id and user_id = p_user_id;
  if not found then
    perform interno.recusar('Pessoa não encontrada.');
  end if;
  if exists (select 1 from public.administradores where user_id = p_user_id) then
    perform interno.recusar('Esta conta é da administração e não pode ser excluída por aqui.');
  end if;
  if exists (select 1 from public.membros where user_id = p_user_id and empresa_id <> p_empresa_id and ativo) then
    perform interno.recusar('Esta pessoa também usa o LineM em outra confecção. Use Tirar acesso.');
  end if;
  insert into public.exclusoes (empresa_id, user_id, pedido_por) values (p_empresa_id, p_user_id, auth.uid()) on conflict (user_id) do nothing;
  if found then
    perform interno.registrar_evento(p_empresa_id, null, 'exclusao_pedida', jsonb_build_object('user_id', p_user_id, 'nome', m.nome));
  end if;
end
$$;

create function public.desistir_exclusao(p_empresa_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform interno.exigir_dono(p_empresa_id);
  delete from public.exclusoes where empresa_id = p_empresa_id and user_id = p_user_id;
  if found then
    perform interno.registrar_evento(p_empresa_id, null, 'exclusao_cancelada', jsonb_build_object('user_id', p_user_id));
  end if;
end
$$;

create function public.recusar_exclusao(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_empresa uuid;
begin
  perform interno.exigir_administrador();
  delete from public.exclusoes where user_id = p_user_id returning empresa_id into v_empresa;
  if found then
    perform interno.registrar_evento(v_empresa, null, 'exclusao_recusada', jsonb_build_object('user_id', p_user_id));
  end if;
end
$$;

create function public.excluir_pessoa(p_user_id uuid, p_confirmacao text default null) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  e public.empresas;
  m public.membros;
  v_contas uuid[] := array[p_user_id];
begin
  perform interno.exigir_administrador();
  perform 1 from auth.users where id = p_user_id for update;
  if not found then
    return;
  end if;
  if exists (select 1 from public.administradores where user_id = p_user_id) then
    perform interno.recusar('Uma conta da administração não pode ser excluída.');
  end if;
  for e in
    select x.* from public.empresas x join public.membros d on d.empresa_id = x.id where d.user_id = p_user_id and d.papel = 'dono' order by x.id for update of x
  loop
    if lower(btrim(p_confirmacao)) is distinct from lower(btrim(e.nome)) then
      perform interno.recusar('Digite o nome da confecção igual ao que está na tela.', 'confirmacao');
    end if;
    v_contas := v_contas || array(
      select t.user_id from public.membros t
      where t.empresa_id = e.id
        and not exists (select 1 from public.membros o where o.user_id = t.user_id and o.empresa_id <> e.id)
        and not exists (select 1 from public.administradores a where a.user_id = t.user_id)
    );
    perform public.excluir_empresa(e.id);
  end loop;
  for m in select * from public.membros where user_id = p_user_id loop
    perform interno.registrar_evento(m.empresa_id, null, 'pessoa_excluida', jsonb_build_object('nome', m.nome));
  end loop;
  delete from public.pedidos p using public.convites c where c.codigo = p.convite and c.usado_por = any (v_contas);
  delete from public.convites where usado_por = any (v_contas);
  delete from auth.users where id = any (v_contas);
end
$$;

create function public.pessoas() returns table (
  id uuid, nome text, email text, papel text, ativo boolean, empresa_id uuid, confeccao text, whatsapp text, ultimo_acesso timestamptz, exclusao_em timestamptz
)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select u.id, coalesce(m.nome, c.nome), u.email::text, m.papel, coalesce(m.ativo, false), m.empresa_id, m.confeccao, c.whatsapp, interno.ultimo_acesso(u.id), x.criado_em
    from auth.users u
    left join lateral (
      select t.nome, t.papel, t.ativo, t.empresa_id, e.nome as confeccao
      from public.membros t join public.empresas e on e.id = t.empresa_id where t.user_id = u.id order by t.ativo desc, t.papel, t.empresa_id limit 1
    ) m on true
    left join lateral (
      select v.nome, p.whatsapp from public.convites v left join public.pedidos p on p.convite = v.codigo where v.usado_por = u.id order by p.whatsapp is null, v.usado_em desc limit 1
    ) c on true
    left join public.exclusoes x on x.user_id = u.id
    where not exists (select 1 from public.administradores a where a.user_id = u.id)
    order by lower(m.confeccao) nulls last, m.empresa_id, m.papel, lower(coalesce(m.nome, c.nome, u.email::text)), u.id;
end
$$;

create function public.pagamentos_de(p_empresa_id uuid) returns table (id uuid, valor_centavos integer, meses integer, acesso_depois date, criado_em timestamptz, desfeito_em timestamptz)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select g.id, g.valor_centavos, g.meses, g.acesso_depois, g.criado_em, g.desfeito_em
    from public.pagamentos g where g.empresa_id = p_empresa_id order by g.criado_em desc, g.id;
end
$$;

create or replace function public.administracao() returns bigint
language sql stable security definer set search_path = '' as
$$
  select case when interno.eh_administrador() then
    (select count(*) from public.pedidos where convite is null) + (select count(*) from public.exclusoes)
  end
$$;

drop function public.equipe(uuid);
create function public.equipe(p_empresa_id uuid) returns table (
  id uuid, nome text, email text, papel text, ativo boolean, convite uuid, vale_ate timestamptz, ultimo_acesso timestamptz, exclusao_em timestamptz
)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_dono(p_empresa_id);
  return query
    select t.* from (
      select m.user_id, m.nome, u.email::text, m.papel, m.ativo, null::uuid, null::timestamptz, interno.ultimo_acesso(u.id), x.criado_em
      from public.membros m join auth.users u on u.id = m.user_id
      left join public.exclusoes x on x.user_id = m.user_id and x.empresa_id = m.empresa_id
      where m.empresa_id = p_empresa_id
      union all
      select null, c.nome, null, 'operador', true, c.codigo, c.vale_ate, null, null
      from public.convites c where c.empresa_id = p_empresa_id and c.usado_em is null
    ) t (id, nome, email, papel, ativo, convite, vale_ate, ultimo_acesso, exclusao_em)
    order by t.papel, t.convite is not null, lower(t.nome), t.id;
end
$$;

-- A conta da administração não recupera a senha por e-mail: o endereço dela pode não ser de quem a usa.
create function interno.barrar_recuperacao() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if tg_table_name = 'one_time_tokens' then
    return case when new.token_type = 'recovery_token' and exists (select 1 from public.administradores where user_id = new.user_id) then null else new end;
  end if;
  if new.recovery_token <> '' and exists (select 1 from public.administradores where user_id = new.id) then
    new.recovery_token := '';
  end if;
  return new;
end
$$;
create trigger barrar_recuperacao before update of recovery_token on auth.users for each row execute function interno.barrar_recuperacao();
create trigger barrar_recuperacao before insert on auth.one_time_tokens for each row execute function interno.barrar_recuperacao();

drop function public.administradores();
drop function public.convidar_administrador(text, text);
drop function public.tirar_administrador(uuid);

create or replace function interno.gastar_convite(p_codigo uuid, p_usuario uuid) returns void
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
  elsif c.confeccao is not null then
    perform interno.abrir_confeccao(p_usuario, c.confeccao, c.nome);
  end if;
end
$$;

create or replace function public.ver_convite(p_codigo uuid) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('nome', c.nome, 'dono', c.empresa_id is null,
    'confeccao', coalesce(c.confeccao, (select e.nome from public.empresas e where e.id = c.empresa_id)))
  from public.convites c where c.codigo = p_codigo and c.usado_em is null and c.vale_ate >= now()
$$;

create or replace function interno.pode_abrir_confeccao() returns boolean
language sql stable security definer set search_path = '' as
$$
  select not exists (select 1 from public.membros m where m.user_id = (select auth.uid()))
    and exists (select 1 from public.convites c where c.usado_por = (select auth.uid()) and c.empresa_id is null)
$$;

delete from public.convites where administrador is not null;
alter table public.convites drop column administrador;

revoke execute on function interno.ultimo_acesso(uuid), interno.barrar_recuperacao() from public;
revoke execute on function
  public.pedir_exclusao(uuid, uuid), public.desistir_exclusao(uuid, uuid), public.recusar_exclusao(uuid), public.excluir_pessoa(uuid, text),
  public.pessoas(), public.pagamentos_de(uuid), public.equipe(uuid)
from public, anon, authenticated;
grant execute on function
  public.pedir_exclusao(uuid, uuid), public.desistir_exclusao(uuid, uuid), public.recusar_exclusao(uuid), public.excluir_pessoa(uuid, text),
  public.pessoas(), public.pagamentos_de(uuid), public.equipe(uuid)
to authenticated;
