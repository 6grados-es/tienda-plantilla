-- La base de tu tienda (Supabase). Se pega entera en el SQL Editor y se ejecuta; se puede repetir sin romper nada.
-- Crea los pedidos, sus líneas, las devoluciones, el stock y la lista de quién entra al panel.
-- Número de pedido: los reales desde 1001, los de prueba aparte (P-1…). Un producto sin fila en «stock» está sin
-- controlar: ni descuenta ni avisa. Nadie llega a estas tablas desde el navegador: solo el servidor.

create table if not exists public.pedidos (
  id bigint generated always as identity primary key,
  stripe_sesion text not null unique,              -- cs_… del pago de Stripe: Stripe reintenta, el pedido no se repite
  prueba boolean not null default false,           -- pago con clave de prueba: se guarda, pero no toca el CRM
  estado text not null default 'pagado' check (estado in ('pagado', 'enviado', 'entregado', 'devuelto', 'cancelado')),
  nombre text not null default '',
  correo text not null default '',
  telefono text not null default '',
  direccion jsonb not null default '{}'::jsonb,    -- line1, line2, postal_code, city, state, country
  subtotal numeric(10, 2) not null default 0,
  descuento numeric(10, 2) not null default 0,     -- el código promocional (el vale), si lo puso
  envio numeric(10, 2) not null default 0,
  total numeric(10, 2) not null default 0,
  creado timestamptz not null default now()
);
alter table public.pedidos add column if not exists numero int;                -- el nº del albarán (reales y prueba por separado)
alter table public.pedidos add column if not exists payment_intent text;        -- pi_… para devolver
alter table public.pedidos add column if not exists enviado timestamptz;        -- cuándo lo marcaste enviado
alter table public.pedidos add column if not exists devuelto numeric(10, 2) not null default 0;
alter table public.pedidos add column if not exists albaran_enviado timestamptz;
alter table public.pedidos add column if not exists albaran_reclamado timestamptz; -- quién lo está mandando ahora (evita dos correos)
alter table public.pedidos add column if not exists albaran_error text;
create unique index if not exists pedidos_numero on public.pedidos (prueba, numero);
create index if not exists pedidos_pi on public.pedidos (payment_intent);
-- Para empezar en otro número: alter sequence public.pedidos_numero_seq restart with 2001;
create sequence if not exists public.pedidos_numero_seq start with 1001;
create sequence if not exists public.pedidos_prueba_seq start with 1;
create index if not exists pedidos_creado on public.pedidos (creado desc);
create index if not exists pedidos_correo on public.pedidos (correo);

create table if not exists public.pedido_lineas (
  id bigint generated always as identity primary key,
  pedido bigint not null references public.pedidos (id) on delete cascade,
  referencia text not null,                        -- el «id» del producto en config.js
  nombre text not null default '',
  cantidad int not null check (cantidad >= 1),
  gratis int not null default 0 check (gratis >= 0 and gratis <= cantidad),   -- unidades del «Llévate 4, paga 3»
  precio numeric(10, 2) not null check (precio >= 0)                         -- precio de una unidad
);
create index if not exists pedido_lineas_pedido on public.pedido_lineas (pedido);

-- Cada reembolso, una fila: lo hace el panel o llega por el aviso de Stripe si devuelves desde Stripe.
create table if not exists public.pedido_devoluciones (
  id bigint generated always as identity primary key,
  pedido bigint not null references public.pedidos (id) on delete cascade,
  stripe_refund text not null unique,             -- re_… : no se cuenta dos veces
  importe numeric(10, 2) not null check (importe > 0),
  motivo text not null default '',
  lineas jsonb not null default '[]'::jsonb,       -- [{referencia, cantidad}] que vuelven al stock
  creado timestamptz not null default now()
);
create index if not exists pedido_devoluciones_pedido on public.pedido_devoluciones (pedido);

create table if not exists public.stock (
  referencia text primary key,
  unidades int not null,
  actualizado timestamptz not null default now()
);

-- Quién entra al panel: su cuenta de Google.
--   insert into public.panel_permitidos (correo) values ('tu-correo@tu-dominio');
create table if not exists public.panel_permitidos (correo text primary key);

alter table public.pedidos enable row level security;
alter table public.pedido_lineas enable row level security;
alter table public.pedido_devoluciones enable row level security;
alter table public.stock enable row level security;
alter table public.panel_permitidos enable row level security;
revoke all on public.pedidos, public.pedido_lineas, public.pedido_devoluciones, public.stock, public.panel_permitidos from public, anon, authenticated;
revoke all on sequence public.pedidos_numero_seq, public.pedidos_prueba_seq from public, anon, authenticated;

-- La llama solo el servidor cuando hay un pago terminado.
create or replace function public.pedido_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_num int; l jsonb;
  v_prueba boolean := coalesce((p ->> 'prueba')::boolean, true);
