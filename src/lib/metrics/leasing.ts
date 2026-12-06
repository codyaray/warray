import { inScope, sq } from "@/lib/scope";
import type { Monthly } from "./accountant";

export async function leasingData(ids: number[] | null) {
  const [tiles, vacant, moves, leadsWeekly, leadsBySource, appsByStatus, expirations] = await Promise.all([
    sq<{
      units: number; vacant: number; notice: number; ready_vacant: number;
      leads_30d: number; leads_total: number; first_lead: string | null; apps_total: number; apps_approved: number;
      avg_days_conv: number | null; avg_vacant_days: number | null; avg_ask_vs_market: number | null;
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
      from silver.leads where ${inScope('property_id')} group by 1 order by 1`, ids),
    sq<{ source: string; leads: number }>(`select source, count(*)::int leads from silver.leads where ${inScope('property_id')} group by 1 order by 2 desc`, ids),
    sq<{ status: string; apps: number }>(`select status, count(*)::int apps from silver.applications where ${inScope('property_id')} group by 1 order by 2 desc`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('month', lease_to),'YYYY-MM') as month, count(*)::int expiring, round(sum(rent))::int rent_at_risk
      from silver.units where lease_to >= date_trunc('month', current_date) and lease_to < date_trunc('month', current_date) + interval '12 months' and ${inScope('property_id')}
      group by 1 order by 1`, ids),
  ]);
  return { tiles: tiles[0], vacant, moves, leadsWeekly, leadsBySource, appsByStatus, expirations };
}
