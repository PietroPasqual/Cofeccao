create function public.desfazer_acerto(p_acerto_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  a public.acertos;
  v_ids uuid[];
begin
  select * into a from public.acertos where id = p_acerto_id and interno.eh_membro(empresa_id) for update;
  if not found then
    if exists (
      select 1 from public.eventos e
      where e.empresa_id in (select interno.minhas_empresas()) and e.tipo = 'acerto_desfeito' and e.dados ->> 'acerto_id' = p_acerto_id::text
    ) then
      return;
    end if;
    perform interno.recusar('Acerto não encontrado.');
  end if;
  perform interno.exigir_dono(a.empresa_id);
  if a.pago_em is not null then
    perform interno.recusar('Este acerto já foi pago. Desfaça o pagamento antes.');
  end if;
  with soltas as (
    update public.remessas set acerto_id = null
    where empresa_id = a.empresa_id and faccao_id = a.faccao_id and acerto_id = a.id
    returning id
  )
  select array_agg(id) into v_ids from soltas;
  delete from public.acertos where id = a.id;
  perform interno.registrar_evento(a.empresa_id, x, 'acerto_desfeito', jsonb_build_object('acerto_id', a.id, 'total_centavos', a.total_centavos)) from unnest(v_ids) x;
end
$$;

revoke execute on function public.desfazer_acerto(uuid) from public, anon;
grant execute on function public.desfazer_acerto(uuid) to authenticated;
