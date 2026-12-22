# Módulos financieros del administrador: cuentas, caja chica, gastos (+ inventario)

Plan de diseño de datos e implementación. Solo `gates-admin` (web) + Supabase. La app móvil no cambia.

> Estado: **Fases 1, 2 y 3 implementadas; Fase 5 en curso (partes 5a a 5f hechas).** Fase 1: cuentas y libro mayor (`20261217*`, `20261218*`). Fase 2: gastos, caja chica, proveedores (con importación CSV y borrado seguro), categorías y comprobantes (`20261219*`, `20261220*`, `20261221000200`). Fase 3: pestañas *Reportes* (estado de resultados, flujo de caja por mes, por cuenta, CSV e impresión/PDF) y *Presupuesto* (por categoría y mes, contra lo real), y tarjetas de saldo y resultado del mes en el inicio (`20261222000000`). Pendientes: fase 4 (inventario) y los pendientes de la fase 5 (ver §5). El SQL de abajo es el diseño original; donde difiera, manda la migración. Diferencias respecto al diseño: `fin_cash_counts` y `fin_attachments` ya existen; el resumen de caja chica (`fin_petty_cash_summary`) tiene su pantalla en Caja chica > Resumen.

---

## 1. Decisión central: un solo libro mayor (ledger)

En vez de tres módulos con tablas separadas, hay **una tabla de movimientos** (`fin_transactions`) y tres "vistas" de uso:

| Módulo | Qué es en realidad |
|---|---|
| **Cuentas** | Catálogo de cuentas (banco, efectivo, caja chica, fondo de reserva) + saldo calculado de sus movimientos. |
| **Caja chica** | Una cuenta de tipo `petty_cash` con fondo fijo, custodio, reposiciones (transferencias desde un banco) y arqueos. Sus gastos son movimientos de esa cuenta. |
| **Gastos** | Movimientos de tipo egreso (desde cualquier cuenta) con proveedor, categoría y comprobante. |
| **Ingresos** | Los pagos de cobranza (`charge_payments`) se reflejan automáticamente como ingresos en la cuenta destino. |

Por qué así: un solo saldo por cuenta, imposible que la caja chica y el banco "no cuadren" entre módulos, y todos los reportes (flujo de caja, estado de resultados, presupuesto) salen de una sola tabla.

```
 Cobranza (charge_payments) ──trigger──▶ ┐
 Gasto manual / caja chica ─────────────▶ ├─▶ fin_transactions ──▶ saldos, reportes, CSV/PDF
 Transferencia / reposición ────(2 filas)▶ ┘        │
                                                     └── fin_attachments (comprobantes)
```

---

## 2. Modelo de datos

Convenciones del repo que se respetan: `residential_id` en cada tabla, `numeric(12,2)` para dinero, trigger `update_updated_at_column`, trigger `log_audit_event` (auditoría), RLS con `is_platform_admin()` / `is_residential_admin()`, vistas `security_invoker`, `revoke execute` en funciones `security definer` (ver migraciones `20261212*`).

### 2.1 Diagrama

```mermaid
erDiagram
  residentials ||--|| fin_settings : tiene
  residentials ||--o{ fin_accounts : tiene
  residentials ||--o{ fin_categories : tiene
  fin_accounts ||--o{ fin_transactions : "movimientos"
  fin_categories ||--o{ fin_transactions : clasifica
  fin_transactions ||--o{ fin_attachments : comprobantes
  fin_accounts ||--o{ fin_cash_counts : arqueos
  fin_categories ||--o{ fin_budget_lines : presupuesto
  residentials ||--o{ fin_periods : cierres
  charge_payments ||--o| fin_transactions : "refleja (source_id)"
  residentials ||--o{ fin_payees : "proveedores propios"
  fin_payees ||--o{ fin_transactions : "paga a"
  inv_items ||--o{ fin_transactions : "costo por activo"
```

### 2.2 Tablas (borrador SQL)

