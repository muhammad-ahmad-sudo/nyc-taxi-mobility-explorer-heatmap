from dbfread import DBF
import csv

dbf_file_path = "taxi_zones.dbf"  # same folder
out_csv = "taxi_zone_lookup.csv"

table = DBF(dbf_file_path)

with open(out_csv, "w", newline="", encoding="utf-8") as f:
    writer = csv.writer(f)
    writer.writerow(["LocationID", "zone", "borough", "display_name"])

    for r in table:
        loc = int(r["LocationID"])
        zone = (r["zone"] or "").strip()
        borough = (r["borough"] or "").strip()
        display = f"{zone} ({borough})" if borough else zone
        writer.writerow([loc, zone, borough, display])

print(f"✅ Created: {out_csv}")
