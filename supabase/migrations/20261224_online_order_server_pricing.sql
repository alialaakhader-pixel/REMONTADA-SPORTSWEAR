-- تسعير الطلب على السيرفر: السعر والخصم والشحن والإجمالي بيتحسبوا من كتالوج المتجر
-- (store_state.public_state) مش من نسخة المتصفح. بيرجع نسخة الطلب بعد التصحيح.
create or replace function public.online_order_pricing(p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ps jsonb;
  v_products jsonb;
  v_promos jsonb;
  v_coupons jsonb;
  v_govs jsonb;
  v_settings jsonb;
  v_print_fee numeric;
  v_free_min numeric;
  v_now timestamptz := now();
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_prod jsonb;
  v_variant jsonb;
  v_qty int;
  v_unit numeric;
  v_line numeric;
  v_base numeric;
  v_p jsonb;
  v_cand numeric;
  v_best numeric;
  v_in_scope boolean;
  v_pqty int;
  v_ptotal numeric;
  v_supported boolean;
  v_subtotal numeric := 0;
  v_print_total numeric := 0;
  v_client_discount numeric;
  v_coupon_code text;
  v_coupon jsonb;
  v_discount numeric;
  v_gov jsonb;
  v_gov_name text;
  v_ship numeric;
  v_total numeric;
  v_adjusted boolean := false;
  v_client_total numeric;
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'بيانات الطلب غير صالحة';
  end if;

  select public_state into v_ps from public.store_state where id = 1;
  if v_ps is null then
    raise exception 'كتالوج المتجر غير متاح';
  end if;

  v_products := coalesce(v_ps->'products', '[]'::jsonb);
  v_promos   := coalesce(v_ps->'promotions', '[]'::jsonb);
  v_coupons  := coalesce(v_ps->'coupons', '[]'::jsonb);
  v_govs     := coalesce(v_ps->'governorates', '[]'::jsonb);
  v_settings := coalesce(v_ps->'settings', '{}'::jsonb);
  v_print_fee := coalesce((v_settings->>'namePrintingFee')::numeric, 0);
  v_free_min  := coalesce((v_settings->>'freeShippingMin')::numeric, 0);

  for v_item in select value from jsonb_array_elements(coalesce(p_order->'items', '[]'::jsonb)) loop
    v_qty := coalesce((v_item->>'qty')::numeric, 0)::int;
    if v_qty < 1 or v_qty > 99 then
      raise exception 'الكمية المطلوبة غير صالحة';
    end if;

    select value into v_prod
      from jsonb_array_elements(v_products)
     where value->>'id' = coalesce(v_item->>'productId', '')
     limit 1;
    if v_prod is null then
      raise exception 'المنتج مش موجود في المتجر — حدّث الصفحة وجرب تاني';
    end if;

    select value into v_variant
      from jsonb_array_elements(coalesce(v_prod->'variants', '[]'::jsonb))
     where value->>'id' = coalesce(v_item->>'variantId', '')
     limit 1;
    if v_variant is null then
      raise exception 'المقاس أو اللون ده مش متوفر — حدّث الصفحة واختار تاني';
    end if;

    -- أقل سعر بين الأساسي والعروض السارية على المنتج/الرياضة/الكل (نفس معادلة الموقع)
    v_base := coalesce((v_prod->>'basePrice')::numeric, 0);
    v_best := v_base;
    for v_p in select value from jsonb_array_elements(v_promos) loop
      continue when coalesce((v_p->>'isActive')::boolean, false) is not true;
      continue when nullif(v_p->>'startsAt','') is not null and v_now < (v_p->>'startsAt')::timestamptz;
      continue when nullif(v_p->>'endsAt','')   is not null and v_now > (v_p->>'endsAt')::timestamptz;
      v_in_scope := (v_p->>'scope' = 'all')
        or (v_p->>'scope' = 'product' and (v_p->>'targetId') = (v_prod->>'id'))
        or (v_p->>'scope' = 'sport' and coalesce(v_prod->>'sportId','') <> '' and (v_p->>'targetId') = (v_prod->>'sportId'));
      continue when not v_in_scope;
      if (v_p->>'discountType') = 'percentage' then
        v_cand := greatest(0, v_base * (1 - coalesce((v_p->>'discountValue')::numeric, 0) / 100));
      else
        v_cand := greatest(0, v_base - coalesce((v_p->>'discountValue')::numeric, 0));
      end if;
      if v_cand < v_best then
        v_best := v_cand;
      end if;
    end loop;
    v_unit := round(v_best, 2);
    v_line := round(v_unit * v_qty, 2);

    -- طباعة الاسم: بس للمنتجات اللي بتقبلها وبسعر الكتالوج
    v_supported := coalesce((v_prod->>'supportsNamePrinting')::boolean, false);
    v_pqty := coalesce((v_item->>'printingQty')::numeric, 0)::int;
    if v_pqty < 0 then v_pqty := 0; end if;
    if v_pqty > v_qty then v_pqty := v_qty; end if;
    if not v_supported or v_print_fee <= 0 then v_pqty := 0; end if;
    v_ptotal := round(v_print_fee * v_pqty, 2);

    if abs(coalesce((v_item->>'lineTotal')::numeric, 0) - v_line) > 0.05 then
      v_adjusted := true;
    end if;

    v_items := v_items || jsonb_build_array(
      v_item || jsonb_build_object(
        'productTitle', v_prod->>'title',
        'size', v_variant->>'size',
        'colorName', v_variant->>'colorName',
        'unitPrice', v_unit,
        'lineTotal', v_line,
        'printingFee', v_print_fee,
        'printingQty', v_pqty,
        'printingTotal', v_ptotal
      )
    );

    v_subtotal := v_subtotal + v_line;
    v_print_total := v_print_total + v_ptotal;
  end loop;

  v_subtotal := round(v_subtotal, 2);
  v_print_total := round(v_print_total, 2);

  -- الخصم: بس بكود كوبون ساري، وبيتحسب من الكوبون نفسه مش من رقم العميل
  v_coupon_code := upper(trim(coalesce(p_order->>'couponCode', '')));
  v_coupon := null;
  if v_coupon_code <> '' then
    select value into v_coupon
      from jsonb_array_elements(v_coupons)
     where coalesce((value->>'isActive')::boolean, false) is true
       and upper(trim(coalesce(value->>'code', ''))) = v_coupon_code
     limit 1;
  end if;
  if v_coupon is not null then
    if (v_coupon->>'discountType') = 'percentage' then
      v_discount := round(v_subtotal * (coalesce((v_coupon->>'discountValue')::numeric, 0) / 100), 2);
    else
      v_discount := least(v_subtotal, coalesce((v_coupon->>'discountValue')::numeric, 0));
    end if;
  else
    v_discount := 0;
  end if;
  v_discount := round(least(greatest(v_discount, 0), v_subtotal), 2);
  v_client_discount := coalesce((p_order->>'discount')::numeric, 0);
  if abs(v_discount - v_client_discount) > 0.05 then
    v_adjusted := true;
  end if;

  -- الشحن من محافظة الطلب في الكتالوج، ومجاني فوق حد الشحن المجاني
  v_gov_name := regexp_replace(coalesce(p_order->>'governorate', ''), '\s+', ' ', 'g');
  select value into v_gov from jsonb_array_elements(v_govs)
   where regexp_replace(coalesce(value->>'name',''), '\s+', ' ', 'g') = trim(v_gov_name)
   limit 1;
  if v_gov is null then
    select value into v_gov from jsonb_array_elements(v_govs)
     where value->>'id' in (coalesce(p_order->>'governorateId',''), coalesce(p_order->>'governorate',''))
     limit 1;
  end if;
  if v_gov is null then
    raise exception 'المحافظة غير معروفة — اختار محافظة من القايمة';
  end if;
  v_ship := greatest(1, coalesce((v_gov->>'fee')::numeric, 65));
  if v_free_min > 0 and round(v_subtotal - v_discount, 2) > v_free_min then
    v_ship := 0;
  end if;

  v_total := round(greatest(0, v_subtotal - v_discount) + v_ship + v_print_total, 2);
  if v_total <= 0 then
    raise exception 'إجمالي الطلب غير صالح';
  end if;

  v_client_total := coalesce((p_order->>'total')::numeric, 0);
  if abs(v_client_total - v_total) > 0.05 then
    v_adjusted := true;
  end if;

  return p_order || jsonb_build_object(
    'items', v_items,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'shippingFee', v_ship,
    'printingTotal', v_print_total,
    'total', v_total,
    'governorate', coalesce(v_gov->>'name', p_order->>'governorate'),
    'priceAdjusted', v_adjusted,
    'couponApplied', v_coupon is not null,
    'couponInvalid', (v_coupon_code <> '' and v_coupon is null),
    'serverPricedAt', to_jsonb(v_now)
  );
end;
$function$;

revoke all on function public.online_order_pricing(jsonb) from public;


create or replace function public.inventory_reserve_online_order(p_order_id text, p_items jsonb, p_order_data jsonb default null::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_item jsonb;
  v_qty integer;
  v_after integer;
  v_title text;
  v_label text;
  v_existing public.online_inventory_orders%rowtype;
  v_order jsonb;
begin
  if p_order_id is null or length(trim(p_order_id)) < 5 or length(p_order_id) > 128 then
    raise exception 'رقم الطلب غير صالح';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'تفاصيل الطلب غير صالحة';
  end if;

  if p_order_data is not null then
    if jsonb_typeof(p_order_data) <> 'object'
       or p_order_data->>'id' is distinct from p_order_id
       or jsonb_typeof(p_order_data->'items') <> 'array' then
      raise exception 'بيانات الطلب غير صالحة';
    end if;
    -- السعر والخصم والشحن والإجمالي بيتحسبوا من الكتالوج قبل الحفظ.
    v_order := public.online_order_pricing(p_order_data);
  end if;

  insert into public.online_inventory_orders(order_id,items)
  values(p_order_id,p_items)
  on conflict(order_id) do nothing;

  if not found then
    select * into v_existing
      from public.online_inventory_orders
     where order_id=p_order_id
     for update;
    if v_existing.released_at is not null then
      raise exception 'هذا الطلب ملغي وتم تحرير مخزونه بالفعل';
    end if;
    return jsonb_build_object('already_reserved',true,'order_id',p_order_id);
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 10 then
      raise exception 'الكمية المطلوبة غير صالحة';
    end if;

    update public.inventory_stock
       set quantity=quantity-v_qty, updated_at=now()
     where product_id=v_item->>'product_id'
       and variant_id=v_item->>'variant_id'
       and quantity >= v_qty
     returning quantity,product_title,variant_label into v_after,v_title,v_label;

    if not found then
      raise exception 'الكمية المطلوبة لم تعد متاحة: %', coalesce(v_item->>'product_title','المنتج');
    end if;

    insert into public.inventory_movements(
      product_id,variant_id,movement_type,quantity_delta,quantity_after,note,created_by
    )
    values(
      v_item->>'product_id',v_item->>'variant_id','online_sale',-v_qty,v_after,
      'طلب من المتجر الإلكتروني: '||p_order_id,null
    );
  end loop;

  if v_order is not null then
    update public.store_state
       set private_state = jsonb_set(
         coalesce(private_state,'{}'::jsonb),
         '{orders}',
         coalesce(private_state->'orders','[]'::jsonb) || jsonb_build_array(v_order),
         true
       ),
       updated_at=now()
     where id=1;

    if not found then
      raise exception 'تعذر حفظ الطلب في قاعدة البيانات';
    end if;
  end if;

  return jsonb_build_object('reserved',true,'order_id',p_order_id,'order_saved',v_order is not null,
                            'total', case when v_order is null then null else (v_order->>'total')::numeric end);
end;
$function$;