```sql
-- Configuración por residencial
create table fin_settings (
  residential_id uuid primary key references residentials(id) on delete cascade,
  currency text not null default 'USD',                 -- ISO 4217
  default_income_account_id uuid,                       -- a dónde caen los cobros si no se elige
  approval_threshold numeric(12,2),                     -- fase 5: gastos > monto requieren aprobación
  receipt_required_above numeric(12,2),                 -- comprobante obligatorio sobre este monto
  updated_at timestamptz not null default now()
);

-- Proveedores / beneficiarios: propios de CADA residencial (decisión tomada).
-- No se reutiliza la tabla `providers` existente: esa es el catálogo de visitas
-- (kinds proveedor/delivery/paqueteria) y además tiene entradas globales de plataforma.
create table fin_payees (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  name text not null,
  kind text not null default 'supplier' check (kind in ('supplier','employee','utility','contractor','other')),
  tax_id text,                                          -- cédula/NIT/RUC según país
  phone text, email text, notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (residential_id, name)
);

-- Cuentas
create table fin_accounts (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  name text not null,
  type text not null check (type in ('bank','cash','petty_cash','reserve','other')),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),  -- ISO 4217; inmutable si ya hay movimientos
  bank_name text,
  account_ref text,                                     -- solo últimos 4 / alias; NUNCA número completo
  opening_balance numeric(12,2) not null default 0,
  opening_date date not null default current_date,      -- el saldo inicial vale desde esta fecha
  -- solo caja chica:
  float_amount numeric(12,2),                           -- fondo fijo (p. ej. 300)
  custodian_user_id uuid references profiles(user_id) on delete set null,  -- siempre un miembro del sistema (residential_users)
  max_expense numeric(12,2),                            -- tope por gasto
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type = 'petty_cash' or (float_amount is null and custodian_user_id is null and max_expense is null))
);

-- Categorías (ingreso y egreso), con las típicas sembradas por residencial
create table fin_categories (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  name text not null,
  system_key text,                  -- 'dues','amenities','payroll','fuel','repairs','security','utilities',…
  parent_id uuid references fin_categories(id) on delete set null,
  is_active boolean not null default true,
  sort_order int not null default 0,
  unique (residential_id, kind, name)
);

-- El libro mayor
create table fin_transactions (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  account_id uuid not null references fin_accounts(id),
  direction text not null check (direction in ('in','out')),
  kind text not null check (kind in ('income','expense','transfer','adjustment')),
  amount numeric(12,2) not null check (amount > 0),
  occurred_on date not null,
  category_id uuid references fin_categories(id),       -- null en transfer
  payee_id uuid references fin_payees(id),              -- proveedor/beneficiario del residencial (ver tabla fin_payees)
  payee_name text,                                      -- texto libre de respaldo (p. ej. "Juan Pérez, guarda")
  description text not null,
  reference text,                                       -- N.º de factura / transferencia
  payment_method text check (payment_method in ('cash','transfer','check','card','other')),
  -- transferencias: 2 filas (out + in) con el mismo grupo
  transfer_group_id uuid,
  is_replenishment boolean not null default false,      -- reposición de caja chica
  -- origen
  source text not null default 'manual' check (source in ('manual','charge_payment','cash_count')),
  source_id uuid,                                       -- charge_payments.id si source='charge_payment'
  inventory_item_id uuid,                               -- costo por activo (fase 4)
  -- anulación (nunca se borra)
  status text not null default 'posted' check (status in ('posted','voided','pending_approval','rejected')),
  voided_at timestamptz, voided_by uuid, void_reason text,
  approved_by uuid, approved_at timestamptz,
  created_by uuid references profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'transfer' or (transfer_group_id is not null and category_id is null)),
  check ((kind = 'income' and direction = 'in') or (kind = 'expense' and direction = 'out') or kind in ('transfer','adjustment')),
  unique (source, source_id) -- un cobro se refleja una sola vez
);
create index on fin_transactions (residential_id, occurred_on desc);
create index on fin_transactions (account_id, occurred_on);
create index on fin_transactions (residential_id, category_id, occurred_on);

create table fin_attachments (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  transaction_id uuid not null references fin_transactions(id) on delete cascade,
  storage_path text not null,                           -- bucket privado 'finance-receipts', ruta {residential_id}/{tx_id}/…
  mime_type text, size_bytes int,
  created_at timestamptz not null default now()
);

-- Arqueos de caja chica
create table fin_cash_counts (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  account_id uuid not null references fin_accounts(id),
  counted_on date not null default current_date,
  expected_amount numeric(12,2) not null,               -- saldo del sistema al contar
  counted_amount numeric(12,2) not null,
  difference numeric(12,2) generated always as (counted_amount - expected_amount) as stored,
  notes text,
  adjustment_tx_id uuid references fin_transactions(id),-- si se ajustó la diferencia
  counted_by uuid references profiles(user_id),
  created_at timestamptz not null default now()
);

-- Presupuesto mensual por categoría (fase 3)
create table fin_budget_lines (
  residential_id uuid not null references residentials(id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  category_id uuid not null references fin_categories(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  primary key (residential_id, period, category_id)
);

-- Cierre mensual (fase 5)
create table fin_periods (
  residential_id uuid not null references residentials(id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  closed_at timestamptz not null default now(),
  closed_by uuid references profiles(user_id),
  primary key (residential_id, period)
);
```

