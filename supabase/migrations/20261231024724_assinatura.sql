alter table public.empresas add column acesso_ate date;
alter table public.convites add column confeccao text check (length(confeccao) <= 80), add column administrador text check (length(administrador) <= 200);

create table public.administradores (
  user_id uuid primary key references auth.users on delete cascade,
  nome text check (length(nome) <= 80)
);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome ~ '[[:alnum:]]' and length(nome) <= 80),
  confeccao text not null check (confeccao ~ '[[:alnum:]]' and length(confeccao) <= 80),
  whatsapp text not null check (whatsapp ~ '^\d{10,11}$'),
  email text check (length(email) <= 200),
  chave uuid not null unique,
  convite uuid references public.convites on delete set null,
  criado_em timestamptz not null default now()
);
create index pedidos_convite on public.pedidos (convite);
create index pedidos_whatsapp on public.pedidos (whatsapp);

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas on delete cascade,
  valor_centavos integer not null check (valor_centavos between 1 and 100000000),
  meses integer not null check (meses between 1 and 12),
  acesso_antes date,
  acesso_depois date not null,
  chave uuid not null,
  criado_por uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  unique (empresa_id, chave)
);
create index pagamentos_criado_por on public.pagamentos (criado_por);

create table public.cobranca (
  unico boolean primary key default true check (unico),
  whatsapp text check (whatsapp ~ '^\d{10,11}$'),
  pix text check (length(pix) <= 140),
  valor_centavos integer check (valor_centavos between 1 and 100000000)
);

alter table public.administradores enable row level security;
alter table public.pedidos enable row level security;
alter table public.pagamentos enable row level security;
alter table public.cobranca enable row level security;
revoke all on public.administradores, public.pedidos, public.pagamentos, public.cobranca from anon, authenticated;

create function interno.hoje() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create function interno.eh_administrador() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.administradores where user_id = (select auth.uid())) $$;

create function interno.exigir_administrador() returns void
language plpgsql stable security definer set search_path = '' as
$$
begin
  if not interno.eh_administrador() then
    raise exception 'Só a administração do Alinhavo pode fazer isso.' using errcode = '42501';
  end if;
end
$$;

create function interno.exigir_em_dia() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if auth.uid() is not null and exists (
    select 1 from public.empresas where id = coalesce(new.empresa_id, old.empresa_id) and acesso_ate < interno.hoje()
  ) then
    perform interno.recusar('O acesso da sua confecção venceu. Dá para consultar tudo, mas não lançar nada novo.');
  end if;
  return coalesce(new, old);
end
$$;
create trigger em_dia before insert or update or delete on public.faccoes for each row execute function interno.exigir_em_dia();
create trigger em_dia before insert or update or delete on public.lotes for each row execute function interno.exigir_em_dia();
create trigger em_dia before insert or update or delete on public.remessas for each row execute function interno.exigir_em_dia();
create trigger em_dia before insert or update or delete on public.retornos for each row execute function interno.exigir_em_dia();
create trigger em_dia before insert or update or delete on public.acertos for each row execute function interno.exigir_em_dia();
create trigger em_dia before insert on public.convites for each row execute function interno.exigir_em_dia();

create function interno.abrir_confeccao(p_usuario uuid, p_nome text, p_dono text) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_empresa uuid;
begin
  insert into public.empresas (nome, acesso_ate) values (btrim(p_nome), interno.hoje() + 14) returning id into v_empresa;
  insert into public.membros (empresa_id, user_id, papel, nome) values (v_empresa, p_usuario, 'dono', p_dono);
  perform interno.registrar_evento(v_empresa, null, 'empresa_criada');
  return v_empresa;
end
$$;

