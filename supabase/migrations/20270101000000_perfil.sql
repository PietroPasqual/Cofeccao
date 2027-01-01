create function interno.exigir_nome(p_nome text, p_falta text) returns text
language plpgsql set search_path = '' as
$$
declare
  v_nome text := btrim(p_nome);
begin
  if v_nome is null or v_nome !~ '[[:alnum:]]' then
    perform interno.recusar(p_falta, 'nome');
  end if;
  if length(v_nome) > 80 then
    perform interno.recusar('Use até 80 letras no nome.', 'nome');
  end if;
  return v_nome;
end
$$;

create function public.mudar_nome(p_user_id uuid, p_nome text) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  v_nome text := interno.exigir_nome(p_nome, 'Digite o nome da pessoa.');
  v_adm boolean := interno.eh_administrador();
  v_achou boolean := false;
  m public.membros;
begin
  if v_adm then
    update public.administradores set nome = v_nome where user_id = p_user_id;
    v_achou := found;
  end if;
  for m in
    select t.* from public.membros t
    where t.user_id = p_user_id
      and (v_adm or (t.user_id = auth.uid() and t.ativo) or t.empresa_id in (select interno.empresas_do_dono()))
    order by t.empresa_id for update
  loop
    v_achou := true;
    if m.nome is distinct from v_nome then
      update public.membros set nome = v_nome where empresa_id = m.empresa_id and user_id = m.user_id;
      perform interno.registrar_evento(m.empresa_id, null, 'nome_mudado', jsonb_build_object('user_id', m.user_id, 'antes', m.nome, 'nome', v_nome));
    end if;
  end loop;
  if not v_achou then
    perform interno.recusar('Pessoa não encontrada.');
  end if;
end
$$;

create function public.mudar_confeccao(p_empresa_id uuid, p_nome text) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  perform interno.exigir_dono(p_empresa_id);
  update public.empresas set nome = interno.exigir_nome(p_nome, 'Digite o nome da confecção.') where id = p_empresa_id;
end
$$;

create function public.quem_administra() returns table (id uuid, nome text, email text, ultimo_acesso timestamptz, celulares bigint)
language plpgsql stable security definer set search_path = '' as
$$
begin
  perform interno.exigir_administrador();
  return query
    select u.id, a.nome, u.email::text, interno.ultimo_acesso(u.id),
      (select count(*) from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
    from public.administradores a join auth.users u on u.id = a.user_id
    order by lower(a.nome), u.id;
end
$$;

revoke execute on function interno.exigir_nome(text, text) from public;
revoke execute on function public.mudar_nome(uuid, text), public.mudar_confeccao(uuid, text), public.quem_administra() from public, anon, authenticated;
grant execute on function public.mudar_nome(uuid, text), public.mudar_confeccao(uuid, text), public.quem_administra() to authenticated;