begin
  if coalesce(p ->> 'sesion', '') = '' then raise exception 'sin_sesion'; end if;

  insert into public.pedidos (stripe_sesion, prueba, nombre, correo, telefono, direccion, subtotal, descuento, envio, total, payment_intent)
  values (p ->> 'sesion', v_prueba, btrim(coalesce(p ->> 'nombre', '')), lower(btrim(coalesce(p ->> 'correo', ''))),
    btrim(coalesce(p ->> 'telefono', '')), coalesce(p -> 'direccion', '{}'::jsonb),
    coalesce((p ->> 'subtotal')::numeric, 0), coalesce((p ->> 'descuento')::numeric, 0),
    coalesce((p ->> 'envio')::numeric, 0), coalesce((p ->> 'total')::numeric, 0), nullif(p ->> 'payment_intent', ''))
  on conflict (stripe_sesion) do nothing
  returning id into v_id;
  if v_id is null then
    select id, numero into v_id, v_num from public.pedidos where stripe_sesion = p ->> 'sesion';
    return jsonb_build_object('repetido', true, 'pedido', v_id, 'numero', v_num);
  end if;
  -- el número solo se gasta si el pedido es nuevo, y los de prueba no gastan números de verdad
  v_num := nextval(case when v_prueba then 'public.pedidos_prueba_seq' else 'public.pedidos_numero_seq' end::regclass);
  update public.pedidos set numero = v_num where id = v_id;

  for l in select * from jsonb_array_elements(coalesce(p -> 'lineas', '[]'::jsonb)) loop
    insert into public.pedido_lineas (pedido, referencia, nombre, cantidad, gratis, precio)
    values (v_id, l ->> 'referencia', coalesce(l ->> 'nombre', ''), (l ->> 'cantidad')::int,
      coalesce((l ->> 'gratis')::int, 0), (l ->> 'precio')::numeric);
  end loop;

  -- un pedido real descuenta del stock solo lo que controlas
  if not v_prueba then
    update public.stock s set unidades = s.unidades - x.q, actualizado = now()
    from (select e ->> 'referencia' r, sum((e ->> 'cantidad')::int) q
          from jsonb_array_elements(coalesce(p -> 'lineas', '[]'::jsonb)) e group by 1) x
    where s.referencia = x.r;
  end if;
  return jsonb_build_object('pedido', v_id, 'numero', v_num, 'prueba', v_prueba);
end $$;

revoke all on function public.pedido_guardar(jsonb) from public, anon, authenticated;
grant execute on function public.pedido_guardar(jsonb) to service_role;

-- ───────────────── Albarán, panel y devoluciones ─────────────────
-- Todas las llama solo el servidor. El panel comprueba antes que quien entra lo hace con Google y está en la lista.

