-- Cuchumbos (ahorro rotativo): cada turno todos dan un monto fijo y un
-- número distinto recibe la bolsa. Solo agrega cosas; no cambia ni borra
-- datos existentes. Se puede ejecutar más de una vez.
--
-- Se llama savings_circles y no "cuchumbo" porque en esta base ya hay
-- tablas cuchumbo* que pertenecen a otra aplicación.

create table if not exists public.savings_circles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  members     int not null check (members between 2 and 200),
  amount      numeric(14, 2) not null check (amount > 0),
  my_number   int not null,
  start_date  date not null,
  frequency   text not null default 'semanal' check (frequency in ('semanal', 'quincenal', 'mensual')),
  -- Ingreso con el que se registró mi turno. Si se borra ese movimiento,
  -- el turno vuelve a quedar por recibir.
  received_transaction_id uuid references public.transactions(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint savings_circles_my_number_valid check (my_number between 1 and members)
);

create index if not exists savings_circles_user_idx on public.savings_circles (user_id);
create index if not exists savings_circles_received_idx on public.savings_circles (received_transaction_id);

alter table public.savings_circles enable row level security;
drop policy if exists own_circles on public.savings_circles;
create policy own_circles on public.savings_circles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.savings_circles from anon;
grant select, insert, update, delete on public.savings_circles to authenticated;

-- Los aportes son pagos programados normales, enlazados a su cuchumbo.
alter table public.scheduled_payments
  add column if not exists circle_id uuid references public.savings_circles(id) on delete set null,
  add column if not exists circle_turn int;
create unique index if not exists scheduled_payments_circle_turn_idx
  on public.scheduled_payments (circle_id, circle_turn) where circle_id is not null;

create or replace function public.circle_turn_date(p_start date, p_frequency text, p_turn int)
returns date language sql immutable set search_path = '' as $$
  select case p_frequency
    when 'mensual'   then (p_start + make_interval(months => p_turn - 1))::date
    when 'quincenal' then p_start + 15 * (p_turn - 1)
    else                  p_start + 7 * (p_turn - 1)
  end
$$;

-- Crea el cuchumbo y un aporte por turno, menos el mío. Todo o nada.
create or replace function public.create_savings_circle(
  p_name text, p_members int, p_amount numeric, p_my_number int,
  p_start date, p_frequency text, p_account_id uuid, p_category_id uuid
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.savings_circles (name, members, amount, my_number, start_date, frequency)
  values (trim(p_name), p_members, p_amount, p_my_number, p_start, p_frequency)
  returning id into v_id;

  insert into public.scheduled_payments
    (name, amount, due_date, recurrence, account_id, category_id, circle_id, circle_turn)
  select 'Nº ' || n || ' · ' || trim(p_name), p_amount,
         public.circle_turn_date(p_start, p_frequency, n),
         'ninguna', p_account_id, p_category_id, v_id, n
  from generate_series(1, p_members) n
  where n <> p_my_number;

  return v_id;
end $$;

-- Registra como ingreso lo que recibo en mi turno. Una sola vez.
create or replace function public.receive_savings_circle(
  p_circle_id uuid, p_account_id uuid, p_category_id uuid, p_amount numeric, p_received_on date
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_c public.savings_circles;
  v_tx uuid;
begin
  select * into v_c from public.savings_circles where id = p_circle_id for update;
  if not found then raise exception 'Cuchumbo no encontrado'; end if;
  if v_c.received_transaction_id is not null then
    raise exception 'Ese turno ya estaba registrado';
  end if;

  insert into public.transactions (kind, amount, occurred_on, account_id, category_id, description)
  values ('ingreso', p_amount, p_received_on, p_account_id, p_category_id,
          v_c.name || ' · mi turno (Nº ' || v_c.my_number || ')')
  returning id into v_tx;

  update public.savings_circles set received_transaction_id = v_tx where id = p_circle_id;
  return v_tx;
end $$;

-- Quita el cuchumbo y sus aportes pendientes. Lo ya pagado o recibido
-- se queda en Movimientos.
create or replace function public.delete_savings_circle(p_circle_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.scheduled_payments where circle_id = p_circle_id and status = 'pendiente';
  delete from public.savings_circles where id = p_circle_id;
end $$;

revoke execute on function public.create_savings_circle(text, int, numeric, int, date, text, uuid, uuid) from public, anon;
revoke execute on function public.receive_savings_circle(uuid, uuid, uuid, numeric, date) from public, anon;
revoke execute on function public.delete_savings_circle(uuid) from public, anon;
grant execute on function public.create_savings_circle(text, int, numeric, int, date, text, uuid, uuid) to authenticated;
grant execute on function public.receive_savings_circle(uuid, uuid, uuid, numeric, date) to authenticated;
grant execute on function public.delete_savings_circle(uuid) to authenticated;

-- Que la API vea la tabla y las funciones nuevas de inmediato.
notify pgrst, 'reload schema';
