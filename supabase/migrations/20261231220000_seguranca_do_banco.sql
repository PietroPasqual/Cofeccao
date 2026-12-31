-- O site não troca o e-mail da conta. Sem isto, quem pegasse um aparelho aberto trocaria o e-mail e, por ele, a senha.
create function interno.barrar_troca_de_email() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if session_user = 'supabase_auth_admin' and (
    new.email is distinct from old.email or coalesce(new.email_change, '') <> coalesce(old.email_change, '')
    or coalesce(new.phone, '') <> coalesce(old.phone, '') or coalesce(new.phone_change, '') <> coalesce(old.phone_change, '')
  ) then
    perform interno.recusar('O e-mail da conta não pode ser trocado por aqui.');
  end if;
  return new;
end
$$;
create trigger barrar_troca_de_email before update of email, email_change, phone, phone_change on auth.users
for each row execute function interno.barrar_troca_de_email();

-- Convites, acessos e exclusões da equipe só interessam ao dono. O histórico das remessas continua aberto a todos da confecção.
create function interno.empresas_do_dono() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select m.empresa_id from public.membros m where m.user_id = (select auth.uid()) and m.ativo and m.papel = 'dono' $$;
grant execute on function interno.empresas_do_dono() to authenticated;

drop policy ler on public.eventos;
create policy ler on public.eventos for select to authenticated using (
  empresa_id in (select interno.minhas_empresas()) and (remessa_id is not null or empresa_id in (select interno.empresas_do_dono()))
);

-- Limite por conexão, para um visitante sozinho não fechar o formulário para os outros. O endereço some depois de 1 hora, no pedido seguinte.
create table interno.origem_dos_pedidos (
  id bigint generated always as identity primary key,
  origem inet not null,
  criado_em timestamptz not null default now()
);
create index origem_dos_pedidos_origem on interno.origem_dos_pedidos (origem);
alter table interno.origem_dos_pedidos enable row level security;

create function interno.origem() returns inet
language plpgsql stable security definer set search_path = '' as
$$
declare
  v_cabecalhos json := nullif(current_setting('request.headers', true), '')::json;
  v_ip inet;
begin
  v_ip := btrim(coalesce(v_cabecalhos ->> 'cf-connecting-ip', split_part(v_cabecalhos ->> 'x-forwarded-for', ',', 1)))::inet;
  return network(set_masklen(v_ip, case family(v_ip) when 6 then 64 else 32 end));
exception when invalid_text_representation then
  return null;
end
$$;

create or replace function public.pedir_acesso(p_nome text, p_confeccao text, p_whatsapp text, p_email text, p_chave uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_origem inet := interno.origem();
begin
  perform pg_advisory_xact_lock(hashtextextended('pedir_acesso', 0));
  if exists (select 1 from public.pedidos where chave = p_chave or (whatsapp = interno.telefone(p_whatsapp) and convite is null)) then
    return;
  end if;
  delete from interno.origem_dos_pedidos where criado_em < now() - interval '1 hour';
  if (select count(*) from interno.origem_dos_pedidos where origem = v_origem) >= 5
    or (select count(*) from public.pedidos where criado_em > now() - interval '1 hour') >= 100
    or (select count(*) from public.pedidos where convite is null) >= 300 then
    perform interno.recusar('Recebemos muitos pedidos agora. Tente de novo mais tarde.');
  end if;
  perform interno.criar_pedido(p_nome, p_confeccao, p_whatsapp, coalesce(nullif(btrim(p_email), ''), '-'), p_chave);
  if v_origem is not null then
    insert into interno.origem_dos_pedidos (origem) values (v_origem);
  end if;
end
$$;

-- Registro do que mexe com dinheiro, vencimento e quem administra. Fica fora da API: nem a administração apaga.
create table interno.registro (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  quem uuid,
  tabela text not null,
  acao text not null,
  antes jsonb,
  depois jsonb
);
alter table interno.registro enable row level security;

create function interno.anotar() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if tg_op <> 'UPDATE' or new is distinct from old then
    insert into interno.registro (quem, tabela, acao, antes, depois)
    values (auth.uid(), tg_table_name, tg_op, case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  end if;
  return null;
end
$$;
create trigger anotar after insert or update or delete on public.administradores for each row execute function interno.anotar();
create trigger anotar after insert or update or delete on public.cobranca for each row execute function interno.anotar();
create trigger anotar after insert or update or delete on public.pagamentos for each row execute function interno.anotar();
create trigger anotar after insert or update or delete on public.empresas for each row execute function interno.anotar();

revoke execute on function interno.barrar_troca_de_email(), interno.origem(), interno.anotar(), interno.empresas_do_dono() from public;