### 2.3 Cambios en tablas existentes

| Tabla | Cambio | Para qué |
|---|---|---|
| `charge_payments` | `+ account_id uuid null` | Cuenta en la que entró este pago. Si es null, se usa `fin_settings.default_income_account_id`. |
| `charges` | `+ fin_category_id uuid null` | Clasifica el ingreso (cuota ordinaria, extraordinaria, multas…). Reservas de amenidades usan la categoría sembrada `amenities`. |
| `residential_users.role` | (fase 5) añadir `treasurer` y `board` | Tesorero registra; junta solo lectura/aprueba. Toca `useAccess.ts` y `routes.ts`. |

### 2.4 Reglas e integridad (en la base de datos, no solo en la UI)

1. **Saldo = `opening_balance` + Σ(`in`) − Σ(`out`)** de movimientos `posted` con `occurred_on >= opening_date`. Vista `v_fin_account_balances` (`security_invoker`). Nunca se guarda el saldo.
2. **Nada se borra.** Trigger bloquea `DELETE`; "eliminar" = anular (`status='voided'` + motivo). Auditoría completa vía `log_audit_event`.
3. **Transferencias atómicas:** RPC `fin_create_transfer(from, to, amount, date, note, is_replenishment)` inserta las dos filas con el mismo `transfer_group_id`. Anular una anula ambas.
4. **Espejo de cobranza:** trigger `AFTER INSERT/UPDATE/DELETE` en `charge_payments` crea/actualiza/anula la fila `source='charge_payment'`. Esa fila es de solo lectura en el módulo financiero (se edita desde Cobranza). Solo se reflejan pagos con `paid_on >= opening_date` de la cuenta destino, así no se duplica historia anterior al arranque.
5. **Caja chica:** RPC `fin_record_cash_count(account, counted_amount, adjust boolean)` calcula lo esperado, guarda el arqueo y, si se pide, crea el ajuste (`kind='adjustment'`). Gasto de caja chica > `max_expense` se rechaza.
6. **Cierre mensual:** trigger rechaza insertar, modificar o anular movimientos con `occurred_on` en un período cerrado. Reabrir queda auditado.
7. **Aprobación (fase 5):** si `amount > approval_threshold`, el movimiento nace `pending_approval` y no cuenta en saldos hasta aprobarse.
8. **Comprobante obligatorio** sobre `receipt_required_above` (validado en RPC/trigger).
9. **Multi-moneda (preparado, activado solo USD):** cada cuenta tiene su `currency`; todos los movimientos están en la moneda de su cuenta. v1: las transferencias exigen misma moneda (no hay tipo de cambio), los reportes agrupan por moneda y nunca suman monedas distintas, y la UI formatea con `Intl.NumberFormat(locale, {style:'currency', currency})`. Al expandirse a Centroamérica basta crear cuentas en otra moneda (GTQ, CRC, HNL, NIO, PAB…) y, si se quiere, una tabla de tipos de cambio; no hay que migrar datos. Los cobros de cobranza heredan la moneda de la cuenta destino (el espejo valida que coincida con `fin_settings.currency`).

