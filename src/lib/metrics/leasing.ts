import type { FunnelUnit } from "@/lib/leasing-funnel";
import type { ExpiringLease, Relet, Renewal } from "@/lib/renewals";
import { inScope, sq } from "@/lib/scope";
import type { Monthly } from "./accountant";

/** One row per unit to fill, from `gold.leasing_funnel`. */
export const leasingFunnel = (ids: number[] | null) =>
  sq<FunnelUnit & { unit_id: number }>(`
    select f.unit_id, f.property_name, f.unit_name, f.rent_roll_status, f.advertised_rent, f.days_vacant, f.posted_to_website, f.posted_to_internet,
           f.leads, f.showings, f.showings_completed, f.showings_canceled,
           to_char(f.last_showing_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as last_showing_at,
           to_char(f.next_showing_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as next_showing_at,
           f.applications, f.applications_open, f.applications_screened, f.applications_approved,
           (select a.status from silver.applications a
            where a.org_id = f.org_id and a.unit_id = f.unit_id and coalesce(a.status, '') not in ('Canceled', 'Denied', 'Converted')
            order by a.received_on desc limit 1) as open_status
    from gold.leasing_funnel f where ${inScope('f.property_id')} order by f.days_vacant desc nulls last, f.property_name, f.unit_name`, ids);

