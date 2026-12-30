create schema interno;

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome ~ '[[:alnum:]]' and length(nome) <= 80),
  criado_em timestamptz not null default now()
);

create table public.membros (
  empresa_id uuid not null references public.empresas on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  papel text not null check (papel in ('dono', 'operador')),
  primary key (empresa_id, user_id)
);
create index membros_user on public.membros (user_id);

create table public.faccoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas on delete cascade,
  nome text not null check (nome ~ '[[:alnum:]]' and length(nome) <= 80),
  contato text check (length(contato) <= 40),
  ativa boolean not null default true,
  chave uuid not null,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, chave)
);
create unique index faccoes_nome on public.faccoes (empresa_id, lower(btrim(nome)));

create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas on delete cascade,
  modelo text not null check (modelo ~ '[[:alnum:]]' and length(modelo) <= 80),
  quantidade integer not null check (quantidade between 1 and 1000000),
  chave uuid not null,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, chave)
);

create table public.acertos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  faccao_id uuid not null,
  total_centavos bigint not null check (total_centavos >= 0),
  pago_em date,
  criado_em timestamptz not null default now(),
  unique (empresa_id, faccao_id, id),
  foreign key (empresa_id, faccao_id) references public.faccoes (empresa_id, id)
);

create table public.remessas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  lote_id uuid not null,
  faccao_id uuid not null,
  quantidade integer not null check (quantidade between 1 and 1000000),
  preco_centavos integer not null check (preco_centavos between 0 and 10000000),
  prazo date not null check (prazo between date '2000-01-01' and date '2100-12-31'),
  status text not null default 'aberta' check (status in ('aberta', 'encerrada', 'cancelada')),
  acerto_id uuid,
  encerrada_em timestamptz,
  chave uuid not null,
  criado_em timestamptz not null default now(),
  check ((status = 'encerrada') = (encerrada_em is not null)),
  check (acerto_id is null or status = 'encerrada'),
  unique (empresa_id, id),
  unique (empresa_id, chave),
  foreign key (empresa_id, lote_id) references public.lotes (empresa_id, id),
  foreign key (empresa_id, faccao_id) references public.faccoes (empresa_id, id),
  foreign key (empresa_id, faccao_id, acerto_id) references public.acertos (empresa_id, faccao_id, id)
);
create index remessas_lote on public.remessas (empresa_id, lote_id);
create index remessas_faccao on public.remessas (empresa_id, faccao_id, acerto_id);

create table public.retornos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  remessa_id uuid not null,
  boas integer not null default 0 check (boas >= 0),
  defeito integer not null default 0 check (defeito >= 0),
  observacao text check (length(observacao) <= 500),
  chave uuid not null,
  criado_por uuid references auth.users on delete set null,
  estornado_em timestamptz,
  estornado_por uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  check (boas + defeito > 0),
  unique (remessa_id, chave),
  foreign key (empresa_id, remessa_id) references public.remessas (empresa_id, id)
);
create index retornos_remessa on public.retornos (empresa_id, remessa_id);

create table public.eventos (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas on delete cascade,
  remessa_id uuid,
  tipo text not null,
  dados jsonb not null default '{}',
  autor text not null check (autor in ('usuario', 'sistema')),
  criado_por uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  check (autor = 'usuario' or criado_por is null),
  foreign key (empresa_id, remessa_id) references public.remessas (empresa_id, id)
);
create index eventos_remessa on public.eventos (empresa_id, remessa_id);

create function interno.eh_membro(p_empresa uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.membros m where m.empresa_id = p_empresa and m.user_id = (select auth.uid())) $$;

create function interno.minhas_empresas() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select m.empresa_id from public.membros m where m.user_id = (select auth.uid()) $$;

create function interno.exigir_dono(p_empresa uuid) returns void
language plpgsql stable security definer set search_path = '' as
$$
begin
  if not exists (select 1 from public.membros m where m.empresa_id = p_empresa and m.user_id = auth.uid() and m.papel = 'dono') then
    raise exception 'Só o dono da confecção pode fazer isso.' using errcode = '42501';
  end if;
end
$$;