### 2.5 Seguridad (RLS)

- Todas las tablas `fin_*`: `platform admin all` + `owner/admin manage` con `is_residential_admin(residential_id)`. **Residentes y guardas: sin acceso** (mismo criterio que `charge_installments`: exponen dinero de la comunidad).
- Bucket de Storage `finance-receipts` privado; políticas por prefijo de ruta `{residential_id}/…` con `is_residential_admin`. Descarga por URL firmada de corta duración.
- Funciones `security definer` con `set search_path = public`, `revoke ... from public, anon` y `grant execute ... to authenticated` solo donde corresponde (patrón de `20261212000200`).
- Fase 5: política de escritura por rol (`treasurer` escribe, `board` solo lee/aprueba).

### 2.6 Reportes (RPC en servidor, como `billing_reports`)

Para no depender del límite de filas de PostgREST:

| Función | Devuelve |
|---|---|
| `fin_account_statement(account, from, to)` | Estado de cuenta con saldo corrido. |
| `fin_cash_flow(res, from, to)` | Ingresos, egresos y saldo por mes y por cuenta. |
| `fin_income_statement(res, from, to)` | Ingresos y egresos por categoría + resultado. |
| `fin_budget_vs_actual(res, year)` | Presupuestado, real y diferencia por categoría y mes. |
| `fin_petty_cash_summary(account, from, to)` | Fondo, gastos por categoría, reposiciones, arqueos. |

Exportación: CSV con `src/lib/csv.ts` (ya existe) y PDF de "informe para asamblea" (ver §4, decisión 3).

---

## 3. Inventario (módulo independiente, fase 4)

```sql
create table inv_categories (id uuid pk, residential_id uuid, name text, unique(residential_id,name));

create table inv_items (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  code text not null,                          -- correlativo por residencial (INV-0001), impreso como QR
  name text not null,
  category_id uuid references inv_categories(id),
  description text,
  quantity int not null default 1 check (quantity >= 1),   -- herramientas fungibles (10 sillas)
  serial_number text,
  location_id uuid references locations(id),   -- reutiliza la jerarquía de ubicaciones
  location_note text,
  status text not null default 'good' check (status in ('good','fair','in_repair','lost','disposed')),
  purchased_on date,
  purchase_cost numeric(12,2),
  payee_id uuid references fin_payees(id),
  purchase_tx_id uuid references fin_transactions(id),     -- enlaza la compra con el gasto
  warranty_until date,
  photo_path text,
  disposed_on date, disposal_reason text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (residential_id, code)
);

-- Historial de asignaciones (a quién está asignado, desde/hasta)
create table inv_assignments (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references residentials(id) on delete cascade,
  item_id uuid not null references inv_items(id) on delete cascade,
  assignee_user_id uuid references profiles(user_id),      -- miembro del sistema…
  assignee_name text,                                      -- …o texto libre (jardinero, guarda)
  assigned_on date not null default current_date,
  returned_on date,
  condition_out text, condition_in text, notes text,
  check (assignee_user_id is not null or assignee_name is not null)
);
create unique index on inv_assignments (item_id) where returned_on is null;  -- una asignación abierta a la vez

-- Eventos: cambios de estado, reparaciones, mantenimientos
create table inv_events (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null, item_id uuid not null references inv_items(id) on delete cascade,
  kind text not null check (kind in ('status_change','repair','maintenance','note')),
  occurred_on date not null default current_date, notes text,
  tx_id uuid references fin_transactions(id),              -- costo de la reparación en caja chica/gasto
  created_by uuid references profiles(user_id), created_at timestamptz not null default now()
);
```

