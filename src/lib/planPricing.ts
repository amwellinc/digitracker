// USD list price per month for each plan id — mirrors plan_configs and the
// public marketing site (digitracker.digi5y.co). Used for Super-Admin MRR
// estimates only; checkout always prices from the database.
export const PLAN_MRR_USD: Readonly<Record<string, number>> = {
  free: 0,
  basic: 29,
  business: 59,
  professional: 299,
}