create function interno.recusar(p_mensagem text, p_campo text default null) returns void
language plpgsql set search_path = '' as
$$
begin
  raise exception '%', p_mensagem using errcode = 'P0001', hint = coalesce(p_campo, '');
end
$$;

create function interno.pecas(p_numero bigint) returns text
language sql immutable set search_path = '' as
$$ select p_numero || case when p_numero = 1 then ' peça' else ' peças' end $$;

create function interno.registrar_evento(p_empresa uuid, p_remessa uuid, p_tipo text, p_dados jsonb default '{}') returns void
language sql security definer set search_path = '' as
$$
  insert into public.eventos (empresa_id, remessa_id, tipo, dados, autor, criado_por)
  values (p_empresa, p_remessa, p_tipo, p_dados, case when auth.uid() is null then 'sistema' else 'usuario' end, auth.uid())
$$;

create function interno.registrar_cadastro() returns trigger
language plpgsql security definer set search_path = '' as
$$
declare
  v_dados jsonb := jsonb_build_object('depois', to_jsonb(new) - 'contato');
begin
  if tg_op = 'UPDATE' then
    if new is not distinct from old then
      return new;
    end if;
    v_dados := v_dados || jsonb_build_object(
      'antes', to_jsonb(old) - 'contato',
      'contato_mudou', to_jsonb(old) -> 'contato' is distinct from to_jsonb(new) -> 'contato'
    );
  end if;
  perform interno.registrar_evento(new.empresa_id, null, tg_argv[0] || case tg_op when 'INSERT' then '_criado' else '_editado' end, v_dados);
  return new;
end
$$;
create trigger historico after insert or update on public.faccoes for each row execute function interno.registrar_cadastro('cadastro_faccao');
create trigger historico after insert or update on public.lotes for each row execute function interno.registrar_cadastro('cadastro_lote');

create function interno.travar_remessa(p_remessa uuid) returns public.remessas
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas;
begin
  select * into r from public.remessas where id = p_remessa and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Remessa não encontrada.');
  end if;
  return r;
end
$$;

create function interno.saldo_lote(p_lote uuid) returns bigint
language sql stable security definer set search_path = '' as
$$
  select l.quantidade - coalesce((select sum(r.quantidade) from public.remessas r where r.lote_id = l.id and r.status <> 'cancelada'), 0)
  from public.lotes l where l.id = p_lote
$$;

create function interno.voltaram(p_remessa uuid) returns bigint
language sql stable security definer set search_path = '' as
$$ select coalesce(sum(boas + defeito), 0) from public.retornos where remessa_id = p_remessa and estornado_em is null $$;

create function public.criar_empresa(p_nome text) returns uuid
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
  select empresa_id into v_empresa from public.membros where user_id = v_usuario limit 1;
  if found then
    return v_empresa;
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    perform interno.recusar('Digite o nome da confecção.', 'nome');
  end if;
  if length(btrim(p_nome)) > 80 then
    perform interno.recusar('Use até 80 letras no nome.', 'nome');
  end if;
  insert into public.empresas (nome) values (btrim(p_nome)) returning id into v_empresa;
  insert into public.membros (empresa_id, user_id, papel) values (v_empresa, v_usuario, 'dono');
  perform interno.registrar_evento(v_empresa, null, 'empresa_criada');
  return v_empresa;
end
$$;