-- Un pedido entero, como lo usan el albarán, el correo y el panel.
create or replace function public.pedido_json(p_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - 'albaran_reclamado' || jsonb_build_object(
    'lineas', coalesce((select jsonb_agg(to_jsonb(l) - 'pedido' order by l.id) from public.pedido_lineas l where l.pedido = p.id), '[]'::jsonb),
    'devoluciones', coalesce((select jsonb_agg(to_jsonb(d) - 'pedido' order by d.id) from public.pedido_devoluciones d where d.pedido = p.id), '[]'::jsonb))
  from public.pedidos p where p.id = p_id
$$;

-- Coge el envío del albarán de un pedido (por sesión de Stripe o por id). Devuelve el pedido si le toca mandarlo a
-- quien llama y null si ya salió o lo está mandando otro (Stripe reintenta; dos avisos no mandan dos correos).
-- p_forzar: «Reenviar albarán» del panel, que lo manda aunque ya saliera.
create or replace function public.pedido_albaran(p_sesion text, p_id bigint default null, p_forzar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  update public.pedidos set albaran_reclamado = now()
  where (stripe_sesion = p_sesion or id = p_id)
    and (p_forzar or (albaran_enviado is null and (albaran_reclamado is null or albaran_reclamado < now() - interval '10 minutes')))
  returning id into v_id;
  if v_id is null then return null; end if;
  return public.pedido_json(v_id);
end $$;

-- Apunta cómo fue: sin error, enviado; con error, queda para reenviar desde el panel.
create or replace function public.pedido_albaran_hecho(p_id bigint, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.pedidos set
    albaran_enviado = case when p_error is null then now() else albaran_enviado end,
    albaran_error = left(p_error, 300),
    albaran_reclamado = null
  where id = p_id
$$;

-- Marcar enviado: solo un pedido pagado y sin devolver del todo. Devuelve el pedido (para el aviso al cliente) o null.
create or replace function public.panel_enviado(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  update public.pedidos set estado = 'enviado', enviado = now() where id = p_id and estado = 'pagado' returning id into v_id;
  if v_id is null then return null; end if;
  return public.pedido_json(v_id);
end $$;

-- Una devolución: la apunta una sola vez por reembolso de Stripe, devuelve al stock lo que vuelve y pone el pedido
-- en «devuelto» cuando ya se ha devuelto todo lo cobrado.
-- p: {pedido | payment_intent, refund, importe, motivo, lineas: [{referencia, cantidad}]}
-- Sin líneas (devuelto desde el panel de Stripe): si completa el total, vuelve al stock lo que quedaba; si es una parte, nada.
create or replace function public.pedido_devolucion(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.pedidos; v_dev bigint; v_lineas jsonb := coalesce(p -> 'lineas', '[]'::jsonb);
  v_importe numeric(10, 2) := (p ->> 'importe')::numeric; v_total numeric(10, 2);
begin
  if coalesce(p ->> 'refund', '') = '' or coalesce(v_importe, 0) <= 0 then raise exception 'devolucion_mala'; end if;
  select * into v_p from public.pedidos
  where id = (p ->> 'pedido')::bigint or (p ->> 'payment_intent' is not null and payment_intent = p ->> 'payment_intent')
  order by id limit 1 for update;
  if v_p.id is null then return jsonb_build_object('sin_pedido', true); end if;

  if jsonb_array_length(v_lineas) = 0 and v_p.devuelto + v_importe >= v_p.total then
    -- lo que aún no había vuelto: lo comprado menos lo ya devuelto antes
    select coalesce(jsonb_agg(jsonb_build_object('referencia', c.r, 'cantidad', c.q - coalesce(d.q, 0))), '[]'::jsonb)
      into v_lineas
    from (select referencia r, sum(cantidad) q from public.pedido_lineas where pedido = v_p.id group by 1) c
    left join (select e ->> 'referencia' r, sum((e ->> 'cantidad')::int) q
               from public.pedido_devoluciones x, jsonb_array_elements(x.lineas) e where x.pedido = v_p.id group by 1) d on d.r = c.r
    where c.q - coalesce(d.q, 0) > 0;
  end if;

  insert into public.pedido_devoluciones (pedido, stripe_refund, importe, motivo, lineas)
  values (v_p.id, p ->> 'refund', v_importe, left(coalesce(p ->> 'motivo', ''), 300), v_lineas)
  on conflict (stripe_refund) do nothing
  returning id into v_dev;
  if v_dev is null then
    return jsonb_build_object('pedido', v_p.id, 'repetida', true);
  end if;

  if not v_p.prueba then
    update public.stock s set unidades = s.unidades + x.q, actualizado = now()
    from (select e ->> 'referencia' r, sum((e ->> 'cantidad')::int) q from jsonb_array_elements(v_lineas) e group by 1) x
    where s.referencia = x.r;
  end if;

  select coalesce(sum(importe), 0) into v_total from public.pedido_devoluciones where pedido = v_p.id;
  update public.pedidos set devuelto = v_total,
    estado = case when v_total >= total then 'devuelto' else estado end
  where id = v_p.id;
  return jsonb_build_object('pedido', v_p.id, 'devuelto', v_total);
end $$;

-- El stock de un producto desde el panel; null lo deja «sin controlar».
create or replace function public.stock_poner(p_referencia text, p_unidades int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_unidades is null then
    delete from public.stock where referencia = p_referencia;
  else
    insert into public.stock (referencia, unidades) values (p_referencia, p_unidades)
    on conflict (referencia) do update set unidades = excluded.unidades, actualizado = now();
  end if;
end $$;

-- ¿Puede entrar al panel?
create or replace function public.panel_permitido(p_correo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.panel_permitidos where lower(correo) = lower(btrim(coalesce(p_correo, ''))))
$$;

-- Todo lo que pinta el panel, de una vez. p_prueba: en prueba, solo pedidos de prueba.
create or replace function public.panel_datos(p_prueba boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ped as (
    select p.id, p.creado, p.correo from public.pedidos p
    where p.prueba = p_prueba and p.creado > now() - interval '180 days'
    order by p.creado desc limit 1000
  )
  select jsonb_build_object(
    'pedidos', coalesce((select jsonb_agg(public.pedido_json(ped.id) || jsonb_build_object('repite',
        exists (select 1 from public.pedidos o where o.prueba = p_prueba and o.correo <> '' and o.correo = ped.correo and o.id < ped.id))
      order by ped.creado desc) from ped), '[]'::jsonb),
    'stock', coalesce((select jsonb_object_agg(s.referencia, s.unidades) from public.stock s), '{}'::jsonb),
    'clientes', coalesce((select jsonb_agg(c order by c.total desc) from (
        select max(p.nombre) nombre, p.correo, max(p.telefono) telefono, count(*)::int n, sum(p.total - p.devuelto) total, max(p.creado) ultima
        from public.pedidos p where p.prueba = p_prueba and p.correo <> '' group by p.correo
        order by sum(p.total - p.devuelto) desc limit 300) c), '[]'::jsonb)
  )
$$;

revoke all on function public.pedido_json(bigint), public.pedido_albaran(text, bigint, boolean), public.pedido_albaran_hecho(bigint, text),
  public.panel_enviado(bigint), public.pedido_devolucion(jsonb), public.stock_poner(text, int),
  public.panel_permitido(text), public.panel_datos(boolean) from public, anon, authenticated;
grant execute on function public.pedido_json(bigint), public.pedido_albaran(text, bigint, boolean), public.pedido_albaran_hecho(bigint, text),
  public.panel_enviado(bigint), public.pedido_devolucion(jsonb), public.stock_poner(text, int),
  public.panel_permitido(text), public.panel_datos(boolean) to service_role;
