create function public.mudar_prazo(p_remessa_id uuid, p_prazo date) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if r.status <> 'aberta' then
    perform interno.recusar('Esta remessa não está mais aberta.');
  end if;
  if p_prazo is null then
    perform interno.recusar('Escolha a data de entrega.', 'prazo');
  end if;
  if p_prazo not between v_hoje - 730 and v_hoje + 730 then
    perform interno.recusar('Confira o ano da data de entrega.', 'prazo');
  end if;
  if p_prazo = r.prazo then
    return;
  end if;
  update public.remessas set prazo = p_prazo where id = r.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'prazo_mudado', jsonb_build_object('antes', r.prazo, 'depois', p_prazo));
end
$$;

revoke execute on function public.mudar_prazo(uuid, date) from public, anon;
grant execute on function public.mudar_prazo(uuid, date) to authenticated;