create function interno.travar_empresa(p_empresa uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform 1 from public.empresas where id = p_empresa and interno.eh_membro(id) for update;
  if not found then
    perform interno.recusar('Confecção não encontrada.');
  end if;
end
$$;

create function public.criar_faccao(p_empresa_id uuid, p_nome text, p_contato text, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_nome text := btrim(p_nome);
  v_contato text := nullif(btrim(p_contato), '');
  x public.faccoes;
  v_id uuid;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  perform interno.travar_empresa(p_empresa_id);
  select * into x from public.faccoes where empresa_id = p_empresa_id and chave = p_chave;
  if found then
    if (x.nome, x.contato) is distinct from (v_nome, v_contato) then
      perform interno.recusar('Esta facção já foi salva como ' || x.nome || '. Feche e confira em Cadastros.');
    end if;
    return x.id;
  end if;
  if v_nome is null or v_nome !~ '[[:alnum:]]' then
    perform interno.recusar('Digite o nome da facção.', 'nome');
  end if;
  if length(v_nome) > 80 then
    perform interno.recusar('Use até 80 letras no nome.', 'nome');
  end if;
  if length(v_contato) > 40 then
    perform interno.recusar('Use até 40 letras no contato.', 'contato');
  end if;
  if exists (select 1 from public.faccoes where empresa_id = p_empresa_id and lower(btrim(nome)) = lower(v_nome)) then
    perform interno.recusar('Já existe uma facção com esse nome.', 'nome');
  end if;
  if (select count(*) from public.faccoes where empresa_id = p_empresa_id) >= 2000 then
    perform interno.recusar('Sua confecção chegou ao limite de facções. Fale com o suporte.');
  end if;
  insert into public.faccoes (empresa_id, nome, contato, chave) values (p_empresa_id, v_nome, v_contato, p_chave) returning id into v_id;
  return v_id;
end
$$;

create function public.criar_lote(p_empresa_id uuid, p_modelo text, p_quantidade integer, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  v_modelo text := btrim(p_modelo);
  x public.lotes;
  v_id uuid;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  perform interno.travar_empresa(p_empresa_id);
  select * into x from public.lotes where empresa_id = p_empresa_id and chave = p_chave;
  if found then
    if (x.modelo, x.quantidade) is distinct from (v_modelo, p_quantidade) then
      perform interno.recusar('Este lote já foi salvo como ' || x.modelo || ', com ' || interno.pecas(x.quantidade) || '. Feche e confira em Cadastros.');
    end if;
    return x.id;
  end if;
  if v_modelo is null or v_modelo !~ '[[:alnum:]]' then
    perform interno.recusar('Digite o modelo da peça.', 'modelo');
  end if;
  if length(v_modelo) > 80 then
    perform interno.recusar('Use até 80 letras no modelo.', 'modelo');
  end if;
  if p_quantidade is null or p_quantidade not between 1 and 1000000 then
    perform interno.recusar('Digite de 1 a 1.000.000 de peças.', 'quantidade');
  end if;
  if (select count(*) from public.lotes where empresa_id = p_empresa_id) >= 20000 then
    perform interno.recusar('Sua confecção chegou ao limite de lotes. Fale com o suporte.');
  end if;
  insert into public.lotes (empresa_id, modelo, quantidade, chave) values (p_empresa_id, v_modelo, p_quantidade, p_chave) returning id into v_id;
  return v_id;
end
$$;

create function public.criar_remessa(p_faccao_id uuid, p_lote_id uuid, p_quantidade integer, p_preco_centavos integer, p_prazo date, p_chave uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  l public.lotes;
  f public.faccoes;
  x public.remessas;
  v_id uuid;
  v_saldo bigint;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  select * into l from public.lotes where id = p_lote_id and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Escolha o lote.', 'loteId');
  end if;
  select * into x from public.remessas where empresa_id = l.empresa_id and chave = p_chave;
  if found then
    if (x.faccao_id, x.lote_id, x.quantidade, x.preco_centavos, x.prazo) is distinct from (p_faccao_id, p_lote_id, p_quantidade, p_preco_centavos, p_prazo) then
      perform interno.recusar('Esta remessa já foi salva com ' || interno.pecas(x.quantidade) || ' e os valores de antes. Feche e confira na lista.');
    end if;
    return x.id;
  end if;
  select * into f from public.faccoes where id = p_faccao_id and empresa_id = l.empresa_id for share;
  if not found then
    perform interno.recusar('Escolha a facção.', 'faccaoId');
  end if;
  if not f.ativa then
    perform interno.recusar('Esta facção está desativada.', 'faccaoId');
  end if;
  if coalesce(p_quantidade, 0) < 1 then
    perform interno.recusar('Digite 1 ou mais.', 'quantidade');
  end if;
  v_saldo := interno.saldo_lote(l.id);
  if p_quantidade > v_saldo then
    perform interno.recusar('Este lote só tem ' || interno.pecas(v_saldo) || ' para enviar.', 'quantidade');
  end if;
  if p_preco_centavos is null or p_preco_centavos not between 0 and 10000000 then
    perform interno.recusar('Confira o preço por peça.', 'preco');
  end if;
  if p_prazo is null then
    perform interno.recusar('Escolha a data de entrega.', 'prazo');
  end if;
  if p_prazo not between v_hoje - 730 and v_hoje + 730 then
    perform interno.recusar('Confira o ano da data de entrega.', 'prazo');
  end if;
  insert into public.remessas (empresa_id, lote_id, faccao_id, quantidade, preco_centavos, prazo, chave)
  values (l.empresa_id, l.id, f.id, p_quantidade, p_preco_centavos, p_prazo, p_chave) returning id into v_id;
  perform interno.registrar_evento(l.empresa_id, v_id, 'remessa_criada',
    jsonb_build_object('quantidade', p_quantidade, 'preco_centavos', p_preco_centavos, 'prazo', p_prazo));
  return v_id;
end
$$;

create function public.corrigir_quantidade(p_remessa_id uuid, p_quantidade integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
  v_voltaram bigint;
  v_maximo bigint;
begin
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  if coalesce(p_quantidade, 0) < 1 then
    perform interno.recusar('Digite 1 ou mais.', 'quantidade');
  end if;
  perform 1 from public.lotes where id = r.lote_id for update;
  v_voltaram := interno.voltaram(r.id);
  if p_quantidade < v_voltaram then
    perform interno.recusar('Já voltaram ' || interno.pecas(v_voltaram) || '. Digite esse número ou mais.', 'quantidade');
  end if;
  v_maximo := interno.saldo_lote(r.lote_id) + r.quantidade;
  if p_quantidade > v_maximo then
    perform interno.recusar('O lote só permite até ' || interno.pecas(v_maximo) || ' nesta remessa.', 'quantidade');
  end if;
  if p_quantidade = r.quantidade then
    return;
  end if;
  update public.remessas set quantidade = p_quantidade where id = r.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'quantidade_corrigida', jsonb_build_object('antes', r.quantidade, 'depois', p_quantidade));
end
$$;

create function public.cancelar_remessa(p_remessa_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
begin
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  if interno.voltaram(r.id) > 0 then
    perform interno.recusar('Já voltaram peças desta remessa. Estorne os retornos antes de cancelar.');
  end if;
  update public.remessas set status = 'cancelada' where id = r.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'remessa_cancelada');
end
$$;

create function public.registrar_retorno(p_remessa_id uuid, p_boas integer, p_defeito integer, p_chave uuid, p_observacao text default null) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
  v_boas integer := coalesce(p_boas, 0);
  v_defeito integer := coalesce(p_defeito, 0);
  v_pendentes bigint;
  x public.retornos;
  v_id uuid;
begin
  if p_chave is null then
    perform interno.recusar('Falta a chave de envio.');
  end if;
  select * into x from public.retornos where remessa_id = r.id and chave = p_chave;
  if found then
    if (x.boas, x.defeito) is distinct from (v_boas, v_defeito) then
      perform interno.recusar('Este retorno já foi salvo com ' || x.boas || ' boas e ' || x.defeito || ' com defeito. Feche e confira a remessa.');
    end if;
    return x.id;
  end if;
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  if v_boas < 0 or v_defeito < 0 or v_boas::bigint + v_defeito = 0 then
    perform interno.recusar('Digite quantas peças voltaram.', 'boas');
  end if;
  v_pendentes := r.quantidade - interno.voltaram(r.id);
  if v_boas::bigint + v_defeito > v_pendentes then
    perform interno.recusar(case when v_pendentes = 1 then 'Só falta ' else 'Só faltam ' end || interno.pecas(v_pendentes) || ' nesta remessa.', 'boas');
  end if;
  if length(p_observacao) > 500 then
    perform interno.recusar('Use até 500 letras na observação.');
  end if;
  insert into public.retornos (empresa_id, remessa_id, boas, defeito, observacao, chave, criado_por)
  values (r.empresa_id, r.id, v_boas, v_defeito, nullif(btrim(p_observacao), ''), p_chave, auth.uid()) returning id into v_id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'retorno_registrado', jsonb_build_object('retorno_id', v_id, 'boas', v_boas, 'defeito', v_defeito));
  return v_id;
end
$$;

create function public.estornar_retorno(p_retorno_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_remessa uuid;
  r public.remessas;
  t public.retornos;
begin
  select remessa_id into v_remessa from public.retornos where id = p_retorno_id and interno.eh_membro(empresa_id);
  if not found then
    perform interno.recusar('Retorno não encontrado.');
  end if;
  r := interno.travar_remessa(v_remessa);
  select * into t from public.retornos where id = p_retorno_id;
  if t.estornado_em is not null then
    return;
  end if;
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  update public.retornos set estornado_em = now(), estornado_por = auth.uid() where id = t.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'retorno_estornado', jsonb_build_object('retorno_id', t.id, 'boas', t.boas, 'defeito', t.defeito));
end
$$;

create function public.encerrar_remessa(p_remessa_id uuid, p_boas bigint default null, p_pendentes bigint default null) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
  v_boas bigint;
  v_pendentes bigint := r.quantidade - interno.voltaram(r.id);
begin
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  select coalesce(sum(boas), 0) into v_boas from public.retornos where remessa_id = r.id and estornado_em is null;
  if coalesce(p_boas, v_boas) <> v_boas or coalesce(p_pendentes, v_pendentes) <> v_pendentes then
    perform interno.recusar('Os números mudaram enquanto você olhava. Confira e tente de novo.');
  end if;
  update public.remessas set status = 'encerrada', encerrada_em = now() where id = r.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'remessa_encerrada', jsonb_build_object('faltantes', v_pendentes));
end
$$;

create function public.gerar_acerto(p_faccao_id uuid, p_total_centavos bigint default null) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare
  f public.faccoes;
  v_ids uuid[];
  v_total bigint;
  v_id uuid;
begin
  select * into f from public.faccoes where id = p_faccao_id and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Facção não encontrada.');
  end if;
  perform interno.exigir_dono(f.empresa_id);
  select array_agg(x.id) into v_ids from (
    select id from public.remessas
    where empresa_id = f.empresa_id and faccao_id = f.id and status = 'encerrada' and acerto_id is null
    order by id for update
  ) x;
  if v_ids is null then
    perform interno.recusar('Esta facção não tem remessa encerrada para acertar.');
  end if;
  select coalesce(sum(t.boas::bigint * r.preco_centavos), 0) into v_total
  from public.remessas r join public.retornos t on t.remessa_id = r.id and t.estornado_em is null
  where r.id = any (v_ids);
  if p_total_centavos <> v_total then
    perform interno.recusar('O valor mudou enquanto você olhava. Confira e tente de novo.');
  end if;
  insert into public.acertos (empresa_id, faccao_id, total_centavos) values (f.empresa_id, f.id, v_total) returning id into v_id;
  update public.remessas set acerto_id = v_id where id = any (v_ids);
  perform interno.registrar_evento(f.empresa_id, x, 'acerto_gerado', jsonb_build_object('acerto_id', v_id)) from unnest(v_ids) x;
  return v_id;
end
$$;

create function public.marcar_pago(p_acerto_id uuid, p_pago boolean) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  a public.acertos;
begin
  select * into a from public.acertos where id = p_acerto_id and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Acerto não encontrado.');
  end if;
  perform interno.exigir_dono(a.empresa_id);
  if p_pago is null or (a.pago_em is not null) = p_pago then
    return;
  end if;
  update public.acertos set pago_em = case when p_pago then (now() at time zone 'America/Sao_Paulo')::date end where id = a.id;
  perform interno.registrar_evento(a.empresa_id, r.id, case when p_pago then 'acerto_pago' else 'pagamento_desfeito' end, jsonb_build_object('acerto_id', a.id))
  from public.remessas r where r.acerto_id = a.id;
end
$$;

create function public.excluir_empresa(p_empresa_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  delete from public.eventos where empresa_id = p_empresa_id;
  delete from public.retornos where empresa_id = p_empresa_id;
  delete from public.remessas where empresa_id = p_empresa_id;
  delete from public.acertos where empresa_id = p_empresa_id;
  delete from public.empresas where id = p_empresa_id;
end
$$;

create view public.remessas_resumo with (security_invoker = true) as
select
  r.id, r.empresa_id, r.lote_id, r.faccao_id, l.modelo, f.nome as faccao, r.quantidade, r.preco_centavos, r.prazo, r.status, r.acerto_id,
  r.encerrada_em, r.criado_em, t.boas, t.defeito,
  case when r.status = 'aberta' then r.quantidade - t.boas - t.defeito else 0 end as pendentes,
  case when r.status = 'encerrada' then r.quantidade - t.boas - t.defeito else 0 end as faltantes,
  t.boas * r.preco_centavos as valor_centavos,
  r.status = 'aberta' and r.prazo < (now() at time zone 'America/Sao_Paulo')::date as atrasada,
  (select a.pago_em from public.acertos a where a.empresa_id = r.empresa_id and a.id = r.acerto_id) as pago_em
from public.remessas r
join public.lotes l on l.id = r.lote_id
join public.faccoes f on f.id = r.faccao_id
cross join lateral (
  select coalesce(sum(x.boas), 0) as boas, coalesce(sum(x.defeito), 0) as defeito
  from public.retornos x where x.empresa_id = r.empresa_id and x.remessa_id = r.id and x.estornado_em is null
) t;

create view public.lotes_saldo with (security_invoker = true) as
select l.id, l.empresa_id, l.modelo, l.quantidade, l.criado_em,
  l.quantidade - coalesce((select sum(r.quantidade) from public.remessas r where r.empresa_id = l.empresa_id and r.lote_id = l.id and r.status <> 'cancelada'), 0) as saldo
from public.lotes l;

create view public.painel with (security_invoker = true) as
select e.id as empresa_id, e.nome,
  coalesce(s.atrasadas, 0) as atrasadas,
  coalesce(s.pecas_na_rua, 0) as pecas_na_rua,
  coalesce(s.sem_acerto, 0) + coalesce((select sum(a.total_centavos) from public.acertos a where a.empresa_id = e.id and a.pago_em is null), 0) as a_pagar_centavos
from public.empresas e
left join lateral (
  select count(*) filter (where r.atrasada) as atrasadas, sum(r.pendentes) as pecas_na_rua,
    sum(r.valor_centavos) filter (where r.status = 'encerrada' and r.acerto_id is null) as sem_acerto
  from public.remessas_resumo r where r.empresa_id = e.id
) s on true;

alter table public.empresas enable row level security;
alter table public.membros enable row level security;
alter table public.faccoes enable row level security;
alter table public.lotes enable row level security;
alter table public.acertos enable row level security;
alter table public.remessas enable row level security;
alter table public.retornos enable row level security;
alter table public.eventos enable row level security;

create policy ler on public.empresas for select to authenticated using (id in (select interno.minhas_empresas()));
create policy ler on public.membros for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.faccoes for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.lotes for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.acertos for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.remessas for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.retornos for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy ler on public.eventos for select to authenticated using (empresa_id in (select interno.minhas_empresas()));
create policy editar on public.faccoes for update to authenticated using (empresa_id in (select interno.minhas_empresas())) with check (empresa_id in (select interno.minhas_empresas()));

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
grant select on public.empresas, public.membros, public.faccoes, public.lotes, public.acertos, public.remessas, public.retornos, public.eventos to authenticated;
grant select on public.remessas_resumo, public.lotes_saldo, public.painel to authenticated;
grant update (nome, contato, ativa) on public.faccoes to authenticated;

alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema interno from public;
grant usage on schema interno to authenticated;
grant execute on function interno.minhas_empresas() to authenticated;
grant execute on function
  public.criar_empresa(text),
  public.criar_faccao(uuid, text, text, uuid),
  public.criar_lote(uuid, text, integer, uuid),
  public.criar_remessa(uuid, uuid, integer, integer, date, uuid),
  public.corrigir_quantidade(uuid, integer),
  public.cancelar_remessa(uuid),
  public.registrar_retorno(uuid, integer, integer, uuid, text),
  public.estornar_retorno(uuid),
  public.encerrar_remessa(uuid, bigint, bigint),
  public.gerar_acerto(uuid, bigint),
  public.marcar_pago(uuid, boolean)
to authenticated;
grant execute on function public.excluir_empresa(uuid) to service_role;