`fin_transactions.inventory_item_id` permite ver el **costo total de mantener un activo** (compra + reparaciones). Mismas reglas de RLS y auditoría. Útil además: alertas de garantía por vencer, y un reporte de activos por responsable / por estado.

---

## 4. Decisiones tomadas

1. **Moneda:** USD hoy, **preparado para otras monedas** (Centroamérica el próximo año). Ver regla 9 de §2.4: moneda por cuenta, sin mezclar monedas en transferencias ni reportes.
2. **Historia previa:** cada cuenta arranca con un **saldo inicial** en una fecha; lo anterior **no** se refleja.
3. **PDF:** MVP con vista imprimible ("Guardar como PDF") + CSV; PDF generado en servidor solo si el cliente lo pide.
4. **Roles:** v1 todo admin/owner; `treasurer`/`board` en la fase 5 (verificando antes que no rompa la app móvil).
5. **Custodio de caja chica:** siempre un **miembro del sistema** (`custodian_user_id`, debe existir en `residential_users` del mismo residencial; se valida con trigger). Quien maneje efectivo necesita usuario antes de asignarlo. Sin texto libre.
6. **Proveedores:** propios de **cada residencial** (`fin_payees`), independientes del catálogo de proveedores de visitas.

---

## 5. Implementación por fases

Cada fase se entrega funcionando de punta a punta (migración + RLS + servicio + UI + i18n + tests), no por capas.

### Fase 1 — Cuentas y libro mayor (base de todo)
- Migración: `fin_settings`, `fin_accounts`, `fin_categories` (+ siembra), `fin_transactions`, vista de saldos, triggers (no-delete, updated_at, audit), RLS, RPC de transferencia.
- Espejo de cobranza: `charge_payments.account_id`, `charges.fin_category_id`, trigger, y selector de cuenta en `PaymentDialog` / `BulkPayDialog` / `ImportPaymentsDialog` (CSV con columna opcional de cuenta).
- UI: sección **Finanzas** en el sidebar (`sections.ts` + `routes.ts`), pestaña *Cuentas* (lista con saldos, alta/edición, estado de cuenta), diálogo de transferencia, ajustes de moneda/cuenta por defecto.
- Tests: vitest para servicios y formateo; pruebas SQL de saldo, transferencia atómica y espejo (insert/update/void de pago).

### Fase 2 — Caja chica y gastos
- `fin_attachments` + bucket y políticas; `fin_cash_counts`; RPC de arqueo.
- UI *Caja chica*: tarjeta de fondo (saldo vs fondo fijo, % usado), registrar gasto rápido con foto del comprobante, reposición (genera transferencia), arqueo con ajuste, lista filtrable por categoría / fecha / responsable.
- UI *Gastos*: registro de egreso desde cualquier cuenta con proveedor, categoría, referencia y adjuntos; anulación con motivo; tabla con filtros y exportación CSV.
- Catálogo de categorías editable (en Ajustes, como `settingsIncidentTypes`).
- Catálogo de **proveedores del residencial** (`fin_payees`): alta rápida desde el propio formulario de gasto, edición, desactivación y CSV de importación.

### Fase 3 — Reportes y presupuesto
- RPC de reportes (§2.6), `fin_budget_lines`.
- UI *Reportes*: flujo de caja, estado de resultados, gastos por categoría, estado de cuenta, resumen de caja chica, presupuesto vs real; selector de rango; CSV + vista imprimible para asamblea.
- Dashboard: tarjetas de saldo total y resultado del mes en el home del residencial.

### Fase 4 — Inventario
- Migración `inv_*`, RLS, auditoría, bucket de fotos.
- UI: lista con filtros (categoría, estado, responsable, ubicación), alta/edición con foto, asignar/devolver con historial, eventos de reparación enlazados a un gasto, alertas de garantía, etiqueta con QR imprimible, importación CSV inicial (los residenciales ya tienen listas en Excel).
- Costo total por activo (une `fin_transactions.inventory_item_id`).

