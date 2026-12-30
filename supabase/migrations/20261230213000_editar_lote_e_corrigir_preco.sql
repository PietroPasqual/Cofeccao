create function public.editar_lote(p_lote_id uuid, p_modelo text, p_quantidade integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  l public.lotes;
  v_modelo text := btrim(p_modelo);
  v_sairam bigint;
begin
  select * into l from public.lotes where id = p_lote_id and interno.eh_membro(empresa_id) for update;
  if not found then
    perform interno.recusar('Lote não encontrado.');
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
  v_sairam := l.quantidade - interno.saldo_lote(l.id);
  if p_quantidade < v_sairam then
    perform interno.recusar(case when v_sairam = 1 then 'Já saiu ' else 'Já saíram ' end || interno.pecas(v_sairam) || ' deste lote. Digite esse número ou mais.', 'quantidade');
  end if;
  update public.lotes set modelo = v_modelo, quantidade = p_quantidade where id = l.id;
end
$$;

create function public.corrigir_preco(p_remessa_id uuid, p_preco_centavos integer) returns void
language plpgsql security definer set search_path = '' as
$$
declare
  r public.remessas := interno.travar_remessa(p_remessa_id);
begin
  if r.status = 'cancelada' then
    perform interno.recusar('Esta remessa foi cancelada.');
  end if;
  if r.acerto_id is not null then
    perform interno.recusar('Esta remessa já está em um acerto. Desfaça o acerto antes de corrigir o preço.');
  end if;
  if p_preco_centavos is null or p_preco_centavos not between 0 and 10000000 then
    perform interno.recusar('Confira o preço por peça.', 'preco');
  end if;
  if p_preco_centavos = r.preco_centavos then
    return;
  end if;
  update public.remessas set preco_centavos = p_preco_centavos where id = r.id;
  perform interno.registrar_evento(r.empresa_id, r.id, 'preco_corrigido', jsonb_build_object('antes', r.preco_centavos, 'depois', p_preco_centavos));
end
$$;

revoke execute on function public.editar_lote(uuid, text, integer), public.corrigir_preco(uuid, integer) from public, anon;
grant execute on function public.editar_lote(uuid, text, integer), public.corrigir_preco(uuid, integer) to authenticated;