create or replace function interno.gastar_convite(p_codigo uuid, p_usuario uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  c public.convites;
begin
  select * into c from public.convites where codigo = p_codigo for update;
  if not found or c.usado_em is not null or c.vale_ate < now()
    or c.administrador <> (select lower(u.email) from auth.users u where u.id = p_usuario) then
    perform interno.recusar('Este convite não vale mais. Peça outro a quem convidou você.');
  end if;
  update public.convites set usado_em = now(), usado_por = p_usuario where codigo = c.codigo;
  if c.empresa_id is not null then
    insert into public.membros (empresa_id, user_id, papel, nome) values (c.empresa_id, p_usuario, 'operador', c.nome)
    on conflict (empresa_id, user_id) do update set ativo = true, nome = excluded.nome;
    perform interno.registrar_evento(c.empresa_id, null, 'convite_usado', jsonb_build_object('nome', c.nome, 'user_id', p_usuario));
  elsif c.administrador is not null then
    insert into public.administradores (user_id, nome) values (p_usuario, c.nome) on conflict do nothing;
  elsif c.confeccao is not null then
    perform interno.abrir_confeccao(p_usuario, c.confeccao, c.nome);
  end if;
end
$$;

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
  return interno.abrir_confeccao(v_usuario, p_nome,
    (select c.nome from public.convites c where c.usado_por = v_usuario and c.empresa_id is null order by c.usado_em desc limit 1));
end
$$;

create or replace function public.ver_convite(p_codigo uuid) returns jsonb
language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('nome', c.nome, 'dono', c.empresa_id is null,
    'confeccao', coalesce(c.confeccao, (select e.nome from public.empresas e where e.id = c.empresa_id)))
  from public.convites c where c.codigo = p_codigo and c.usado_em is null and c.vale_ate >= now() and c.administrador is null
$$;

create or replace function interno.pode_abrir_confeccao() returns boolean
language sql stable security definer set search_path = '' as
$$
  select not exists (select 1 from public.membros m where m.user_id = (select auth.uid()))
    and exists (select 1 from public.convites c where c.usado_por = (select auth.uid()) and c.empresa_id is null and c.administrador is null)
$$;

create function interno.telefone(p_texto text) returns text
language sql immutable set search_path = '' as
$$ select regexp_replace(regexp_replace(coalesce(p_texto, ''), '\D', '', 'g'), '^55(\d{10,11})$', '\1') $$;

create function interno.criar_pedido(p_nome text, p_confeccao text, p_whatsapp text, p_email text, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_nome text := coalesce(btrim(p_nome), '');
  v_confeccao text := coalesce(btrim(p_confeccao), '');
  v_whatsapp text := interno.telefone(p_whatsapp);
  v_email text := nullif(lower(btrim(p_email)), '');
  v_id uuid;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  if v_nome !~ '[[:alnum:]]' or length(v_nome) > 80 then
    perform interno.recusar('Digite o nome, com até 80 letras.', 'nome');
  end if;
  if v_confeccao !~ '[[:alnum:]]' or length(v_confeccao) > 80 then
    perform interno.recusar('Digite o nome da confecção, com até 80 letras.', 'confeccao');
  end if;
  if v_whatsapp !~ '^\d{10,11}$' then
    perform interno.recusar('Digite o WhatsApp com DDD.', 'whatsapp');
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(v_email) > 200 then
    perform interno.recusar('Digite o e-mail completo.', 'email');
  end if;
  insert into public.pedidos (nome, confeccao, whatsapp, email, chave) values (v_nome, v_confeccao, v_whatsapp, v_email, p_chave)
  on conflict (chave) do nothing returning id into v_id;
  return coalesce(v_id, (select id from public.pedidos where chave = p_chave));
end
$$;

create function public.pedir_acesso(p_nome text, p_confeccao text, p_whatsapp text, p_email text, p_chave uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform pg_advisory_xact_lock(hashtextextended('pedir_acesso', 0));
  if exists (select 1 from public.pedidos where chave = p_chave or (whatsapp = interno.telefone(p_whatsapp) and convite is null)) then
    return;
  end if;
  if (select count(*) from public.pedidos where criado_em > now() - interval '1 hour') >= 30
    or (select count(*) from public.pedidos where convite is null) >= 300 then
    perform interno.recusar('Recebemos muitos pedidos agora. Tente de novo mais tarde.');
  end if;
  perform interno.criar_pedido(p_nome, p_confeccao, p_whatsapp, coalesce(nullif(btrim(p_email), ''), '-'), p_chave);
end
$$;

create function public.cadastrar_cliente(p_nome text, p_confeccao text, p_whatsapp text, p_email text, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return interno.criar_pedido(p_nome, p_confeccao, p_whatsapp, p_email, p_chave);
end
$$;

create function public.administradores() returns table (id uuid, nome text, email text)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select u.id, coalesce(a.nome, (select m.nome from public.membros m where m.user_id = u.id order by m.empresa_id limit 1)), u.email::text
    from public.administradores a join auth.users u on u.id = a.user_id order by 2, 3;
end
$$;

create function public.convidar_administrador(p_nome text, p_email text) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_nome text := coalesce(btrim(p_nome), '');
  v_email text := coalesce(lower(btrim(p_email)), '');
  v_usuario uuid;
  v_codigo uuid;
begin
  perform interno.exigir_administrador();
  if v_nome !~ '[[:alnum:]]' or length(v_nome) > 80 then
    perform interno.recusar('Digite o nome, com até 80 letras.', 'nome');
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(v_email) > 200 then
    perform interno.recusar('Digite o e-mail completo.', 'email');
  end if;
  select id into v_usuario from auth.users where lower(email) = v_email;
  if not found then
    insert into public.convites (nome, administrador, criado_por, vale_ate) values (v_nome, v_email, auth.uid(), now() + interval '10 minutes') returning codigo into v_codigo;
    return v_codigo;
  end if;
  if not exists (
    select 1 from public.membros eu join public.membros m using (empresa_id)
    where eu.user_id = auth.uid() and eu.ativo and m.user_id = v_usuario and m.ativo
  ) then
    perform interno.recusar('Já existe uma conta com este e-mail, fora da sua confecção. Use outro e-mail.', 'email');
  end if;
  insert into public.administradores (user_id, nome) values (v_usuario, v_nome) on conflict do nothing;
  return null;
end
$$;

create function public.nova_senha(p_user_id uuid, p_senha text) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  m public.membros;
begin
  select * into m from public.membros where user_id = p_user_id and ativo;
  if not found or p_user_id = auth.uid()
    or exists (select 1 from public.administradores where user_id = p_user_id)
    or exists (select 1 from public.membros where user_id = p_user_id and ativo and empresa_id <> m.empresa_id)
    or not (case m.papel
      when 'dono' then interno.eh_administrador()
      else exists (select 1 from public.membros d where d.empresa_id = m.empresa_id and d.user_id = auth.uid() and d.papel = 'dono' and d.ativo)
    end) then
    perform interno.recusar('Não dá para trocar a senha desta conta.');
  end if;
  if coalesce(length(p_senha), 0) not between 8 and 72 then
    perform interno.recusar('Use uma senha com pelo menos 8 caracteres.', 'senha');
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_user_id;
  delete from auth.sessions where user_id = p_user_id;
  perform interno.registrar_evento(m.empresa_id, null, 'senha_trocada', jsonb_build_object('user_id', p_user_id, 'nome', m.nome));
end
$$;

create function public.tirar_administrador(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform pg_advisory_xact_lock(hashtextextended('administradores', 0));
  perform interno.exigir_administrador();
  if p_user_id = auth.uid() then
    perform interno.recusar('Não dá para tirar você mesmo. Peça a outro administrador.');
  end if;
  delete from public.administradores where user_id = p_user_id;
end
$$;

create function public.administracao() returns bigint
language sql stable security definer set search_path = '' as
$$ select case when interno.eh_administrador() then (select count(*) from public.pedidos where convite is null) end $$;

create function public.pedidos_abertos() returns table (id uuid, nome text, confeccao text, whatsapp text, email text, criado_em timestamptz, convite uuid, vale_ate timestamptz)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select p.id, p.nome, p.confeccao, p.whatsapp, p.email, p.criado_em, p.convite, c.vale_ate
    from public.pedidos p left join public.convites c on c.codigo = p.convite
    where c.usado_em is null order by p.convite is not null, p.criado_em, p.id;
end
$$;

create function public.aprovar_pedido(p_pedido_id uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  p public.pedidos;
  c public.convites;
  v_codigo uuid;
begin
  perform interno.exigir_administrador();
  select * into p from public.pedidos where id = p_pedido_id for update;
  if not found then
    perform interno.recusar('Pedido não encontrado.');
  end if;
  select * into c from public.convites where codigo = p.convite for update;
  if c.usado_em is not null then
    perform interno.recusar('Este pedido já virou cliente.');
  end if;
  if c.vale_ate >= now() then
    return c.codigo;
  end if;
  insert into public.convites (nome, confeccao, criado_por) values (p.nome, p.confeccao, auth.uid()) returning codigo into v_codigo;
  update public.pedidos set convite = v_codigo where id = p.id;
  delete from public.convites where codigo = c.codigo;
  return v_codigo;
end
$$;

create function public.apagar_pedido(p_pedido_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  p public.pedidos;
  c public.convites;
begin
  perform interno.exigir_administrador();
  select * into p from public.pedidos where id = p_pedido_id for update;
  if not found then
    return;
  end if;
  select * into c from public.convites where codigo = p.convite for update;
  if c.usado_em is not null then
    perform interno.recusar('Este pedido já virou cliente.');
  end if;
  delete from public.pedidos where id = p.id;
  delete from public.convites where codigo = c.codigo;
end
$$;

create function public.clientes() returns table (
  id uuid, nome text, dono_id uuid, dono text, email text, whatsapp text, acesso_ate date, pagou boolean, ultimo_id uuid, ultimo_valor integer, ultimo_em timestamptz
)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select e.id, e.nome, d.user_id, d.nome, d.email, d.whatsapp, e.acesso_ate, u.id is not null, u.id, u.valor_centavos, u.criado_em
    from public.empresas e
    left join lateral (
      select m.user_id, m.nome, a.email::text as email, (
        select p.whatsapp from public.pedidos p join public.convites c on c.codigo = p.convite where c.usado_por = m.user_id order by p.criado_em desc limit 1
      ) as whatsapp
      from public.membros m join auth.users a on a.id = m.user_id where m.empresa_id = e.id and m.papel = 'dono' order by m.user_id limit 1
    ) d on true
    left join lateral (
      select g.id, g.valor_centavos, g.criado_em from public.pagamentos g
      where g.empresa_id = e.id and g.desfeito_em is null order by g.criado_em desc, g.id limit 1
    ) u on true
    order by e.acesso_ate nulls last, lower(e.nome), e.id;
end
$$;

create function public.registrar_pagamento(p_empresa_id uuid, p_valor_centavos integer, p_meses integer, p_chave uuid) returns date
language plpgsql security definer set search_path = '' as
$$
declare
  e public.empresas;
  x public.pagamentos;
  v_ate date;
begin
  perform interno.exigir_administrador();
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  select * into e from public.empresas where id = p_empresa_id for update;
  if not found then
    perform interno.recusar('Confecção não encontrada.');
  end if;
  select * into x from public.pagamentos where empresa_id = e.id and chave = p_chave;
  if found then
    if (x.valor_centavos, x.meses) is distinct from (p_valor_centavos, p_meses) then
      perform interno.recusar('Este pagamento já foi salvo com outros valores. Feche e confira na lista.');
    end if;
    return x.acesso_depois;
  end if;
  if p_valor_centavos is null or p_valor_centavos not between 1 and 100000000 then
    perform interno.recusar('Digite o valor que caiu na conta.', 'valor');
  end if;
  if p_meses is null or p_meses not between 1 and 12 then
    perform interno.recusar('Escolha de 1 a 12 meses.', 'meses');
  end if;
  v_ate := (greatest(e.acesso_ate, interno.hoje()) + make_interval(months => p_meses))::date;
  insert into public.pagamentos (empresa_id, valor_centavos, meses, acesso_antes, acesso_depois, chave, criado_por)
  values (e.id, p_valor_centavos, p_meses, e.acesso_ate, v_ate, p_chave, auth.uid());
  update public.empresas set acesso_ate = v_ate where id = e.id;
  return v_ate;
end
$$;

create function public.desfazer_pagamento(p_pagamento_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  x public.pagamentos;
  e public.empresas;
begin
  perform interno.exigir_administrador();
  select * into e from public.empresas where id = (select empresa_id from public.pagamentos where id = p_pagamento_id) for update;
  select * into x from public.pagamentos where id = p_pagamento_id;
  if not found then
    perform interno.recusar('Pagamento não encontrado.');
  end if;
  if x.desfeito_em is not null then
    perform interno.recusar('Este pagamento já foi desfeito.');
  end if;
  if e.acesso_ate is distinct from x.acesso_depois then
    perform interno.recusar('O vencimento mudou depois deste pagamento. Acerte a data em Mudar vencimento.');
  end if;
  update public.pagamentos set desfeito_em = now() where id = x.id;
  update public.empresas set acesso_ate = x.acesso_antes where id = e.id;
end
$$;

create function public.mudar_vencimento(p_empresa_id uuid, p_ate date) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  if p_ate not between interno.hoje() - 730 and interno.hoje() + 730 then
    perform interno.recusar('Confira o ano do vencimento.', 'ate');
  end if;
  update public.empresas set acesso_ate = p_ate where id = p_empresa_id;
  if not found then
    perform interno.recusar('Confecção não encontrada.');
  end if;
end
$$;

create function public.salvar_cobranca(p_whatsapp text, p_pix text, p_valor_centavos integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_whatsapp text := nullif(interno.telefone(p_whatsapp), '');
  v_pix text := nullif(btrim(p_pix), '');
begin
  perform interno.exigir_administrador();
  if v_whatsapp !~ '^\d{10,11}$' then
    perform interno.recusar('Digite o WhatsApp com DDD.', 'whatsapp');
  end if;
  if length(v_pix) > 140 then
    perform interno.recusar('Confira a chave Pix.', 'pix');
  end if;
  if p_valor_centavos not between 1 and 100000000 then
    perform interno.recusar('Confira o valor por mês.', 'valor');
  end if;
  insert into public.cobranca (whatsapp, pix, valor_centavos) values (v_whatsapp, v_pix, p_valor_centavos)
  on conflict (unico) do update set whatsapp = excluded.whatsapp, pix = excluded.pix, valor_centavos = excluded.valor_centavos;
end
$$;

create function public.como_pagar() returns jsonb
language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('whatsapp', c.whatsapp, 'pix', c.pix, 'valor_centavos', c.valor_centavos) from (values (1)) u left join public.cobranca c on true $$;

create function public.whatsapp_de_contato() returns text
language sql stable security definer set search_path = '' as
$$ select whatsapp from public.cobranca $$;

create function public.tornar_administrador(p_user_id uuid) returns void
language sql security definer set search_path = '' as
$$ insert into public.administradores (user_id) values (p_user_id) on conflict do nothing $$;

revoke execute on function
  interno.hoje(), interno.eh_administrador(), interno.exigir_administrador(), interno.exigir_em_dia(), interno.abrir_confeccao(uuid, text, text), interno.telefone(text), interno.criar_pedido(text, text, text, text, uuid)
from public;
revoke execute on function
  public.pedir_acesso(text, text, text, text, uuid), public.administracao(), public.pedidos_abertos(), public.aprovar_pedido(uuid), public.apagar_pedido(uuid),
  public.clientes(), public.registrar_pagamento(uuid, integer, integer, uuid), public.desfazer_pagamento(uuid), public.mudar_vencimento(uuid, date),
  public.cadastrar_cliente(text, text, text, text, uuid), public.administradores(), public.convidar_administrador(text, text), public.tirar_administrador(uuid), public.nova_senha(uuid, text),
  public.salvar_cobranca(text, text, integer), public.como_pagar(), public.whatsapp_de_contato(), public.tornar_administrador(uuid)
from public, anon, authenticated;
grant execute on function
  public.pedir_acesso(text, text, text, text, uuid), public.administracao(), public.pedidos_abertos(), public.aprovar_pedido(uuid), public.apagar_pedido(uuid),
  public.clientes(), public.registrar_pagamento(uuid, integer, integer, uuid), public.desfazer_pagamento(uuid), public.mudar_vencimento(uuid, date),
  public.cadastrar_cliente(text, text, text, text, uuid), public.administradores(), public.convidar_administrador(text, text), public.tirar_administrador(uuid), public.nova_senha(uuid, text),
  public.salvar_cobranca(text, text, integer), public.como_pagar(), public.whatsapp_de_contato()
to authenticated;
grant execute on function public.pedir_acesso(text, text, text, text, uuid), public.whatsapp_de_contato() to anon;
grant execute on function public.tornar_administrador(uuid) to service_role;
