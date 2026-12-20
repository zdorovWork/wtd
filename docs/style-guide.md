# Style guide

Code conventions that Biome does not enforce. Follow them in new and touched code across `apps/client` and `apps/server`.

## TypeScript

### Type names start with `T`

Every type alias and interface name starts with `T`: `TCategory`, `TGame`, `TGameRow`.

A type that mirrors a database row ends in `Row` and keeps the column names as they are in SQL (`TCategoryRow` with `activity_count`); its domain counterpart drops the suffix and uses camelCase (`TCategory` with `activityCount`).

Existing names without the prefix are renamed when the file is touched for other reasons; no repo-wide rename in unrelated changes.