### Fase 5 — Control y gobierno (después del primer cliente, según feedback)
Se entrega por partes, cada una probada de punta a punta:
- **5a. Ficha de proveedor ampliada** — HECHA (`20261223000000_finance_payee_profile.sql`): campos de pago, contacto, contrato, categoría habitual que se pre-llena en Gastos, aviso de contrato por vencer, identificación fiscal con nombre y formato por país (aviso, no bloquea). Falta: documentos adjuntos del proveedor (`fin_attachments` hoy solo cuelga de movimientos).
- **5b. Cuentas por pagar** — HECHA (`20261224000000_finance_bills_payable.sql`): tabla `fin_bills`, pestaña *Por pagar*; la factura solo se vuelve gasto al pagarla (`fin_pay_bill`), anular ese pago la devuelve a pendiente. Falta: mostrar lo que se debe en las tarjetas del inicio y en los reportes.
- **5c. Gastos recurrentes** — HECHA (`20261225000000_finance_recurring_expenses.sql`): plantillas mensuales (*Por pagar > Recurrentes*) que generan facturas pendientes del mes (o del siguiente) con un clic, sin duplicar; no pagan solas.
- **5d. Cierre mensual** — HECHA (`20261226000000_finance_period_close.sql`): pestaña *Cierre*; un mes terminado se cierra y ningún movimiento fechado en él se puede crear, anular ni cambiar (incluidos los pagos de Cobranza); reabrir exige motivo y queda en un historial.
- **5e. HECHA. Roles `treasurer` / `board` y umbral de aprobación** (`20261227000000`). `gates-app` no lee el rol. Tesorero opera Finanzas; Junta la ve y aprueba; para gastos o facturas sobre `fin_settings.approval_threshold` (lo fija el dueño), admin y tesorero primero piden aprobación (`fin_approvals`) y después pagan contra ella (`20261228000000`). `approvals_required` (ajuste de la residencial, con comentario opcional por voto) y el tope de caja chica también pide aprobación en vez de bloquear (`20261229000000`). Avisos (campanita de la app + push) y actualización en vivo (`20261230000000`).
- **5f. HECHA. Bitácora visible por módulo** (`20270101000000`): pestaña *Bitácora* en Finanzas, sobre `audit_logs`, con filtro por módulo; la ven admin, tesorero, junta y dueño.

- **Ficha de proveedor ampliada** (parte 5a, ya implementada salvo adjuntos; el texto siguiente es el diseño original). Se hace junto con *cuentas por pagar*, porque ahí se usan las condiciones de pago y la cuenta bancaria:
  - *Pagar y contactar:* cuenta bancaria (banco, número, tipo de cuenta, titular), persona de contacto, dirección.
  - *Agilizar el registro de gastos:* categoría habitual (pre-llena la categoría al registrar un gasto), servicio que presta (descripción corta).
  - *Para el contador:* tipo de documento que emite (factura, crédito fiscal, recibo simple, ninguno).
  - *Documentos adjuntos:* contrato, NIT/RUT, seguro; reutiliza `fin_attachments` y su bucket.
  - *Condiciones de pago:* contado, 15 o 30 días (alimenta las fechas de vencimiento de cuentas por pagar).
  - *Contrato con vigencia:* inicio, fin y monto mensual, con aviso "vence en 30 días".
  - La identificación fiscal pasa a validarse y etiquetarse según el país de la residencial (NIT/NRC en SV, RTN en HN, RUC en PA…).
  - Fuera de alcance: régimen fiscal, giro o actividad económica, y calificación del proveedor.

---

## 6. Riesgos y cómo se cubren