export async function leasingData(ids: number[] | null) {
  const [tiles, vacant, moves, leadsWeekly, leadsBySource, appsByStatus, expirations, funnel, applications] = await Promise.all([
    sq<{
      units: number; vacant: number; notice: number; ready_vacant: number;
      leads_30d: number; leads_total: number; first_lead: string | null; apps_total: number; apps_approved: number;
      avg_days_conv: number | null; leads_since_first_app: number; avg_vacant_days: number | null; avg_ask_vs_market: number | null;
    }>(`
      select (select count(*)::int from silver.units where ${inScope('property_id')}) units,
        (select count(*)::int from silver.units where rent_roll_status ~ '^Vacant' and ${inScope('property_id')}) vacant,
        (select count(*)::int from silver.units where rent_roll_status ~ '^Notice' and ${inScope('property_id')}) notice,
        (select count(*)::int from silver.units where rent_roll_status ~ '^Vacant' and rent_ready and ${inScope('property_id')}) ready_vacant,
        (select count(*)::int from silver.leads where received_on >= current_date - 30 and ${inScope('property_id')}) leads_30d,
        (select count(*)::int from silver.leads where ${inScope('property_id')}) leads_total,
        (select min(received_on)::text from silver.leads where ${inScope('property_id')}) first_lead,
        (select count(*)::int from silver.applications where ${inScope('property_id')}) apps_total,
        (select count(*)::int from silver.applications where (status = 'Converted' or application_status = 'Approved') and ${inScope('property_id')}) apps_approved,
        (select count(*)::int from silver.leads where received_on >= (select min(received_on) from silver.applications where ${inScope('property_id')}) and ${inScope('property_id')}) leads_since_first_app,
        (select round(avg(days_to_conversion), 1) from silver.applications where days_to_conversion is not null and ${inScope('property_id')}) avg_days_conv,
        (select round(avg(current_date - last_move_out), 0) from silver.units where rent_roll_status ~ '^Vacant' and last_move_out is not null and ${inScope('property_id')}) avg_vacant_days,
        (select round(100 * avg(advertised_rent / nullif(market_rent, 0) - 1), 1) from silver.units where rent_roll_status ~ '^Vacant' and ${inScope('property_id')}) avg_ask_vs_market`, ids),
    sq<{ property_name: string; unit_name: string; bedrooms: number | null; rent_roll_status: string; advertised_rent: number; market_rent: number; days_vacant: number | null; rent_ready: boolean }>(`
      select property_name, unit_name, bedrooms, rent_roll_status, advertised_rent, market_rent,
             case when rent_roll_status ~ '^Vacant' then current_date - last_move_out end as days_vacant, rent_ready
      from silver.units where rent_roll_status ~ '^(Vacant|Notice)' and ${inScope('property_id')} order by last_move_out nulls last`, ids),
    sq<Monthly>(`
      select to_char(m,'YYYY-MM') as month,
        (select count(*)::int from silver.occupancies o where date_trunc('month', o.move_in) = m and ${inScope('o.property_id')}) move_ins,
        (select count(*)::int from silver.occupancies o where date_trunc('month', o.move_out) = m and ${inScope('o.property_id')}) move_outs
      from generate_series(date_trunc('month', current_date) - interval '35 months', date_trunc('month', current_date), interval '1 month') m
      order by m`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('week', received_on)::date,'YYYY-MM-DD') as month,
        count(*) filter (where source ~* 'showmojo')::int showmojo,
        count(*) filter (where source ~* 'zillow')::int zillow,
        count(*) filter (where source ~* 'apartments')::int apartments_com,
        count(*) filter (where source !~* 'showmojo|zillow|apartments')::int other
      from silver.leads where received_on >= date_trunc('week', current_date)::date - 7 * 25 and ${inScope('property_id')} group by 1 order by 1`, ids),
    sq<{ source: string; leads: number }>(`select source, count(*)::int leads from silver.leads where received_on >= current_date - 365 and ${inScope('property_id')} group by 1 order by 2 desc`, ids),
    sq<{ status: string; apps: number }>(`select status, count(*)::int apps from silver.applications where ${inScope('property_id')} group by 1 order by 2 desc`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('month', lease_to),'YYYY-MM') as month, count(*)::int expiring, round(sum(rent))::int rent_at_risk
      from silver.units where lease_to >= date_trunc('month', current_date) and lease_to < date_trunc('month', current_date) + interval '12 months' and ${inScope('property_id')}
      group by 1 order by 1`, ids),
    leasingFunnel(ids),
    sq<{ property_name: string | null; unit_name: string | null; received_on: string; status: string; screening: string | null; screened_on: string | null; fee_paid: string | null; decided_on: string | null; desired_move_in: string | null }>(`
      select u.property_name, u.unit_name, to_char(a.received_on, 'YYYY-MM-DD') as received_on, a.status, a.screening,
             to_char(a.screened_on, 'YYYY-MM-DD') as screened_on, a.fee_paid,
             to_char(a.decided_on, 'YYYY-MM-DD') as decided_on, to_char(a.desired_move_in, 'YYYY-MM-DD') as desired_move_in
      from silver.applications a left join silver.units u on u.org_id = a.org_id and u.unit_id = a.unit_id
      where ${inScope('a.property_id')} order by a.received_on desc`, ids),
  ]);
  return { tiles: tiles[0], vacant, moves, leadsWeekly, leadsBySource, appsByStatus, expirations, funnel, applications };
}

/** Renewals for the moves tab: leases still to end, leases renewed in the last 90 days, and re-lets. */
export async function renewalsData(ids: number[] | null) {
  const [expiring, renewed, relets] = await Promise.all([
    sq<ExpiringLease>(`
      select property_name, unit_name, lease_expires::text as lease_expires, rent, market_rent, renewal_status
      from silver.lease_expirations where (lease_expires is null or lease_expires >= current_date) and ${inScope('property_id')}
      order by lease_expires nulls last, property_name, unit_name`, ids),
    sq<Renewal>(`
      select property_name, unit_name, renewed_on::text as renewed_on, starts_later, rent_before, rent_after, uplift, uplift_pct, annual_value_added
      from gold.lease_renewals where renewed_on >= current_date - 90 and ${inScope('property_id')}
      order by renewed_on desc, property_name, unit_name`, ids),
    sq<Relet>(`
      select property_name, unit_name, move_in::text as move_in, previous_rent, new_rent, uplift, uplift_pct, annual_value_added
      from gold.relet_uplift where move_in >= current_date - 365 and ${inScope('property_id')}
      order by move_in desc, property_name, unit_name`, ids),
  ]);
  return { expiring, renewed, relets };
}