| Riesgo | Mitigación |
|---|---|
| Duplicar ingresos al reflejar cobranza | `unique (source, source_id)` + `opening_date` + pruebas de update/void/reimportación CSV. |
| Doble escritura confusa (editar un cobro desde finanzas) | Filas espejo de solo lectura con enlace al cobro original. |
| Dinero mal calculado | `numeric(12,2)`, saldos solo derivados, nada de floats en el cliente (centavos enteros o `numeric` como string). |
| Fuga de datos financieros a residentes | RLS admin-only + prueba explícita de que `member`/`security` no ven nada (patrón de `TEST_RLS.md`). |
| Cambiar roles rompe la app móvil | Fase 5 y verificación previa del uso de `role` en `gates-app`. |
| Alcance contable (se pedirá "contabilidad completa") | Se posiciona como control de ingresos, egresos y tesorería con exportación para el contador; no partida doble ni facturación electrónica. |
| Planilla y cargas sociales | Solo se registra el pago por empleado como categoría; la planilla legal queda fuera. |

---

## 7. Estimación

Tiempo de trabajo efectivo mío (diseño → migración → UI → i18n → tests → verificación en el navegador), **sin contar tus revisiones**. El calendario real depende de cuántas rondas de feedback haya; sumo un margen de ~30-40 %.

| Fase | Trabajo mío | Calendario con revisiones |
|---|---|---|
| 1. Cuentas + libro mayor + espejo de cobranza | 1.5 – 2 días | 2 – 3 días |
| 2. Caja chica + gastos + comprobantes | 2 – 2.5 días | 3 – 4 días |
| 3. Reportes + presupuesto + dashboard | 1.5 – 2 días | 2 – 3 días |
| **Subtotal: lo que pide tu cliente (fases 1-3)** | **5 – 6.5 días** | **~7 – 10 días hábiles** |
| 4. Inventario completo | 2 – 2.5 días | 3 – 4 días |
| 5. Roles, aprobaciones, cierre, por pagar | 2 – 3 días | 3 – 4 días |
| **Total** | **9 – 12 días** | **~13 – 18 días hábiles** |

Qué cambia el número: moneda local con reglas fiscales (+), PDF generado en servidor con diseño de marca (+1 día), importaciones desde Excel más complejas (+0.5 día), que reutilicemos el diseño de Figma ya hecho (−). Son estimaciones, no compromisos: la primera señal real es que la Fase 1 cierre en el rango indicado.

### Cómo lo ejecutaría
- Una rama por fase, migración numerada siguiendo `2026121x…` y probada contra el Supabase local (`npm run dev`) antes de tocar staging.
- Cada fase termina con: `npm run lint`, `npm test`, build, verificación visual en el navegador (es + idioma secundario) y prueba de RLS con un usuario `member`.
- Fases independientes entre sí a partir de la 1: inventario (4) puede correr en paralelo a 2-3 si quieres acelerar (dos frentes, archivos distintos), a costa de más revisión simultánea para ti.

## 8. Qué le decimos al cliente mientras tanto

Que cobranza, morosidad y exportación están disponibles hoy y que **cuentas, caja chica, gastos, inventario e informes financieros están en desarrollo** con fecha estimada de la Fase 3 (~2 semanas desde el arranque). Conviene dar fecha solo después de cerrar la Fase 1.

## 9. Pendiente de verificar al arrancar

- ~~Proveedores~~ Resuelto: la tabla `providers` existente es el catálogo de visitas (proveedor/delivery/paquetería, con entradas globales); finanzas usa `fin_payees` propia por residencial. Opcional futuro: botón "importar desde proveedores de visitas".
- Cómo usa `gates-app` el rol de `residential_users` (para la fase 5).
- Que `charge_payments` no se hace borrado físico en flujos que dejarían huérfano el espejo (hay `void_booking_payments`).


---
**Estado (2026-12-18):** Fase 1 y Fase 2 implementadas y verificadas en local (migraciones `20261219000000_finance_expenses_petty_cash.sql`). Pendiente de la Fase 2: importación CSV de proveedores y la regla «comprobante obligatorio sobre X monto». Migraciones aún no aplicadas en staging/producción.

**2026-12-20:** la lista de gastos se pagina en el servidor (`20261220000000_finance_expense_list_paged.sql`): `fin_expense_list` recibe `_search/_limit/_offset` y devuelve la página, `total_rows` y los agregados (totales, por día, por categoría) del período completo.
